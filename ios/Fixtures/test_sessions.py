#!/usr/bin/env python3
"""Plays the example sessions with a small reader written from docs/shared-pictures.md, not from make_sessions.py."""
import base64
import hashlib
import json
import tempfile
import unittest
from pathlib import Path

import make_sessions

HERE = Path(__file__).resolve().parent
NAMES = ("fast-color.json", "sizes.json", "faults.json")
HEADER, CHECKSUM = 10, 2
REACH = 4


def checksum(data):
    value = 0xFFFF
    for byte in data:
        value ^= byte << 8
        for _ in range(8):
            value = (value << 1 ^ (0x1021 if value & 0x8000 else 0)) & 0xFFFF
    return value


def word(data, at):
    return data[at] | data[at + 1] << 8


class Reader:
    def __init__(self):
        self.status = {}
        self.bytes = self.width = self.height = 0
        self.grey, self.color = {}, {}
        self.last = None

    def text(self, text):
        message = json.loads(text)
        if message["type"] == "status":
            self.status = message

    def binary(self, message):
        self.bytes += len(message)
        self.last = None
        at = 0
        while at < len(message):
            size = self.packet_size(message, at)
            if size and checksum(message[at + 2:at + size - 2]) == word(message, at + size - 2):
                self.take(message[at:at + size])
                at += size
            else:
                at += 1

    @staticmethod
    def packet_size(message, at):
        """0 if no whole packet starts here."""
        if len(message) - at < HEADER or message[at:at + 2] != b"\xc5\x56":
            return 0
        flags, row, width, height = message[at + 2], word(message, at + 4), word(message, at + 6), word(message, at + 8)
        if not 0 < width <= 1024 or not 0 < height <= 625 or row >= height:
            return 0
        if flags & ~15:
            payload = 0
        elif flags & 4:
            payload = 40 if flags & 1 and width % 40 == 0 else 0
        else:
            payload = width // 2 if flags & 1 else width
        size = HEADER + payload + CHECKSUM
        return size if payload and at + size <= len(message) else 0

    def take(self, packet):
        flags, number, row = packet[2], packet[3], word(packet, 4)
        shape = word(packet, 6), word(packet, 8)
        payload = packet[HEADER:-CHECKSUM]
        if flags & 4:
            if self.last == (number, row) and shape == (self.width, self.height):
                self.color[row] = payload
            self.last = None
            return
        if shape != (self.width, self.height):
            self.width, self.height = shape
            self.grey, self.color = {}, {}
        self.grey[row] = bytes(half * 17 for byte in payload for half in (byte >> 4, byte & 15)) if flags & 1 else payload
        self.last = number, row

    def plane(self):
        return b"".join(self.grey.get(row, bytes(self.width)) for row in range(self.height))

    def pixel(self, x, y):
        grey = self.plane()[y * self.width + x]
        near = min((row for row in self.color if abs(row - y) <= REACH), key=lambda row: abs(row - y), default=None)
        if near is None:
            return grey, grey, grey
        pair = self.color[near][x * 40 // self.width]
        blue, red = (pair >> 4) / 16 - 0.5, (pair & 15) / 16 - 0.5
        shares = 1.402 * red, -0.344136 * blue - 0.714136 * red, 1.772 * blue
        return tuple(min(255, max(0, grey + 255 * share)) for share in shares)


class SessionsTest(unittest.TestCase):
    def test_a_reader_shows_what_is_expected(self):
        for name in NAMES:
            reader = Reader()
            for number, step in enumerate(json.loads((HERE / name).read_text(encoding="utf-8"))["steps"]):
                with self.subTest(session=name, step=number):
                    self.play(reader, step)

    def play(self, reader, step):
        if "text" in step:
            reader.text(step["text"])
        elif "binary" in step:
            reader.binary(base64.b64decode(step["binary"], validate=True))
        elif "report" in step:
            self.assertEqual(step["report"], {"type": "seen", "bytes": reader.bytes})
        else:
            self.check(reader, dict(step["expect"]))

    def check(self, reader, expected):
        if "state" in expected:
            self.assertEqual(expected, {name: reader.status[name] for name in expected})
            return
        self.assertEqual((expected["width"], expected["height"]), (reader.width, reader.height))
        self.assertEqual(expected["greySha256"], hashlib.sha256(reader.plane()).hexdigest())
        for x, y, *wanted in expected["points"]:
            for part, shown in zip(wanted, reader.pixel(x, y)):
                self.assertAlmostEqual(part, shown, delta=1, msg=f"at {x}, {y}")

    def test_no_message_is_too_long(self):
        for name in NAMES:
            for step in json.loads((HERE / name).read_text(encoding="utf-8"))["steps"]:
                self.assertLessEqual(len(base64.b64decode(step.get("binary", ""))), 8192)

    def test_the_files_are_those_that_the_generator_writes(self):
        kept = {name: (HERE / name).read_bytes() for name in NAMES}
        with tempfile.TemporaryDirectory() as folder:
            for name in ("board-fast.stream", "board-detail.stream"):
                (Path(folder) / name).write_bytes((HERE / name).read_bytes())
            make_sessions.HERE = Path(folder)
            for make in (make_sessions.fast_color, make_sessions.sizes, make_sessions.faults):
                make()
            self.assertEqual(kept, {name: (Path(folder) / name).read_bytes() for name in NAMES})


if __name__ == "__main__":
    unittest.main()
