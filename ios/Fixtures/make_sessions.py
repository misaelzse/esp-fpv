#!/usr/bin/env python3
"""Writes the example sessions of docs/shared-pictures.md.

They start from two short recordings of the test picture that the board makes by itself. The board sends that picture
in grey, so the color, the faults and the other sizes are made here.
"""
import base64
import binascii
import hashlib
import json
from pathlib import Path

HERE = Path(__file__).resolve().parent
MOST_BYTES = 8192
FOUR_BITS, PAL, COLOR, LOWER_HALF = 1, 2, 4, 8
COLOR_CELLS = 40
CELLS_IN_BAR = 5
# Cb in the high half and Cr in the low one, 8 is none. One pair for each of the eight grey steps of the test picture.
COLOR_BARS = (0x88, 0x6C, 0x4A, 0x57, 0x85, 0xB5, 0xC8, 0xAB)


def packet(flags, number, row, width, height, payload):
    body = bytes((flags, number)) + b"".join(value.to_bytes(2, "little") for value in (row, width, height)) + payload
    return b"\xc5\x56" + body + binascii.crc_hqx(body, 0xFFFF).to_bytes(2, "little")


def color_after(grey_packet):
    """The color packet of a row, with the same header and the bars as its content."""
    return packet(grey_packet[2] | COLOR, grey_packet[3], *header(grey_packet),
                  bytes(pair for pair in COLOR_BARS for _ in range(CELLS_IN_BAR)))


def header(data):
    return tuple(int.from_bytes(data[at:at + 2], "little") for at in (4, 6, 8))


def board_rows(name):
    data = (HERE / name).read_bytes()
    size = int.from_bytes(data[6:8], "little") // 2 + 12
    return [data[at:at + size] for at in range(0, len(data), size)]


def with_color(rows):
    """Rows as the board sends them with a drone: every fourth one is followed by its color."""
    return [row + color_after(row) if header(row)[0] % 4 == 0 else row for row in rows]


def renumbered(row, number):
    return packet(row[2], number, *header(row), row[10:-2])


def messages(groups):
    """Joins packets to messages without cutting any, and without parting a row from its color."""
    waiting = b""
    for group in groups:
        if len(waiting) + len(group) > MOST_BYTES:
            yield waiting
            waiting = b""
        waiting += group
    yield waiting


class Session:
    """The steps of a session, and the picture that a reader has after each one."""

    def __init__(self):
        self.steps = []
        self.bytes = 0
        self.width = self.height = 0

    def status(self, **changes):
        fields = {"type": "status", "version": 1, "state": "picture", "channel": "R1", "mhz": 5658, "signal": 72,
                  "pictures": 34.7}
        fields.update(changes)
        self.steps.append({"text": json.dumps(fields)})
        self.steps.append({"expect": {"state": fields["state"], "channel": fields["channel"], "signal": fields["signal"]}})

    def text(self, text):
        self.steps.append({"text": text})

    def rows(self, groups):
        for message in messages(groups):
            self.raw(message)

    def raw(self, message):
        self.steps.append({"binary": base64.b64encode(message).decode()})
        self.bytes += len(message)

    def shown(self, rows, points):
        """What a reader reports and shows now. `rows` are the grey packets that count, the newest last."""
        self.steps.append({"report": {"type": "seen", "bytes": self.bytes}})
        _, width, height = header(rows[-1])
        grey = bytearray(width * height)
        for row in rows:
            at = header(row)[0] * width
            grey[at:at + width] = levels(row)
        self.steps.append({"expect": {"width": width, "height": height, "greySha256": hashlib.sha256(grey).hexdigest(),
                                      "points": [[x, y, *rgb(grey[y * width + x], pair)] for x, y, pair in points]}})

    def write(self, name):
        lines = ",\n".join("  " + json.dumps(step) for step in self.steps)
        (HERE / name).write_text(f'{{"steps": [\n{lines}\n]}}\n', encoding="utf-8")


def levels(row):
    pixels = row[10:-2]
    return bytes(half * 17 for pair in pixels for half in (pair >> 4, pair & 15)) if row[2] & FOUR_BITS else pixels


