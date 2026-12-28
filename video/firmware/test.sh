#!/usr/bin/env bash
# Tests of the USB video on a computer, with a made-up transmitter. Never opens a USB device.
#   test.sh [FILE]     with a file name one trial keeps its packets there, for the viewer
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
portable=("$here"/src/{vstream,vidcap,vidrow,chroma,vidmode,testcard}.c)
for name in packets signal; do
    "${CC:-cc}" -std=gnu11 -Wall -Wextra -Werror -O2 -I"$here/src" "$here/tests/$name.c" "${portable[@]}" -lm -o "$tmp/$name"
done
"$tmp/packets"
"$tmp/signal" "$@"
python3 -B "$here/tests/chroma_tables.py"
