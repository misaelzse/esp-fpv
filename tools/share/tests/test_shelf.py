import unittest

import context  # noqa: F401
from fake_board import packet
from source.shelf import MOST_BYTES, RowShelf, ShelfReader

GREY, COLOR, LOWER_HALF = 1, 5, 8


def grey(row, number=1, value=0, **size):
    return packet(GREY, number, row, bytes([value]) * (size.get("width", 160) // 2), **size)


def color(row, number=1):
    return packet(COLOR, number, row, bytes([0x8F]) * 40)


class ShelfTest(unittest.TestCase):
    def setUp(self):
        self.shelf = RowShelf()
        self.reader = ShelfReader(self.shelf)

    def test_a_reader_gets_each_row_once_and_only_the_newest(self):
        self.shelf.put(grey(3, value=1))
        self.shelf.put(grey(3, number=2, value=2))
        self.assertEqual(self.reader.take(), grey(3, number=2, value=2))
        self.assertEqual(self.reader.take(), b"")
        self.assertEqual(ShelfReader(self.shelf).take(), grey(3, number=2, value=2), "another reader has its own list")

    def test_color_stays_with_its_row(self):
        for data in (grey(0), color(0), grey(1), color(0), grey(2), color(2, number=9), color(2)):
            self.shelf.put(data)
        self.assertEqual(self.reader.take(), grey(0) + color(0) + grey(1) + grey(2))

    def test_color_that_comes_late_is_sent_with_its_row_again(self):
        self.shelf.put(grey(0))
        self.reader.take()
        self.shelf.put(color(0))
        self.assertEqual(self.reader.take(), grey(0) + color(0))

    def test_messages_are_short_and_begin_behind_the_last_row(self):
        for row in range(240):
            self.shelf.put(grey(row, width=240, height=240))
        first = self.reader.take()
        self.assertLessEqual(len(first), MOST_BYTES)
        for row in range(240):
            self.shelf.put(grey(row, number=2, width=240, height=240))
        next_row = len(first) // 132
        self.assertEqual(self.reader.take()[4], next_row, "a slow reader gets every part of the picture")
        while message := self.reader.take():
            last = message
        self.assertEqual(last[-132:][4], next_row - 1)

    def test_both_halves_of_an_interlaced_picture_share_the_shelf(self):
        self.shelf.put(grey(0))
        lower = packet(GREY | LOWER_HALF, 1, 1, bytes(80)), packet(COLOR | LOWER_HALF, 1, 1, bytes([0x8F]) * 40)
        for data in lower:
            self.shelf.put(data)
        self.assertEqual(self.reader.take(), grey(0) + b"".join(lower))

    def test_a_new_size_and_an_end_empty_the_shelf(self):
        self.shelf.put(grey(100))
        self.shelf.put(grey(5, width=240, height=180))
        self.assertEqual(self.reader.take(), grey(5, width=240, height=180))
        self.shelf.clear()
        self.assertEqual(self.reader.take(), b"")
        self.shelf.put(grey(5, width=240, height=180))
        self.assertEqual(len(self.reader.take()), 132)


if __name__ == "__main__":
    unittest.main()
