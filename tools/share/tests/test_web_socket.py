import unittest

import context  # noqa: F401
from source.web_socket import BINARY, PING, TEXT, FrameReader, WrongFrame, accept_key, frame

MASK = b"\x01\x02\x03\x04"


def from_reader(kind, body, first=0x80):
    return bytes((first | kind, 0x80 | len(body))) + MASK + bytes(value ^ MASK[at % 4] for at, value in enumerate(body))


class WebSocketTest(unittest.TestCase):
    def test_the_example_of_the_standard(self):
        self.assertEqual(accept_key("dGhlIHNhbXBsZSBub25jZQ=="), "s3pPLMBiTxaQ9kYGzzhZRbK+xOo=")
        self.assertEqual(frame(TEXT, b"Hello"), bytes.fromhex("810548656c6c6f"))

    def test_lengths(self):
        self.assertEqual(frame(BINARY, bytes(125))[:2], b"\x82\x7d")
        self.assertEqual(frame(BINARY, bytes(8192))[:4], b"\x82\x7e\x20\x00")

    def test_frames_in_any_pieces(self):
        data = from_reader(TEXT, b'{"type": "seen"}') + from_reader(PING, b"")
        for piece in (1, 5, len(data)):
            frames = FrameReader()
            found = [part for at in range(0, len(data), piece) for part in frames.feed(data[at:at + piece])]
            self.assertEqual(found, [(TEXT, b'{"type": "seen"}'), (PING, b"")])

    def test_what_a_reader_must_not_send(self):
        for data in (from_reader(TEXT, b"cut", first=0), b"\x81\x05Hello", b"\x81\xfe\x01\x00", from_reader(TEXT, b"x", first=0xC0)):
            with self.assertRaises(WrongFrame):
                list(FrameReader().feed(data))


if __name__ == "__main__":
    unittest.main()
