create type public.ask_kind as enum ('One-off', 'Ongoing');
create type public.who_pays as enum ('Each pays their own', 'Split', 'Free');

create table public.asks (
  ask_id uuid primary key default gen_random_uuid(),
  asker_id uuid not null references public.profiles (person_id) on delete cascade,
  title text not null,
  category public.category not null,
  kind public.ask_kind not null,
  -- Only a One-off Ask has one.
  starts_at timestamptz,
  online boolean not null,
  -- Only an Ask that isn't online has one.
  neighbourhood text references public.neighbourhoods (name),
  buddies_needed integer not null,
  details text not null default '',
  -- Null if the Asker didn't say.
  who_pays public.who_pays,
  posted_at timestamptz not null default outside.now()
);
alter table public.asks enable row level security;
create index on public.asks (asker_id);

-- Apart from the Ask itself, so that nothing showing Asks can give it away.
-- Only get_meeting_point returns it.
create table public.ask_meeting_points (
  ask_id uuid primary key references public.asks (ask_id) on delete cascade,
  meeting_point text not null
);
alter table public.ask_meeting_points enable row level security;

-- Tidies and checks every meeting point. Leaves out a blank one, and one for an
-- Online Ask, which has nowhere to meet.
create function rules.check_meeting_point()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.meeting_point := regexp_replace(new.meeting_point, '^\s+|\s+$', '', 'g');
  if coalesce(new.meeting_point, '') = ''
    or exists (select from public.asks a where a.ask_id = new.ask_id and a.online) then
    return null;
  elsif char_length(new.meeting_point) > 200 then
    raise exception 'Use 200 characters or fewer for the meeting point.';
  end if;
  return new;
end
$$;
create trigger check_meeting_point before insert on public.ask_meeting_points
  for each row execute function rules.check_meeting_point();

-- Every new Ask is tidied and checked here. The app shows these messages to
-- people as they are.
create function rules.check_new_ask()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.title := regexp_replace(new.title, '^\s+|\s+$', '', 'g');
  new.details := regexp_replace(coalesce(new.details, ''), '^\s+|\s+$', '', 'g');
  if new.kind = 'Ongoing' then new.starts_at := null; end if;
  if new.online then new.neighbourhood := null; end if;

  if coalesce(new.title, '') = '' then
    raise exception 'Say what you want company for.';
  elsif char_length(new.title) > 60 then
    raise exception 'Use 60 characters or fewer for what you want company for.';
  elsif new.category is null then
    raise exception 'Choose a Category.';
  elsif new.kind is null then
    raise exception 'Choose One-off or Ongoing.';
  elsif new.kind = 'One-off'
    and (new.starts_at > outside.now() and isfinite(new.starts_at)) is not true then
    raise exception 'Choose a date and time in the future.';
  elsif new.online is null or (not new.online and new.neighbourhood is null) then
    raise exception 'Choose a neighbourhood or Online.';
  elsif not new.online
    and not exists (select from public.neighbourhoods n where n.name = new.neighbourhood) then
    raise exception 'Choose a neighbourhood from the list.';
  elsif new.buddies_needed between 1 and 10 is not true then
    raise exception 'Choose between 1 and 10 Buddies.';
  elsif char_length(new.details) > 1000 then
    raise exception 'Use 1,000 characters or fewer for the details.';
  end if;
  return new;
end
$$;
create trigger check_new_ask before insert on public.asks
  for each row execute function rules.check_new_ask();

-- Gives the new Ask's id. Only for people with a picture.
create function public.post_ask(
  title text,
  category public.category,
  kind public.ask_kind,
  online boolean,
  starts_at timestamptz default null,
  neighbourhood text default null,
  buddies_needed integer default 1,
  details text default '',
  meeting_point text default null,
  who_pays public.who_pays default null
)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  new_id uuid;
begin
  if not rules.has_profile() then
    raise exception 'Create your profile first.';
  elsif not rules.has_picture() then
    raise exception 'Add a picture before you post an Ask.';
  end if;

  insert into public.asks (
    asker_id, title, category, kind, starts_at, online, neighbourhood, buddies_needed, details,
    who_pays
  )
  values (
    (select auth.uid()), title, category, kind, starts_at, online, neighbourhood, buddies_needed,
    details, who_pays
  )
  returning ask_id into new_id;

  insert into public.ask_meeting_points (ask_id, meeting_point) values (new_id, meeting_point);
  return new_id;
