#!/usr/bin/env bash
# Dedicated bench image. No upload, erase, or connection to real hardware.
set -euo pipefail
cd "$(dirname "$0")"
: "${IDF_PATH:?Activate ESP-IDF first}"
src="${ESP_SDR:-$HOME/esp/esp-sdr}"
rev=$(cat upstream-commit.txt)
dsp=$(git -C "$src" ls-tree "$rev" components/esp-dsp | awk '{print $3}')
test -n "$dsp"
mkdir -p build
project=$(mktemp -d "$PWD/build/bench.XXXXXXXX")
git -C "$src" archive "$rev" | tar -xf - -C "$project"
dest="$project/components/esp-dsp"
mkdir -p "$dest"
if [[ -n "${ESP_DSP_ARCHIVE:-}" ]]; then
    # A git archive of the submodule works on an offline build host.
    gzip -dc "$ESP_DSP_ARCHIVE" > "$project/dsp.tar"
    test "$(git get-tar-commit-id < "$project/dsp.tar")" = "$dsp"
    tar -xf "$project/dsp.tar" -C "$dest"
    rm "$project/dsp.tar"
else
    git -C "$src/components/esp-dsp" archive "$dsp" | tar -xf - -C "$dest"
fi
patch -d "$project" -p1 < esp-sdr.patch
cp src/* "$project/main/targets/esp32c3/"
(
    cd "$project"
    idf.py -DIDF_TARGET=esp32c3 -DC3_BENCH_PROFILE=ON build
)
python3 - "$project/build" <<'PY'
from pathlib import Path
import hashlib,json,sys
p=Path(sys.argv[1])
m=json.loads((p/'flasher_args.json').read_text())
files={int(key,0):p/value for key,value in m['flash_files'].items()}
if m['extra_esptool_args']['chip'] != 'esp32c3' or sorted(files) != [0,0x8000,0x10000]:
    raise SystemExit("Unexpected target or partition map")
app=files[0x10000].read_bytes()
if (len(app)>0x100000 or app[0]!=0xe9 or
        not all(s in app for s in [b'CONTROLS 1', b'MODES 3', b'BENCH65 READY 2', b'DRIVE65 READY 1', b'ELRSUID SET']) or
        'C3_BENCH_PROFILE:BOOL=ON' not in (p/'CMakeCache.txt').read_text()):
    raise SystemExit("Unexpected bench profile")
for offset,f in files.items():
    (Path("build")/f.name).write_bytes(f.read_bytes())
print("ESP32-C3 control", len(app), hashlib.sha256(app).hexdigest())
PY
