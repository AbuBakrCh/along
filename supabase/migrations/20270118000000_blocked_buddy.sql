-- Warns a Buddy that someone they've blocked is a Buddy in the same Ask, as they could meet there
-- without having seen each other in the app. Whoever is blocked isn't told.

-- The blocks that whoever made them may be told of. If two people have blocked each other, only the first,
-- until it's undone, or the second would learn that they had already been blocked. The one place that says
-- so, for everything told to someone about their own blocks.
create view rules.blocks_to_show as
select b.blocker_id, b.blocked_id, b.position from public.blocks b
where not exists (
  select from public.blocks theirs
  where theirs.blocker_id = b.blocked_id and theirs.blocked_id = b.blocker_id
    and theirs.position < b.position
);

-- As before. Whom the signed-in person has blocked, latest first, so that they can unblock them. The one
-- place that still names them, so it gives no more than that and the blue check that goes with a name.
create or replace function public.get_blocked_people()
returns table (person_id uuid, first_name text, is_verified boolean)
language sql stable security definer set search_path = ''
as $$
  select p.person_id, p.first_name, rules.is_verified(p.person_id)
  from rules.blocks_to_show b
  join public.profiles p on p.person_id = b.blocked_id
  where b.blocker_id = (select auth.uid())
  order by b.position desc;
$$;

-- As before, but if they're already blocked, neither hears that a chat has changed. That would tell this
-- person that the other is still on Along, or the other that they've been blocked too. Blocks someone,
-- given their id. Any place either has in the other's Asks ends, for good. Blocking them again changes
-- nothing. The app shows these messages to people as they are. Nothing says so if they aren't on Along, as
-- someone who has blocked this person has to look the same.
create or replace function public.block_person(person_id uuid)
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
  where mine.person_id = me and not rules.are_blocked(me, other);

  insert into public.blocks (blocker_id, blocked_id) values (me, other) on conflict do nothing;
end
$$;

-- As before. Undoes the signed-in person's own block. If there was none, nothing says so. If the other person
-- has blocked them too, they still don't see each other, but the other may now be warned about any Ask both
-- are Buddies in. They hear of it just as if this person had joined it, so that it looks the same.
create or replace function public.unblock_person(person_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  other uuid := unblock_person.person_id;
begin
  delete from public.blocks b where b.blocker_id = me and b.blocked_id = other;
  if not found then return; end if;

  perform rules.tell_chat_changed(mine.ask_id, other)
  from rules.buddies mine
  join rules.buddies theirs on theirs.ask_id = mine.ask_id and theirs.person_id = other
  join rules.blocks_to_show k on k.blocker_id = other and k.blocked_id = me
  where mine.person_id = me;
end
$$;

-- Whether to warn the signed-in person about an Ask: while they and someone they've blocked are both
-- current Buddies in it, if rules.blocks_to_show lets them be told. An exception to rules.are_blocked, as it
-- gives something about someone blocked, so it mustn't say who.
create function rules.has_blocked_buddy(ask_id uuid)
returns boolean
language sql stable set search_path = ''
as $$
  select rules.is_buddy(has_blocked_buddy.ask_id, (select auth.uid())) and exists (
    select from rules.buddies b
    join rules.blocks_to_show k on k.blocked_id = b.person_id
    where b.ask_id = has_blocked_buddy.ask_id and k.blocker_id = (select auth.uid())
  );
$$;

-- Everything below is as before, but with that warning.

drop function public.get_my_join_requests();

-- The Join Requests the signed-in person sent, newest first, and the Ask each is for. If the Ask's
-- limits have come to leave them out, everything about it is null, unless they're a Buddy in it.
-- Those to someone blocked are left out altogether, as if the Ask had been deleted.
create function public.get_my_join_requests()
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
  distance_km integer,
  has_blocked_buddy boolean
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
    rules.km_between(me.neighbourhood, a.neighbourhood),
    -- Not for earlier ones, if they left and then joined again.
    r.status = 'Accepted' and rules.has_blocked_buddy(r.ask_id)
  from public.join_requests r
  join public.profiles me on me.person_id = r.requester_id
  left join public.asks a on a.ask_id = r.ask_id and rules.may_receive(a, me)
  left join public.profiles p on p.person_id = a.asker_id
  where r.requester_id = (select auth.uid()) and not rules.is_request_blocked(r)
  order by r.sent_at desc, r.status, r.join_request_id;
$$;
grant execute on function public.get_my_join_requests to authenticated;

drop function public.get_ask(uuid);

-- One Ask's page, for its current Buddies and anyone its limits let receive it. To anyone else it looks
-- as if there is no such Ask. The Asker's id is here so their profile can be opened.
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
  shares_links boolean,
  has_blocked_buddy boolean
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
    case when a.asker_id = me.person_id then a.shares_links end,
    rules.has_blocked_buddy(a.ask_id)
  from public.asks a
  join public.profiles p on p.person_id = a.asker_id
  -- No row, and so no Ask, for someone without a profile.
  join public.profiles me on me.person_id = (select auth.uid())
  where a.ask_id = get_ask.ask_id and rules.may_receive(a, me);
$$;
grant execute on function public.get_ask to authenticated;

drop function public.get_chat(uuid);

-- An Ask's chat. To anyone who isn't in it, it looks as if there is none. The meeting point comes
-- from get_meeting_point.
create function public.get_chat(ask_id uuid)
returns table (
  ask_id uuid,
  title text,
  kind public.ask_kind,
  status public.ask_status,
  online boolean,
  asker_id uuid,
  asker_first_name text,
  is_read_only boolean,
  -- Until they have read them once, wherever people will meet in person.
  show_safety_tips boolean,
  has_blocked_buddy boolean
)
language sql stable security definer set search_path = ''
as $$
  select a.ask_id, a.title, a.kind, rules.ask_status(a), a.online, a.asker_id, p.first_name,
    rules.chat_is_read_only(a),
    me.safety_tips_read_at is null and not a.online and not rules.chat_is_read_only(a),
    rules.has_blocked_buddy(a.ask_id)
  from public.asks a
  join public.profiles p on p.person_id = a.asker_id
  join public.profiles me on me.person_id = (select auth.uid())
  where a.ask_id = get_chat.ask_id and rules.in_chat(a.ask_id);
$$;
grant execute on function public.get_chat to authenticated;

-- For someone becoming a Buddy, or no longer being one. As before, but also tells any other Buddy who has
-- blocked them, whose warning comes or goes. Nobody else they're blocked with hears anything.
create or replace function rules.tell_members_of_changed_buddy()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  perform rules.tell_chat_members(new.ask_id, new.requester_id);
  perform rules.tell_chat_changed(new.ask_id, b.person_id)
  from rules.buddies b
  join rules.blocks_to_show k on k.blocker_id = b.person_id and k.blocked_id = new.requester_id
  where b.ask_id = new.ask_id;
  return null;
end
$$;
