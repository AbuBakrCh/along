#!/bin/sh
# Installs the built app on the running Android emulator and taps through it
# with Maestro. Needs the local server to be running.
set -eu
cd "$(dirname "$0")/../.."

# Sara creates her profile on the way, so remove what an earlier run left of hers and
# Bilal's, Asks and Join Requests included. Bilal starts with a profile but no picture.
npx supabase db query "delete from public.profiles p using auth.users u
  where u.id = p.person_id and u.email in ('sara@along.test', 'bilal@along.test')"
npx supabase db query "insert into public.profiles
    (person_id, first_name, date_of_birth, gender, neighbourhood, interests)
  select u.id, 'Bilal', '1999-06-15', 'Man', 'Gulberg', '{Sports}'
  from auth.users u where u.email = 'bilal@along.test'"

# The emulator's own apps can freeze just after it starts, and Android's message about it covers
# Along. If Along freezes or crashes, Android closes it, so the test still fails.
adb shell settings put global hide_error_dialogs 1
adb install -r android/app/build/outputs/apk/release/app-release.apk
# In this order, as the second needs the profile made in the first.
maestro test tests/app/create-profile.yaml
# The second starts by clearing the app's data. Android takes up to a second to finish closing an
# app that was open then, and kills it if it has been opened again meanwhile. So close it first.
adb shell pm clear com.abubakrch.along
sleep 5
maestro test tests/app/join-ask.yaml