def rgb(grey, pair):
    blue, red = ((pair >> 4) - 8) / 16, ((pair & 15) - 8) / 16
    parts = (1.402 * red, -0.344136 * blue - 0.714136 * red, 1.772 * blue)
    return [max(0, min(255, round(grey + 255 * part))) for part in parts]


def bar_points(row, width=160):
    """Places in the middle of a bar, where every way to smooth the color gives the same."""
    return [(width * (2 * bar + 1) // 16, row, pair) for bar, pair in enumerate(COLOR_BARS)]


def fast_color():
    """A reader that arrives while the video runs: first the whole picture, then only new rows."""
    session, board = Session(), board_rows("board-fast.stream")
    newest = {header(row)[0]: renumbered(row, 255) for row in board}
    first = [newest[row] for row in sorted(newest)]
    session.status()
    session.rows(with_color(first))
    session.shown(first, bar_points(8) + bar_points(10) + bar_points(116))
    later = [renumbered(row, 0) for row in board[:90]]
    session.rows(with_color(later[:45]))
    session.rows(with_color(later[45:]))
    session.shown(first + later, bar_points(60))
    session.status(state="searching", channel=None, mhz=None, signal=None, pictures=0)
    session.status(state="no_picture", channel="F4", mhz=5800, signal=3, pictures=0)
    session.write("fast-color.json")


def sizes():
    """The board changes its size, its depth and its standard. The reader starts an empty picture each time."""
    session = Session()
    small, detail = board_rows("board-fast.stream")[:10], board_rows("board-detail.stream")
    session.status()
    session.rows(small)
    session.shown(small, [])
    session.status(pictures=28.3)
    session.rows(detail)
    session.shown(detail, [(x, 20, 0x88) for x in range(15, 240, 30)])
    ramp = bytes(x * 255 // 319 for x in range(320))
    deep = [packet(0, 7, row, 320, 240, ramp) for row in (0, 239)]
    session.status(pictures=8.9)
    session.rows(deep)
    session.shown(deep, [(0, 0, 0x88), (160, 239, 0x88), (319, 239, 0x88), (160, 120, 0x88)])
    pal = [packet(FOUR_BITS | PAL, 8, row, 160, 144, bytes([0x99]) * 80) for row in range(140, 144)]
    session.status(pictures=25)
    session.rows(with_color(pal))
    session.shown(pal, bar_points(141))
    for width in (160, 240, 320):
        whole = [packet(FOUR_BITS | (LOWER_HALF if row % 2 else 0), 9, row, width, 240, bytes([0x77]) * (width // 2))
                 for row in range(230, 240)]
        other = [packet(FOUR_BITS | LOWER_HALF, 10, row, width, 240, bytes([0x66]) * (width // 2)) for row in (232, 235)]
        session.status(pictures=20)
        session.rows(with_color(whole))
        session.rows(with_color(other))
        session.shown(whole + other, bar_points(232, width) + bar_points(235, width))
    session.write("sizes.json")


def faults():
    """What a reader has to leave out. Everything around it counts."""
    session, board = Session(), board_rows("board-fast.stream")
    good = {header(row)[0]: row for row in board}
    session.status()
    session.text('{"type": "something new", "bytes": 5}')
    session.status(signal=None, something_new=[1, 2])
    damaged = bytearray(good[1])
    damaged[30] ^= 0x10
    unknown_flag = packet(FOUR_BITS | 16, 1, 2, 160, 120, bytes([0xFF]) * 80)
    outside = packet(FOUR_BITS, 1, 120, 160, 120, bytes([0xFF]) * 80)
    magic_inside = packet(FOUR_BITS, 1, 6, 160, 120, b"\xc5\x56" * 40)
    session.raw(good[0] + bytes(damaged) + unknown_flag + outside + good[3] + magic_inside + good[7])
    kept = [good[0], good[3], magic_inside, good[7]]
    session.shown(kept, [(10, 3, 0x88), (10, 1, 0x88)])
    session.raw(good[20] + color_after(good[24]) + good[21][:50])
    session.raw(good[24] + good[25] + color_after(good[24]) + good[28] + color_after(good[28]))
    kept += [good[20], good[24], good[25], good[28]]
    session.shown(kept, [(30, 20, 0x88), (30, 21, 0x88), (30, 28, COLOR_BARS[1])])
    session.write("faults.json")


if __name__ == "__main__":
    fast_color()
    sizes()
    faults()
