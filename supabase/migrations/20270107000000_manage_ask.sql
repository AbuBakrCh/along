alter table public.asks
  -- Null unless its Asker has closed it.
  add column closed_at timestamptz,
  -- Null unless its Asker has renewed it.
  add column renewed_at timestamptz;

create type public.ask_status as enum ('Active', 'Closed', 'Past', 'Expired');

-- When an Ongoing Ask leaves the Feed unless it's renewed. Null for a One-off Ask.
create function rules.ask_expires_at(ask public.asks)
returns timestamptz
language sql stable set search_path = ''
as $$
  select case when ask.kind = 'Ongoing' then
    coalesce(ask.renewed_at, ask.posted_at) + interval '14 days'
  end;
$$;

-- Where an Ask is in its life. Only an Active one can be in the Feed.
create function rules.ask_status(ask public.asks)
returns public.ask_status
language sql stable set search_path = ''
as $$
  select case
    when ask.closed_at is not null then 'Closed'
    when ask.kind = 'One-off' and ask.starts_at <= outside.now() then 'Past'
    when rules.ask_expires_at(ask) <= outside.now() then 'Expired'
    else 'Active'
  end::public.ask_status;
$$;

-- The signed-in person's own Ask, if it can still be changed. Nothing else can change
-- it until this transaction ends. Anything an Asker does to an Ask must start here.
create function rules.my_ask_to_change(ask_id uuid)
returns public.asks
language plpgsql set search_path = ''
as $$
declare
  ask public.asks;
begin
  select a.* into ask from public.asks a
  where a.ask_id = my_ask_to_change.ask_id and a.asker_id = (select auth.uid())
  for update;

  -- The same for someone else's Ask as for none, so nobody learns which it is.
  if not found then
    raise exception 'This Ask isn’t available.';
  elsif rules.ask_status(ask) = 'Closed' then
    raise exception 'This Ask is closed.';
  elsif rules.ask_status(ask) = 'Past' then
    raise exception 'This Ask has already started.';
  end if;
  return ask;
end
$$;

-- How many Buddies an Ask has now. Nobody can be accepted yet, so none: whatever adds
-- Buddies must count them here.
create function rules.buddy_count(ask_id uuid)
returns integer
language sql stable set search_path = ''
as $$ select 0 $$;

drop trigger check_new_ask on public.asks;
drop function rules.check_new_ask();

-- As before, but for edited Asks too, and keeping room for the Buddies already accepted.
-- Every Ask is tidied and checked here. The app shows these messages to people as they are.
create function rules.check_ask()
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
  elsif new.buddies_needed < rules.buddy_count(new.ask_id) then
    raise exception 'You’ve already accepted % Buddies, so you can’t ask for fewer.',
      rules.buddy_count(new.ask_id);
  end if;
  return new;
end
$$;

create trigger check_ask before insert or update of
  title, category, kind, starts_at, online, neighbourhood, buddies_needed, details, who_pays,
  youngest_age, oldest_age, same_gender
  on public.asks
  for each row execute function rules.check_ask();

-- Refuses an Ask that would become a person's fourth active one, by any route.
create function rules.limit_active_asks()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if rules.ask_status(new) <> 'Active' then return new; end if;
  if tg_op = 'UPDATE' and rules.ask_status(old) = 'Active' then return new; end if;

  -- One at a time for each person, or two at once could both be let through.
  perform from public.profiles p where p.person_id = new.asker_id for no key update;
  if (
    select count(*) from public.asks a
    where a.asker_id = new.asker_id and a.ask_id <> new.ask_id and rules.ask_status(a) = 'Active'
  ) >= 3 then
    raise exception 'You can have up to 3 active Asks. Close one first.';
  end if;
  return new;
end
$$;
-- Runs after check_ask, as triggers go by name, so the Ask is already tidied.
create trigger limit_active_asks before insert or update on public.asks
  for each row execute function rules.limit_active_asks();

