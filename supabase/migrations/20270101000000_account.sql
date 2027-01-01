-- The app can use only what is granted to it by name. Without this, Supabase
-- opens every new table and function in public to everyone, signed in or not.
alter default privileges for role postgres revoke execute on functions from public;
alter default privileges for role postgres in schema public
  revoke all on functions from anon, authenticated, service_role;
alter default privileges for role postgres in schema public
  revoke all on tables from anon, authenticated, service_role;
alter default privileges for role postgres in schema public
  revoke all on sequences from anon, authenticated, service_role;

-- Everything the server needs from the outside world goes through this schema,
-- which the app can't reach. Locally, supabase/seed.sql swaps in stand-ins.
create schema outside;

-- Use this instead of now() in every rule about time, so tests can set the clock.
create function outside.now()
returns timestamptz
language sql stable set search_path = ''
as $$ select pg_catalog.now() $$;

create function outside.send_push(phone_token text, title text, body text, data jsonb default '{}')
returns void
language plpgsql set search_path = ''
as $$
begin
  raise exception 'Push notifications are not set up yet';
end
$$;

create function public.get_my_account()
returns table (email text, server_time timestamptz)
language sql stable security definer set search_path = ''
as $$
  select u.email::text, outside.now() from auth.users u where u.id = (select auth.uid());
$$;
grant execute on function public.get_my_account() to authenticated;
