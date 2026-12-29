#!/usr/bin/env python3
"""Measures the program with a made-up board: the delay inside it, its processor time and its memory.

The board, the program and the viewers are on this computer and take turns with everything else that runs on it. The way
through the cable, the Wi-Fi and the phone is not in these numbers.
"""
import argparse
import asyncio
import os
import subprocess
import sys
import tempfile

from fake_board import FakeBoard
from program import Program
from viewer import Viewer

WARM_UP_S = 2.0


def processor_seconds(pid):
    if sys.platform == "linux":
        with open(f"/proc/{pid}/stat", encoding="ascii") as file:
            fields = file.read().rpartition(")")[2].split()
        return (int(fields[11]) + int(fields[12])) / os.sysconf("SC_CLK_TCK")
    minutes, _, seconds = ask_ps(pid, "cputime").rpartition(":")
    return int(minutes.replace(":", "")) * 60 + float(seconds.replace(",", "."))


def ask_ps(pid, field):
    return subprocess.run(["ps", "-o", f"{field}=", "-p", str(pid)], capture_output=True, text=True, check=True).stdout.strip()


async def measure(viewers, pictures, seconds):
    delays = []
    with tempfile.TemporaryDirectory() as folder:
        board = FakeBoard(folder, pictures_per_second=pictures)
        board.plug()
        async with Program("--port", board.port) as program:
            def note(number, row, now):
                delays.append(board.age(number, row, now))

            phones = [Viewer(program.address, on_row=note) for _ in range(viewers)]
            for phone in phones:
                await phone.open()
            watching = [asyncio.create_task(phone.watch()) for phone in phones]
            await asyncio.sleep(WARM_UP_S)
            delays.clear()
            rows, lost, used, received = board.row_count, board.lost, processor_seconds(program.pid), sum(phone.bytes for phone in phones)
            await asyncio.sleep(seconds)
            used, rows, lost = processor_seconds(program.pid) - used, board.row_count - rows, board.lost - lost
            received = sum(phone.bytes for phone in phones) - received
            found, memory = sorted(delays), int(ask_ps(program.pid, "rss")) / 1024
            await program.end()
            await asyncio.gather(*watching)
        board.unplug()
    middle, most, longest = (1000 * found[int((len(found) - 1) * part)] for part in (0.5, 0.95, 1)) if found else (0, 0, 0)
    arrived = 100 * len(found) / (rows * viewers) if viewers else 0
    print(f"{viewers:7} {rows / seconds / 120:10.1f} {lost:5} {received / seconds / 1000:7.0f} {arrived:8.1f} "
          f"{middle:7.1f} {most:7.1f} {longest:8.1f} {100 * used / seconds:9.1f} {memory:7.0f}", flush=True)


async def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--pictures", type=float, default=35, help="pictures a second of the board")
    parser.add_argument("--seconds", type=float, default=10)
    parser.add_argument("--viewers", type=int, nargs="+", default=[0, 1, 2, 4])
    wanted = parser.parse_args()
    print(f"Load of this computer: {os.getloadavg()[0]:.0f} for {os.cpu_count()} processors")
    print("viewers pictures/s  lost    kB/s rows in % | delay: middle, 95 %, longest ms | processor % of one core | MB")
    for viewers in wanted.viewers:
        await measure(viewers, wanted.pictures, wanted.seconds)


if __name__ == "__main__":
    asyncio.run(main())
