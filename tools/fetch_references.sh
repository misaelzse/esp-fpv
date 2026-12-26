#!/usr/bin/env bash
# Download the projects listed in references.txt, each at its listed commit.
#   tools/fetch_references.sh [folder]     folder defaults to reference/
# A folder that already exists is only compared with the list, never changed.
set -euo pipefail
cd "$(dirname "$0")"
root=${1:-../reference}
mkdir -p "$root"
status=0
while read -r folder repository commit; do
  [[ -z "$folder" || "$folder" == '#'* ]] && continue
  target="$root/$folder"
  if [[ ! -e "$target" ]]; then
    git init -q "$target"
    git -C "$target" remote add origin "https://github.com/$repository.git"
    git -C "$target" fetch -q --depth 1 origin "$commit"
    git -C "$target" checkout -q FETCH_HEAD
  fi
  if [[ "$(git -C "$target" rev-parse HEAD)" == "$commit" ]]; then
    echo "ok       $folder"
  else
    echo "differs  $folder"
    status=1
  fi
done < references.txt
exit $status
