"""Runs share.py as a person does, but on this computer alone."""
import asyncio
import json
import os
import signal
import sys
from pathlib import Path

from viewer import request

SHARE = Path(__file__).resolve().parent.parent / "share.py"


class Program:
    def __init__(self, *arguments):
        self._arguments = arguments
        self.output = ""

    async def __aenter__(self):
        self._process = await asyncio.create_subprocess_exec(
            sys.executable, "-B", str(SHARE), "--no-browser", "--address", "127.0.0.1", *self._arguments,
            stdout=asyncio.subprocess.PIPE, env={**os.environ, "LC_ALL": "en_US.UTF-8"})
        self.output = (await asyncio.wait_for(self._process.stdout.readline(), 10)).decode()
        self.panel = self.output.split(": ")[1].strip()
        self.address = (await self.state())["address"]
        return self

    async def __aexit__(self, *_):
        if self._process.returncode is None:
            await self.end()

    @property
    def pid(self):
        return self._process.pid

    async def state(self):
        return json.loads((await request(self.panel + "state"))[2])

    async def order(self, name, **headers):
        return (await request(self.panel + name, "POST", Origin=self.panel.rstrip("/"), **headers))[0]

    async def end(self, number=signal.SIGINT):
        """As Ctrl+C does."""
        self._process.send_signal(number)
        return await self.wait()

    async def wait(self):
        rest, _ = await asyncio.wait_for(self._process.communicate(), 10)
        self.output += rest.decode()
        return self._process.returncode
