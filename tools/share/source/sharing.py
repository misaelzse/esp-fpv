"""Takes the bytes of the source to the shelf, and follows how it is."""
from .board_source import PLUGGED, UNPLUGGED
from .receiver import PICTURE, Receiver
from .rows import COLOR, RowReader, height_of
from .shelf import RowShelf

UNPLUGGED_ENDS_S = 60.0      # a loose cable may come back, a board that was taken away ends the sharing


class Sharing:
    def __init__(self, source):
        self.shelf = RowShelf()
        self.source = source
        self._receiver = Receiver(source.send)
        self._rows = RowReader(self._packet, self._line)
        self._now = 0.0
        self._height = 0
        self._unplugged_at = None

    def step(self, now):
        self._now = now
        for event in self.source.take(now):
            if event == PLUGGED:
                self._rows.restart()
                self._receiver.plugged(now)
                self._unplugged_at = None
            elif event == UNPLUGGED:
                self._receiver.unplugged()
                self._unplugged_at = now
            else:
                self._rows.feed(event)
        self._receiver.step(now)
        if self.shelf.rows and self._receiver.state(now) != PICTURE:
            self.shelf.clear()      # whoever comes later must not get an old picture

    def _packet(self, packet):
        self.shelf.put(packet)
        if not packet[2] & COLOR:
            self._height = height_of(packet)
            self._receiver.row(self._now)

    def _line(self, text):
        self._receiver.line(text, self._now)

    def status(self):
        """The message that every reader gets."""
        now, receiver = self._now, self._receiver
        return {"type": "status", "version": 1, "state": receiver.state(now), "channel": receiver.channel,
                "mhz": receiver.mhz, "signal": receiver.signal(now),
                "pictures": round(receiver.pictures(now, self._height), 1)}

    @property
    def problem(self):
        return self.source.problem or self._receiver.problem(self._now)

    @property
    def board_is_gone(self):
        return self._unplugged_at is not None and self._now - self._unplugged_at > UNPLUGGED_ENDS_S

    def search(self):
        self._receiver.search(self._now)

    def turn_off(self):
        self._receiver.turn_off()

    @property
    def video_is_on(self):
        return self._receiver.connected and self._receiver.video
