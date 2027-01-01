#!/bin/sh
# Builds the app the way it ships, installs it on the running Android emulator,
# and taps through it with Maestro. Needs the local server to be running.
set -eu
cd "$(dirname "$0")/../.."

# 10.0.2.2 is how an Android emulator reaches the computer it runs on.
export EXPO_PUBLIC_SUPABASE_URL=http://10.0.2.2:54321
export EXPO_PUBLIC_SIGN_IN_STAND_INS=true
EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=$(npx supabase status --output json |
  node -p 'JSON.parse(require("fs").readFileSync(0, "utf8")).PUBLISHABLE_KEY')
export EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY

# Stops here, before the long build, if no emulator is running.
abi=$(adb shell getprop ro.product.cpu.abi)
npx expo prebuild --platform android --clean --no-install
(cd android && ./gradlew assembleRelease -PreactNativeArchitectures="$abi" --console=plain)
adb install -r android/app/build/outputs/apk/release/app-release.apk
maestro test tests/app
