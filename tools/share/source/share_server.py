"""Serves the page and the stream to the phones of the local network. Every address begins with a key."""
import asyncio
import hmac
import secrets
import socket
import time

from .http_message import answer, finish, read_request
from .watcher import ENDED, FAREWELL_S, Watcher
from .web_socket import accept_key

USUAL_PORT = 8080
LETTERS = "abcdefghjkmnpqrstuvwxyz23456789"      # none that look alike
KEY_LENGTH = 6
WRONG_KEY_S = 0.5             # makes guessing the key slow
MOST_READERS = 4
MOST_SERVED = 12
MOST_CONNECTED = 48
STREAM = "stream"


def new_key():
    return "".join(secrets.choice(LETTERS) for _ in range(KEY_LENGTH))


class ShareServer:
    def __init__(self, shelf, pages, refusal, key, host):
        """`refusal` is the page for a code of an earlier sharing."""
        self._shelf = shelf
        self._pages = pages
        self._refusal = refusal
        self._key = key
        self._host = host
        self._watchers = []
        self._connected = 0
        self._room = asyncio.Semaphore(MOST_SERVED)
        self._server = None
        self.port = None

    async def open(self):
        for port in (USUAL_PORT, 0):
            try:
                self._server = await asyncio.start_server(self._serve, self._host, port, family=socket.AF_INET)
                break
            except OSError:
                if not port:
                    raise
        self.port = self._server.sockets[0].getsockname()[1]

    @property
    def address(self):
        return f"http://{self._host}:{self.port}/{self._key}/"

    @property
    def watching(self):
        return len(self._watchers)

    def step(self, status):
        self._watchers = [watcher for watcher in self._watchers if not watcher.closed]
        for watcher in self._watchers:
            watcher.step(status)

    def close(self):
        """Says goodbye to everyone. `farewell` waits until they have left."""
        self._server.close()
        for watcher in self._watchers:
            watcher.close(ENDED)
        self._watchers = []

    async def farewell(self):
        end = time.monotonic() + FAREWELL_S
        while self._connected and time.monotonic() < end:
            await asyncio.sleep(0.01)

    async def _serve(self, reader, writer):
        if self._connected >= MOST_CONNECTED:
            writer.transport.abort()
            return
        self._connected += 1
        try:
            async with self._room:
                request = await read_request(reader)
                if request:
                    await self._reply(request, reader, writer)
        finally:
            await finish(writer)
            self._connected -= 1

    async def _reply(self, request, reader, writer):
        _, _, path = request.path.partition("/")
        key, slash, name = path.partition("/")
        if not hmac.compare_digest(key.encode(), self._key.encode()):
            await self._refuse_slowly(request, writer)
        elif request.method != "GET":
            writer.write(answer("405 Method Not Allowed"))
        elif not slash:
            writer.write(answer("308 Permanent Redirect", Location=f"/{key}/"))
        elif name == STREAM:
            await self._stream(request, reader, writer)
        elif page := self._pages.get(name, request.language):
            policy = ("default-src 'none'; script-src 'self'; style-src 'self'; worker-src 'self'; "
                      # Older versions of Safari do not count ws:// as part of 'self'.
                      f"connect-src 'self' ws://{self._host}:{self.port}; base-uri 'none'; frame-ancestors 'none'")
            writer.write(answer("200 OK", page.body, page.kind, Content_Security_Policy=policy))
        else:
            await self._refuse_slowly(request, writer)

    async def _refuse_slowly(self, request, writer):
        await asyncio.sleep(WRONG_KEY_S)
        page = self._refusal.get("", request.language)
        writer.write(answer("404 Not Found", page.body, page.kind, Content_Security_Policy="default-src 'none'"))

    async def _stream(self, request, reader, writer):
        headers = request.headers
        key = headers.get("sec-websocket-key", "")
        if headers.get("upgrade", "").lower() != "websocket" or headers.get("sec-websocket-version") != "13" or not key.isascii():
            writer.write(answer("426 Upgrade Required", Upgrade="websocket", Sec_WebSocket_Version="13"))
            return
        # Without this any page on the internet could watch through the browser of a person who knows the key.
        if "origin" in headers and headers["origin"] != "http://" + headers.get("host", ""):
            writer.write(answer("403 Forbidden"))
            return
        if sum(not watcher.closed for watcher in self._watchers) >= MOST_READERS:
            writer.write(answer("503 Service Unavailable"))
            return
        writer.get_extra_info("socket").setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
        writer.write(("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n"
                      f"Sec-WebSocket-Accept: {accept_key(key)}\r\n\r\n").encode("ascii"))
        watcher = Watcher(writer, self._shelf)
        self._watchers.append(watcher)
        await watcher.listen(reader)
