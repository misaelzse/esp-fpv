"""The board on its USB port as a source of bytes. A thread reads it and looks for it again after the cable was out."""
import errno
import os
import sys
import threading
from collections import deque

from .usb_boards import Board, connected_boards

PLUGGED, UNPLUGGED = "plugged", "unplugged"
LOOK_S = 1.0
READ_S = 0.1
MOST_WAITING = 4096      # pieces; only a computer that slept has more


def open_port(name):
    if sys.platform == "win32":
        from .windows_port import WindowsPort
        return WindowsPort(name)
    from .posix_port import PosixPort
    return PosixPort(name)


class BoardSource:
    is_recording = False

    def __init__(self, port=None, boards=connected_boards, open_port=open_port):
        self.problem = None               # why the board cannot be opened: "several_boards", "not_allowed" or "busy"
        self._wanted = port
        self._serial = None
        self._boards = boards
        self._open_port = open_port
        self._arrived = deque(maxlen=MOST_WAITING)
        self._keys = deque()
        self._closing = threading.Event()
        self._thread = threading.Thread(target=self._run, name="board", daemon=True)

    def start(self):
        self._thread.start()

    def take(self, now):
        """What has happened since the last call: PLUGGED, UNPLUGGED or bytes, in order."""
        events, piece = [], []
        for _ in range(len(self._arrived)):
            event = self._arrived.popleft()
            if isinstance(event, bytes):
                piece.append(event)
                continue
            if piece:
                events.append(b"".join(piece))
                piece = []
            events.append(event)
        if piece:
            events.append(b"".join(piece))
        return events

    def send(self, keys):
        self._keys.append(keys.encode("ascii"))

    def close(self):
        self._closing.set()
        self._thread.join(2)

    def _find(self):
        boards = self._boards()
        if self._serial:
            boards = [board for board in boards if board.serial == self._serial]
        elif self._wanted:
            boards = [board for board in boards if board.port == self._wanted]
            if not boards and sys.platform != "win32" and os.path.exists(self._wanted):
                boards = [Board(self._wanted, "")]
        self.problem = "several_boards" if len(boards) > 1 else None
        return boards[0] if len(boards) == 1 else None

    def _run(self):
        while not self._closing.is_set():
            board = self._find()
            if board:
                self._use(board)
            self._closing.wait(LOOK_S)

    def _use(self, board):
        try:
            port = self._open_port(board.port)
        except OSError as error:
            not_allowed = isinstance(error, PermissionError) and sys.platform != "win32"
            self.problem = "not_allowed" if not_allowed else None if error.errno == errno.ENOENT else "busy"
            return
        self._serial = board.serial
        self._keys.clear()
        self._arrived.append(PLUGGED)
        try:
            while not self._closing.is_set():
                while self._keys:
                    port.write(self._keys.popleft())
                if data := port.read(READ_S):
                    self._arrived.append(data)
        except OSError:
            pass                          # the cable is out
        finally:
            port.close()
            self._arrived.append(UNPLUGGED)