-- Replaces everything the Asker filled in: whatever is left out is cleared. Nobody is
-- removed, even if new limits would leave them out. Once there are Buddies,
-- rules.may_receive must let them keep receiving the Ask.
create function public.edit_ask(
  ask_id uuid,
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
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform rules.my_ask_to_change(edit_ask.ask_id);
  if not rules.has_picture() then
    raise exception 'Add a picture before you edit an Ask.';
  end if;

  update public.asks a set
    title = edit_ask.title,
    category = edit_ask.category,
    kind = edit_ask.kind,
    -- Becoming Ongoing starts its 14 days, however long ago it was posted.
    renewed_at = case
      when a.kind = 'One-off' and edit_ask.kind = 'Ongoing' then outside.now()
      else a.renewed_at
    end,
    starts_at = edit_ask.starts_at,
    online = edit_ask.online,
    neighbourhood = edit_ask.neighbourhood,
    buddies_needed = edit_ask.buddies_needed,
    details = edit_ask.details,
    who_pays = edit_ask.who_pays,
    youngest_age = edit_ask.youngest_age,
    oldest_age = edit_ask.oldest_age,
    same_gender = edit_ask.same_gender
  where a.ask_id = edit_ask.ask_id;

  delete from public.ask_meeting_points m where m.ask_id = edit_ask.ask_id;
  insert into public.ask_meeting_points (ask_id, meeting_point)
  values (edit_ask.ask_id, edit_ask.meeting_point);
end
$$;
grant execute on function public.edit_ask to authenticated;

-- Takes an Ask out of the Feed for good.
create function public.close_ask(ask_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform rules.my_ask_to_change(close_ask.ask_id);
  update public.asks a set closed_at = outside.now() where a.ask_id = close_ask.ask_id;
end
$$;
grant execute on function public.close_ask to authenticated;

-- Gives an Ongoing Ask another 14 days in the Feed from now, whether or not it has left.
create function public.renew_ask(ask_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  ask public.asks := rules.my_ask_to_change(renew_ask.ask_id);
begin
  if not rules.has_picture() then
    raise exception 'Add a picture before you renew an Ask.';
  elsif ask.kind <> 'Ongoing' then
    raise exception 'Only an Ongoing Ask can be renewed.';
  end if;
  update public.asks a set renewed_at = outside.now() where a.ask_id = renew_ask.ask_id;
end
$$;
grant execute on function public.renew_ask to authenticated;

-- As before, but without the Asks that are closed or need renewing.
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
    and rules.ask_status(a) = 'Active'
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

-- As before, but with its status. One Ask's page, for anyone its limits let receive it.
-- To anyone else it looks as if there is no such Ask. The Asker's id is
-- here so their profile can be opened.
create function public.get_ask(ask_id uuid)
returns table (
  ask_id uuid,
  title text,
  category public.category,
  kind public.ask_kind,
  status public.ask_status,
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
  select a.ask_id, a.title, a.category, a.kind, rules.ask_status(a), a.starts_at, a.online,
    a.neighbourhood, a.buddies_needed, a.details, a.who_pays, a.youngest_age, a.oldest_age,
    a.same_gender, a.asker_id,
    p.first_name, rules.age(p.date_of_birth), rules.picture_to_show(p.picture_id),
    case when a.asker_id <> me.person_id then rules.km_between(me.neighbourhood, a.neighbourhood) end
  from public.asks a
  join public.profiles p on p.person_id = a.asker_id
  -- No row, and so no Ask, for someone without a profile.
  join public.profiles me on me.person_id = (select auth.uid())
  where a.ask_id = get_ask.ask_id and rules.may_receive(a, me);
$$;
grant execute on function public.get_ask to authenticated;

drop function public.get_my_asks();

-- The Asks the signed-in person posted, newest first, including those no longer in the Feed. Only
-- someone with a profile can have any.
create function public.get_my_asks()
returns table (
  ask_id uuid,
  title text,
  category public.category,
  kind public.ask_kind,
  status public.ask_status,
  starts_at timestamptz,
  online boolean,
  neighbourhood text,
  buddies_needed integer,
  -- Null for a One-off Ask.
  expires_at timestamptz
)
language sql stable security definer set search_path = ''
as $$
  select a.ask_id, a.title, a.category, a.kind, rules.ask_status(a), a.starts_at, a.online,
    a.neighbourhood, a.buddies_needed, rules.ask_expires_at(a)
  from public.asks a
  where a.asker_id = (select auth.uid())
  order by a.posted_at desc, a.ask_id;
$$;
grant execute on function public.get_my_asks to authenticated;
