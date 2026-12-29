"""A serial port on macOS and Linux."""
import fcntl
import os
import select
import termios

READ_BYTES = 65536
WRITE_S = 0.5


class PosixPort:
    """Opened without touching DTR or RTS. RTS alone resets the ESP32-C5, and a running receiver hangs after that."""

    def __init__(self, name):
        self._file = os.open(name, os.O_RDWR | os.O_NOCTTY | os.O_NONBLOCK)
        try:
            fcntl.ioctl(self._file, termios.TIOCEXCL)
            mode = termios.tcgetattr(self._file)
            mode[0] = mode[1] = mode[3] = 0
            # Without HUPCL the system does not lower the two lines on close.
            mode[2] = termios.CS8 | termios.CREAD | termios.CLOCAL
            mode[4] = mode[5] = termios.B115200
            mode[6][termios.VMIN] = mode[6][termios.VTIME] = 0
            termios.tcsetattr(self._file, termios.TCSANOW, mode)
        except (OSError, termios.error) as error:
            os.close(self._file)
            raise OSError(str(error)) from error

    def read(self, seconds):
        """The bytes that have arrived, or b"" after `seconds` without any."""
        if not select.select([self._file], [], [], seconds)[0]:
            return b""
        data = os.read(self._file, READ_BYTES)
        if not data:
            raise OSError("the port closed")
        return data

    def write(self, data):
        if not select.select([], [self._file], [], WRITE_S)[1]:
            raise OSError("the board takes no keys")
        os.write(self._file, data)

    def close(self):
        os.close(self._file)
