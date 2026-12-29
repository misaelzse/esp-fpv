"""A phone that watches, for tests and measurements."""
import asyncio
import json
import os
import socket
import time

BINARY, TEXT, CLOSE = 2, 1, 8
COLOR = 4
SAMPLE_KEY = "dGhlIHNhbXBsZSBub25jZQ=="


def split(address):
    """Host, port and path of an http address."""
    host, _, path = address[len("http://"):].partition("/")
    name, _, port = host.partition(":")
    return name, int(port), "/" + path


async def request(address, method="GET", **headers):
    """The status number, the headers in small letters and the body."""
    host, port, path = split(address)
    reader, writer = await asyncio.open_connection(host, port)
    fields = {"Host": f"{host}:{port}", **{name.replace("_", "-"): value for name, value in headers.items()}}
    lines = "".join(f"{name}: {value}\r\n" for name, value in fields.items())
    writer.write(f"{method} {path} HTTP/1.1\r\n{lines}\r\n".encode())
    head, _, body = (await reader.read()).partition(b"\r\n\r\n")
    writer.close()
    await writer.wait_closed()
    first, *rest = head.decode("latin-1").split("\r\n")
    return int(first.split(" ")[1]), {name.lower(): value for name, _, value in (line.partition(": ") for line in rest)}, body


def packets(message):
    """The parts of a message: (flags, picture number, row, bytes)."""
    at = 0
    while at < len(message):
        flags, width = message[at + 2], message[at + 6] | message[at + 7] << 8
        size = 12 + (40 if flags & COLOR else width // 2 if flags & 1 else width)
        yield flags, message[at + 3], message[at + 4] | message[at + 5] << 8, message[at:at + size]
        at += size


class Viewer:
    """`most_bytes_a_second` makes a slow link: the bytes wait in the network and not here."""

    def __init__(self, address, most_bytes_a_second=None, reports=True, on_row=None):
        self.address = address + "stream"
        self.messages = []          # status messages
        self.rows = {}              # row -> its newest bytes, with color
        self.row_count = self.color_count = self.bytes = 0
        self.longest_message = 0
        self.close_code = None
        self._most = most_bytes_a_second
        self._reports = reports
        self._on_row = on_row

    async def open(self, **headers):
        """Returns the status number of the answer."""
        host, port, path = split(self.address)
        with_limit = {"limit": 4096} if self._most else {}
        plain = socket.socket()
        if self._most:
            plain.setsockopt(socket.SOL_SOCKET, socket.SO_RCVBUF, 4096)
        plain.setblocking(False)
        await asyncio.get_running_loop().sock_connect(plain, (host, port))
        self._reader, self._writer = await asyncio.open_connection(sock=plain, **with_limit)
        fields = {"Host": f"{host}:{port}", "Upgrade": "websocket", "Connection": "Upgrade", "Sec-WebSocket-Version": "13",
                  "Sec-WebSocket-Key": SAMPLE_KEY, **headers}
        lines = "".join(f"{name}: {value}\r\n" for name, value in fields.items())
        self._writer.write(f"GET {path} HTTP/1.1\r\n{lines}\r\n".encode())
        self.answer = (await self._reader.readuntil(b"\r\n\r\n")).decode()
        status = int(self.answer.split(" ")[1])
        if status != 101:
            await self.leave()
        return status

    async def watch(self, seconds=None):
        """Reads until the source ends the connection, or for some seconds, and leaves."""
        try:
            await asyncio.wait_for(self._watch(), seconds)
        except asyncio.TimeoutError:
            pass
        except (asyncio.IncompleteReadError, ConnectionError):
            self.close_code = "cut"
        await self.leave()

    async def _watch(self):
        while True:
            first, length = await self._read(2)
            if length == 126:
                length = int.from_bytes(await self._read(2), "big")
            body = await self._read(length)
            kind = first & 15
            if kind == CLOSE:
                self.close_code = int.from_bytes(body[:2], "big")
                return
            if kind == TEXT:
                self.messages.append(json.loads(body))
            elif kind == BINARY:
                self._take(body)
            if self._reports:
                self.report()

    async def _read(self, count):
        if self._most and count > 2:
            await asyncio.sleep(count / self._most)
        return await self._reader.readexactly(count)

    def _take(self, message):
        now = time.monotonic()
        self.bytes += len(message)
        self.longest_message = max(self.longest_message, len(message))
        for flags, number, row, data in packets(message):
            if flags & COLOR:
                self.color_count += 1
                self.rows[row] += data
                continue
            self.row_count += 1
            self.rows[row] = data
            if self._on_row:
                self._on_row(number, row, now)

    def report(self):
        self.send(TEXT, json.dumps({"type": "seen", "bytes": self.bytes}).encode())

    def send(self, kind, body):
        mask = os.urandom(4)
        self._writer.write(bytes((0x80 | kind, 0x80 | len(body))) + mask + bytes(value ^ mask[at % 4] for at, value in enumerate(body)))

    async def leave(self):
        self._writer.close()
        try:
            await self._writer.wait_closed()
        except ConnectionError:
            pass
