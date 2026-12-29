#!/usr/bin/env bash
# Portable firmware tests. Never opens a USB device.
set -euo pipefail
cd "$(dirname "$0")"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
common=(-std=gnu11 -Wall -Wextra -Werror -Wno-unused-function -O2 -Ifirmware/src -Iesp8266/esp_fpv_tx)
src=(firmware/src/{elrs_packet.c,elrs_link.c,lora_modulator.c})
for name in bench_protocol drive_protocol; do
    "${CC:-cc}" "${common[@]}" "tests/firmware/$name.c" "${src[@]}" -lm -o "$tmp/$name"
    "$tmp/$name"
done
"${CC:-cc}" "${common[@]}" esp8266/tests/bench_test.c esp8266/esp_fpv_tx/bench8266.c "${src[@]}" -lm -o "$tmp/esp8266"
sketch=$tmp/sketch
mkdir "$sketch"
cp esp8266/esp_fpv_tx/{esp_fpv_tx.ino,bench8266.h,lora8266.h,lora_tables.h} esp8266/tests/board/*.h "$sketch"
for name in Arduino EEPROM ESP8266WiFi MD5Builder; do echo '#include "made_board.h"' > "$sketch/$name.h"; done
for name in esp8266/esp_fpv_tx/bench8266.c "${src[@]}"; do
    "${CC:-cc}" "${common[@]}" -c "$name" -o "$sketch/$(basename "$name" .c).o"
done
"${CXX:-c++}" -std=gnu++17 -Wall -Wno-unused-function -O2 -finstrument-functions -I"$sketch" -Ifirmware/src -Itests/firmware \
    esp8266/tests/session_test.cpp "$sketch"/*.o -lm -o "$tmp/session"
"$tmp/session"
"$tmp/esp8266"
"${CC:-cc}" "${common[@]}" tests/usb_compat.c esp8266/esp_fpv_tx/bench8266.c "${src[@]}" -lm -o "$tmp/compat"
node tests/compat.mjs "$tmp/compat"
radio=(-Itests/firmware -Itests/firmware/esp_idf "${src[@]}" firmware/src/{lora_track.c,channel_filter.c} -lm)
for name in lora_send control_command bench_session drive_session drive_random; do
    "${CC:-cc}" "${common[@]}" "tests/firmware/$name.c" "${radio[@]}" -o "$tmp/$name"
    "$tmp/$name"
done
"${CC:-cc}" "${common[@]}" -Itests/firmware/esp_idf tests/firmware/usb_ready.c -o "$tmp/usb_ready"
"$tmp/usb_ready"
"${CC:-cc}" "${common[@]}" tests/drive_page.c "${radio[@]}" -o "$tmp/drive_page"
node tests/drive_page.mjs "$tmp/drive_page"
if [[ ${1:-} != --fast ]]; then
    python3 -B c6/tests/radio.py
fi
