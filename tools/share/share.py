#!/usr/bin/env python3
"""Shows the video of the C5 on the phones of the local network. The three steps are in README.md."""
import argparse
import asyncio
import secrets
import signal
import sys
import time
import webbrowser

from source import local_address, texts
from source.board_source import BoardSource
from source.helpers import Helpers, announcement, stay_awake
from source.pages import Pages
from source.panel_server import PanelServer
from source.recording import Recording
from source.share_server import ShareServer, new_key
from source.sharing import Sharing
from source.usb_boards import connected_boards

STEP_S = 0.008              # how long a row waits at most before it goes out
STEP_ALONE_S = 0.04         # while nobody watches
TURN_OFF_S = 1.5
END_SIGNALS = ("SIGINT", "SIGTERM", "SIGHUP", "SIGBREAK")


def arguments(words):
    parser = argparse.ArgumentParser(description=words["description"])
    parser.add_argument("--file", help=words["help_file"])
    parser.add_argument("--port", help=words["help_port"])
    parser.add_argument("--address", help=words["help_address"])
    parser.add_argument("--no-browser", action="store_true", help=words["help_no_browser"])
    return parser.parse_args()


def choose_source(wanted, words):
    """The board or the recording, or None after saying why there is none."""
    if wanted.file:
        try:
            return Recording(wanted.file)
        except (OSError, ValueError):
            print(words["wrong_file"].format(file=wanted.file))
            return None
    boards = connected_boards()
    if len(boards) > 1 and not wanted.port:
        print(words["several_boards"])
        for board in boards:
            print(f"  --port {board.port}   {board.serial}")
        return None
    return BoardSource(wanted.port)


async def share(source, host, words, open_browser):
    ended = asyncio.Event()
    loop = asyncio.get_running_loop()
    for name in END_SIGNALS:
        if number := getattr(signal, name, None):
            signal.signal(number, lambda *_: loop.call_soon_threadsafe(ended.set))

    sharing = Sharing(source)
    server = ShareServer(sharing.shelf, Pages("page"), Pages("refusal"), new_key(), host)
    await server.open()
    name = f"esp-fpv {secrets.randbelow(90) + 10}"
    panel = PanelServer(sharing, server, name, ended.set)
    await panel.open()
    source.start()
    try:
        with Helpers(announcement(name, host, server.port), stay_awake()):
            print(words["started"].format(panel=panel.address), flush=True)
            if open_browser:
                webbrowser.open(panel.address)
            await run(sharing, server, ended)
    finally:
        server.close()
        panel.close()
        await turn_off(sharing)
        source.close()
        await server.farewell()
    print(words["unplugged"] if sharing.board_is_gone else words["ended"], flush=True)


async def run(sharing, server, ended):
    due = time.monotonic()
    while not ended.is_set() and not sharing.board_is_gone:
        now = time.monotonic()
        sharing.step(now)
        server.step(sharing.status())
        due = max(due + (STEP_S if server.watching else STEP_ALONE_S), now)
        await asyncio.sleep(due - time.monotonic())


async def turn_off(sharing):
    sharing.turn_off()
    end = time.monotonic() + TURN_OFF_S
    while sharing.video_is_on and time.monotonic() < end:
        await asyncio.sleep(STEP_S)
        sharing.step(time.monotonic())


def main():
    words = texts.load(texts.of_computer())["terminal"]
    wanted = arguments(words)
    host = wanted.address or local_address.find()
    if not host or not local_address.is_local(host):
        print(words["no_network"])
        return 1
    if not local_address.is_own(host):
        print(words["wrong_address"].format(address=host))
        return 1
    source = choose_source(wanted, words)
    if not source:
        return 1
    asyncio.run(share(source, host, words, not wanted.no_browser))
    return 0


if __name__ == "__main__":
    sys.exit(main())
