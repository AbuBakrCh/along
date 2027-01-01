#!/bin/sh
# Builds the app the way it ships, aimed at the local server, for one kind of
# processor: the one given, or the one in the running Android emulator.
set -eu
cd "$(dirname "$0")/../.."

abi=${1:-$(adb shell getprop ro.product.cpu.abi)}

# The same local server settings as `npm start`. 10.0.2.2 is how an Android
# emulator reaches the computer it runs on.
set -a
. ./.env.development
EXPO_PUBLIC_SUPABASE_URL=http://10.0.2.2:54321
set +a

npx expo prebuild --platform android --clean --no-install
cd android
./gradlew assembleRelease -PreactNativeArchitectures="$abi" --build-cache --console=plain
