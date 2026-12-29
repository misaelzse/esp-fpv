"""Stands in for the C5 behind a pseudo terminal: the same packets, texts and keys as its firmware."""
import binascii
import os
import pty
import select
import threading
import time
import tty
from collections import deque
from pathlib import Path

RECORDING = Path(__file__).resolve().parents[3] / "ios" / "Fixtures" / "board-fast.stream"
GREY_BYTES = 92
ROWS = 120
COLOR = 4
COLOR_EVERY = 4          # rows, as the board sends it with a drone
STATUS_S = 0.5
SCAN_S = 0.4
MOST_WAITING = 16384     # a pseudo terminal holds far less than the driver of a USB port, so the rest waits here
FIRMWARE = "5.0.0-usbvideo14"


def packet(flags, number, row, content, width=160, height=ROWS):
    body = bytes((flags, number)) + b"".join(value.to_bytes(2, "little") for value in (row, width, height)) + content
    return b"\xc5\x56" + body + binascii.crc_hqx(body, 0xFFFF).to_bytes(2, "little")


def row_contents():
    """The brightness of each row of the test picture that the board draws by itself."""
    data = RECORDING.read_bytes()
    packets = (data[at:at + GREY_BYTES] for at in range(0, len(data), GREY_BYTES))
    newest = {found[4] | found[5] << 8: found[10:-2] for found in packets}
    return [newest[row] for row in range(ROWS)]


class FakeBoard:
    def __init__(self, folder, pictures_per_second=35):
        self.port = str(Path(folder) / "board")
        self.keys = ""
        self.channel = "R3 5732"
        self._sent = {}              # (picture number, row) -> when the port took its last byte
        self._writing = threading.Lock()
        self.row_count = 0
        self.lost = 0                # rows that found the port full
        self.video = False
        self._rows_per_second = pictures_per_second * ROWS
        self._contents = row_contents()
        self._plugged = threading.Event()
        self._thread = None

    def plug(self):
        self.master, self.slave = pty.openpty()
        tty.setraw(self.slave)
        os.set_blocking(self.master, False)
        os.symlink(os.ttyname(self.slave), self.port)
        self._plugged.set()
        self._thread = threading.Thread(target=self._run, daemon=True)
        self._thread.start()

    def unplug(self):
        self._plugged.clear()
        self._thread.join()
        os.unlink(self.port)
        os.close(self.slave)
        os.close(self.master)
        self.video = False

    def age(self, number, row, now):
        """Seconds since the port took this row."""
        with self._writing:
            return now - self._sent[number, row]

    def _flush(self):
        with self._writing:
            try:
                count = os.write(self.master, self._waiting)
            except BlockingIOError:
                return
            del self._waiting[:count]
            self._written += count
            now = time.monotonic()
            while self._ends and self._ends[0][0] <= self._written:
                self._sent[self._ends.popleft()[1]] = now

    def _say(self, text):
        self._waiting += text.encode() + b"\r\n"
        self._flush()

    def _say_status(self):
        channel, mhz = self.channel.split()
        self._say(f"STATUS channel={channel} freq={mhz} afc_locked=1 video=1 standard=AUTO detected=NTSC signal=62 menu=0 fw={FIRMWARE}")

    def _press(self, key):
        self.keys += key
        if key == "T":
            self._say(f"C5VRX5 version={FIRMWARE} heap_min=17080")
            self._say_status()
            self._say("USBVIDEO on std=NTSC depth=4bit frames=1 packets=2 kB=3" if self.video else "USBVIDEO off depth=4bit size=auto test=0")
        elif key == "V":
            self.video = not self.video
            self._say("USBVIDEO on 160x144/120 4bit mode=fast auto=1 test=0" if self.video else "USBVIDEO off frames=1 packets=2 kB=3")
        elif key == "s":
            self._scan_ends = time.monotonic() + SCAN_S

    def _run(self):
        self._scan_ends = None
        self._waiting = bytearray()
        self._written = 0
        self._ends = deque()         # (bytes written until then, the row that ends there)
        status_at = row_at = time.monotonic()
        row = 0
        self._say("HB t_s=5 stage=ready gain=38 menu=0 startup=0 busy=0")
        while self._plugged.is_set():
            if select.select([self.master], [], [], 0.002)[0]:
                for key in os.read(self.master, 100).decode():
                    self._press(key)
            if self._waiting:
                self._flush()
            now = time.monotonic()
            if now - status_at > STATUS_S:
                status_at = now
                self._say_status()
            if self._scan_ends and now > self._scan_ends:
                self._scan_ends = None
                self.channel = "F4 5800"
                self._say("SCAN result=found channel=F4")
            if not self.video or self._scan_ends:
                row_at = now
                continue
            due = int((now - row_at) * self._rows_per_second)
            row_at += due / self._rows_per_second
            for _ in range(due):
                self._send_row(row // ROWS & 255, row % ROWS)
                row += 1

    def _send_row(self, number, row):
        data = packet(1, number, row, self._contents[row])
        if row % COLOR_EVERY == 0:
            data += packet(1 | COLOR, number, row, bytes([0x8F]) * 40)
        if len(self._waiting) > MOST_WAITING:
            self.lost += 1
            return
        self.row_count += 1
        self._ends.append((self._written + len(self._waiting) + GREY_BYTES, (number, row)))
        self._waiting += data
        self._flush()
