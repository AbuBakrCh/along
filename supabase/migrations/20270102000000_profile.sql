-- Shared rules. The app can't reach this schema; operations in public use it.
create schema rules;

-- Dates of birth and "today" are judged by the calendar in Lahore.
create function rules.today()
returns date
language sql stable set search_path = ''
as $$ select (outside.now() at time zone 'Asia/Karachi')::date $$;

create function rules.age(date_of_birth date)
returns integer
language sql stable set search_path = ''
as $$ select extract(year from age(rules.today(), date_of_birth))::integer $$;

create type public.gender as enum ('Woman', 'Man', 'Other');

-- The fixed Categories, in the order they are shown.
create type public.category as enum (
  'Study', 'Sports', 'Esports', 'Trips', 'Events & Screenings', 'Shopping', 'Business'
);

-- Each position is roughly the middle of the neighbourhood.
create table public.neighbourhoods (
  name text primary key,
  latitude double precision not null,
  longitude double precision not null
);
alter table public.neighbourhoods enable row level security;

insert into public.neighbourhoods (name, latitude, longitude) values
  ('Anarkali', 31.568, 74.310),
  ('Askari 10', 31.546, 74.386),
  ('Bahria Town', 31.366, 74.180),
  ('Cantt', 31.530, 74.380),
  ('Cavalry Ground', 31.502, 74.369),
  ('DHA Phases 1–4', 31.476, 74.385),
  ('DHA Phases 5–8', 31.472, 74.435),
  ('Faisal Town', 31.477, 74.305),
  ('Garden Town', 31.506, 74.323),
  ('Garhi Shahu', 31.562, 74.349),
  ('Green Town', 31.432, 74.307),
  ('Gulberg', 31.512, 74.348),
  ('Gulshan-e-Ravi', 31.549, 74.281),
  ('Harbanspura', 31.575, 74.425),
  ('Ichhra', 31.531, 74.319),
  ('Iqbal Town', 31.511, 74.288),
  ('Islampura', 31.565, 74.295),
  ('Johar Town', 31.466, 74.275),
  ('Lake City', 31.354, 74.253),
  ('Model Town', 31.484, 74.325),
  ('Mughalpura', 31.565, 74.379),
  ('Muslim Town', 31.514, 74.315),
  ('Paragon City', 31.530, 74.453),
  ('Raiwind', 31.244, 74.214),
  ('Sabzazar', 31.522, 74.270),
  ('Samanabad', 31.540, 74.302),
  ('Shadman', 31.537, 74.329),
  ('Shahdara', 31.620, 74.291),
  ('Thokar Niaz Baig', 31.474, 74.242),
  ('Township', 31.457, 74.320),
  ('Valencia', 31.407, 74.258),
  ('Walled City', 31.583, 74.318),
  ('Wapda Town', 31.433, 74.264);

create table public.profiles (
  person_id uuid primary key references auth.users (id) on delete cascade,
  first_name text not null,
  date_of_birth date not null,
  gender public.gender not null,
  neighbourhood text not null references public.neighbourhoods (name),
  interests public.category[] not null,
  bio text not null default '',
  created_at timestamptz not null default outside.now()
);
alter table public.profiles enable row level security;

-- Every profile is tidied and checked here, however it is written. The app shows
-- these messages to people as they are.
create function rules.check_profile()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.first_name := regexp_replace(new.first_name, '^\s+|\s+$', '', 'g');
  new.bio := regexp_replace(new.bio, '^\s+|\s+$', '', 'g');
  new.interests := array(
    select distinct i from unnest(new.interests) i where i is not null order by i
  );

  if coalesce(new.first_name, '') = '' then
    raise exception 'Enter your first name.';
  elsif char_length(new.first_name) > 50 then
    raise exception 'Use 50 characters or fewer for your first name.';
  elsif new.date_of_birth between rules.today() - interval '120 years' and rules.today() is not true then
    raise exception 'Enter your real date of birth.';
  elsif rules.age(new.date_of_birth) < 18 then
    raise exception 'You need to be 18 or older to use Along.';
  elsif not exists (select from public.neighbourhoods n where n.name = new.neighbourhood) then
    raise exception 'Choose a neighbourhood from the list.';
  elsif cardinality(new.interests) = 0 then
    raise exception 'Choose at least one interest.';
  elsif char_length(new.bio) > 300 then
    raise exception 'Use 300 characters or fewer for your bio.';
  end if;
  return new;
end
$$;
create trigger check_profile before insert or update on public.profiles
  for each row execute function rules.check_profile();

create function public.create_my_profile(
  first_name text,
  date_of_birth date,
  gender public.gender,
  neighbourhood text,
  interests public.category[]
)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.profiles (person_id, first_name, date_of_birth, gender, neighbourhood, interests)
  values ((select auth.uid()), first_name, date_of_birth, gender, neighbourhood, interests);
exception
  when unique_violation then raise exception 'You already have a profile.';
end
$$;

-- Only ever the person's own profile, so it includes their date of birth.
create function public.get_my_profile()
returns table (
  first_name text,
  date_of_birth date,
  age integer,
  gender public.gender,
  neighbourhood text,
  interests public.category[],
  bio text
)
language sql stable security definer set search_path = ''
as $$
  select p.first_name, p.date_of_birth, rules.age(p.date_of_birth), p.gender, p.neighbourhood,
    p.interests, p.bio
  from public.profiles p
  where p.person_id = (select auth.uid());
$$;

grant execute on function public.create_my_profile, public.get_my_profile to authenticated;

-- Anything that shows someone Asks or other people must check this first.
create function rules.has_profile()
returns boolean
language sql stable set search_path = ''
as $$ select exists (select from public.profiles p where p.person_id = (select auth.uid())) $$;

-- What other people may know about someone. People can't be listed or searched
-- (ADR-0001), so this needs the id of one person.
create function public.get_profile(person_id uuid)
returns table (
  first_name text,
  age integer,
  gender public.gender,
  neighbourhood text,
  interests public.category[],
  bio text
)
language sql stable security definer set search_path = ''
as $$
  select p.first_name, rules.age(p.date_of_birth), p.gender, p.neighbourhood, p.interests, p.bio
  from public.profiles p
  where p.person_id = get_profile.person_id and rules.has_profile();
$$;
grant execute on function public.get_profile to authenticated;

-- Gender and date of birth are left out on purpose: they can't be changed.
create function public.update_my_profile(
  first_name text,
  neighbourhood text,
  interests public.category[],
  bio text
)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  update public.profiles p
  set first_name = update_my_profile.first_name,
    neighbourhood = update_my_profile.neighbourhood,
    interests = update_my_profile.interests,
    bio = coalesce(update_my_profile.bio, '')
  where p.person_id = (select auth.uid());
  if not found then
    raise exception 'Create your profile first.';
  end if;
end
$$;
grant execute on function public.update_my_profile to authenticated;

create function public.get_neighbourhoods()
returns table (name text, latitude double precision, longitude double precision)
language sql stable security definer set search_path = ''
as $$ select n.name, n.latitude, n.longitude from public.neighbourhoods n order by n.name $$;
grant execute on function public.get_neighbourhoods to authenticated;
