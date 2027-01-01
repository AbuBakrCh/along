-- In this order so that, of a person's Join Requests to an Ask sent at the same moment,
-- one still waiting or accepted comes before the withdrawn ones it followed.
create type public.join_request_status as enum ('Waiting', 'Accepted', 'Declined', 'Withdrawn');

create table public.join_requests (
  join_request_id uuid primary key default gen_random_uuid(),
  ask_id uuid not null references public.asks (ask_id) on delete cascade,
  requester_id uuid not null references public.profiles (person_id) on delete cascade,
  -- Only the Asker and the person who sent it may have this.
  message text not null,
  status public.join_request_status not null default 'Waiting',
  sent_at timestamptz not null default outside.now()
);
alter table public.join_requests enable row level security;
create index on public.join_requests (ask_id);
create unique index on public.join_requests (ask_id, requester_id) where status = 'Waiting';
create index on public.join_requests (requester_id, sent_at);

-- Gives the new Join Request's id. Only for people with a picture. The app shows these
-- messages to people as they are.
create function public.send_join_request(ask_id uuid, message text)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  me public.profiles;
  ask public.asks;
  new_id uuid;
begin
  select p.* into me from public.profiles p where p.person_id = (select auth.uid());
  if not found then
    raise exception 'Create your profile first.';
  elsif not rules.has_picture() then
    raise exception 'Add a picture before you send a Join Request.';
  end if;

  -- Its Asker can't change or close it until this is sent.
  select a.* into ask from public.asks a where a.ask_id = send_join_request.ask_id for share;
  -- The same for an Ask whose limits leave them out as for none, so nobody learns which it is.
  if not found or not rules.may_receive(ask, me) then
    raise exception 'This Ask isn’t available.';
  elsif ask.asker_id = me.person_id then
    raise exception 'This is your own Ask.';
  elsif rules.ask_status(ask) <> 'Active' then
    raise exception 'This Ask isn’t taking Join Requests any more.';
  end if;

  message := regexp_replace(coalesce(message, ''), '^\s+|\s+$', '', 'g');
  if message = '' then
    raise exception 'Say why you’d like to join.';
  elsif char_length(message) > 300 then
    raise exception 'Use 300 characters or fewer for your message.';
  end if;

  -- One at a time for each person, or two at once could both be let through.
  perform from public.profiles p where p.person_id = me.person_id for no key update;
  if exists (
    select from public.join_requests r
    where r.ask_id = ask.ask_id and r.requester_id = me.person_id and r.status = 'Waiting'
  ) then
    raise exception 'You already have a Join Request waiting for this Ask.';
  elsif (
    select count(*) from public.join_requests r
    where r.requester_id = me.person_id and rules.day_in_lahore(r.sent_at) = rules.today()
  ) >= 10 then
    raise exception 'You can send up to 10 Join Requests a day. Try again tomorrow.';
  end if;

  insert into public.join_requests (ask_id, requester_id, message)
  values (ask.ask_id, me.person_id, message)
  returning join_request_id into new_id;
  return new_id;
end
$$;
grant execute on function public.send_join_request to authenticated;

