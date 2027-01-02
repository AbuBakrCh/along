# Notifications

People are told on their phones about Join Requests, messages, and Asks that change or end. The server sends these through [Expo's push service](https://docs.expo.dev/push-notifications/overview/), which passes them to Google for Android and Apple for iPhone. Until it's set up, nothing is sent and everything else works.

Checked against Expo's and Supabase's documentation on 2 January 2027. No real notification has been sent yet.

## Setting it up

The founder does these.

1. Create an [Expo account](https://expo.dev/signup) and a project in it for Along. Its project ID goes in the app's configuration.
2. For Android, create a [Firebase](https://console.firebase.google.com) project with an Android app that has Along's package name. Download its `google-services.json` for the app, then create a service account key and [upload it to Expo](https://docs.expo.dev/push-notifications/fcm-credentials/). Never put that key in this repository.
3. For iPhone, join the Apple Developer Program, which costs $99 a year. Then let `eas credentials` [make the push key](https://docs.expo.dev/push-notifications/push-notifications-setup/).
4. In the Expo account's **Access tokens**, create a token for the server, and turn on **Enhanced Security for Push Notifications**, so that nobody can send notifications as Along without it.
5. Send the migrations to the live Supabase project, as the [README](../README.md#stand-ins-for-the-outside-world) says. They turn on the `pg_net` and `pg_cron` extensions.
6. In the live project's SQL editor, run this with the real token, then clear the editor. Never put the token in this repository.

   ```sql
   select vault.create_secret('the token', 'expo_access_token');
   ```

Push notifications don't work in Expo Go on Android. They need a build of the app itself.

## Checking it before inviting anyone

1. In the SQL editor, run `select jobname, schedule, active from cron.job;`. It must list `send-notifications`, every 10 seconds, and `tidy-notifications`.
2. Sign in on two real phones as different people, allow notifications, and send a Join Request from one to the other's Ask. It should arrive within about 10 seconds.
3. Sign out on one, and check that it gets nothing more.

If nothing arrives, look for "notification" or "push" in the live project's Postgres logs. `InvalidCredentials` or `MismatchSenderId` means step 2 or 3 above went wrong, and `UNAUTHORIZED` means the token did. `select status, return_message from cron.job_run_details order by start_time desc limit 5;` shows whether sending runs at all.

## How it works

Everything is in `supabase/migrations/20270125000000_notifications.sql`.

- What happens in Along adds a row to `rules.notifications`, for a person and a time. A job runs every 10 seconds and sends what's due, so nobody waits for Expo.
- `rules.write_notification` decides, when it's sent, whether the person should still get it and what it says. It must never give the meeting point, or quote a message, which could have it.
- A phone gets notifications only while the person who registered it is signed in on it. Signing out is enough to stop them.
- Messages in one chat are told of once, until the person opens the chat or an hour passes. Changes to an Ask wait 2 minutes, so that several edits are told of together.
- What Expo says it's too busy to take is tried 5 times, over 15 minutes. If it doesn't answer at all, the notification is lost rather than perhaps sent twice. Anything a day late is dropped.
- Phones that Expo says no longer have the app are forgotten.
