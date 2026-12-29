"""Splits the bytes of the board into packets of the picture and lines of text."""
import binascii
import struct

FOUR_BITS, PAL, COLOR = 1, 2, 4
MAGIC = b"\xc5\x56"
CHECKSUM_BYTES = 2
COLOR_BYTES = 40
COLOR_SIZES = {FOUR_BITS | COLOR: (160, 120), FOUR_BITS | PAL | COLOR: (160, 144)}
WIDEST, HIGHEST = 1024, 625
LONGEST_LINE = 1536
HEADER = struct.Struct("<2xBxHHH")   # flags, row, width, height


def height_of(packet):
    return packet[8] | packet[9] << 8


def _packet_size(data, at):
    """0 if this is no packet, or None while its header is incomplete."""
    if len(data) - at < HEADER.size:
        return None
    flags, row, width, height = HEADER.unpack_from(data, at)
    if not 0 < width <= WIDEST or not row < height <= HIGHEST:
        return 0
    if flags & COLOR:
        content = COLOR_BYTES if COLOR_SIZES.get(flags) == (width, height) else 0
    elif flags & FOUR_BITS:
        content = 0 if width % 2 else width // 2
    else:
        content = width
    return HEADER.size + content + CHECKSUM_BYTES if content and flags < 8 else 0


def _is_whole(packet):
    return binascii.crc_hqx(packet[2:-CHECKSUM_BYTES], 0xFFFF) == int.from_bytes(packet[-CHECKSUM_BYTES:], "little")


class RowReader:
    """Calls `on_packet` with each packet that has a good checksum, and `on_line` with each line of text."""

    def __init__(self, on_packet, on_line):
        self._on_packet = on_packet
        self._on_line = on_line
        self.restart()

    def restart(self):
        self._rest = b""
        self._text = b""
        self._spoiled = False   # the present line has bytes of a damaged packet

    def feed(self, data):
        data = self._rest + data
        at = 0
        while (start := data.find(MAGIC, at)) >= 0:
            if start > at:
                self._read_text(data[at:start])
            size = _packet_size(data, start)
            if size is None or start + size > len(data):
                self._rest = data[start:]
                return
            packet = data[start:start + size]
            if size and _is_whole(packet):
                self._spoiled = False
                self._on_packet(packet)
                at = start + size
            else:
                # A whole packet may begin inside a damaged one, so only one byte is passed over.
                self._spoiled = True
                self._text = b""
                at = start + 1
        end = len(data) - data.endswith(MAGIC[:1])
        self._read_text(data[at:end])
        self._rest = data[end:]

    def _read_text(self, data):
        *lines, rest = (self._text + data).split(b"\n")
        for line in lines:
            if not self._spoiled:
                self._tell(line.strip(b"\r"))
            self._spoiled = False
        self._text = b"" if self._spoiled else rest[:LONGEST_LINE]

    def _tell(self, line):
        text = line.decode("ascii", "replace")
        if text and text.isprintable() and line.isascii():
            self._on_line(text)
