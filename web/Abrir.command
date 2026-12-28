#!/bin/zsh
set -o pipefail
cd -- "$(dirname "$0")" || exit 1
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
if ! command -v node >/dev/null; then
  print "Se necesita Node.js 20 o posterior. / Node.js 20 or later is required."
  exit 1
fi
url='http://127.0.0.1:8785/'
if [[ "$1" == --radio ]]; then url+='?radio=c6'; fi
if [[ -z "$ESP_FPV_PORT$ESP_DROID_PORT" ]] && /usr/bin/curl --noproxy '*' -fs --max-time 2 http://127.0.0.1:8785/ | /usr/bin/cmp -s index.html -; then
  exec /usr/bin/open -a "Google Chrome" "$url"
fi
exec node server.mjs --open "$@"
