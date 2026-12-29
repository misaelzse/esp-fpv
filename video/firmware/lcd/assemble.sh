#!/usr/bin/env bash
# Assemble the display target without changing the USB or upstream checkout.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
dest=${1:?Choose an empty build directory}
if [ -e "$dest" ] && [ ! -f "$dest/.lcd-build" ]; then
    echo "Not an LCD build directory: $dest" >&2
    exit 1
fi
"$here/../assemble.sh" "$dest"
touch "$dest/.lcd-build"
mkdir -p "$dest/hardware_experiments/lcd147"
cp "$here/receiver/hwx.h" "$dest/hardware_experiments/lcd147/"
cp "$here"/receiver/*.[ch] "$here"/main/*.[ch] "$dest/main/"
rm "$dest/main/card_main.c"
cp "$here/partitions.csv" "$dest/"
python3 -B "$here/target.py" "$dest"