-- Takes back one of the signed-in person's own Join Requests, whatever has become of its
-- Ask, as long as it's still waiting.
create function public.withdraw_join_request(join_request_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  request public.join_requests;
begin
  select r.* into request from public.join_requests r
  where r.join_request_id = withdraw_join_request.join_request_id
    and r.requester_id = (select auth.uid())
  for update;

  -- The same for someone else's as for none, so nobody learns which it is.
  if not found then
    raise exception 'This Join Request isn’t available.';
  elsif request.status <> 'Waiting' then
    raise exception 'This Join Request is no longer waiting.';
  end if;
  update public.join_requests r set status = 'Withdrawn'
  where r.join_request_id = request.join_request_id;
end
$$;
grant execute on function public.withdraw_join_request to authenticated;

-- The Join Requests the signed-in person sent, newest first, and the Ask each is for. If
-- the Ask's limits have come to leave them out, everything about it is null.
create function public.get_my_join_requests()
returns table (
  join_request_id uuid,
  status public.join_request_status,
  message text,
  ask_id uuid,
  title text,
  category public.category,
  kind public.ask_kind,
  ask_status public.ask_status,
  starts_at timestamptz,
  online boolean,
  neighbourhood text,
  buddies_needed integer,
  asker_first_name text,
  asker_picture_id uuid,
  -- Null for an Online Ask.
  distance_km integer
)
language sql stable security definer set search_path = ''
as $$
  select r.join_request_id, r.status, r.message, a.ask_id, a.title, a.category, a.kind,
    case when a.ask_id is not null then rules.ask_status(a) end, a.starts_at, a.online,
    a.neighbourhood, a.buddies_needed, p.first_name,
    rules.picture_to_show(p.picture_id), rules.km_between(me.neighbourhood, a.neighbourhood)
  from public.join_requests r
  join public.profiles me on me.person_id = r.requester_id
  left join public.asks a on a.ask_id = r.ask_id and rules.may_receive(a, me)
  left join public.profiles p on p.person_id = a.asker_id
  where r.requester_id = (select auth.uid())
  order by r.sent_at desc, r.status, r.join_request_id;
$$;
grant execute on function public.get_my_join_requests to authenticated;

-- The Join Requests to the signed-in person's Asks, longest waiting first, without the
-- withdrawn ones. Nobody else may know who wants to join an Ask, or what they said. The
-- requester's id is here so their profile can be opened.
create function public.get_requests_to_my_asks()
returns table (
  join_request_id uuid,
  ask_id uuid,
  status public.join_request_status,
  message text,
  requester_id uuid,
  requester_first_name text,
  requester_age integer,
  requester_picture_id uuid
)
language sql stable security definer set search_path = ''
as $$
  select r.join_request_id, r.ask_id, r.status, r.message, r.requester_id, p.first_name,
    rules.age(p.date_of_birth), rules.picture_to_show(p.picture_id)
  from public.join_requests r
  join public.asks a on a.ask_id = r.ask_id
  join public.profiles p on p.person_id = r.requester_id
  where a.asker_id = (select auth.uid()) and r.status <> 'Withdrawn'
  order by r.sent_at, r.join_request_id;
$$;
grant execute on function public.get_requests_to_my_asks to authenticated;

-- The status of the signed-in person's latest Join Request to an Ask, or null.
create function rules.my_request_status(ask_id uuid)
returns public.join_request_status
language sql stable set search_path = ''
as $$
  select r.status from public.join_requests r
  where r.ask_id = my_request_status.ask_id and r.requester_id = (select auth.uid())
  order by r.sent_at desc, r.status
  limit 1;
$$;

drop function public.get_feed;

-- As before, but with the status of the person's own Join Request.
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
  -- The person's own latest Join Request to it. Null if they haven't sent one.
  join_request_status public.join_request_status,
  -- What today's Asks are grouped under. Null for the rest.
  group_heading text,
  feed_position text
)
language sql stable security definer set search_path = ''
as $$
  select a.ask_id, a.title, a.category, a.kind, a.starts_at, a.online, a.neighbourhood,
    a.buddies_needed, p.first_name, rules.picture_to_show(p.picture_id), d.km,
    rules.my_request_status(a.ask_id),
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
grant execute on function public.get_feed to authenticated;

drop function public.get_ask(uuid);

-- As before, but with the status of the person's own Join Request. One Ask's page, for
-- anyone its limits let receive it. To anyone else it looks as if there is no such Ask.
-- The Asker's id is here so their profile can be opened.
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
  distance_km integer,
  -- The person's own latest Join Request to it. Null if they haven't sent one.
  join_request_status public.join_request_status
)
language sql stable security definer set search_path = ''
as $$
  select a.ask_id, a.title, a.category, a.kind, rules.ask_status(a), a.starts_at, a.online,
    a.neighbourhood, a.buddies_needed, a.details, a.who_pays, a.youngest_age, a.oldest_age,
    a.same_gender, a.asker_id,
    p.first_name, rules.age(p.date_of_birth), rules.picture_to_show(p.picture_id),
    case when a.asker_id <> me.person_id then rules.km_between(me.neighbourhood, a.neighbourhood) end,
    rules.my_request_status(a.ask_id)
  from public.asks a
  join public.profiles p on p.person_id = a.asker_id
  -- No row, and so no Ask, for someone without a profile.
  join public.profiles me on me.person_id = (select auth.uid())
  where a.ask_id = get_ask.ask_id and rules.may_receive(a, me);
$$;
grant execute on function public.get_ask to authenticated;
