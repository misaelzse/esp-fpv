"""The page with the QR code. It answers this computer only, because it shows the key."""
import asyncio
import json
import socket

from . import texts
from .http_message import answer, finish, read_request
from .pages import Pages
from .qr_code import svg

HOST = "127.0.0.1"
POLICY = ("default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; "
          "base-uri 'none'; frame-ancestors 'none'")


class PanelServer:
    def __init__(self, sharing, server, name, stop):
        self._sharing = sharing
        self._server_of_phones = server
        self._name = name
        self._pages = Pages("panel")
        self._words = {language: texts.load(language)["panel_state"] for language in texts.LANGUAGES}
        self._orders = {"/search": sharing.search, "/stop": stop}
        self._server = None
        self._host = ""

    async def open(self):
        self._server = await asyncio.start_server(self._serve, HOST, 0, family=socket.AF_INET)
        self._host = f"{HOST}:{self._server.sockets[0].getsockname()[1]}"

    @property
    def address(self):
        return f"http://{self._host}/"

    def close(self):
        self._server.close()

    async def _serve(self, reader, writer):
        if request := await read_request(reader):
            writer.write(self._reply(request))
        await finish(writer)

    def _reply(self, request):
        # A foreign page can give this address a name of its own. Then the browser names another host.
        if request.headers.get("host") != self._host:
            return answer("403 Forbidden")
        if request.method == "POST":
            order = self._orders.get(request.path)
            if not order or request.headers.get("origin") != "http://" + self._host:
                return answer("403 Forbidden")
            order()
            return answer("204 No Content")
        if request.path == "/state":
            state = self._state(self._words[texts.of_browser(request.language)])
            return answer("200 OK", json.dumps(state).encode(), "application/json")
        if request.path == "/code.svg":
            return answer("200 OK", svg(self._server_of_phones.address).encode(), "image/svg+xml")
        file = self._pages.get(request.path[1:], request.language)
        return answer("200 OK", file.body, file.kind, Content_Security_Policy=POLICY) if file else answer("404 Not Found")

    def _state(self, words):
        sharing, watching = self._sharing, self._server_of_phones.watching
        status = sharing.status()
        name = sharing.problem or status["state"]
        recording = sharing.source.is_recording
        if recording:
            name = "recording"
        elif name in ("picture", "no_picture") and status["channel"]:
            name += "_on_channel"
        return {"address": self._server_of_phones.address, "name": self._name, "state": status["state"],
                "text": words[name].format(**status),
                "watching": words["nobody" if not watching else "one" if watching == 1 else "several"].format(count=watching),
                "canSearch": not recording and status["state"] in ("picture", "no_picture")}
