"""The part of WebSocket (RFC 6455) that a source needs: whole frames, no extensions, short messages from the reader."""
import base64
import hashlib

TEXT, BINARY, CLOSE, PING, PONG = 1, 2, 8, 9, 10
FINAL, MASKED = 0x80, 0x80
LONGEST_FROM_READER = 125
MASK_BYTES = 4
SALT = b"258EAFA5-E914-47DA-95CA-C5AB0DC85B11"      # a constant of the standard


class WrongFrame(ValueError):
    pass


def accept_key(key):
    return base64.b64encode(hashlib.sha1(key.encode("ascii") + SALT).digest()).decode("ascii")


def frame(kind, body):
    if len(body) <= LONGEST_FROM_READER:
        return bytes((FINAL | kind, len(body))) + body
    return bytes((FINAL | kind, 126)) + len(body).to_bytes(2, "big") + body


class FrameReader:
    def __init__(self):
        self._rest = b""

    def feed(self, data):
        """Yields (kind, body) of each whole frame. Raises WrongFrame for what a reader must not send."""
        self._rest += data
        while len(self._rest) >= 2:
            first, second = self._rest[0], self._rest[1]
            length = second & 0x7F
            if first & 0xF0 != FINAL or not second & MASKED or length > LONGEST_FROM_READER:
                raise WrongFrame
            begin = 2 + MASK_BYTES
            if len(self._rest) < begin + length:
                return
            mask = self._rest[2:begin]
            body = bytes(value ^ mask[at % MASK_BYTES] for at, value in enumerate(self._rest[begin:begin + length]))
            self._rest = self._rest[begin + length:]
            yield first & 0x0F, body
