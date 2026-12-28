#!/usr/bin/env bash
# Builds the receiver with USB video. Never opens a serial port.
#   ./build.sh [psram|plain]     the result arrives in build/<variant>/
# psram, the default, is for the XIAO ESP32-C5 and needs its PSRAM. plain also starts on a board without it.
set -euo pipefail
cd "$(dirname "$0")"
variant=${1:-psram}
case $variant in
    psram) defaults='sdkconfig.defaults;sdkconfig.psram.defaults' ;;
    plain) defaults='sdkconfig.defaults' ;;
    *) echo "Usage: build.sh [psram|plain]" >&2; exit 2 ;;
esac
: "${IDF_PATH:?Activate ESP-IDF first}"
src="${C5VRX:-../../reference/C5VRX}"
rev=$(cat upstream-commit.txt)
version=$(cat version.txt)
git -C "$src" cat-file -e "$rev^{commit}"

project="$PWD/build/project-$variant"
rm -rf "$project"
mkdir -p "$project"
git -C "$src" archive "$rev" CMakeLists.txt LICENSE main partitions.csv sdkconfig.defaults sdkconfig.psram.defaults |
    tar -xf - -C "$project"
# --binary: one of the changed files has CRLF line endings, and so do its lines in the patch.
patch --binary -d "$project" -p1 < c5vrx.patch
cp src/* "$project/main/"
idf.py -C "$project" -DIDF_TARGET=esp32c5 "-DSDKCONFIG_DEFAULTS=$defaults" \
    "-DC5VRX5_VERSION=5.0.0-$version" "-DC5VRX5_COMMIT=$rev-$version" build

# With another libphy.a the receiver builds without its filter and DC correction, and only a warning says so.
grep -q 'C5VRX_PHY_PINNED=1' "$project/build/compile_commands.json" ||
    { echo "This ESP-IDF has another libphy.a than the receiver needs (see README.md)" >&2; exit 1; }

out="build/$variant"
rm -rf "$out"
mkdir -p "$out"
cp "$project/build/"{bootloader/bootloader.bin,partition_table/partition-table.bin,c5vrx5.bin} "$out/"
sed -E 's# .*/# #' "$project/build/flash_args" > "$out/flash_args"
cd "$out"
shasum -a 256 bootloader.bin partition-table.bin c5vrx5.bin flash_args > SHA256SUMS
cat SHA256SUMS
