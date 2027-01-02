-- Local server only: a hosted server must never run this file.

-- Test people, used by the stand-ins for Google and Apple sign-in in the app
-- (src/auth/sign-in.ts) and on the admin page (admin/server.ts). Auth can't read null
-- in the four token columns.
with people as (
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change, email_change_token_new
  )
  select
    '00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated',
    email, extensions.crypt('local-only', extensions.gen_salt('bf')), now(),
    '{"provider": "email", "providers": ["email"]}', '{}', now(), now(),
    '', '', '', ''
  from unnest(array['sara@along.test', 'bilal@along.test', 'admin@along.test']) as email
  returning id, email
)
insert into auth.identities (
  provider_id, user_id, provider, identity_data, last_sign_in_at, created_at, updated_at
)
select id::text, id, 'email', jsonb_build_object('sub', id, 'email', email), now(), now(), now()
from people;

-- As the founder is made one on a hosted server (docs/admin-page.md).
insert into public.admins (person_id) select id from auth.users where email = 'admin@along.test';

-- Stand-ins for the outside world. Only tests can use the public functions.
create schema stand_ins;

-- Stopped clocks. Each test file that runs beside others has its own, which its requests name in a
-- header. A request without the header uses the one named ''.
create table stand_ins.clocks (
  name text primary key,
  stopped_at timestamptz not null
);

create function stand_ins.clock_name()
returns text
language sql stable set search_path = ''
as $$
  select coalesce(
    nullif(current_setting('request.headers', true), '')::json ->> 'x-stand-in-clock', ''
  )
$$;

create or replace function outside.now()
returns timestamptz
language sql stable security definer set search_path = ''
as $$
  select coalesce(
    (select c.stopped_at from stand_ins.clocks c where c.name = (select stand_ins.clock_name())),
    pg_catalog.now()
  )
$$;

-- With no moment, the clock runs normally again.
create function public.stand_in_set_clock(moment timestamptz default null)
returns void
language sql security definer set search_path = ''
as $$
  delete from stand_ins.clocks c where c.name = stand_ins.clock_name();
  insert into stand_ins.clocks select stand_ins.clock_name(), moment where moment is not null;
$$;

create or replace function outside.fixed_phone_code()
returns text
language sql stable set search_path = ''
as $$ select '123456' $$;

create table stand_ins.pushes (
  id bigint generated always as identity primary key,
  phone_token text not null,
  title text not null,
  body text not null,
  data jsonb not null
);

create or replace function outside.send_push(phone_token text, title text, body text, data jsonb default '{}')
returns void
language sql security definer set search_path = ''
as $$
  insert into stand_ins.pushes (phone_token, title, body, data)
  values (phone_token, title, body, data);
$$;

-- Lets the push stand-in be tested before anything in Along sends a push.
create function public.stand_in_send_push(phone_token text, title text, body text)
returns void
language sql security definer set search_path = ''
as $$ select outside.send_push(phone_token, title, body); $$;

create function public.stand_in_sent_pushes(phone_token text)
returns table (title text, body text, data jsonb)
language sql stable security definer set search_path = ''
as $$
  select p.title, p.body, p.data
  from stand_ins.pushes p
  where p.phone_token = stand_in_sent_pushes.phone_token
  order by p.id;
$$;

-- Nothing in Along can make someone an admin, so tests need a way.
create function public.stand_in_make_admin(person_id uuid)
returns void
language sql security definer set search_path = ''
as $$ insert into public.admins (person_id) values (stand_in_make_admin.person_id) $$;

-- Gives someone a Google or Apple account, which Auth keeps like this once they've signed in with it.
create function public.stand_in_connect(person_id uuid, provider text, provider_id text)
returns void
language sql security definer set search_path = ''
as $$
  insert into auth.identities (
    provider_id, user_id, provider, identity_data, last_sign_in_at, created_at, updated_at
  )
  values (
    provider_id, person_id, provider, jsonb_build_object('sub', provider_id), now(), now(), now()
  )
$$;

-- Reports, and what admins did, outlive everyone in them, so tests have to clear up those of the people
-- they made.
create function public.stand_in_forget_reports(person_id uuid)
returns void
language sql security definer set search_path = ''
as $$
  delete from public.identity_marks m where m.person_id = stand_in_forget_reports.person_id;
  delete from public.restrictions r
  where stand_in_forget_reports.person_id in (
    r.person_id,
    (select a.admin_id from public.admin_actions a where a.admin_action_id = r.admin_action_id)
  );
  delete from public.reports r
  where stand_in_forget_reports.person_id in (
    r.reporter_id, r.author_id,
    (select a.admin_id from public.admin_actions a where a.admin_action_id = r.review_action_id)
  );
  delete from public.admin_actions a where a.admin_id = stand_in_forget_reports.person_id;
$$;

-- Adds to the banned words, which nothing in Along can do. Every test shares the list, so they add only
-- made-up words that nothing else says, and take them out again.
create function public.stand_in_ban_word(word text)
returns void
language sql security definer set search_path = ''
as $$ insert into rules.banned_words (word) values (stand_in_ban_word.word) $$;

create function public.stand_in_allow_word(word text)
returns void
language sql security definer set search_path = ''
as $$ delete from rules.banned_words w where w.word = stand_in_allow_word.word $$;

grant execute on function
  public.stand_in_set_clock, public.stand_in_send_push, public.stand_in_sent_pushes,
  public.stand_in_make_admin, public.stand_in_connect, public.stand_in_forget_reports,
  public.stand_in_ban_word, public.stand_in_allow_word
to service_role;
