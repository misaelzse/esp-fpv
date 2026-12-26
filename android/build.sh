#!/usr/bin/env bash
# Tests the app and builds ../build/esp-droid-debug.apk. Never installs it on a phone.
set -euo pipefail
cd "$(dirname "$0")"
if [[ -z "${JAVA_HOME:-}" && -x /usr/libexec/java_home ]]; then
  JAVA_HOME=$(/usr/libexec/java_home -v 17)
  export JAVA_HOME
fi
ANDROID_HOME=${ANDROID_HOME:-"$HOME/Library/Android/sdk"}
if [[ ! -d "$ANDROID_HOME" && -d "$HOME/Android/Sdk" ]]; then ANDROID_HOME="$HOME/Android/Sdk"; fi
export ANDROID_HOME ANDROID_USER_HOME="$PWD/.android-cache"
mkdir -p "$ANDROID_USER_HOME" ../build
chmod 700 "$ANDROID_USER_HOME"
tools="$ANDROID_HOME/build-tools/37.0.0"
if [[ ! -x "$tools/aapt" || ! -x "$tools/apksigner" ]]; then
  printf 'Set ANDROID_HOME to an Android SDK with Build Tools 37.0.0.\n' >&2
  exit 1
fi
flags=(--no-daemon --console=plain)
if [[ "${GRADLE_OFFLINE:-0}" == 1 ]]; then flags+=(--offline); fi
./gradlew "${flags[@]}" :app:testDebugUnitTest :app:lintDebug :app:assembleDebug

apk=app/build/outputs/apk/debug/app-debug.apk
"$tools/apksigner" verify "$apk"
"$tools/zipalign" -c 4 "$apk"
permissions=$("$tools/aapt" dump permissions "$apk")
expected="uses-permission: name='android.permission.ACCESS_LOCAL_NETWORK'
uses-permission: name='android.permission.INTERNET'"
if [[ "$(grep 'uses-permission' <<<"$permissions" | sort)" != "$expected" ]]; then
  printf 'The app must only ask for access to the local network:\n%s\n' "$permissions" >&2
  exit 1
fi
cp "$apk" ../build/esp-droid-debug.apk
printf 'Verified build/esp-droid-debug.apk\n'
