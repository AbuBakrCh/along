# The admin page

A private web page for reviewing reports. It lists open reports, oldest first, with a copy of what was reported, and marks any that have waited more than 24 hours. From it, an admin can dismiss a report, and remove or restore an Ask.

The page itself holds nothing secret: anyone who finds its address sees only a sign-in button. The server refuses every operation for admins to anyone who isn't one.

## Using it locally

With the local server running, run `npm run admin` and open http://localhost:5180. **Continue with Google** signs in as a test admin, `admin@along.test`.

A local server made before the admin page existed has no test admin. The simplest way to get one is `npm run server:reset`, which wipes its data.

## Becoming an admin

Nothing in Along can make someone an admin, so that nobody can do it to themselves. The founder does it by hand, in the live Supabase project:

1. Sign in to Along once with your own Google account, so that the server has an account for you.
2. In the **SQL Editor**, run this with your own address, then check that it says one row was added:

   ```sql
   insert into public.admins (person_id)
   select id from auth.users where email = 'you@example.com'
   returning person_id;
   ```

To stop someone being an admin, which takes effect at once:

```sql
delete from public.admins
where person_id = (select id from auth.users where email = 'you@example.com');
```

An admin can read what people have reported, so turn on 2-step verification for that Google account, and for the Supabase one.

## Putting it online

Not done yet. It needs the live Supabase project and real Google sign-in, which don't exist yet either.

1. Connect Google sign-in. Until then, `signIn` in `admin/server.ts` says that it isn't set up, as the app does.
2. Build the page with the live project's address and its **publishable** key, which is safe to show. Never use the secret key.

   ```sh
   EXPO_PUBLIC_SUPABASE_URL=https://<project>.supabase.co \
   EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<publishable key> \
   npm run admin:build
   ```

3. Put the files in `admin/dist` on any host for static websites, over https.
4. In the live Supabase project, add the page's address under **Authentication > URL Configuration > Redirect URLs**.
5. Check that someone who isn't an admin is told so, and sees no reports.

## Adding to it

- Start every new operation for admins with `perform rules.require_admin();` and its name with `admin_`. Typechecking then fails until `tests/server/admin-access.test.ts` tries it as someone who isn't an admin.
- Record what it does in `public.admin_actions`.
