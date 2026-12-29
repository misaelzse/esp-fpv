"""The whole program with a made-up board: several viewers, a slow one, a wrong key, the cable, the end."""
import asyncio
import contextlib
import logging
import re
import tempfile
import time
import unittest

from fake_board import RECORDING, ROWS, FakeBoard
from program import Program
from viewer import CLOSE, TEXT, Viewer, request

logging.getLogger("asyncio").setLevel(logging.ERROR)     # it warns whenever the computer is busy


async def until(condition, seconds=8):
    end = time.monotonic() + seconds
    while not condition():
        if time.monotonic() > end:
            raise AssertionError("it did not happen in time")
        await asyncio.sleep(0.02)


@contextlib.contextmanager
def made_board(**options):
    with tempfile.TemporaryDirectory() as folder:
        board = FakeBoard(folder, **options)
        board.plug()
        try:
            yield board
        finally:
            board.unplug()


class WithBoard(unittest.IsolatedAsyncioTestCase):
    async def test_two_viewers_get_every_row_and_the_video_ends_with_the_program(self):
        with made_board() as board:
            async with Program("--port", board.port) as program:
                viewers = [Viewer(program.address) for _ in range(2)]
                for viewer in viewers:
                    self.assertEqual(await viewer.open(), 101)
                watching = [asyncio.create_task(viewer.watch()) for viewer in viewers]
                await until(lambda: board.video and viewers[1].row_count > 0)
                before, sent = [viewer.row_count for viewer in viewers], board.row_count
                await asyncio.sleep(3)
                sent = board.row_count - sent
                for viewer, count in zip(viewers, before):
                    self.assertGreater(viewer.row_count - count, 0.9 * sent)
                    self.assertEqual(len(viewer.rows), ROWS)
                    self.assertGreater(viewer.color_count, 0.2 * (viewer.row_count - count))
                    self.assertLessEqual(viewer.longest_message, 8192)
                    last = viewer.messages[-1]
                    self.assertEqual([last["state"], last["channel"], last["mhz"], last["signal"]], ["picture", "R3", 5732, 62])
                    self.assertGreater(last["pictures"], 0)
                self.assertEqual((await program.state())["watching"], "2 devices are watching.")
                self.assertEqual(await program.end(), 0)
                await asyncio.gather(*watching)
                self.assertEqual([viewer.close_code for viewer in viewers], [1001, 1001])
                self.assertEqual(board.keys, "TV" + "V", "asked once, switched on once, and off at the end")
                self.assertFalse(board.video)
                self.assertNotIn(program.address, program.output, "the key is not printed")

    async def test_a_slow_viewer_costs_the_others_nothing(self):
        """How old the rows are at most is in test_watcher.py, with a clock that a busy computer does not disturb."""
        delays = {"fast": [], "slow": []}
        with made_board() as board:
            def note(name):
                return lambda number, row, now: delays[name].append(board.age(number, row, now))

            async with Program("--port", board.port) as program:
                fast = Viewer(program.address, on_row=note("fast"))
                slow = Viewer(program.address, most_bytes_a_second=60_000, on_row=note("slow"))
                await fast.open()
                watching = asyncio.create_task(fast.watch())
                await until(lambda: fast.row_count > 1000)
                await slow.open()
                before, sent = fast.row_count, board.row_count
                delays["fast"].clear()
                await slow.watch(5)
                together, sent = fast.row_count - before, board.row_count - sent
                await program.end()
                await watching
        self.assertGreater(together, 0.9 * sent)
        self.assertGreater(slow.row_count, 500)
        middle = {name: sorted(found)[len(found) // 2] for name, found in delays.items()}
        self.assertLess(middle["fast"], middle["slow"] / 3)

    async def test_the_cable_out_and_in_again(self):
        with made_board() as board:
            async with Program("--port", board.port) as program:
                viewer = Viewer(program.address)
                await viewer.open()
                watching = asyncio.create_task(viewer.watch())
                await until(lambda: viewer.row_count > 200)
                board.unplug()
                pulled = time.monotonic()
                await until(lambda: viewer.messages[-1]["state"] == "no_board")
                self.assertLess(time.monotonic() - pulled, 0.5)
                late = Viewer(program.address)
                await late.open()
                await late.watch(0.5)
                self.assertEqual([late.row_count, late.messages[0]["state"]], [0, "no_board"], "no old picture")
                self.assertEqual((await program.state())["text"], "Connect the receiver by cable.")
                rows = viewer.row_count
                board.plug()
                await until(lambda: viewer.messages[-1]["state"] == "picture" and viewer.row_count > rows + 200)
                await program.end()
                await watching
                self.assertEqual(board.keys, "TVTVV")

    async def test_search(self):
        with made_board() as board:
            async with Program("--port", board.port) as program:
                viewer = Viewer(program.address)
                await viewer.open()
                watching = asyncio.create_task(viewer.watch())
                await until(lambda: viewer.row_count > 200)
                self.assertTrue((await program.state())["canSearch"])
                self.assertEqual(await program.order("search"), 204)
                await until(lambda: viewer.messages[-1]["state"] == "searching")
                await until(lambda: viewer.messages[-1]["state"] == "picture" and viewer.messages[-1]["channel"] == "F4")
                self.assertEqual(viewer.messages[-1]["mhz"], 5800)
                await program.end()
                await watching

    async def test_the_button_ends_the_program(self):
        with made_board() as board:
            async with Program("--port", board.port) as program:
                await until(lambda: board.video)
                self.assertEqual(await program.order("stop"), 204)
                self.assertEqual(await program.wait(), 0)
                self.assertIn("Sharing has ended.", program.output)
                self.assertFalse(board.video)


class WithRecording(unittest.IsolatedAsyncioTestCase):
    async def test_who_may_not_watch(self):
        async with Program("--file", str(RECORDING)) as program:
            root = program.address[:-7]
            begun = time.monotonic()
            status, _, body = await request(root + "aaaaaa/", Accept_Language="es-AR")
            self.assertEqual(status, 404)
            self.assertIn("Ese código ya no sirve.", body.decode())
            self.assertGreaterEqual(time.monotonic() - begun, 0.5)
            wrong = Viewer(root + "aaaaaa/")
            self.assertEqual(await wrong.open(), 404)
            foreign = Viewer(program.address)
            self.assertEqual(await foreign.open(Origin="http://example.com"), 403)
            own = [Viewer(program.address) for _ in range(4)]
            for viewer in own:
                self.assertEqual(await viewer.open(Origin=root.rstrip("/")), 101)
            fifth = Viewer(program.address)
            self.assertEqual(await fifth.open(), 503)
            await own[0].leave()
            await asyncio.sleep(0.2)
            self.assertEqual(await fifth.open(), 101, "there is room again")
            for viewer in (*own[1:], fifth):
                await viewer.leave()

    async def test_viewers_that_are_silent_or_wrong(self):
        async with Program("--file", str(RECORDING)) as program:
            silent = Viewer(program.address, reports=False)
            await silent.open()
            begun = time.monotonic()
            await silent.watch(8)
            self.assertEqual(silent.close_code, 1008)
            self.assertAlmostEqual(time.monotonic() - begun, 5, delta=0.7)
            self.assertLessEqual(silent.bytes, 32768 + 8192)
            for kind, body, code in ((TEXT, b"x" * 126, 1002), (CLOSE, b"\x03\xe8", 1000)):
                viewer = Viewer(program.address)
                await viewer.open()
                viewer.send(kind, body)
                await viewer.watch(2)
                self.assertEqual(viewer.close_code, code)

    async def test_the_page_and_its_languages(self):
        async with Program("--file", str(RECORDING)) as program:
            status, headers, body = await request(program.address, Accept_Language="es-AR,es;q=0.9,en;q=0.8")
            self.assertEqual(status, 200)
            self.assertIn("Esperando la imagen…", body.decode())
            self.assertIn("ws://" + program.address[len("http://"):-8], headers["content-security-policy"])
            self.assertIn("Waiting for the picture…", (await request(program.address, Accept_Language="de"))[2].decode())
            self.assertEqual((await request(program.address.rstrip("/")))[1]["location"], program.address[-8:])
            for name in re.findall(r'(?:src|href)="([\w.-]+)"', body.decode()):
                self.assertEqual((await request(program.address + name))[0], 200, name)
            for name in ("page.html", "../share.py", "nothing.mjs"):
                self.assertEqual((await request(program.address + name))[0], 404, name)

    async def test_the_panel_answers_this_computer_only(self):
        async with Program("--file", str(RECORDING)) as program:
            self.assertEqual((await request(program.panel))[0], 200)
            self.assertIn(b"<svg", (await request(program.panel + "code.svg"))[2])
            self.assertEqual((await request(program.panel + "state", Host="example.com"))[0], 403)
            self.assertEqual((await request(program.panel + "stop", "POST", Origin="http://example.com"))[0], 403)
            self.assertEqual((await request(program.panel + "stop", "POST"))[0], 403)
            self.assertRegex((await program.state())["name"], r"^esp-fpv \d\d$")
            self.assertFalse((await program.state())["canSearch"])


if __name__ == "__main__":
    unittest.main()
