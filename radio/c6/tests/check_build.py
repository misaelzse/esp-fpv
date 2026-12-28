"""Check the C6 target, partition map and board interfaces after an IDF build."""
import hashlib
import json
from pathlib import Path
import re
import struct
import subprocess
import sys


def require(condition, message):
    if not condition:
        raise SystemExit(message)


def symbols(*args):
    return subprocess.check_output(["riscv32-esp-elf-nm", *args], text=True)


root = Path(sys.argv[1] if len(sys.argv) > 1 else "build").resolve()
meta = json.loads((root / "flasher_args.json").read_text())
require(meta["extra_esptool_args"]["chip"] == "esp32c6", "Not a C6 build")
require(meta["flash_settings"]["flash_size"] == "4MB", "Not a 4 MB image")
parts = {int(k, 0): root / v for k, v in meta["flash_files"].items()}
require(set(parts) == {0, 0x8000, 0x60000}, "Unexpected flash layout")
for addr, limit in ((0, 0x8000), (0x8000, 0x1000), (0x60000, 0x160000)):
    data = parts[addr].read_bytes()
    require(0 < len(data) <= limit, "Image size outside partition")
    if addr == 0x8000:
        # Enforce a blank gap before the factory partition, including 0x50000.
        expected = [(1, 2, 0x9000, 0x6000), (1, 1, 0xf000, 0x1000), (0, 0, 0x60000, 0x160000)]
        for n, row in enumerate(expected):
            require(struct.unpack_from("<HBBII", data, n*32) == (0x50aa, *row), "Unexpected partition")
        require(data[96:98] in (b"\xeb\xeb", b"\xff\xff"), "Unexpected fourth partition")
    else:
        require(data[0] == 0xe9 and int.from_bytes(data[12:14], "little") == 13, "Wrong chip image")
        require(data[23] == 1 and data[-32:] == hashlib.sha256(data[:-32]).digest(), "Bad app digest")
    print(f"{addr:#08x} {parts[addr].name} {len(data)}  {hashlib.sha256(data).hexdigest()}")

elf = symbols(root / "c6_monitor.elf")
for label in ("_bss_end", "_data_end", "_iram_end"):
    match = re.search(r"^([0-9a-fA-F]+)\s+\w\s+"+label+r"$",elf,re.MULTILINE)
    require(match and int(match.group(1),16) <= 0x40820000, "Capture SRAM overlaps " + label)
# Inspect our own object, rather than the vendor PHY which includes its
# own internal calibration code regardless of application behavior.
obj, = (root / "esp-idf/main").rglob("monitor.c.obj")
imports = {line.split()[-1] for line in symbols("-u",obj).splitlines() if line.strip()}
forbidden = ("gpio_", "ledc_", "servo_", "uart_", "bench_input", "elrs_pair", "elrs_identify",
             "elrs_transmit", "lora_modulat", "esp_wifi_80211_tx", "phy_start_tx", "rom_pbus_xpd_tx_on")
require(not any(name.startswith(forbidden) for name in imports), "Unexpected output in monitor")
require({"usb_serial_jtag_read_bytes","usb_serial_jtag_write_bytes","elrs_check",
         "elrs_hop_sequence","elrs_channels","lora_receive","rom_pbus_xpd_tx_off"} <= imports,
        "Expected radio or USB interfaces missing")
require(not re.search(r"\b(?:servo_packet|bench_input|rx_pair|arm_request|lora_modulate|elrs_stick_packet)\b",elf),
        "Unexpected active control code")
print("OK: C6, memory bounds, preserved gap, USB receiver interfaces")
