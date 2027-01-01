# Expo and Supabase as the foundation

Along is built with Expo (React Native, TypeScript) on a hosted Supabase backend. A very small team needs one codebase for Android and iOS, plus login, distance search, live chat and photo storage at low running cost. We considered Flutter, but TypeScript lets the app and the admin page share a language. Supabase runs on standard Postgres, which leaves a way out if we outgrow the hosted service.
