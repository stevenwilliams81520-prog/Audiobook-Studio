#!/bin/bash
# Settings the on-device voice cloning needs (from Voice Cloner):
#  - Increased Memory Limit entitlement (the models need 3-4 GB while they work)
#  - linker flags: MLX needs dynamic_lookup; Apple Intelligence and Image Playground are weak-linked
#    so iPhones without them still open the app
#  - microphone message and Files app access
set -e
APP=ios/App/App
PBX=ios/App/App.xcodeproj/project.pbxproj
cat > "$APP/App.entitlements" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
	<key>com.apple.developer.kernel.increased-memory-limit</key>
	<true/>
</dict>
</plist>
PLIST
if grep -q "CODE_SIGN_ENTITLEMENTS" "$PBX"; then
  echo "Entitlements already set"
else
  perl -pi -e 's#^(\s+)INFOPLIST_FILE = App/Info.plist;#$1CODE_SIGN_ENTITLEMENTS = App/App.entitlements;\n$1INFOPLIST_FILE = App/Info.plist;\n$1OTHER_LDFLAGS = (\n$1\t"\$(inherited)",\n$1\t"-Wl,-undefined,dynamic_lookup",\n$1\t"-weak_framework",\n$1\tFoundationModels,\n$1\t"-weak_framework",\n$1\tImagePlayground,\n$1);#' "$PBX"
  echo "Added entitlements and linker flags to the App target"
fi
grep -n "CODE_SIGN_ENTITLEMENTS\|dynamic_lookup" "$PBX" || true
plutil -replace NSMicrophoneUsageDescription -string "Audiobook Studio records you reading a short statement so books can be read in your own voice. Recordings stay on this iPhone." "$APP/Info.plist"
plutil -replace UIFileSharingEnabled -bool YES "$APP/Info.plist"
plutil -replace LSSupportsOpeningDocumentsInPlace -bool YES "$APP/Info.plist"
