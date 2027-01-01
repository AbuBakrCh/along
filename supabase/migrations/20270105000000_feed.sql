-- The calendar day in Lahore at some moment.
create function rules.day_in_lahore(moment timestamptz)
returns date
language sql stable set search_path = ''
as $$ select (moment at time zone 'Asia/Karachi')::date $$;

-- As before, but using the rule above.
create or replace function rules.today()
returns date
language sql stable set search_path = ''
as $$ select rules.day_in_lahore(outside.now()) $$;

-- Between the middles of two neighbourhoods, in whole kilometres, so that nobody
-- learns more than roughly how far away an Ask is. Null if either is missing.
create function rules.km_between(one text, other text)
returns integer
language sql stable set search_path = ''
as $$
  select round(2 * 6371 * asin(sqrt(
    sind((b.latitude - a.latitude) / 2) ^ 2
    + cosd(a.latitude) * cosd(b.latitude) * sind((b.longitude - a.longitude) / 2) ^ 2
  )))::integer
  from public.neighbourhoods a, public.neighbourhoods b
  where a.name = one and b.name = other;
$$;

drop function public.get_feed();

create type public.feed_dates as enum ('Today', 'Next 7 days', 'Ongoing');

-- Where an Ask comes in a Feed: the fields are in order of importance, and lower
-- comes first.
create type rules.feed_position as (
  -- When the first part was loaded. The same for every Ask in one Feed.
  loaded_at timestamptz,
  not_today integer,
  -- The next two are 0 for today's Asks, which are only ordered by when they start.
  not_interest integer,
  distance_km integer,
  starts_at timestamptz,
  since_posted numeric,
  ask_id uuid
);

-- The Asks someone could join. Today's One-off Asks come first, soonest first. The
-- rest are ordered by matching interests, then distance, then how soon they happen.
-- Filters left null let everything through. There must never be one about the
-- Asker, such as their gender (ADR-0001).
--
-- It comes in parts. For the next part, pass the feed_position of the last Ask so far as
-- "after". Later parts keep to the day the first was loaded on, so that passing
-- midnight can't move an Ask to a part that has already been loaded.
create function public.get_feed(
  only_category public.category default null,
  -- Lets every Online Ask through.
  within_km integer default null,
  -- The next 7 days are on top of today.
  dates public.feed_dates default null,
  after text default null,
  page_size integer default 20
)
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
  asker_picture_id uuid,
  -- Null for an Online Ask.
  distance_km integer,
  -- What today's Asks are grouped under. Null for the rest.
  group_heading text,
  feed_position text
)
language sql stable security definer set search_path = ''
as $$
  select a.ask_id, a.title, a.category, a.kind, a.starts_at, a.online, a.neighbourhood,
    a.buddies_needed, p.first_name, rules.picture_to_show(p.picture_id), d.km,
    case
      when not t.is_today then null
      when extract(hour from f.loaded_at at time zone 'Asia/Karachi') < 17 then 'Today'
      else 'Tonight'
    end,
    o.feed_position::text
  from public.asks a
  join public.profiles p on p.person_id = a.asker_id
  -- No row, and so no Asks, for someone without a profile.
  join public.profiles me on me.person_id = (select auth.uid())
  cross join (
    select coalesce((get_feed.after::rules.feed_position).loaded_at, outside.now()) as loaded_at
  ) f
  cross join lateral (select rules.km_between(me.neighbourhood, a.neighbourhood) as km) d
  cross join lateral (
    select coalesce(
      rules.day_in_lahore(a.starts_at) = rules.day_in_lahore(f.loaded_at), false
    ) as is_today
  ) t
  cross join lateral (
    select row(
      f.loaded_at,
      case when t.is_today then 0 else 1 end,
      case when t.is_today or a.category = any (me.interests) then 0 else 1 end,
      case when t.is_today then 0 else coalesce(d.km, 0) end,
      coalesce(a.starts_at, 'infinity'),
      -extract(epoch from a.posted_at),
      a.ask_id
    )::rules.feed_position as feed_position
  ) o
  where a.asker_id <> me.person_id
    and (a.kind = 'Ongoing' or a.starts_at > outside.now())
    and (only_category is null or a.category = only_category)
    and (within_km is null or a.online or d.km <= within_km)
    and case dates
      when 'Today' then t.is_today
      when 'Next 7 days' then
        rules.day_in_lahore(a.starts_at) <= rules.day_in_lahore(f.loaded_at) + 7
      when 'Ongoing' then a.kind = 'Ongoing'
      else true
    end
    and (get_feed.after is null or o.feed_position > get_feed.after::rules.feed_position)
  order by o.feed_position
  limit least(page_size, 50);
$$;
grant execute on function public.get_feed to authenticated;

drop function public.get_ask(uuid);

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
  asker_picture_id uuid,
  -- Null for an Online Ask, and for the Asker.
  distance_km integer
)
language sql stable security definer set search_path = ''
as $$
  select a.ask_id, a.title, a.category, a.kind, a.starts_at, a.online, a.neighbourhood,
    a.buddies_needed, a.details, a.who_pays, a.asker_id, p.first_name, rules.age(p.date_of_birth),
    rules.picture_to_show(p.picture_id),
    case when a.asker_id <> me.person_id then rules.km_between(me.neighbourhood, a.neighbourhood) end
  from public.asks a
  join public.profiles p on p.person_id = a.asker_id
  -- No row, and so no Ask, for someone without a profile.
  join public.profiles me on me.person_id = (select auth.uid())
  where a.ask_id = get_ask.ask_id;
$$;
grant execute on function public.get_ask to authenticated;
