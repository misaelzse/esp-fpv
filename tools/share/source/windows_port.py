"""A serial port on Windows."""
import ctypes
from ctypes import wintypes

READ_BYTES = 65536
GENERIC_READ, GENERIC_WRITE, OPEN_EXISTING = 0x80000000, 0x40000000, 3
INVALID_HANDLE = ctypes.c_void_p(-1).value
AT_ONCE = 0xFFFFFFFF      # in both read fields: return what is there, or wait for the first byte
WRITE_MS = 500
BINARY_ONLY = 1           # the bits of DTR and RTS are 0: both lines stay down
ACCESS_DENIED = 5


class Dcb(ctypes.Structure):
    _fields_ = [("DCBlength", ctypes.c_uint32), ("BaudRate", ctypes.c_uint32), ("flags", ctypes.c_uint32),
                ("wReserved", ctypes.c_uint16), ("XonLim", ctypes.c_uint16), ("XoffLim", ctypes.c_uint16),
                ("ByteSize", ctypes.c_uint8), ("Parity", ctypes.c_uint8), ("StopBits", ctypes.c_uint8),
                ("characters", ctypes.c_uint8 * 5), ("wReserved1", ctypes.c_uint16)]


class Timeouts(ctypes.Structure):
    _fields_ = [(name, ctypes.c_uint32) for name in
                ("ReadInterval", "ReadMultiplier", "ReadConstant", "WriteMultiplier", "WriteConstant")]


def system():
    kernel = ctypes.WinDLL("kernel32", use_last_error=True)
    kernel.CreateFileW.restype = wintypes.HANDLE
    kernel.CreateFileW.argtypes = [wintypes.LPCWSTR, wintypes.DWORD, wintypes.DWORD, wintypes.LPVOID, wintypes.DWORD,
                                   wintypes.DWORD, wintypes.HANDLE]
    for name in ("SetCommState", "SetCommTimeouts", "ReadFile", "WriteFile", "CloseHandle", "SetupComm"):
        getattr(kernel, name).restype = wintypes.BOOL
    kernel.CloseHandle.argtypes = [wintypes.HANDLE]
    kernel.SetupComm.argtypes = [wintypes.HANDLE, wintypes.DWORD, wintypes.DWORD]
    kernel.SetCommState.argtypes = kernel.SetCommTimeouts.argtypes = [wintypes.HANDLE, wintypes.LPVOID]
    kernel.ReadFile.argtypes = kernel.WriteFile.argtypes = [
        wintypes.HANDLE, wintypes.LPVOID, wintypes.DWORD, wintypes.LPVOID, wintypes.LPVOID]
    return kernel, ctypes.get_last_error


class WindowsPort:
    """Opened with DTR and RTS down. RTS alone resets the ESP32-C5, and a running receiver hangs after that."""

    def __init__(self, name, system=system):
        self._kernel, self._last_error = system()
        self._handle = self._kernel.CreateFileW("\\\\.\\" + name, GENERIC_READ | GENERIC_WRITE, 0, None, OPEN_EXISTING, 0, None)
        if self._handle == INVALID_HANDLE:
            code = self._last_error()
            raise (PermissionError if code == ACCESS_DENIED else OSError)(f"{name}: error {code}")
        self._buffer = ctypes.create_string_buffer(READ_BYTES)
        self._wait_ms = None
        try:
            self._check(self._kernel.SetupComm(self._handle, READ_BYTES, 4096))
            state = Dcb(DCBlength=ctypes.sizeof(Dcb), BaudRate=115200, flags=BINARY_ONLY, ByteSize=8)
            self._check(self._kernel.SetCommState(self._handle, ctypes.byref(state)))
        except OSError:
            self.close()
            raise

    def _check(self, done):
        if not done:
            raise OSError(f"the port failed: error {self._last_error()}")

    def read(self, seconds):
        """The bytes that have arrived, or b"" after `seconds` without any."""
        wait_ms = max(1, round(seconds * 1000))
        if wait_ms != self._wait_ms:
            limits = Timeouts(AT_ONCE, AT_ONCE, wait_ms, 0, WRITE_MS)
            self._check(self._kernel.SetCommTimeouts(self._handle, ctypes.byref(limits)))
            self._wait_ms = wait_ms
        count = ctypes.c_uint32()
        self._check(self._kernel.ReadFile(self._handle, self._buffer, READ_BYTES, ctypes.byref(count), None))
        return ctypes.string_at(self._buffer, count.value)

    def write(self, data):
        count = ctypes.c_uint32()
        self._check(self._kernel.WriteFile(self._handle, data, len(data), ctypes.byref(count), None))

    def close(self):
        self._kernel.CloseHandle(self._handle)
