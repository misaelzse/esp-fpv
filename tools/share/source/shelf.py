"""The newest packet of every row, with its color. A row that is replaced before it was sent is never sent."""
from .rows import COLOR, LOWER_HALF, height_of

MOST_BYTES = 8192


class RowShelf:
    def __init__(self):
        self.version = 0
        self.clear()

    def clear(self):
        self.rows = []            # (version, bytes) or None for each row
        self.version += 1
        self.emptied = self.version
        self._kind = None
        self._awaits_color = None

    def put(self, packet):
        row = packet[4] | packet[5] << 8
        place = packet[3:10]      # picture number, row and size
        if packet[2] & COLOR:
            if place == self._awaits_color:
                self.version += 1
                self.rows[row] = (self.version, self.rows[row][1] + packet)
            self._awaits_color = None
            return
        kind = packet[2] & ~LOWER_HALF, packet[6:10]     # the halves take turns within one picture
        if kind != self._kind:
            self.clear()
            self._kind = kind
            self.rows = [None] * height_of(packet)
        self.version += 1
        self.rows[row] = (self.version, packet)
        self._awaits_color = place


class ShelfReader:
    """What one reader has already, and where its next message begins."""

    def __init__(self, shelf):
        self._shelf = shelf
        self._emptied = None
        self._version = None
        self._has = []
        self._next = 0

    def take(self):
        """The next message, or b"" if this reader has every row."""
        shelf = self._shelf
        if self._version == shelf.version:
            return b""
        rows, count = shelf.rows, len(shelf.rows)
        if self._emptied != shelf.emptied:
            self._emptied = shelf.emptied
            self._has = [0] * count
            self._next = 0
        chosen, size = [], 0
        for step in range(count):
            row = (self._next + step) % count
            entry = rows[row]
            if entry is None or entry[0] == self._has[row]:
                continue
            if size + len(entry[1]) > MOST_BYTES:
                self._next = row
                return b"".join(chosen)
            chosen.append(entry[1])
            size += len(entry[1])
            self._has[row] = entry[0]
            last = row
        if chosen:
            self._next = (last + 1) % count
        self._version = shelf.version
        return b"".join(chosen)
