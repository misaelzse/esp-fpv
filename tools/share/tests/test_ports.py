"""Finding and opening the board, without a board. The Windows part runs against a made-up kernel32."""
import ctypes
import os
import sys
import tempfile
import time
import unittest

import context  # noqa: F401
from source.board_source import PLUGGED, UNPLUGGED, BoardSource
from source.usb_boards import Board, in_registry, on_linux
from source.windows_port import INVALID_HANDLE, Dcb, Timeouts, WindowsPort

LONE_C5 = Board("/dev/made-up", "AA:BB:CC:DD:EE:FF")


class FindingTest(unittest.TestCase):
    def test_mac(self):
        def device(product, port, serial, *children):
            serial_port = {"IORegistryEntryChildren": [{"IOCalloutDevice": port}]}
            return {"idVendor": 0x303A, "idProduct": product, "USB Serial Number": serial,
                    "IORegistryEntryChildren": [serial_port, *children]}

        board = device(0x1001, "/dev/cu.usbmodem11", "AA:BB")
        other = device(0x4001, "/dev/cu.usbmodem12", "CC:DD")
        hub = {"idVendor": 1, "idProduct": 2, "IORegistryEntryChildren": [board, other]}
        self.assertEqual(in_registry([hub, board, other]), [Board("/dev/cu.usbmodem11", "AA:BB")])

    def test_linux(self):
        with tempfile.TemporaryDirectory() as folder:
            for name, product in (("ttyACM0", "1001"), ("ttyACM1", "4001")):
                device = os.path.join(folder, "devices", name)
                os.makedirs(os.path.join(device, "1-1:1.0"))
                os.makedirs(os.path.join(folder, name))
                os.symlink(os.path.join(device, "1-1:1.0"), os.path.join(folder, name, "device"))
                for file, text in (("idVendor", "303a"), ("idProduct", product), ("serial", "AA:BB")):
                    with open(os.path.join(device, file), "w", encoding="ascii") as out:
                        out.write(text + "\n")
            self.assertEqual(on_linux(folder), [Board("/dev/ttyACM0", "AA:BB")])


class MadeUpPort:
    def __init__(self, pieces):
        self.pieces, self.written, self.closed = list(pieces), b"", False

    def read(self, seconds):
        if not self.pieces:
            raise OSError("the cable is out")
        piece = self.pieces.pop(0)
        return piece

    def write(self, data):
        self.written += data

    def close(self):
        self.closed = True


class BoardSourceTest(unittest.TestCase):
    def run_source(self, boards, open_port, port=None):
        source = BoardSource(port, boards=lambda: boards, open_port=open_port)
        source.start()
        time.sleep(0.2)
        events = source.take(0)
        source.close()
        return source, events

    def test_events_come_in_order(self):
        port = MadeUpPort([b"ab", b"", b"cd"])
        _, events = self.run_source([LONE_C5], lambda name: port)
        self.assertEqual(events, [PLUGGED, b"abcd", UNPLUGGED])
        self.assertTrue(port.closed)

    def test_it_does_not_guess_between_two_boards(self):
        source, events = self.run_source([LONE_C5, Board("/dev/other", "11:22")], lambda name: self.fail("opened"))
        self.assertEqual([source.problem, events], ["several_boards", []])

    def test_a_board_that_cannot_be_opened(self):
        def busy(name):
            raise OSError(16, "Resource busy")

        def not_allowed(name):
            raise PermissionError(13, "Permission denied")

        self.assertEqual(self.run_source([LONE_C5], busy)[0].problem, "busy")
        self.assertEqual(self.run_source([LONE_C5], not_allowed)[0].problem, "busy" if sys.platform == "win32" else "not_allowed")

    def test_after_the_cable_was_out_only_the_same_board_counts(self):
        opened, boards = [], [LONE_C5]

        def open_port(name):
            opened.append(name)
            boards[:] = [Board("/dev/another", "11:22"), Board("/dev/new-name", LONE_C5.serial)]
            return MadeUpPort([])

        source = BoardSource(boards=lambda: boards, open_port=open_port)
        source.start()
        time.sleep(1.3)
        source.close()
        self.assertEqual(opened, ["/dev/made-up", "/dev/new-name"])


class MadeUpKernel:
    def __init__(self, handle=7):
        self.handle, self.calls, self.incoming, self.state, self.limits, self.works = handle, [], b"rows", None, None, 1

    def CreateFileW(self, name, access, shared, *_):
        self.calls.append((name, shared))
        return self.handle

    def SetupComm(self, *_):
        return 1

    def SetCommState(self, handle, state):
        self.state = Dcb.from_buffer_copy(state._obj)
        return 1

    def SetCommTimeouts(self, handle, limits):
        self.limits = Timeouts.from_buffer_copy(limits._obj)
        return 1

    def ReadFile(self, handle, buffer, size, count, _):
        ctypes.memmove(buffer, self.incoming, len(self.incoming))
        count._obj.value = len(self.incoming)
        return self.works

    def WriteFile(self, handle, data, size, count, _):
        self.calls.append(data[:size])
        return 1

    def CloseHandle(self, handle):
        self.calls.append("closed")


class WindowsPortTest(unittest.TestCase):
    def open(self, kernel, error=0):
        return WindowsPort("COM12", system=lambda: (kernel, lambda: error))

    def test_both_lines_stay_down(self):
        kernel = MadeUpKernel()
        port = self.open(kernel)
        self.assertEqual(kernel.calls, [("\\\\.\\COM12", 0)])
        self.assertEqual([kernel.state.DCBlength, kernel.state.BaudRate, kernel.state.ByteSize], [28, 115200, 8])
        dtr, rts = kernel.state.flags >> 4 & 3, kernel.state.flags >> 12 & 3
        self.assertEqual([dtr, rts], [0, 0])
        self.assertEqual(port.read(0.1), b"rows")
        self.assertEqual([kernel.limits.ReadInterval, kernel.limits.ReadConstant], [0xFFFFFFFF, 100])
        port.write(b"T")
        port.close()
        self.assertEqual(kernel.calls[1:], [b"T", "closed"])

    def test_errors(self):
        with self.assertRaises(PermissionError):
            self.open(MadeUpKernel(handle=INVALID_HANDLE), error=5)
        kernel = MadeUpKernel()
        port = self.open(kernel, error=22)
        kernel.works = 0
        with self.assertRaises(OSError):
            port.read(0.1)


if __name__ == "__main__":
    unittest.main()
