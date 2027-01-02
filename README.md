# Along

Along helps adults in Lahore find platonic company for a specific activity. It is an Android and iOS app built with Expo, on a Supabase server ([ADR-0002](docs/adr/0002-expo-and-supabase.md)). Terms are defined in [`GLOSSARY.md`](GLOSSARY.md).

## Setup

You need:

- Node 24
- Docker, running, for the local server
- To see the app, one of:
  - a phone with [Expo Go](https://expo.dev/go), on the same Wi-Fi as your computer
  - an Android emulator, from [Android Studio](https://docs.expo.dev/workflow/android-studio-emulator/)
  - an iOS simulator, from [Xcode](https://docs.expo.dev/workflow/ios-simulator/) (Mac only)

Then run `npm install`.

## Running

Start the server, then the app:

```sh
npm run server     # the first run downloads a few GB
npm run android    # opens the app on an Android emulator or a phone connected by USB
npm run ios        # opens the app on an iOS simulator
```

To use a phone without a cable, run `npm start` and scan the code. Either way, the phone must be on the same Wi-Fi as the computer. Notifications can't arrive in Expo Go.

Reports are reviewed on [the admin page](docs/admin-page.md), which `npm run admin` opens at http://localhost:5180.

Google and Apple sign-in aren't connected yet. Locally, **Continue with Google** signs in as a test person called Sara, and **Continue with Apple** as Bilal. Both start without a profile. On the admin page, **Continue with Google** signs in as a test admin.

| Command | What it does |
|---|---|
| `npm run server:stop` | Stops the server and keeps its data |
| `npm run server:reset` | Wipes the data and applies every migration and `supabase/seed.sql` again |
| `npx supabase migration up` | Applies new migrations, after pulling changes, and keeps the data. If `supabase/config.jsonc` changed too, stop and start the server first. If `supabase/seed.sql` did, either reset the data or run the new part by hand, with `npx supabase db query` |
| `npm run server:types` | Regenerates `src/server/database.types.ts`. Run it after changing a migration |

The server's tables can be browsed at http://127.0.0.1:54323.

## Testing

```sh
npm run typecheck
npm run lint
npm run test:server    # needs the local server
npm run test:app       # needs the local server and a running Android emulator
```

The first three run on every push (`.github/workflows/checks.yml`), which also checks that the admin page builds. The app test is slower, so it runs only when a push could affect the app (`.github/workflows/app-test.yml`), or when started from the Actions tab.

`test:app` builds the real app and taps through it, so it also needs the Android SDK with `adb` on your path, JDK 17 and [Maestro](https://docs.maestro.dev/getting-started/installing-maestro). The first build takes several minutes.

### Server tests

Every rule about who can see or do what is enforced and tested on the server. Tests in `tests/server` act as made-up people using the same operations as the app, and check what each person gets back:

```ts
const ayesha = await signedInPerson();
const account = await ayesha.rpc('get_my_account').single();
```

`testControls()` sets up a test (accounts, the clock). Don't use it to check results, except for what no person could see: whether a picture's files are gone from storage, and how long a push may wait for a phone.

Test files run four at a time, so a test must check only the people and Asks it made: others come and go in the Feed and the admin's lists. Each of these files has its own clock, which its requests name in a header. Deleting an account goes by the real time.

Someone suspended or banned is refused every operation, including new ones. Typechecking fails until `tests/server/no-access.test.ts` tries each new one. Anything that sends people something they didn't ask for, such as a notification, must check `rules.is_restricted` itself.

A file that calls the `my-picture` or `my-phone` function, or depends on something else the whole server shares, must be added to `alone` in `vitest.config.mts`. Those run one at a time, after the others, and share one clock with the functions. For someone who only needs a picture, use `personWithPicture()` or `givePicture()`, which don't call the function.

The banned words are shared too, but a test can add one of its own with `banWord()`, which makes up a word that no other test says.

To run every file one at a time, for example to see whether a failure comes from sharing the server: `npm run test:server -- --maxWorkers=1`.

### App tests

What the app decides by itself, such as which screen a notification opens, can be tested without a phone: those are the `.test.ts` files in `tests/app`, which `npm run test:server` runs too.

`tests/app` also holds a few [Maestro](https://docs.maestro.dev) journeys that tap through the app. Rules belong in server tests; these only prove the app and server work together. `tap-through.sh` runs them in order, as each carries on from the one before, and `steps` holds what they share.

## Stand-ins for the outside world

Locally, stand-ins replace outside services. They live in `supabase/seed.sql` and `supabase/config.jsonc`, which are for the local server only.

| Outside thing | In server code | Locally |
|---|---|---|
| Clock | Call `outside.now()`, never `now()` | Tests move it for their own file with `setClock('2027-03-01T12:00:00Z')` and it resets after each test |
| Push notifications | Add to `rules.notifications`, and say what each tells people in `rules.write_notification` ([Notifications](docs/notifications.md)) | Never sent by themselves. Tests send what's due to their own people and read it back, with `toldOn()` |
| Phone codes | The `my-phone` function, which asks Twilio | Every number gets the code `123456`, and nothing is sent |
| Google and Apple sign-in | Supabase sign-in | The test people in `supabase/seed.sql`. Tests give someone a made-up Google or Apple account with `signedInWith(newAccount())` |

**Never send these two files to a hosted server.** Choose it once with `npx supabase link`, then use `npx supabase db push --remote`, which applies only the migrations. Without `--remote`, it changes the local server instead. Don't add `--include-seed`, and don't run `supabase config push` or `supabase db reset --remote`: together they would create accounts with known passwords and phone codes anyone can guess. Turn off email and password sign-in there too, and leave phone sign-in off. Without `supabase/seed.sql`, a hosted server has no fixed code to accept, whatever its other settings.

The words that Asks can't include are kept in the database: see [Banned words](docs/banned-words.md) to change them.

Functions are sent separately: `npx supabase functions deploy my-picture my-phone --no-verify-jwt`, because they check who is signed in themselves. Phone codes also need a Twilio account: see [Phone codes](docs/phone-codes.md). Push notifications need an Expo account: see [Notifications](docs/notifications.md). To make the founder an admin and put the admin page online, see [The admin page](docs/admin-page.md).

## Layout

| Path | Holds |
|---|---|
| `src/app` | Screens; each file is a route |
| `src/server/operations.ts` | Everything the app can ask the server to do, apart from signing in (`src/auth`) |
| `src/asks` | How Asks and Join Requests are shown, loading and filtering the Feed, and the form for posting or editing an Ask |
| `src/chats` | How chats are shown, hearing at once when one changes or the person is suspended, banned or let back in, and messages on their way |
| `src/notifications` | Offering notifications, telling the server about the phone, and opening the right screen when one is tapped ([Notifications](docs/notifications.md)) |
| `src/profile` | Whether someone has a profile, or is suspended or banned, which decides the screens they can reach, the fields for filling one in, choosing a picture, asking for one where it's needed, opening Social Links, and blocking someone |
| `src/reports` | Ways to report a profile, an Ask or a message |
| `src/theme.ts` | The palette and fonts |
| `supabase/migrations` | The server's tables and operations, and who may get which files |
| `supabase/functions` | What the database can't do itself: `my-picture` makes the two copies of a profile picture and deletes old ones, and `my-phone` sends and checks phone codes |
| `admin` | The admin page, a small website apart from the app. It shares the server's types and how Asks are described |
| `tests` | Server and app tests |
