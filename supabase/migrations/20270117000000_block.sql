-- Lets a person block another, so that neither sees the other anywhere in Along. Whoever is blocked
-- isn't told, and nothing they get may say so: it's as if the other person weren't on Along.

-- Who has blocked whom. Only the person who did it may know.
create table public.blocks (
  blocker_id uuid not null references public.profiles (person_id) on delete cascade,
  blocked_id uuid not null references public.profiles (person_id) on delete cascade,
  -- The order people were blocked in.
  position bigint generated always as identity,
  primary key (blocker_id, blocked_id)
);
alter table public.blocks enable row level security;
create index on public.blocks (blocked_id);

-- Whether either of two people has blocked the other. Anything that gives someone anything about
-- another person, or lets them act on it, must check this.
create function rules.are_blocked(person_id uuid, other_id uuid)
returns boolean
language sql stable set search_path = ''
as $$
  select exists (
    select from public.blocks b
    where (b.blocker_id = are_blocked.person_id and b.blocked_id = other_id)
      or (b.blocker_id = other_id and b.blocked_id = are_blocked.person_id)
  );
$$;

-- Whether a Join Request is between two people who are blocked, so that neither may know of it.
create function rules.is_request_blocked(request public.join_requests)
returns boolean
language sql stable set search_path = ''
as $$
  select rules.are_blocked(request.requester_id, a.asker_id)
  from public.asks a where a.ask_id = request.ask_id;
$$;

-- Tells one person that an Ask's chat has changed. It says nothing more, as they look up what did.
create function rules.tell_chat_changed(ask_id uuid, person_id uuid)
returns void
language sql set search_path = ''
as $$
  select realtime.send(
    jsonb_build_object('ask_id', tell_chat_changed.ask_id),
    'chat-changed', 'person:' || tell_chat_changed.person_id, true
  );
$$;

