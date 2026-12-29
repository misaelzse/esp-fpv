#!/usr/bin/env bash
# Every test of the receiver on a computer: a C compiler, Python 3 and the clone of C5VRX. Never opens a USB device.
#   test.sh [FILE]     with a file name one trial keeps its packets there, for the viewer
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
"$here/assemble.sh" "$tmp/changed"
"$here/assemble.sh" "$tmp/original" original
# Exercise the LCD-specific transformation on the same pinned sources.
# This also catches a rebase that changes the console, scan or build anchors.
"$here/lcd/assemble.sh" "$tmp/display-target"
cmp "$here/lcd/partitions.csv" "$tmp/display-target/partitions.csv"
grep -q 'set(C5VRX_HWX lcd147)' "$tmp/display-target/main/CMakeLists.txt"
grep -q 'CONFIG_ESPTOOLPY_FLASHSIZE_4MB=y' "$tmp/display-target/sdkconfig.defaults"
grep -q 'CONFIG_ESPTOOLPY_FLASHSIZE_8MB=y' "$tmp/changed/sdkconfig.defaults"
test ! -e "$tmp/changed/main/lcd_receiver.c"
test ! -e "$tmp/display-target/main/card_main.c"
echo "ok   separate XIAO USB and Waveshare LCD builds"
main=$tmp/changed/main

compile() { "${CC:-cc}" -std=gnu11 -Wall -Wextra -Werror -O2 "$@"; }

# stand_in HEADER NAME...     lets the ESP-IDF and C5VRX headers with these names lead to tests/HEADER.h, by -I"$tmp/HEADER"
stand_in() {
    local header=$1 name
    shift
    for name in "$@"; do
        mkdir -p "$(dirname "$tmp/$header/$name")"
        echo "#include \"$here/tests/$header.h\"" > "$tmp/$header/$name"
    done
}

