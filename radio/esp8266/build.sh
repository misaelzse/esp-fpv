#!/usr/bin/env bash
# Build only. No USB upload, serial connection or RF test.
set -euo pipefail
cd "$(dirname "$0")"
out="$PWD/build"
sketch="$out/source/esp_fpv_tx"
mkdir -p "$sketch" "$out/firmware"
cp esp_fpv_tx/* "$sketch/"
shared=../firmware/src
cp "$shared"/{bench_protocol.h,bench_telemetry.h,elrs_link.c,elrs_link.h,elrs_packet.c,elrs_packet.h,lora_modulator.c,lora_modulator.h,lora_track.h,channel_filter.h} "$sketch/"
arduino-cli compile --jobs 2 -b esp8266:esp8266:generic:xtal=160,eesz=4M,ip=lm2f \
    --build-path "$out/firmware" "$sketch"
python3 - "$out" <<'PY'
from pathlib import Path
import hashlib, sys
root = Path(sys.argv[1])
data = (root/'firmware/esp_fpv_tx.ino.bin').read_bytes()
if not (0 < len(data) < 0x100000 and data[0] == 0xe9 and b'ESPFPV 1 ESP8266 TX-BENCH 2' in data):
    raise SystemExit("Unexpected ESP8266 image")
out = root/'esp-fpv-esp8266-tx.bin'
out.write_bytes(data)
print(out.name, len(data), hashlib.sha256(data).hexdigest())
PY
