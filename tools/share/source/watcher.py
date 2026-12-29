"""One reader of the shared picture: sends rows while the reader keeps up, and the status."""
import asyncio
import contextlib
import json
import time

from .shelf import ShelfReader
from .web_socket import BINARY, CLOSE, PING, PONG, TEXT, FrameReader, WrongFrame, frame

MOST_UNREPORTED = 32768      # bytes on their way or waiting to be drawn. More would only make the picture old
SILENT_S = 5.0
STATUS_S = 1.0
FAREWELL_S = 1.0
LEFT, ENDED, WRONG, SILENT = 1000, 1001, 1002, 1008


class Watcher:
    def __init__(self, writer, shelf, clock=time.monotonic):
        self._writer = writer
        self._clock = clock
        self._rows = ShelfReader(shelf)
        self._sent = self._seen = 0
        self._heard_at = clock()
        self._told_at = float("-inf")
        self._told = None
        self.closed = False

    def step(self, status):
        """Sends what this reader does not have yet. `status` is the present one of the source."""
        now = self._clock()
        if self.closed:
            return
        if self._writer.is_closing():
            self.closed = True
            return
        if now - self._heard_at > SILENT_S:
            self.close(SILENT)
            return
        news = (status["state"], status["channel"])
        if news != self._told or now - self._told_at >= STATUS_S:
            self._told, self._told_at = news, now
            self._writer.write(frame(TEXT, json.dumps(status).encode()))
        while self._sent - self._seen < MOST_UNREPORTED and (message := self._rows.take()):
            self._sent += len(message)
            self._writer.write(frame(BINARY, message))

    async def listen(self, reader):
        """Reads what the reader sends, until both sides have said goodbye. A socket that is closed while reports still
        arrive takes the goodbye with it."""
        frames = FrameReader()
        with contextlib.suppress(OSError):       # the reader has left
            try:
                while data := await reader.read(4096):
                    for kind, body in frames.feed(data):
                        if kind == CLOSE:
                            self.close(LEFT)
                            return
                        self._hear(kind, body)
            except WrongFrame:
                self.close(WRONG)
                while await reader.read(4096):
                    pass
        self.closed = True

    def _hear(self, kind, body):
        if self.closed:
            return
        if kind == PING:
            self._writer.write(frame(PONG, body))
        elif kind == TEXT and (seen := _reported(body)) is not None:
            self._heard_at = self._clock()
            self._seen = max(self._seen, min(seen, self._sent))

    def close(self, code):
        if self.closed:
            return
        self.closed = True
        self._writer.write(frame(CLOSE, code.to_bytes(2, "big")))
        # A phone that went out of reach never answers.
        asyncio.get_running_loop().call_later(FAREWELL_S, self._writer.transport.abort)


def _reported(body):
    """The number of bytes in a report, or None for another message."""
    try:
        message = json.loads(body)
    except ValueError:
        return None
    if not isinstance(message, dict) or message.get("type") != "seen" or type(message.get("bytes")) is not int:
        return None
    return message["bytes"]
