#!/usr/bin/env bash
# Compile and check the monitor. This script never opens a serial port.
set -euo pipefail
cd "$(dirname "$0")"
: "${IDF_PATH:?Run the ESP-IDF 6.2 export.sh script first}"
src="${ESP_SDR:-$HOME/esp/esp-sdr}"
rev=$(cat ../firmware/upstream-commit.txt)
git -C "$src" cat-file -e "${rev}^{commit}"
mkdir -p build
vendor="$PWD/build/esp-sdr-$rev"
mkdir -p "$vendor"
git -C "$src" archive "$rev" main/common main/targets/esp32c6 LICENSE | tar -xf - -C "$vendor"
export ESP_SDR="$vendor"
idf.py -DIDF_TARGET=esp32c6 build
python3 -B tests/check_build.py build
