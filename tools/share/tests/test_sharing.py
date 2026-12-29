import unittest

import context  # noqa: F401
from fake_board import packet
from source.board_source import PLUGGED, UNPLUGGED
from source.shelf import ShelfReader
from source.sharing import UNPLUGGED_ENDS_S, Sharing


class MadeUpSource:
    is_recording = False
    problem = None

    def __init__(self):
        self.events, self.keys = [], ""

    def take(self, now):
        events, self.events = self.events, []
        return events

    def send(self, keys):
        self.keys += keys


class SharingTest(unittest.TestCase):
    def setUp(self):
        self.source = MadeUpSource()
        self.sharing = Sharing(self.source)

    def step(self, now, *events):
        self.source.events += events
        self.sharing.step(now)
        return self.sharing.status()

    def test_from_the_cable_to_the_picture_and_back(self):
        self.assertEqual(self.step(0)["state"], "no_board")
        row = packet(1, 1, 5, bytes(80))
        status = self.step(1, PLUGGED, b"STATUS channel=R1 freq=5658 signal=72\r\n" + row)
        self.assertEqual({**status, "pictures": 0}, {"type": "status", "version": 1, "state": "picture", "channel": "R1",
                                                    "mhz": 5658, "signal": 72, "pictures": 0})
        self.assertEqual(ShelfReader(self.sharing.shelf).take(), row)
        self.assertEqual(self.step(2.1)["state"], "no_picture")
        self.assertEqual(ShelfReader(self.sharing.shelf).take(), b"", "an old picture is not given to anybody")

    def test_the_sharing_ends_a_while_after_the_board_was_taken_away(self):
        self.step(UNPLUGGED_ENDS_S * 2)
        self.assertFalse(self.sharing.board_is_gone, "it waits for the first board as long as a person wants")
        self.step(200, PLUGGED)
        self.step(210, UNPLUGGED)
        self.step(210 + UNPLUGGED_ENDS_S)
        self.assertFalse(self.sharing.board_is_gone)
        self.step(230 + UNPLUGGED_ENDS_S)
        self.assertTrue(self.sharing.board_is_gone)
        self.step(231 + UNPLUGGED_ENDS_S, PLUGGED)
        self.assertFalse(self.sharing.board_is_gone)

    def test_half_a_packet_before_the_cable_came_off_does_not_spoil_the_next_one(self):
        row = packet(1, 1, 5, bytes(80))
        self.step(1, PLUGGED, row[:50], UNPLUGGED, PLUGGED, row)
        self.assertEqual(ShelfReader(self.sharing.shelf).take(), row)


if __name__ == "__main__":
    unittest.main()
