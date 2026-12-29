import base64
import hashlib
import itertools
import json
import unittest

from context import FIXTURES
from fake_board import packet, row_contents
from source.rows import RowReader, height_of
from source.shelf import RowShelf, ShelfReader

GREY, COLOR = 1, 5


def read(data, piece=None):
    packets, lines = [], []
    reader = RowReader(packets.append, lines.append)
    for at in range(0, len(data), piece or len(data)):
        reader.feed(data[at:at + (piece or len(data))])
    return packets, lines


def grey_picture(packets):
    """The brightness of every pixel, one byte each, with 0 for rows that never came."""
    width, height = packets[-1][6] | packets[-1][7] << 8, height_of(packets[-1])
    picture = bytearray(width * height)
    for data in packets:
        content = data[10:-2]
        if data[2] & 4:
            continue
        levels = bytes(half * 17 for pair in content for half in (pair >> 4, pair & 15)) if data[2] & 1 else content
        at = (data[4] | data[5] << 8) * width
        picture[at:at + width] = levels
    return bytes(picture)


class RowReaderTest(unittest.TestCase):
    def setUp(self):
        contents = row_contents()
        self.first, self.second = packet(GREY, 7, 0, contents[0]), packet(GREY, 7, 1, contents[1])
        self.color = packet(COLOR, 7, 0, bytes([0x8F]) * 40)

    def test_packets_and_lines_are_the_same_however_the_bytes_arrive(self):
        data = b"HB t_s=5\r\n" + self.first + self.color + b"STATUS channel=R3\r\n" + self.second
        for piece in (1, 2, 11, 91, 92, 93, None):
            packets, lines = read(data, piece)
            self.assertEqual(packets, [self.first, self.color, self.second])
            self.assertEqual(lines, ["HB t_s=5", "STATUS channel=R3"])

    def test_a_damaged_packet_costs_only_itself_and_the_line_that_it_spoils(self):
        damaged = bytearray(self.first)
        damaged[30] ^= 1
        packets, lines = read(bytes(damaged) + b"cut\nwhole\n" + self.first[:40] + self.second + b"good\n")
        self.assertEqual(packets, [self.second])
        self.assertEqual(lines, ["whole", "good"])

    def test_what_is_no_packet(self):
        content = bytes(80)
        wrong = [packet(16 | GREY, 1, 0, content), packet(GREY, 1, 120, content), packet(COLOR, 1, 0, bytes(40), width=250),
                 packet(4, 1, 0, bytes(40)), packet(GREY, 1, 0, content, width=0), packet(GREY, 1, 0, content, height=626)]
        self.assertEqual(read(b"".join(wrong) + self.first)[0], [self.first])

    def test_every_size_has_color_and_two_halves(self):
        for width, height in ((160, 240), (240, 240), (320, 240), (320, 288)):
            for half in (0, 8):
                sent = [packet(GREY | half, 1, height - 1, bytes(width // 2), width, height),
                        packet(COLOR | half, 1, height - 1, bytes(40), width, height)]
                self.assertEqual(read(b"".join(sent) + self.first)[0], sent + [self.first])

    def test_a_line_with_other_signs_is_left_out(self):
        self.assertEqual(read(b"\x01bad\nvid\xe9o\n\ngood\n")[1], ["good"])


class ExampleSessionsTest(unittest.TestCase):
    """The sessions of docs/shared-pictures.md, as if the board had sent them."""

    def test_the_shelf_gives_the_pictures_of_the_sessions(self):
        checked = 0
        for name in ("fast-color", "sizes", "faults"):
            shelf = RowShelf()
            reader = ShelfReader(shelf)
            source = RowReader(shelf.put, lambda line: None)
            received = []
            for step in json.loads((FIXTURES / f"{name}.json").read_text())["steps"]:
                if "binary" in step:
                    source.feed(base64.b64decode(step["binary"]))
                    source.restart()             # a session forgets what is left at the end of a message
                    while message := reader.take():
                        packets, _ = read(message)
                        self.assertEqual(sum(map(len, packets)), len(message), "whole packets only")
                        received += packets
                if grey := step.get("expect", {}).get("greySha256"):
                    size = received[-1][6:10]
                    present = list(itertools.takewhile(lambda data: data[6:10] == size, reversed(received)))
                    self.assertEqual(hashlib.sha256(grey_picture(present[::-1])).hexdigest(), grey, name)
                    checked += 1
        self.assertEqual(checked, 11)


if __name__ == "__main__":
    unittest.main()
