#!/usr/bin/env bash
# Compile the head scan and its Capacitor host without a signing identity.
# Run in a fresh examples/universal-app checkout after npm ci and npm run build.
set -eu
cd "$(dirname "$0")/.."
if [[ -e ios ]]; then
  echo 'Use a fresh checkout so the test can generate its own iOS project.' >&2
  exit 1
fi
build=$(mktemp -d)
trap 'rm -rf "$build"' EXIT
swiftc native/ScanData.swift native/ScanDataTest.swift -o "$build/timing"
"$build/timing"
node_modules/.bin/cap add ios --packagemanager SPM
node native/install.mjs
xcodebuild -quiet -project ios/App/App.xcodeproj -scheme App \
  -destination 'generic/platform=iOS Simulator' \
  -derivedDataPath "$build/derived" CODE_SIGNING_ALLOWED=NO build