# run_test NAME [-IFOLDER] [SOURCE...] [-- ARGUMENT...]     runs tests/NAME.c, built together with the sources
run_test() {
    local name=$1 sources=()
    shift
    while [ $# -gt 0 ] && [ "$1" != -- ]; do sources+=("$1"); shift; done
    [ $# -gt 0 ] && shift
    compile "$here/tests/$name.c" ${sources[@]+"${sources[@]}"} -I"$main" -lm -o "$tmp/$name"
    "$tmp/$name" "$@" || failed+=("$name")
}

failed=()
video=("$main"/{vstream,vidcap,vidrow,chroma,vidmode,testcard}.c)
for tree in original changed; do
    compile -Wno-unused-function -DMEASURE="measure_$tree" -I"$tmp/$tree/main" -c "$here/tests/afc_version.c" -o "$tmp/afc_$tree.o"
done
stand_in made_dma esp_attr.h esp_cpu.h esp_timer.h receiver.h soc/ahb_dma_struct.h
stand_in made_usb driver/usb_serial_jtag.h driver/usb_serial_jtag_vfs.h esp_attr.h esp_heap_caps.h esp_intr_alloc.h \
    esp_timer.h freertos/FreeRTOS.h freertos/task.h hal/usb_serial_jtag_ll.h soc/interrupts.h

# Exercise the real receiver copies without compiling the peripheral setup.
sed -n '/^static uint32_t rx_.*addr(void)/,/^\/\* Sampling phase:/{ /^\/\* Sampling phase:/!p; }' \
    "$main/transport.c" > "$tmp/observer_copy.inc"
# Compile the production painter against a fake DMA queue. Its first tile
# stays in flight until drained. A premature reuse changes the saved bytes.
sed -n -e '/^enum { BATCH/,/^static QueueHandle_t pending/{ /^static QueueHandle_t pending/!p; }' \
       -e '/^static bool io_error;/,/^static char manual_label/{ /^static char manual_label/!p; }' \
       -e '/^static void submit(/,/^static vc_tracker_t tracker;/{ /^static vc_tracker_t tracker;/!p; }' \
       "$here/lcd/receiver/lcd_stream.c" > "$tmp/stream.inc"
# Repeat with real JPEG pages and a FAT filesystem in memory. Include
# switch/flush logic, late strips and display overlays in this build.
sed -n -e '/^enum { BATCH/,/^static QueueHandle_t pending/{ /^static QueueHandle_t pending/!p; }' \
       -e '/^static volatile uint32_t view;/,/^static void wake(/{ /^static void wake(/!p; }' \
       -e '/^static volatile bool decoding;/,/^static uint32_t stamp(/{ /^static uint32_t stamp(/!p; }' \
       -e '/^static void sidebar(/,/^static vc_tracker_t tracker;/{ /^static vc_tracker_t tracker;/!p; }' \
       "$here/lcd/receiver/lcd_stream.c" > "$tmp/paint.inc"
run_test lcd_modes -DLCD_LOCAL_STORAGE -I"$tmp" -I"$here/tests/card" -I"$here/lcd/main" -I"$here/lcd/receiver" "$here"/lcd/receiver/{frame_jpeg,lcd_rows,lcd_clip}.c "$here/lcd/main/drawing.c"
run_test lcd_edge -I"$tmp" -I"$here/lcd/main" -I"$here/lcd/receiver" "$here/lcd/receiver/lcd_rows.c"
run_test layout -I"$here/lcd/main" -I"$here/lcd/receiver" "$here/lcd/receiver/lcd_rows.c"
run_test lcd_signal -I"$here/lcd/main" -I"$here/lcd/receiver" "$here/lcd/receiver/lcd_rows.c" "$main"/{vidcap,vidrow,chroma}.c
run_test lcd_detail -I"$here/lcd/main" -I"$here/lcd/receiver" "$here/lcd/receiver/lcd_rows.c" "$main"/{vidcap,vidrow,chroma}.c
run_test mjpeg -I"$here/lcd/main" -I"$here/lcd/receiver" "$here"/lcd/receiver/{frame_jpeg,lcd_rows}.c -- "$tmp/card.avi"
if command -v ffmpeg >/dev/null; then
    ffmpeg -xerror -v error -threads 1 -i "$tmp/card.avi" -f null - || failed+=(mjpeg_playback)
fi
run_test card -DLCD_LOCAL_STORAGE -I"$here/tests/card" -I"$here/lcd/main" -I"$here/lcd/receiver" "$here"/lcd/receiver/{frame_jpeg,lcd_clip,lcd_settings}.c
run_test lcd_tx -I"$tmp/made_usb" -I"$here/lcd/main" -I"$here/lcd/receiver" "$here"/lcd/receiver/{lcd_media_tx,lcd_packet}.c
run_test lcd_files -DLCD_LOCAL_STORAGE -I"$here/tests/card" -I"$here/lcd/main" -I"$here/lcd/receiver" "$here"/lcd/receiver/{lcd_files,lcd_packet}.c
run_test panel -I"$here/lcd/main" -I"$here/lcd/receiver" "$here/lcd/main/key.c"
run_test display -I"$here/lcd/main" "$here"/lcd/main/{drawing,key}.c
run_test observer -I"$tmp"
run_test ring_clock
run_test ring_source -I"$tmp/made_dma" "$here/src/ring_source.c"
run_test usb_ring
run_test usb_port -I"$tmp/made_usb" "$here/src/usb_port.c"
run_test usb_port -DLCD_LOCAL_STORAGE -I"$tmp/made_usb" -I"$here/lcd/main" -I"$here/lcd/receiver" \
    "$tmp/display-target/main/usb_port.c" "$here"/lcd/receiver/{lcd_media_tx,lcd_packet}.c
run_test flightlog_queue
run_test sizes "$main"/{vidmode,vidrow}.c
run_test carrier "$main/vidrow.c"
run_test window "$main/vidrow.c"
run_test packets "${video[@]}"
run_test sync_lock "${video[@]}"
run_test signal_loss "${video[@]}"
run_test field_phase "${video[@]}"
run_test signal "${video[@]}" -- "$@"
run_test lines "${video[@]}" "$main"/{rawline,phase_code}.c
run_test gain_table "$main/agc.c"
run_test afc_measure "$tmp"/afc_{original,changed}.o
python3 -B "$here/tests/chroma_tables.py" || failed+=(chroma_tables)

if [ ${#failed[@]} -gt 0 ]; then echo "FAILED: ${failed[*]}"; exit 1; fi
echo "All tests passed"
