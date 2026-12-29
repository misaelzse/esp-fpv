#!/usr/bin/env bash
# Puts the sources of the receiver together: C5VRX at the commit of upstream-commit.txt, c5vrx.patch and src/.
#   assemble.sh FOLDER             the program as build.sh compiles it
#   assemble.sh FOLDER original    C5VRX without the changes, for the tests that compare with it
# C5VRX names the clone. Without it, reference/C5VRX of this repository is used.
set -euo pipefail
folder=${1:?Usage: assemble.sh FOLDER [original]}
here=$(cd "$(dirname "$0")" && pwd)
clone=${C5VRX:-$here/../../reference/C5VRX}
commit=$(cat "$here/upstream-commit.txt")
git -C "$clone" cat-file -e "$commit^{commit}" 2> /dev/null ||
    { echo "No clone of C5VRX with commit $commit in $clone (see README.md)" >&2; exit 1; }

rm -rf "${folder:?}"
mkdir -p "$folder"
git -C "$clone" archive "$commit" CMakeLists.txt LICENSE main partitions.csv sdkconfig.defaults sdkconfig.psram.defaults |
    tar -xf - -C "$folder"
[ "${2:-}" = original ] && exit
# --binary: two of the changed files have CRLF line endings, and so do their lines in the patch.
patch --binary -s -d "$folder" -p1 < "$here/c5vrx.patch"
cp "$here"/src/* "$folder/main/"
