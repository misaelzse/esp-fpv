#!/usr/bin/env bash
# Every test of the receiver on a computer: a C compiler, Python 3 and the clone of C5VRX. Never opens a USB device.
#   test.sh [FILE]     with a file name one trial keeps its packets there, for the viewer
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
"$here/assemble.sh" "$tmp/changed"
"$here/assemble.sh" "$tmp/original" original
main=$tmp/changed/main

compile() { "${CC:-cc}" -std=gnu11 -Wall -Wextra -Werror -O2 "$@"; }

# run_test NAME [SOURCE...] [-- ARGUMENT...]     runs tests/NAME.c, built together with the sources
run_test() {
    local name=$1 sources=()
    shift
    while [ $# -gt 0 ] && [ "$1" != -- ]; do sources+=("$1"); shift; done
    [ $# -gt 0 ] && shift
    compile -I"$main" "$here/tests/$name.c" ${sources[@]+"${sources[@]}"} -lm -o "$tmp/$name"
    "$tmp/$name" "$@" || failed+=("$name")
}

failed=()
video=("$main"/{vstream,vidcap,vidrow,chroma,vidmode,testcard}.c)
for tree in original changed; do
    compile -Wno-unused-function -DMEASURE="measure_$tree" -I"$tmp/$tree/main" -c "$here/tests/afc_version.c" -o "$tmp/afc_$tree.o"
done

run_test ring_clock
run_test usb_ring
run_test flightlog_queue
run_test sizes "$main"/{vidmode,vidrow}.c
run_test packets "${video[@]}"
run_test signal "${video[@]}" -- "$@"
run_test gain_table "$main/agc.c"
run_test afc_measure "$tmp"/afc_{original,changed}.o
python3 -B "$here/tests/chroma_tables.py" || failed+=(chroma_tables)

if [ ${#failed[@]} -gt 0 ]; then echo "FAILED: ${failed[*]}"; exit 1; fi
echo "All tests passed"
