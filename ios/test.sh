#!/bin/sh
# Runs every test of the iPhone app: the example sessions, the parts that need no phone, and the screens.
# Usage: ./test.sh          everything. The screens run in a simulator that is created here and removed again.
#        ./test.sh quick    without the screens, so without a simulator
set -eu
cd "$(dirname "$0")"
build=${BUILD_DIR:-build}
model=${IPHONE:-iPhone 17}

python3 -B Fixtures/test_sessions.py
swift test --scratch-path "$build/package"
[ "${1:-}" = quick ] && exit

phone=$(xcrun simctl create esp-fpv-test "$model")
trap 'xcrun simctl shutdown "$phone" 2>/dev/null || true; xcrun simctl delete "$phone"' EXIT
rm -rf "$build/screens.xcresult"
xcodebuild test -quiet -project EspFpv.xcodeproj -scheme EspFpv -destination "id=$phone" \
  -derivedDataPath "$build" -resultBundlePath "$build/screens.xcresult" -collect-test-diagnostics never CODE_SIGNING_ALLOWED=NO
echo "Pictures of the screens: xcrun xcresulttool export attachments --path $build/screens.xcresult --output-path $build/screens"
