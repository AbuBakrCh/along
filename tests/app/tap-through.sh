#!/bin/sh
# Installs the built app on the running Android emulator and taps through it
# with Maestro. Needs the local server to be running.
set -eu
cd "$(dirname "$0")/../.."

adb install -r android/app/build/outputs/apk/release/app-release.apk
maestro test tests/app
