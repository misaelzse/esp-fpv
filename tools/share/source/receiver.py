"""Follows the firmware of the C5 by its text and its rows, and decides which keys to send.

Every ESP32-C3, C5, C6 and S3 has the same USB numbers, and other firmware would obey the keys in its own way.
So nothing is sent before the board has shown that it is a video receiver.
"""
import re
from collections import deque

PICTURE, NO_PICTURE, SEARCHING, NO_BOARD = "picture", "no_picture", "searching", "no_board"
ASK, VIDEO, SCAN = "T", "V", "s"

QUIET_S = 1.0            # without a row for so long there is no picture
ASK_AGAIN_S = 5.0
UNANSWERED_ASKS = 3
UNKNOWN_S = 12.0         # the firmware speaks at least every 5 s
SCAN_LIMIT_S = 30.0
SIGNAL_S = 3.0
RATE_WINDOW_S, RATE_STEP_S = 2.0, 0.25

KNOWN = re.compile(r"C5VRX5 |HB t_s=\d+ stage=|USBVIDEO |STATUS channel=")
CHANNEL = re.compile(r"(?:STATUS|CONTROL) channel=([RABEFL][1-8]) freq=(\d{4})\b"
                     r"|(?:\[CHANNEL\]|\[VIDEO\] locked) ([RABEFL][1-8]) (\d{4}) MHz")
SIGNAL = re.compile(r"STATUS .*\bsignal=(\d{1,3})\b")


class Receiver:
    def __init__(self, send):
        self._send = send
        self.channel = self.mhz = None
        self.unplugged()

    def plugged(self, now):
        self.unplugged()
        self.connected = True
        self._since = now

    def unplugged(self):
        self.connected = self._known = False
        self.video = False              # whether the board sends rows, as far as we know
        self._ending = self._has_usb_video = self._refused = False
        self._since = self._row_at = self._asked_at = self._signal_at = float("-inf")
        self._asks = 0
        self._scan_ends = None
        self._signal = None
        self._rows = 0
        self._counts = deque()          # (time, rows until then)

    def row(self, now):
        self._row_at = now
        self._rows += 1
        self._known = True
        self.video = self.video or not self._ending

    def line(self, text, now):
        if KNOWN.match(text):
            self._known = True
        if found := CHANNEL.match(text):
            if self._scan_ends is None:   # the lines of a scan name channels that it only passes
                self.channel, self.mhz = found[1] or found[3], int(found[2] or found[4])
        if found := SIGNAL.match(text):
            self._signal, self._signal_at = min(100, int(found[1])), now
        if text.startswith("SCAN result="):
            self._end_scan()
        if text.startswith("USBVIDEO "):
            self._hear_video(text)

    def _hear_video(self, text):
        self._has_usb_video = True
        self._refused = text.startswith("USBVIDEO refused")
        if text.startswith("USBVIDEO on"):
            self.video = self.video or not self._ending
        elif self._refused or text.startswith("USBVIDEO off"):
            self.video = False
            # Only the answer to ASK names the depth. The key is a toggle, so it is not sent for any other line.
            if text.startswith("USBVIDEO off depth=") and not self._ending:
                self._send(VIDEO)
                self.video = True

    def step(self, now):
        if not self.connected or self._ending:
            return
        if not self._counts or now - self._counts[-1][0] >= RATE_STEP_S:
            self._counts.append((now, self._rows))
            while now - self._counts[0][0] > RATE_WINDOW_S:
                self._counts.popleft()
        if self._scan_ends is not None:
            if now < self._scan_ends:
                return
            self._end_scan()
        if self._known and now - self._row_at > QUIET_S and now - self._asked_at > ASK_AGAIN_S:
            self._asked_at = now
            self._asks += 1
            self._send(ASK)

    def search(self, now):
        """Looks for a drone on every channel. The board stays on the best one."""
        if self.connected and self._known and self._scan_ends is None:
            self._scan_ends = now + SCAN_LIMIT_S
            self._send(SCAN)

    def _end_scan(self):
        self._scan_ends = None
        self._row_at = self._asked_at = float("-inf")   # rows from before the scan do not count

    def turn_off(self):
        """Switches the video off if it is on. `video` tells when the board has done it."""
        self._ending = True
        if self.connected and self.video:
            self._send(VIDEO)

    def state(self, now):
        if not self.connected:
            return NO_BOARD
        if self._scan_ends is not None:
            return SEARCHING
        if now - self._row_at <= QUIET_S:
            return PICTURE
        return NO_PICTURE if self._known else NO_BOARD

    def problem(self, now):
        """Why the board that is plugged in does not help, or None."""
        if not self.connected:
            return None
        if not self._known:
            return "unknown_board" if now - self._since > UNKNOWN_S else None
        if self._refused:
            return "video_refused"
        if not self._has_usb_video and self._asks > UNANSWERED_ASKS and now - self._row_at > QUIET_S:
            return "no_usb_video"
        return None

    def signal(self, now):
        return self._signal if now - self._signal_at <= SIGNAL_S else None

    def pictures(self, now, height):
        """Pictures a second: rows divided by the height."""
        if not height or len(self._counts) < 2:
            return 0.0
        begun, before = self._counts[0]
        return (self._rows - before) / (now - begun) / height if now > begun else 0.0
