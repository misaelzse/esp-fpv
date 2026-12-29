"""Programs of the system that run beside this one: they keep the computer awake and announce the source by name."""
import os
import shutil
import subprocess
import sys

SERVICE = "_esp-fpv._tcp"
VERSION = "version=1"
LONGEST_S = 12 * 3600       # ends a helper that this program could not end itself


def announcement(name, host, port, options=()):
    """The command that announces the name, or None where the system has none. It never contains the key."""
    if host.startswith("127."):
        return None          # only this computer can read it
    if sys.platform == "darwin":
        # With a host of its own the announcement does not carry the name of the computer.
        return ["/usr/bin/dns-sd", "-t", str(LONGEST_S), *options, "-P", name, SERVICE, "local", str(port),
                name.replace(" ", "-") + ".local", host, VERSION]
    if tool := shutil.which("avahi-publish-service"):
        return [tool, name, SERVICE, str(port), VERSION]
    return None


def stay_awake():
    if sys.platform == "darwin":
        return ["/usr/bin/caffeinate", "-i", "-w", str(os.getpid())]
    return None


class Helpers:
    def __init__(self, *commands):
        self._commands = [command for command in commands if command]
        self._running = []

    def __enter__(self):
        for command in self._commands:
            try:
                self._running.append(subprocess.Popen(command, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                                                      stderr=subprocess.DEVNULL))
            except OSError:
                pass            # the picture is shared without it
        return self

    def __exit__(self, *_):
        for process in self._running:
            process.terminate()
        for process in self._running:
            process.wait()
