#!/bin/bash
set -euo pipefail

cd "$(dirname "$0")"
swift build -c release
product_path="$(swift build -c release --show-bin-path)"
bundle="$PWD/dist/Casa del Holei Sync.app"
mkdir -p "$bundle/Contents/MacOS"
install -m 755 "$product_path/HausbauSync" "$bundle/Contents/MacOS/HausbauSync"
cat > "$bundle/Contents/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>CFBundleExecutable</key><string>HausbauSync</string>
  <key>CFBundleIdentifier</key><string>de.unserhausbau.sync</string>
  <key>CFBundleName</key><string>Casa del Holei Sync</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>0.1.0</string>
  <key>CFBundleVersion</key><string>1</string>
  <key>LSMinimumSystemVersion</key><string>14.0</string>
  <key>LSUIElement</key><true/>
</dict></plist>
PLIST
plutil -lint "$bundle/Contents/Info.plist"
codesign --force --sign - "$bundle"
codesign --verify --strict "$bundle"
printf '%s\n' "$bundle"
