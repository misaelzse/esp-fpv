"""The part of HTTP that the two small servers need. Each answer ends its connection."""
import asyncio
from typing import NamedTuple

MOST_BYTES = 8192
WAIT_S = 10.0
FAREWELL_S = 2.0
BASIC_HEADERS = {"Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer",
                 "Connection": "close"}


class Request(NamedTuple):
    method: str
    path: str
    headers: dict      # names in small letters

    @property
    def language(self):
        return self.headers.get("accept-language", "")


async def read_request(reader):
    """The request, or None if the other side sent something else, too much, or nothing in time."""
    try:
        head = await asyncio.wait_for(reader.readuntil(b"\r\n\r\n"), WAIT_S)
    except (asyncio.TimeoutError, asyncio.IncompleteReadError, asyncio.LimitOverrunError, OSError):
        return None
    first, *lines = head.decode("latin-1").split("\r\n")
    parts = first.split(" ")
    if len(parts) != 3 or not parts[2].startswith("HTTP/1."):
        return None
    fields = (line.partition(":") for line in lines if line)
    return Request(parts[0], parts[1].partition("?")[0], {name.strip().lower(): value.strip() for name, _, value in fields})


def answer(status, body=b"", kind="text/plain", **headers):
    """`headers` have underscores in place of dashes."""
    fields = {"Content-Type": kind + "; charset=utf-8", "Content-Length": len(body), **BASIC_HEADERS,
              **{name.replace("_", "-"): value for name, value in headers.items()}}
    lines = "".join(f"{name}: {value}\r\n" for name, value in fields.items())
    return f"HTTP/1.1 {status}\r\n{lines}\r\n".encode("latin-1") + body


async def finish(writer):
    """Closes the connection after the last bytes, or without them if the other side does not take them."""
    try:
        writer.close()
        await asyncio.wait_for(writer.wait_closed(), FAREWELL_S)
    except asyncio.TimeoutError:
        writer.transport.abort()
    except OSError:
        pass            # the other side has left
