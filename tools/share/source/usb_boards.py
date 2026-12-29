"""Finds the ESP32 boards that are plugged in. It asks the system and opens no port."""
import glob
import os
import plistlib
import subprocess
import sys
from typing import NamedTuple

VENDOR, PRODUCT = 0x303A, 0x1001


class Board(NamedTuple):
    port: str
    serial: str      # the same after the cable was out, also if the port has another name then


def connected_boards():
    if sys.platform == "darwin":
        return _on_mac()
    if sys.platform == "win32":
        return _on_windows()
    return on_linux("/sys/class/tty")


def _on_mac():
    if not glob.glob("/dev/cu.usbmodem*"):
        return []
    reply = subprocess.run(["/usr/sbin/ioreg", "-a", "-r", "-l", "-c", "IOUSBHostDevice"], capture_output=True, check=False)
    return in_registry(plistlib.loads(reply.stdout)) if reply.stdout else []


def in_registry(devices):
    """The boards in the list of `ioreg`, where a hub contains what is plugged into it."""
    found = {}

    def look(entry, device):
        if "idVendor" in entry:
            device = entry
        port = entry.get("IOCalloutDevice")
        if port and (device.get("idVendor"), device.get("idProduct")) == (VENDOR, PRODUCT):
            found[port] = Board(port, str(device.get("USB Serial Number", "")))
        for child in entry.get("IORegistryEntryChildren", ()):
            look(child, device)

    for entry in devices:
        look(entry, {})
    return sorted(found.values())


def on_linux(folder):
    def read(device, name):
        try:
            with open(os.path.join(device, name), encoding="ascii", errors="replace") as file:
                return file.read().strip()
        except OSError:
            return ""

    found = []
    for entry in glob.glob(os.path.join(folder, "ttyACM*")):
        device = os.path.dirname(os.path.realpath(os.path.join(entry, "device")))
        if (read(device, "idVendor"), read(device, "idProduct")) == (f"{VENDOR:04x}", f"{PRODUCT:04x}"):
            found.append(Board("/dev/" + os.path.basename(entry), read(device, "serial")))
    return sorted(found)


def _on_windows():
    import winreg

    def names(key):
        for index in range(winreg.QueryInfoKey(key)[0]):
            yield winreg.EnumKey(key, index)

    def open_key(path):
        return winreg.OpenKey(winreg.HKEY_LOCAL_MACHINE, path)

    try:
        with open_key(r"HARDWARE\DEVICEMAP\SERIALCOMM") as key:
            present = {winreg.EnumValue(key, index)[1] for index in range(winreg.QueryInfoKey(key)[1])}
        usb = r"SYSTEM\CurrentControlSet\Enum\USB"
        found = []
        with open_key(usb) as devices:
            for device in names(devices):
                if not device.upper().startswith(f"VID_{VENDOR:04X}&PID_{PRODUCT:04X}"):
                    continue
                with open_key(rf"{usb}\{device}") as instances:
                    for instance in names(instances):
                        port = _port_name(winreg, rf"{usb}\{device}\{instance}\Device Parameters")
                        if port in present:
                            found.append(Board(port, instance))
        return sorted(found)
    except OSError:
        return []


def _port_name(winreg, path):
    try:
        with winreg.OpenKey(winreg.HKEY_LOCAL_MACHINE, path) as key:
            return winreg.QueryValueEx(key, "PortName")[0]
    except OSError:
        return None