end
$$;
grant execute on function public.post_ask to authenticated;

-- Someone else's picture, or null for people without a picture of their own, who
-- aren't told about anyone's. Anything giving out a picture's id must use this.
create function rules.picture_to_show(picture_id uuid)
returns uuid
language sql stable set search_path = ''
as $$ select case when rules.has_picture() then picture_id end $$;

-- As before, but using the rule above.
create or replace function public.get_profile(person_id uuid)
returns table (
  first_name text,
  age integer,
  gender public.gender,
  neighbourhood text,
  interests public.category[],
  bio text,
  picture_id uuid
)
language sql stable security definer set search_path = ''
as $$
  select p.first_name, rules.age(p.date_of_birth), p.gender, p.neighbourhood, p.interests, p.bio,
    rules.picture_to_show(p.picture_id)
  from public.profiles p
  where p.person_id = get_profile.person_id and rules.has_profile();
$$;

-- The Asks someone could join, soonest first, then Ongoing ones, newest first.
create function public.get_feed()
returns table (
  ask_id uuid,
  title text,
  category public.category,
  kind public.ask_kind,
  starts_at timestamptz,
  online boolean,
  neighbourhood text,
  buddies_needed integer,
  asker_first_name text,
  asker_picture_id uuid
)
language sql stable security definer set search_path = ''
as $$
  select a.ask_id, a.title, a.category, a.kind, a.starts_at, a.online, a.neighbourhood,
    a.buddies_needed, p.first_name, rules.picture_to_show(p.picture_id)
  from public.asks a
  join public.profiles p on p.person_id = a.asker_id
  where rules.has_profile()
    and a.asker_id <> (select auth.uid())
    and (a.kind = 'Ongoing' or a.starts_at > outside.now())
  order by a.starts_at nulls last, a.posted_at desc, a.ask_id;
$$;
grant execute on function public.get_feed to authenticated;

-- One Ask's page. The Asker's id is here so their profile can be opened.
create function public.get_ask(ask_id uuid)
returns table (
  ask_id uuid,
  title text,
  category public.category,
  kind public.ask_kind,
  starts_at timestamptz,
  online boolean,
  neighbourhood text,
  buddies_needed integer,
  details text,
  who_pays public.who_pays,
  asker_id uuid,
  asker_first_name text,
  asker_age integer,
  asker_picture_id uuid
)
language sql stable security definer set search_path = ''
as $$
  select a.ask_id, a.title, a.category, a.kind, a.starts_at, a.online, a.neighbourhood,
    a.buddies_needed, a.details, a.who_pays, a.asker_id, p.first_name, rules.age(p.date_of_birth),
    rules.picture_to_show(p.picture_id)
  from public.asks a
  join public.profiles p on p.person_id = a.asker_id
  where a.ask_id = get_ask.ask_id and rules.has_profile();
$$;
grant execute on function public.get_ask to authenticated;

-- The Asks the signed-in person posted, newest first, including past ones. Only
-- someone with a profile can have any.
create function public.get_my_asks()
returns table (
  ask_id uuid,
  title text,
  category public.category,
  kind public.ask_kind,
  starts_at timestamptz,
  online boolean,
  neighbourhood text,
  buddies_needed integer
)
language sql stable security definer set search_path = ''
as $$
  select a.ask_id, a.title, a.category, a.kind, a.starts_at, a.online, a.neighbourhood,
    a.buddies_needed
  from public.asks a
  where a.asker_id = (select auth.uid())
  order by a.posted_at desc, a.ask_id;
$$;
grant execute on function public.get_my_asks to authenticated;

-- Null if there is none, or if it isn't for this person: only the Asker may have it.
create function public.get_meeting_point(ask_id uuid)
returns text
language sql stable security definer set search_path = ''
as $$
  select m.meeting_point
  from public.ask_meeting_points m
  join public.asks a on a.ask_id = m.ask_id
  where m.ask_id = get_meeting_point.ask_id and a.asker_id = (select auth.uid());
$$;
grant execute on function public.get_meeting_point to authenticated;
