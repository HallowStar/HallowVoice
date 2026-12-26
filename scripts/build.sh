#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p build
stage=$(mktemp -d build/stage.XXXXXX)
trap 'rm -rf "$stage"' EXIT
app="$stage/HallowVoice.app"
r="$app/Contents/Resources"
mkdir -p "$app/Contents/MacOS" "$r/Engine" "$r/Web" "$stage/AppIcon.iconset"
plutil -lint Mac/Info.plist
cp Mac/Info.plist "$app/Contents/"
cp Engine/*.py "$r/Engine/"
cp Web/*.{html,css,js} "$r/Web/"
swift scripts/icon.swift "$stage/AppIcon.iconset"
iconutil -c icns "$stage/AppIcon.iconset" -o "$r/AppIcon.icns"
swiftc -swift-version 5 -target arm64-apple-macosx14.0 -O Mac/*.swift -o "$app/Contents/MacOS/HallowVoice"
xattr -cr "$app"
codesign --force --sign - "$app"
codesign --verify --strict "$app"
rm -rf build/HallowVoice.app
mv "$app" build/
echo "Built build/HallowVoice.app"