-- Blocks someone, given their id. Any place either has in the other's Asks ends, for good. Blocking
-- them again changes nothing. The app shows these messages to people as they are. Nothing says so if they
-- aren't on Along, as someone who has blocked this person has to look the same.
create function public.block_person(person_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  other uuid := block_person.person_id;
begin
  if not rules.has_profile() then
    raise exception 'Create your profile first.';
  elsif other = me then
    raise exception 'You can’t block yourself.';
  end if;

  -- Nobody can send either of them a Join Request, or be accepted, until this is done, or someone could
  -- end up with a place that this doesn't end. In the order other operations lock them: Asks first.
  perform from public.asks a where a.asker_id in (me, other)
  order by a.ask_id for no key update;
  -- One at a time for each person, so that if two block each other, it's clear which was first.
  perform from public.profiles p where p.person_id in (me, other)
  order by p.person_id for no key update;

  if not exists (select from public.profiles p where p.person_id = other) then return; end if;

  -- As if they had left, or been removed by the Asker, whichever of the two did this. Before the block
  -- itself, so that both hear that the chat has changed. A cancelled Ask has no places to end: changing
  -- it would give this away once they're unblocked, so rules.chat_members leaves them out meanwhile.
  update public.join_requests r set
    status = case when r.requester_id = me then 'Left' else 'Removed' end::public.join_request_status,
    ended_at = outside.now()
  from public.asks a
  where a.ask_id = r.ask_id and r.status = 'Accepted' and a.cancelled_at is null
    and (r.requester_id, a.asker_id) in ((me, other), (other, me));
  -- One the other person sent stays as it is, out of sight, or they could tell once they're unblocked.
  update public.join_requests r set status = 'Withdrawn'
  from public.asks a
  where a.ask_id = r.ask_id and r.status = 'Waiting'
    and r.requester_id = me and a.asker_id = other;

  -- Any chat both are still in is a cancelled or someone else's Ask's. Neither may go on seeing the other
  -- there, in case they have it open.
  perform rules.tell_chat_changed(mine.ask_id, p.person_id)
  from rules.chat_members mine
  join rules.chat_members theirs on theirs.ask_id = mine.ask_id and theirs.person_id = other
  cross join unnest(array[me, other]) p (person_id)
  where mine.person_id = me;

  insert into public.blocks (blocker_id, blocked_id) values (me, other) on conflict do nothing;
end
$$;
grant execute on function public.block_person to authenticated;

-- Undoes the signed-in person's own block. If there was none, nothing says so. If the other person has
-- blocked them too, they still don't see each other.
create function public.unblock_person(person_id uuid)
returns void
language sql security definer set search_path = ''
as $$
  delete from public.blocks b
  where b.blocker_id = (select auth.uid()) and b.blocked_id = unblock_person.person_id;
$$;
grant execute on function public.unblock_person to authenticated;

-- Whom the signed-in person has blocked, latest first, so that they can unblock them. The one place
-- that still names them, so it gives no more than that and the blue check that goes with a name. Leaves
-- out anyone who had already blocked them, until that's undone, or they'd learn of it. Whoever was first
-- is always told, so that one of the two can undo theirs.
create function public.get_blocked_people()
returns table (person_id uuid, first_name text, is_verified boolean)
language sql stable security definer set search_path = ''
as $$
  select p.person_id, p.first_name, rules.is_verified(p.person_id)
  from public.blocks b
  join public.profiles p on p.person_id = b.blocked_id
  where b.blocker_id = (select auth.uid()) and not exists (
    select from public.blocks theirs
    where theirs.blocker_id = b.blocked_id and theirs.blocked_id = b.blocker_id
      and theirs.position < b.position
  )
  order by b.position desc;
$$;
grant execute on function public.get_blocked_people to authenticated;

-- Everything below is as before, but leaves out people who are blocked.

-- What other people may know about someone, given their id.
create or replace function public.get_profile(person_id uuid)
returns table (
  first_name text,
  age integer,
  gender public.gender,
  neighbourhood text,
  interests public.category[],
  bio text,
  picture_id uuid,
  can_open_picture boolean,
  is_verified boolean,
  facebook_link text,
  instagram_link text
)
language sql stable security definer set search_path = ''
as $$
  select p.first_name, rules.age(p.date_of_birth), p.gender, p.neighbourhood, p.interests, p.bio,
    rules.picture_to_show(p.picture_id),
    p.picture_id is not null and rules.may_open_picture(p.person_id),
    rules.is_verified(p.person_id),
    case when l.may_get then p.facebook_link end, case when l.may_get then p.instagram_link end
  from public.profiles p
  cross join lateral (select rules.may_get_links(p.person_id) as may_get) l
  where p.person_id = get_profile.person_id and rules.has_profile()
    and not rules.are_blocked((select auth.uid()), p.person_id);
$$;

-- How many more Buddies an Ask needs, as the signed-in person is told. To a Buddy, who can see who else
-- is in its chat, any Buddy they're blocked with counts as a place left, or the numbers would give away
-- that someone is there. Only for what they're told: rules.spots_left says whether there really is a place.
create function rules.spots_left_to_show(ask public.asks)
returns integer
language sql stable set search_path = ''
as $$
  select rules.spots_left(ask) + (
    select count(*)::integer from rules.buddies b
    where b.ask_id = ask.ask_id
      and rules.are_blocked((select auth.uid()), b.person_id)
      and rules.is_buddy(ask.ask_id, (select auth.uid()))
  );
$$;

-- Whether someone may receive an Ask: its Asker, its current Buddies and anyone its limits let in,
-- but never someone blocked. Anything that gives people Asks, or lets them act on one, must check
-- this.
create or replace function rules.may_receive(ask public.asks, person public.profiles)
returns boolean
language sql stable set search_path = ''
as $$
  select ask.asker_id = person.person_id or (
    not rules.are_blocked(ask.asker_id, person.person_id)
    and (
      exists (
        select from public.join_requests r
        where r.ask_id = ask.ask_id and r.requester_id = person.person_id and r.status = 'Accepted'
      ) or (
        (ask.youngest_age is null or rules.age(person.date_of_birth) >= ask.youngest_age)
        and (ask.oldest_age is null or rules.age(person.date_of_birth) <= ask.oldest_age)
        and (not ask.same_gender or person.gender = (
          select asker.gender from public.profiles asker where asker.person_id = ask.asker_id
        ))
      )
    )
  );
$$;

-- The Join Requests the signed-in person sent, newest first, and the Ask each is for. If the Ask's
-- limits have come to leave them out, everything about it is null, unless they're a Buddy in it.
-- Those to someone blocked are left out altogether, as if the Ask had been deleted.
create or replace function public.get_my_join_requests()
returns table (
  join_request_id uuid,
  status public.join_request_status,
  message text,
  is_sharing_links boolean,
  ask_id uuid,
  title text,
  category public.category,
  kind public.ask_kind,
  ask_status public.ask_status,
  starts_at timestamptz,
  online boolean,
  neighbourhood text,
  buddies_needed integer,
  spots_left integer,
  asker_first_name text,
  asker_picture_id uuid,
  asker_is_verified boolean,
  distance_km integer
)
language sql stable security definer set search_path = ''
as $$
  select r.join_request_id, r.status, r.message,
    exists (select from rules.shared_links s where s.join_request_id = r.join_request_id),
    a.ask_id, a.title, a.category, a.kind,
    case when a.ask_id is not null then rules.ask_status(a) end, a.starts_at, a.online,
    a.neighbourhood, a.buddies_needed,
    case when a.ask_id is not null then rules.spots_left_to_show(a) end, p.first_name,
    rules.picture_to_show(p.picture_id),
    case when a.ask_id is not null then rules.is_verified(p.person_id) end,
    rules.km_between(me.neighbourhood, a.neighbourhood)
  from public.join_requests r
  join public.profiles me on me.person_id = r.requester_id
  left join public.asks a on a.ask_id = r.ask_id and rules.may_receive(a, me)
  left join public.profiles p on p.person_id = a.asker_id
  where r.requester_id = (select auth.uid()) and not rules.is_request_blocked(r)
  order by r.sent_at desc, r.status, r.join_request_id;
$$;

-- The Join Requests to the signed-in person's own Asks, apart from withdrawn ones, longest waiting
-- first. Nobody else may know who wants to join an Ask, or what they said. The ids are here so their
-- profiles can be opened.
create or replace function public.get_requests_to_my_asks()
returns table (
  join_request_id uuid,
  ask_id uuid,
  status public.join_request_status,
  message text,
  requester_id uuid,
  requester_first_name text,
  requester_age integer,
  requester_picture_id uuid,
  requester_is_verified boolean
)
language sql stable security definer set search_path = ''
as $$
  select r.join_request_id, r.ask_id, r.status, r.message, r.requester_id, p.first_name,
    rules.age(p.date_of_birth), rules.picture_to_show(p.picture_id),
    rules.is_verified(p.person_id)
  from public.join_requests r
  join public.asks a on a.ask_id = r.ask_id
  join public.profiles p on p.person_id = r.requester_id
  where a.asker_id = (select auth.uid()) and r.status <> 'Withdrawn'
    and not rules.is_request_blocked(r)
  order by r.sent_at, r.join_request_id;
$$;

-- A Join Request to one of the signed-in person's own Asks. Nothing else can change either
-- until this transaction ends.
create or replace function rules.lock_my_received_request(join_request_id uuid)
returns public.join_requests
language plpgsql set search_path = ''
as $$
declare
  request public.join_requests;
begin
  perform from public.asks a
  join public.join_requests r on r.ask_id = a.ask_id
  where r.join_request_id = lock_my_received_request.join_request_id
    and a.asker_id = (select auth.uid())
  for update of a;
  -- The same for one to someone else's Ask as for none, so nobody learns which it is.
  if not found then
    raise exception 'This Join Request isn’t available.';
  end if;

  -- Read only now, as it may have changed while waiting for the Ask.
  select r.* into request from public.join_requests r
  where r.join_request_id = lock_my_received_request.join_request_id
  for update;
  -- And the same for one from someone blocked.
  if rules.is_request_blocked(request) then
    raise exception 'This Join Request isn’t available.';
  end if;
  return request;
end
$$;

-- Takes back one of the signed-in person's own Join Requests, whatever has become of its
-- Ask, as long as it's still waiting.
create or replace function public.withdraw_join_request(join_request_id uuid)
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

  -- The same for someone else's, or one to someone blocked, as for none, so nobody learns which it is.
  if not found or rules.is_request_blocked(request) then
    raise exception 'This Join Request isn’t available.';
  elsif request.status <> 'Waiting' then
    raise exception 'This Join Request is no longer waiting.';
  end if;
  update public.join_requests r set status = 'Withdrawn'
  where r.join_request_id = request.join_request_id;
end
$$;

-- Stops the Asker getting the signed-in person's Social Links because of one of their Join Requests,
-- whatever has become of it.
create or replace function public.stop_sharing_links_with_asker(join_request_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  update public.join_requests r set shares_links = false
  where r.join_request_id = stop_sharing_links_with_asker.join_request_id
    and r.requester_id = (select auth.uid())
    and not rules.is_request_blocked(r);
  -- The same for someone else's, or one to someone blocked, as for none, so nobody learns which it is.
  if not found then
    raise exception 'This Join Request isn’t available.';
  end if;
end
$$;

-- The Asks the signed-in person could join, a part at a time. rules.may_receive leaves out those of
-- anyone blocked. One with no place left stays if they're told that there is one, as it's their own place
-- it's listed for.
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
  spots_left integer,
  verified_only boolean,
  asker_first_name text,
  asker_picture_id uuid,
  asker_is_verified boolean,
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
    a.buddies_needed, rules.spots_left_to_show(a), a.verified_only, p.first_name,
    rules.picture_to_show(p.picture_id), rules.is_verified(p.person_id), d.km,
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
    and rules.spots_left_to_show(a) > 0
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

-- One Ask's page, for its current Buddies and anyone its limits let receive it. To anyone else it looks
-- as if there is no such Ask. The Asker's id is here so their profile can be opened.
create or replace function public.get_ask(ask_id uuid)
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
  spots_left integer,
  details text,
  who_pays public.who_pays,
  youngest_age integer,
  oldest_age integer,
  same_gender boolean,
  verified_only boolean,
  asker_id uuid,
  asker_first_name text,
  asker_age integer,
  asker_picture_id uuid,
  asker_is_verified boolean,
  -- Null for an Online Ask, and for the Asker.
  distance_km integer,
  -- The person's own latest Join Request to it. Null if they haven't sent one.
  join_request_status public.join_request_status,
  has_chat boolean,
  -- Whether its Buddies see the Asker's Social Links. Null for anyone but the Asker.
  shares_links boolean
)
language sql stable security definer set search_path = ''
as $$
  select a.ask_id, a.title, a.category, a.kind, rules.ask_status(a), a.starts_at, a.online,
    a.neighbourhood, a.buddies_needed, rules.spots_left_to_show(a), a.details, a.who_pays,
    a.youngest_age, a.oldest_age, a.same_gender, a.verified_only, a.asker_id,
    p.first_name, rules.age(p.date_of_birth), rules.picture_to_show(p.picture_id),
    rules.is_verified(p.person_id),
    case when a.asker_id <> me.person_id then rules.km_between(me.neighbourhood, a.neighbourhood) end,
    rules.my_request_status(a.ask_id), rules.in_chat(a.ask_id),
    case when a.asker_id = me.person_id then a.shares_links end
  from public.asks a
  join public.profiles p on p.person_id = a.asker_id
  -- No row, and so no Ask, for someone without a profile.
  join public.profiles me on me.person_id = (select auth.uid())
  where a.ask_id = get_ask.ask_id and rules.may_receive(a, me);
$$;

-- Everyone in an Ask's chat, its Asker first. Empty for anyone who isn't. Their ids are here so
-- their profiles can be opened.
create or replace function public.get_chat_people(ask_id uuid)
returns table (person_id uuid, first_name text, picture_id uuid, is_verified boolean)
language sql stable security definer set search_path = ''
as $$
  select p.person_id, p.first_name, rules.picture_to_show(p.picture_id),
    rules.is_verified(p.person_id)
  from rules.chat_members m
  join public.asks a on a.ask_id = m.ask_id
  join public.profiles p on p.person_id = m.person_id
  where m.ask_id = get_chat_people.ask_id and rules.in_chat(m.ask_id)
    and not rules.are_blocked((select auth.uid()), m.person_id)
  order by p.person_id = a.asker_id desc, p.first_name, p.person_id;
$$;

-- The messages in an Ask's chat, newest first: the first part, or those before a position. Includes
-- those of former Buddies, and those sent before the person joined. The sender's id is here so their
-- profile can be opened.
create or replace function public.get_chat_messages(
  ask_id uuid,
  before bigint default null,
  page_size integer default 50
)
returns table (
  message_id uuid,
  sender_id uuid,
  sender_first_name text,
  sender_is_verified boolean,
  text text,
  sent_at timestamptz,
  "position" bigint
)
language sql stable security definer set search_path = ''
as $$
  select m.message_id, m.sender_id, p.first_name, rules.is_verified(p.person_id), m.text, m.sent_at,
    m.position
  from public.chat_messages m
  join public.profiles p on p.person_id = m.sender_id
  where m.ask_id = get_chat_messages.ask_id and rules.in_chat(m.ask_id)
    and not rules.are_blocked((select auth.uid()), m.sender_id)
    and (before is null or m.position < before)
  order by m.position desc
  limit least(page_size, 50);
$$;

-- The chats the signed-in person is in, most recently active first.
create or replace function public.get_my_chats()
returns table (
  ask_id uuid,
  title text,
  category public.category,
  -- All four are null if nobody has written yet.
  latest_text text,
  latest_sender_id uuid,
  latest_sender_first_name text,
  latest_sender_is_verified boolean,
  -- Whether anyone else has written since they last read it.
  is_unread boolean
)
language sql stable security definer set search_path = ''
as $$
  select a.ask_id, a.title, a.category, latest.text, latest.sender_id, latest.first_name,
    latest.is_verified,
    exists (
      select from public.chat_messages m
      where m.ask_id = a.ask_id and m.sender_id <> mine.person_id
        and m.position > coalesce(r.up_to, 0)
        and not rules.are_blocked(mine.person_id, m.sender_id)
    )
  from rules.chat_members mine
  join public.asks a on a.ask_id = mine.ask_id
  left join public.chat_reads r on r.ask_id = a.ask_id and r.person_id = mine.person_id
  left join lateral (
    select m.text, m.sender_id, p.first_name, rules.is_verified(p.person_id) as is_verified,
      m.sent_at
    from public.chat_messages m
    join public.profiles p on p.person_id = m.sender_id
    where m.ask_id = a.ask_id and not rules.are_blocked(mine.person_id, m.sender_id)
    order by m.position desc
    limit 1
  ) latest on true
  where mine.person_id = (select auth.uid())
  order by coalesce(latest.sent_at, a.chat_opened_at) desc, a.ask_id;
$$;

-- Which files in the pictures bucket the signed-in person may get: small copies of anyone's picture if
-- they have one too, and the full-size copies of people in the same Ask.
create or replace function rules.may_get_picture(file text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select from public.profiles p
    where p.picture_id::text = split_part(split_part(file, '/', 2), '.', 1)
      and not rules.are_blocked((select auth.uid()), p.person_id)
      and case split_part(file, '/', 1)
        when 'small' then rules.has_picture()
        when 'full' then rules.may_open_picture(p.person_id)
        else false
      end
  );
$$;

-- Everyone in an Ask's chat: its Asker once it has opened, and its current Buddies. In a cancelled
-- Ask, whoever was a Buddy when it was cancelled, unless they're blocked with its Asker. The one place
-- that says so, for everything about chats.
create or replace view rules.chat_members as
select a.ask_id, a.asker_id as person_id from public.asks a where a.chat_opened_at is not null
union all
select r.ask_id, r.requester_id
from public.join_requests r
join public.asks a on a.ask_id = r.ask_id
where r.status = 'Accepted' and not rules.are_blocked(r.requester_id, a.asker_id);

-- Everyone who may have someone else's Social Links now, and where they were shared: in a Join Request,
-- while it's waiting or they're a Buddy, or with an Ask's Buddies. Leaves out anyone without a link.
-- The one place that says so. Only a waiting Join Request can still be between people who are blocked,
-- as blocking ends a Buddy's place.
create or replace view rules.shared_links as
select r.requester_id as person_id, a.asker_id as shared_with_id, a.ask_id, r.join_request_id
from public.join_requests r
join public.asks a on a.ask_id = r.ask_id
join public.profiles p on p.person_id = r.requester_id
where r.shares_links
  and r.status in ('Waiting', 'Accepted')
  and a.cancelled_at is null
  and not rules.are_blocked(r.requester_id, a.asker_id)
  and (p.facebook_link is not null or p.instagram_link is not null)
union all
select a.asker_id, b.person_id, a.ask_id, null
from rules.buddies b
join public.asks a on a.ask_id = b.ask_id
join public.profiles p on p.person_id = a.asker_id
where a.shares_links
  and (p.facebook_link is not null or p.instagram_link is not null);

-- Tells everyone in an Ask's chat that something about it has changed. If it's about one person, such as
-- a message they sent, that's them too, even if they have just left, but nobody they're blocked with.
drop function rules.tell_chat_members(uuid, uuid);
create function rules.tell_chat_members(ask_id uuid, about_id uuid default null)
returns void
language sql set search_path = ''
as $$
  select rules.tell_chat_changed(tell_chat_members.ask_id, p.person_id)
  from (
    select m.person_id from rules.chat_members m where m.ask_id = tell_chat_members.ask_id
    union
    select about_id where about_id is not null
  ) p
  where not rules.are_blocked(p.person_id, about_id);
$$;

-- For a new message. The app looks up what it says, which not everyone in the chat may see.
create function rules.tell_members_of_new_message()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  perform rules.tell_chat_members(new.ask_id, new.sender_id);
  return null;
end
$$;
create or replace trigger tell_chat_members after insert on public.chat_messages
  for each row execute function rules.tell_members_of_new_message();
