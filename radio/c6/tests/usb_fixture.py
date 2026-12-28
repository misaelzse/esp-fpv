"""A short physical test for the JS protocol. Use only with a selected bench C6."""
import os
import select
import sys
import time
import serial
from serial.tools.list_ports import comports

port, identity = sys.argv[1:]
boards = [p for p in comports() if p.device == port]
if (len(boards) != 1 or (boards[0].vid, boards[0].pid) != (0x303a, 0x1001)
        or not identity or (boards[0].serial_number or "").lower() != identity.lower()):
    raise SystemExit("Unexpected or absent USB device")

s = serial.Serial(None, 115200, timeout=0.05, write_timeout=0.5, exclusive=True)
s.dtr = s.rts = False
s.port = port
s.open()
with s:
    s.reset_input_buffer()
    end = time.monotonic() + 45
    line = b""
    try:
        while time.monotonic() < end:
            ready, _, _ = select.select([s.fileno(), 0], [], [], 0.25)
            if 0 in ready:
                command = os.read(0, 64)
                if not command:
                    break
                line += command
                while b"\n" in line:
                    item, line = line.split(b"\n", 1)
                    if item not in (b"", b"ID?", b"ELRSUID?", b"WATCH 600"):
                        raise SystemExit("Unexpected command")
                    s.write(item + b"\n")
                if len(line) > 16:
                    raise SystemExit("Oversize command")
            if s.fileno() in ready:
                sys.stdout.buffer.write(s.read(max(1, min(2048, s.in_waiting))))
                sys.stdout.buffer.flush()
    except BrokenPipeError:
        pass
    finally:
        s.write(b"\n")
        s.flush()
