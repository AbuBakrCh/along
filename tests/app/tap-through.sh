#!/bin/sh
# Installs the built app on the running Android emulator and taps through it
# with Maestro. Needs the local server to be running.
set -eu
cd "$(dirname "$0")/../.."

# The journey creates Sara's profile, so remove the one an earlier run left.
npx supabase db query "delete from public.profiles p using auth.users u
  where u.id = p.person_id and u.email = 'sara@along.test'"

adb install -r android/app/build/outputs/apk/release/app-release.apk
maestro test tests/app
