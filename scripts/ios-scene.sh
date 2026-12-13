#!/bin/bash
# Adds the UIScene lifecycle that iOS 27 requires (apps without it are stopped at launch).
set -e
APP=ios/App/App
if grep -q "UIApplicationSceneManifest" "$APP/Info.plist"; then
  echo "Scene manifest already present"
else
  plutil -replace UIApplicationSceneManifest -json '{"UIApplicationSupportsMultipleScenes":false,"UISceneConfigurations":{"UIWindowSceneSessionRoleApplication":[{"UISceneConfigurationName":"Default Configuration","UISceneDelegateClassName":"$(PRODUCT_MODULE_NAME).SceneDelegate","UISceneStoryboardFile":"Main"}]}}' "$APP/Info.plist"
  echo "Added scene manifest"
fi
# The scene delegate goes at the end of AppDelegate.swift, which Xcode already builds,
# so the Xcode project file doesn't need changing.
if grep -q "class SceneDelegate" "$APP"/*.swift; then
  echo "SceneDelegate already present"
else
  printf '\n' >> "$APP/AppDelegate.swift"
  grep -v '^import ' resources/ios/SceneDelegate.swift >> "$APP/AppDelegate.swift"
  echo "Added SceneDelegate to AppDelegate.swift"
fi
plutil -p "$APP/Info.plist" | grep -A8 UIApplicationSceneManifest || true
tail -25 "$APP/AppDelegate.swift"
