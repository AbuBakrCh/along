-- Who an Ask is limited to. Nobody else may receive it by any route.
alter table public.asks
  -- Either is null if the Asker set no limit at that end.
  add column youngest_age integer,
  add column oldest_age integer,
  -- Only the Asker's own gender can be chosen, so it isn't stored.
  add column same_gender boolean not null default false;

-- Whether an Ask's limits let someone receive it. Its Asker always may. Anything that
-- gives people Asks, or lets them act on one, must check this.
create function rules.may_receive(ask public.asks, person public.profiles)
returns boolean
language sql stable set search_path = ''
as $$
  select ask.asker_id = person.person_id or (
    (ask.youngest_age is null or rules.age(person.date_of_birth) >= ask.youngest_age)
    and (ask.oldest_age is null or rules.age(person.date_of_birth) <= ask.oldest_age)
    and (not ask.same_gender or person.gender = (
      select asker.gender from public.profiles asker where asker.person_id = ask.asker_id
    ))
  );
$$;

-- As before, but checking the age range too.
create or replace function rules.check_new_ask()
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
  elsif least(new.youngest_age, new.oldest_age) < 18 then
    raise exception 'Choose ages of 18 or over.';
  elsif new.youngest_age > new.oldest_age then
    raise exception 'The youngest age can’t be higher than the oldest.';
  end if;
  return new;
end
$$;

drop function public.post_ask;

-- As before, but with limits.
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
  who_pays public.who_pays default null,
  youngest_age integer default null,
  oldest_age integer default null,
  same_gender boolean default false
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
    who_pays, youngest_age, oldest_age, same_gender
  )
  values (
    (select auth.uid()), title, category, kind, starts_at, online, neighbourhood, buddies_needed,
    details, who_pays, youngest_age, oldest_age, same_gender
  )
  returning ask_id into new_id;

  insert into public.ask_meeting_points (ask_id, meeting_point) values (new_id, meeting_point);
  return new_id;
end
$$;
grant execute on function public.post_ask to authenticated;

-- As before, but without the Asks whose limits leave the person out.
create or replace function public.get_feed(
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
    and rules.may_receive(a, me)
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

drop function public.get_ask(uuid);

-- One Ask's page, for anyone its limits let receive it. To anyone else it looks as if
-- there is no such Ask. The Asker's id is here so their profile can be opened.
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
  youngest_age integer,
  oldest_age integer,
  same_gender boolean,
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
    a.buddies_needed, a.details, a.who_pays, a.youngest_age, a.oldest_age, a.same_gender, a.asker_id,
    p.first_name, rules.age(p.date_of_birth), rules.picture_to_show(p.picture_id),
    case when a.asker_id <> me.person_id then rules.km_between(me.neighbourhood, a.neighbourhood) end
  from public.asks a
  join public.profiles p on p.person_id = a.asker_id
  -- No row, and so no Ask, for someone without a profile.
  join public.profiles me on me.person_id = (select auth.uid())
  where a.ask_id = get_ask.ask_id and rules.may_receive(a, me);
$$;
grant execute on function public.get_ask to authenticated;
