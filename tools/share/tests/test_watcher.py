"""Two viewers of one shelf with a clock of their own, so that the speed of this computer does not matter."""
import asyncio
import json
import unittest

import context  # noqa: F401
from fake_board import packet
from source.shelf import RowShelf
from source.watcher import MOST_UNREPORTED, SILENT, Watcher
from viewer import BINARY, TEXT, packets

STEP_S = 0.008
ROWS, PICTURES = 120, 35
STATUS = {"type": "status", "version": 1, "state": "picture", "channel": "R3", "mhz": 5732, "signal": 62, "pictures": 35}


class Phone:
    """Takes what the watcher writes at the speed of its link, and reports it."""

    def __init__(self, shelf, clock, bytes_a_second):
        self.link = bytes_a_second
        self._clock = clock
        self.frames = []                 # (kind, body) that are still on their way
        self.ages, self.statuses, self.seen, self.free_at = [], [], 0, 0.0
        self.unreported = 0
        self.watcher = Watcher(self, shelf, clock)

    def write(self, data):
        if not self.frames:
            self.free_at = self._clock()
        length, begin = data[1], 2
        if length == 126:
            length, begin = int.from_bytes(data[2:4], "big"), 4
        self.frames.append((data[0] & 15, data[begin:begin + length]))

    def is_closing(self):
        return False

    def step(self, now, born):
        self.unreported = max(self.unreported, sum(len(body) for kind, body in self.frames if kind == BINARY))
        while self.frames and self.free_at + len(self.frames[0][1]) / self.link <= now:
            kind, body = self.frames.pop(0)
            self.free_at += len(body) / self.link
            if kind == TEXT:
                self.statuses.append(json.loads(body))
                continue
            self.seen += len(body)
            self.ages += [now - born[number, row] for _, number, row, _ in packets(body)]
            report = json.dumps({"type": "seen", "bytes": self.seen}).encode()
            self.watcher._hear(TEXT, report)


class WatcherTest(unittest.TestCase):
    def play(self, *links, seconds=8):
        now, born, count = 0.0, {}, 0
        shelf = RowShelf()
        phones = [Phone(shelf, lambda: now, link) for link in links]
        while now < seconds:
            now += STEP_S
            while count < now * ROWS * PICTURES:
                number, row = count // ROWS & 255, count % ROWS
                born[number, row] = now
                shelf.put(packet(1, number, row, bytes(80)))
                count += 1
            for phone in phones:
                phone.watcher.step(STATUS)
                phone.step(now, born)
        return phones, count

    def test_a_slow_link_costs_pictures_and_neither_time_nor_the_other_viewer(self):
        (fast, slow), count = self.play(2_000_000, 60_000)
        (alone,), _ = self.play(2_000_000)
        self.assertEqual(fast.ages, alone.ages, "the fast viewer does not notice the slow one")
        self.assertGreater(len(fast.ages), 0.98 * count)
        self.assertLess(max(fast.ages), 0.02)
        self.assertLess(len(slow.ages), 0.3 * count)
        half = len(slow.ages) // 2
        self.assertLess(max(slow.ages), 1.1 * (MOST_UNREPORTED + 8192) / 60_000, "no older than what is on its way")
        self.assertAlmostEqual(max(slow.ages[half:]), max(slow.ages[:half]), delta=0.1)
        self.assertLessEqual(slow.unreported, MOST_UNREPORTED + 8192)

    def test_the_status_comes_once_a_second(self):
        (phone,), _ = self.play(2_000_000, seconds=5)
        self.assertEqual(len(phone.statuses), 5)
        self.assertEqual(phone.statuses[0], STATUS)


class SilenceTest(unittest.IsolatedAsyncioTestCase):
    async def test_a_silent_viewer_is_sent_away(self):
        now = 0.0
        phone = Phone(RowShelf(), lambda: now, 1)
        phone.close = phone.abort = lambda: None
        phone.transport = phone
        now = 5.0
        phone.watcher.step(STATUS)
        self.assertFalse(phone.watcher.closed)
        now = 5.1
        phone.watcher.step(STATUS)
        self.assertTrue(phone.watcher.closed)
        self.assertEqual(phone.frames[-1], (8, SILENT.to_bytes(2, "big")))
        await asyncio.sleep(0)


if __name__ == "__main__":
    unittest.main()
