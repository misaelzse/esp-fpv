"""A recorded .stream file as a source of bytes, about as fast as the board sends it, again and again."""
from .board_source import PLUGGED
from .rows import COLOR, RowReader, height_of

PICTURES_PER_SECOND = 34.7      # as measured with a drone at 160x120
MOST_BYTES_PER_SECOND = 706_000 # as measured on the USB port of the board, which limits the larger sizes
LONGEST_PAUSE_S = 0.25          # a computer that slept does not catch up


class Recording:
    is_recording = True
    problem = None

    def __init__(self, path, pictures_per_second=PICTURES_PER_SECOND):
        with open(path, "rb") as file:
            self._data = file.read()
        pictures = self._count_pictures()
        if not pictures:
            raise ValueError("no picture in the file")
        self._bytes_per_second = min(len(self._data) / pictures * pictures_per_second, MOST_BYTES_PER_SECOND)
        self._at = 0
        self._last = None

    def _count_pictures(self):
        pictures = 0.0

        def count(packet):
            nonlocal pictures
            if not packet[2] & COLOR:
                pictures += 1 / height_of(packet)

        RowReader(count, lambda line: None).feed(self._data)
        return pictures

    def start(self):
        pass

    def take(self, now):
        if self._last is None:
            self._last = now
            return [PLUGGED]
        due = int(min(now - self._last, LONGEST_PAUSE_S) * self._bytes_per_second)
        if not due:
            return []
        self._last = now
        piece = b""
        while len(piece) < due:
            part = self._data[self._at:self._at + due - len(piece)]
            self._at = (self._at + len(part)) % len(self._data)
            piece += part
        return [piece]

    def send(self, keys):
        pass

    def close(self):
        pass
