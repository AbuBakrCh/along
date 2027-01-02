# Notifications

People are told on their phones about Join Requests, messages, and Asks that change or end. They're also reminded of Asks that start or expire soon. The server sends these through [Expo's push service](https://docs.expo.dev/push-notifications/overview/), which passes them to Google for Android and Apple for iPhone. Until it's set up, nothing is sent and everything else works.

Checked against Expo's and Supabase's documentation on 2 January 2027. No real notification has been sent yet.

## Setting it up

The founder does these. Nobody can sign in to a hosted server yet, as Google and Apple sign-in aren't connected, so these can't be tried in full until they are.

### First, the accounts and the server

1. Create an [Expo account](https://expo.dev/signup). On the website, create a project in it with the slug `along`, and copy its project ID.
2. Put that ID in `app.config.ts`, as a new line below `name: 'Along',`. It isn't a secret. Until it's there, the app never asks anyone to allow notifications.

   ```ts
   extra: { eas: { projectId: 'the ID' } },
   ```

3. In the Expo account's **Access tokens**, create a token for the server, and turn on **Enhanced Security for Push Notifications**, so that nobody can send notifications as Along without it.
4. Send the migrations to the live Supabase project, as the [README](../README.md#stand-ins-for-the-outside-world) says. They turn on the `pg_net` and `pg_cron` extensions.
5. In the live project's SQL editor, run this with the real token, then clear the editor. Never put the token in this repository.

   ```sql
   select vault.create_secret('the token', 'expo_access_token');
   ```

### Then an Android phone

1. Create a [Firebase](https://console.firebase.google.com) project. Add an Android app to it with the package name `com.abubakrch.along`.
2. Download that app's `google-services.json` and put it beside `app.config.ts`. It isn't a secret, so commit it: the build on GitHub needs it once the next step is done.
3. In `app.config.ts`, change the `android` line to:

   ```ts
   android: { package: 'com.abubakrch.along', googleServicesFile: './google-services.json' },
   ```

4. In Firebase, open **Settings**, then **Service accounts**, and choose **Generate new private key**. This file is a secret: keep it outside the repository.
5. In the Expo project, open **Project settings**, then **Credentials**, and add `com.abubakrch.along` under Android. Under **FCM V1 service account key**, upload that file. Expo has [pictures of each step](https://docs.expo.dev/push-notifications/fcm-credentials/).
6. Connect the phone by USB, with [USB debugging](https://developer.android.com/studio/debug/dev-options) on. Then build the app, with the live Supabase project's address and publishable key:

   ```sh
   npx expo prebuild --platform android --clean
   EXPO_PUBLIC_SUPABASE_URL=https://the-project.supabase.co \
   EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=the-key \
   npx expo run:android --variant release --device
   ```

### Then an iPhone

1. Join the [Apple Developer Program](https://developer.apple.com/programs/), which costs $99 a year.
2. Run `npx eas-cli build:configure`, then `npx eas-cli credentials`. Choose iOS, then **Push Notifications: Manage your Apple Push Notifications Key**, and let it make a new key. It signs in to Apple and keeps the key with Expo.
3. Connect the iPhone to a Mac with Xcode, and build with `npx expo prebuild --platform ios --clean`, then the same settings as above before `npx expo run:ios --configuration Release --device`.

Notifications can't arrive in Expo Go, so there the app doesn't mention them.

## Checking it before inviting anyone

1. In the SQL editor, run `select jobname, schedule, active from cron.job;`. It must list `send-notifications`, every 10 seconds, and `tidy-notifications`.
2. Sign in on two real phones as different people. Post an Ask on one, and choose **Turn on** when it offers notifications. Send it a Join Request from the other. It should arrive within about 10 seconds.
3. Tap it with the app closed, then again with the app in the background. Each time My Asks should open.
4. Accept the Join Request, and open the chat on both phones. Messages should arrive with no notification. Go back on one: it should now get one, and tapping it should open the chat.
5. Sign out on one, and check that it gets nothing more.

If nothing arrives, look for "notification" or "push" in the live project's Postgres logs. `InvalidCredentials` or `MismatchSenderId` means the Firebase or Apple key is wrong, and `UNAUTHORIZED` means the token is. If `select count(*) from rules.phones;` is 0, no phone has an address: check the project ID, `google-services.json`, and that notifications are allowed in the phone's settings. `select status, return_message from cron.job_run_details order by start_time desc limit 5;` shows whether sending runs at all.

## How it works

Sending is in `supabase/migrations/20270125000000_notifications.sql`, and reminders in `20270127000000_reminders.sql`.

- What happens in Along adds a row to `rules.notifications`, for a person and a time. A job runs every 10 seconds and sends what's due, so nobody waits for Expo.
- `rules.write_notification` decides, when it's sent, whether the person should still get it and what it says. It must never give the meeting point, or quote a message, which could have it.
- A phone gets notifications only while the person who registered it is signed in on it. Signing out is enough to stop them, so it needs a connection: without one, the app says so and the person stays signed in.
- Messages in one chat are told of once, until the person opens the chat or an hour passes. Changes to an Ask wait 2 minutes, so that several edits are told of together.
- What Expo says it's too busy to take is tried 5 times, over 15 minutes. If it doesn't answer at all, the notification is lost rather than perhaps sent twice. Anything a day late is dropped.
- Phones that Expo says no longer have the app are forgotten.
- Buddies are told that an Ask was restored only if they were told it was removed.

Reminders:

- Everyone in a One-off Ask is reminded 2 hours before it starts, and someone accepted later than that at once. An Asker who posts one less than 2 hours ahead isn't reminded, unless they move it. Closing an Ask only stops new people joining, so those in it are still reminded, unless nobody is coming.
- The Asker of an Ongoing Ask is reminded 2 days before it expires, unless it's closed, or hidden, when the app doesn't offer to renew it. If it's shown again in time, they're reminded then. Tapping it opens My Asks, where it can be.
- Each row in `rules.notifications` for a reminder has the time it's about, in `reminds_of`. Nobody is reminded of the same time twice. An Ask that's moved or renewed has a new time, so a new reminder. If that's already due, it goes 2 minutes after the edit.
- Someone suspended when a reminder is due doesn't get it later, even if the suspension ends in time.
- A reminder is never sent after what it's about, and a phone that was off until then doesn't show it.

The app's side is in `src/notifications`.

- It offers notifications once on each phone, just after someone first posts an Ask or sends a Join Request there. After that, they can only be turned on in the Profile tab.
- It gives the server the phone's address each time it starts or someone signs in. If that fails, such as without a connection, it says nothing and tries again when the app is next opened.
- `read-notification.ts` decides which screen each kind opens. A new kind needs a line there, or tapping it only opens the app. It opens nothing for anyone but the person it was sent to.
- Messages in the chat that's open aren't shown.
