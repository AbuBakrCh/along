alter table public.asks
  -- When its first Buddy was accepted, which is for good. Null until then. For Asks that had
  -- Buddies before there were chats, when chats were added.
  add column chat_opened_at timestamptz;
update public.asks a set chat_opened_at = outside.now()
where exists (
  select from public.join_requests r
  where r.ask_id = a.ask_id and r.status in ('Accepted', 'Left', 'Removed')
);

-- Everyone in an Ask's chat: its Asker once it has opened, and its current Buddies. In a cancelled
-- Ask, whoever was a Buddy when it was cancelled. The one place that says so, for everything about
-- chats.
create view rules.chat_members as
select a.ask_id, a.asker_id as person_id from public.asks a where a.chat_opened_at is not null
union all
select r.ask_id, r.requester_id from public.join_requests r where r.status = 'Accepted';

-- Whether the signed-in person is in an Ask's chat. Anything giving out a chat must check this.
create function rules.in_chat(ask_id uuid)
returns boolean
language sql stable set search_path = ''
as $$
  select exists (
    select from rules.chat_members m
    where m.ask_id = in_chat.ask_id and m.person_id = (select auth.uid())
  );
$$;

-- Whether an Ask's chat has become read-only: 7 days after a One-off Ask's start, when an Ongoing Ask
-- is closed or expires, or when either is cancelled. Renewing an expired one makes it writable again.
create function rules.chat_is_read_only(ask public.asks)
returns boolean
language sql stable set search_path = ''
as $$
  select case
    when ask.cancelled_at is not null then true
    when ask.kind = 'One-off' then ask.starts_at + interval '7 days' <= outside.now()
    else rules.ask_status(ask) <> 'Active'
  end;
$$;

create table public.chat_messages (
  -- Chosen by the phone, so that sending a message again can't repeat it.
  message_id uuid primary key,
  ask_id uuid not null references public.asks (ask_id) on delete cascade,
  sender_id uuid not null references public.profiles (person_id) on delete cascade,
  text text not null,
  sent_at timestamptz not null default outside.now(),
  -- The order messages were sent in. Within a chat, a later one never has a lower position.
  position bigint generated always as identity
);
alter table public.chat_messages enable row level security;
create index on public.chat_messages (ask_id, position);
create index on public.chat_messages (sender_id);

-- Sends a message to everyone in an Ask's chat. Sending the same one again changes nothing. Only for
-- people with a picture. The app shows these messages to people as they are.
create function public.send_message(ask_id uuid, message_id uuid, text text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  ask public.asks;
begin
  -- One message at a time in each chat, so their positions are in order. Its Asker can't close or
  -- cancel the Ask, or remove anyone, until this is sent.
  select a.* into ask from public.asks a where a.ask_id = send_message.ask_id for no key update;
  -- The same for someone else's chat as for none, so nobody learns which it is.
  if not found or not rules.in_chat(ask.ask_id) then
    raise exception 'This chat isn’t available.';
  end if;

  -- Before anything else that could refuse it, as they may only have missed the reply.
  if exists (
    select from public.chat_messages m
    where m.message_id = send_message.message_id
      and m.ask_id = ask.ask_id
      and m.sender_id = (select auth.uid())
  ) then
    return;
  elsif rules.chat_is_read_only(ask) then
    raise exception 'This chat is read-only.';
  elsif not rules.has_picture() then
    raise exception 'Add a picture before you send a message.';
  end if;

  text := regexp_replace(coalesce(text, ''), '^\s+|\s+$', '', 'g');
  if text = '' then
    raise exception 'Write a message first.';
  elsif char_length(text) > 1000 then
    raise exception 'Use 1,000 characters or fewer for your message.';
  end if;
  insert into public.chat_messages (message_id, ask_id, sender_id, text)
  values (send_message.message_id, ask.ask_id, (select auth.uid()), send_message.text);
end
$$;
grant execute on function public.send_message to authenticated;

alter table public.profiles
  -- When the person said they had read the safety tips. Null until then.
  add column safety_tips_read_at timestamptz;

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
  show_safety_tips boolean
)
language sql stable security definer set search_path = ''
as $$
  select a.ask_id, a.title, a.kind, rules.ask_status(a), a.online, a.asker_id, p.first_name,
    rules.chat_is_read_only(a),
    me.safety_tips_read_at is null and not a.online and not rules.chat_is_read_only(a)
  from public.asks a
  join public.profiles p on p.person_id = a.asker_id
  join public.profiles me on me.person_id = (select auth.uid())
  where a.ask_id = get_chat.ask_id and rules.in_chat(a.ask_id);
$$;
grant execute on function public.get_chat to authenticated;

-- Stops showing the signed-in person the safety tips, in every chat.
create function public.dismiss_safety_tips()
returns void
language sql security definer set search_path = ''
as $$
  update public.profiles p set safety_tips_read_at = outside.now()
  where p.person_id = (select auth.uid()) and p.safety_tips_read_at is null;
$$;
grant execute on function public.dismiss_safety_tips to authenticated;

-- Everyone in an Ask's chat, its Asker first. Empty for anyone who isn't. Their ids are here so
-- their profiles can be opened.
create function public.get_chat_people(ask_id uuid)
returns table (person_id uuid, first_name text, picture_id uuid)
language sql stable security definer set search_path = ''
as $$
  select p.person_id, p.first_name, rules.picture_to_show(p.picture_id)
  from rules.chat_members m
  join public.asks a on a.ask_id = m.ask_id
  join public.profiles p on p.person_id = m.person_id
  where m.ask_id = get_chat_people.ask_id and rules.in_chat(m.ask_id)
  order by p.person_id = a.asker_id desc, p.first_name, p.person_id;
$$;
grant execute on function public.get_chat_people to authenticated;

-- The messages in an Ask's chat, newest first: the first part, or those before a position. Includes
-- those of former Buddies, and those sent before the person joined. The sender's id is here so their
-- profile can be opened.
create function public.get_chat_messages(
  ask_id uuid,
  before bigint default null,
  page_size integer default 50
)
returns table (
  message_id uuid,
  sender_id uuid,
  sender_first_name text,
  text text,
  sent_at timestamptz,
  "position" bigint
)
language sql stable security definer set search_path = ''
as $$
  select m.message_id, m.sender_id, p.first_name, m.text, m.sent_at, m.position
  from public.chat_messages m
  join public.profiles p on p.person_id = m.sender_id
  where m.ask_id = get_chat_messages.ask_id and rules.in_chat(m.ask_id)
    and (before is null or m.position < before)
  order by m.position desc
  limit least(page_size, 50);
$$;
grant execute on function public.get_chat_messages to authenticated;

-- How far each person has read in each chat.
create table public.chat_reads (
  ask_id uuid not null references public.asks (ask_id) on delete cascade,
  person_id uuid not null references public.profiles (person_id) on delete cascade,
  up_to bigint not null,
  primary key (ask_id, person_id)
);
alter table public.chat_reads enable row level security;
create index on public.chat_reads (person_id);

-- Records that the signed-in person has read a chat up to a message, given by its position. Changes
-- nothing if they aren't in the chat, or had already read further.
create function public.mark_chat_read(ask_id uuid, up_to bigint)
returns void
language sql security definer set search_path = ''
as $$
  insert into public.chat_reads as r (ask_id, person_id, up_to)
  select mark_chat_read.ask_id, (select auth.uid()), mark_chat_read.up_to
  where rules.in_chat(mark_chat_read.ask_id)
  on conflict (ask_id, person_id) do update set up_to = greatest(r.up_to, excluded.up_to);
$$;
grant execute on function public.mark_chat_read to authenticated;

-- The chats the signed-in person is in, most recently active first.
create function public.get_my_chats()
returns table (
  ask_id uuid,
  title text,
  category public.category,
  -- All three are null if nobody has written yet.
  latest_text text,
  latest_sender_id uuid,
  latest_sender_first_name text,
  -- Whether anyone else has written since they last read it.
  is_unread boolean
)
language sql stable security definer set search_path = ''
as $$
  select a.ask_id, a.title, a.category, latest.text, latest.sender_id, latest.first_name,
    exists (
      select from public.chat_messages m
      where m.ask_id = a.ask_id and m.sender_id <> mine.person_id
        and m.position > coalesce(r.up_to, 0)
    )
  from rules.chat_members mine
  join public.asks a on a.ask_id = mine.ask_id
  left join public.chat_reads r on r.ask_id = a.ask_id and r.person_id = mine.person_id
  left join lateral (
    select m.text, m.sender_id, p.first_name, m.sent_at
    from public.chat_messages m
    join public.profiles p on p.person_id = m.sender_id
    where m.ask_id = a.ask_id
    order by m.position desc
    limit 1
  ) latest on true
  where mine.person_id = (select auth.uid())
  order by coalesce(latest.sent_at, a.chat_opened_at) desc, a.ask_id;
$$;
grant execute on function public.get_my_chats to authenticated;

-- Phones listen for changes to their person's chats on the private channel person:<id>, and look
-- up what changed with the operations above. Nothing else is sent there, so it gives nothing away,
-- and someone who leaves a chat hears nothing more about it.
create policy "Hear about your own chats" on realtime.messages for select to authenticated
using (
  extension = 'broadcast'
  and (select realtime.topic()) = 'person:' || (select auth.uid())
);

-- Tells everyone in an Ask's chat that something about it has changed, and someone who has just left.
create function rules.tell_chat_members(ask_id uuid, former_member uuid default null)
returns void
language sql set search_path = ''
as $$
  select realtime.send(
    jsonb_build_object('ask_id', tell_chat_members.ask_id), 'chat-changed', 'person:' || p.person_id, true
  )
  from (
    select m.person_id from rules.chat_members m where m.ask_id = tell_chat_members.ask_id
    union
    select former_member where former_member is not null
  ) p;
$$;

-- For a new message, and for an Ask that changes, which can change its meeting point and whether its
-- chat is read-only.
create function rules.tell_members_of_changed_chat()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  perform rules.tell_chat_members(new.ask_id);
  return null;
end
$$;
create trigger tell_chat_members after insert on public.chat_messages
  for each row execute function rules.tell_members_of_changed_chat();
create trigger tell_chat_members after update on public.asks
  for each row execute function rules.tell_members_of_changed_chat();

-- For someone becoming a Buddy, or no longer being one.
create function rules.tell_members_of_changed_buddy()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  perform rules.tell_chat_members(new.ask_id, new.requester_id);
  return null;
end
$$;
create trigger tell_chat_members after update of status on public.join_requests
  for each row when ((old.status = 'Accepted') <> (new.status = 'Accepted'))
  execute function rules.tell_members_of_changed_buddy();

-- As before, but opening the Ask's chat. Makes the person who sent a Join Request a Buddy.
-- Accepting them again changes nothing. Only for people with a picture.
create or replace function public.accept_join_request(join_request_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  request public.join_requests := rules.my_request_to_answer(accept_join_request.join_request_id);
  ask public.asks;
  requester public.profiles;
begin
  if request.status = 'Accepted' then return; end if;
  if request.status = 'Declined' then
    raise exception 'You’ve already declined this Join Request.';
  elsif not rules.has_picture() then
    raise exception 'Add a picture before you accept a Join Request.';
  end if;

  select a.* into ask from public.asks a where a.ask_id = request.ask_id;
  select p.* into requester from public.profiles p where p.person_id = request.requester_id;
  if rules.spots_left(ask) <= 0 then
    raise exception 'This Ask is full.';
  -- Its limits may have been edited since the Join Request was sent.
  elsif not rules.may_receive(ask, requester) then
    raise exception '% no longer fits this Ask’s age or gender limits, so you can’t accept them.',
      requester.first_name;
  end if;
  update public.join_requests r set status = 'Accepted'
  where r.join_request_id = request.join_request_id;
  update public.asks a set chat_opened_at = outside.now()
  where a.ask_id = request.ask_id and a.chat_opened_at is null;
end
$$;

drop function public.get_ask(uuid);

-- As before, but with whether the person is in its chat. One Ask's page, for its current Buddies
-- and anyone its limits let receive it. To anyone else it looks as if there is no such Ask.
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
  spots_left integer,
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
  join_request_status public.join_request_status,
  has_chat boolean
)
language sql stable security definer set search_path = ''
as $$
  select a.ask_id, a.title, a.category, a.kind, rules.ask_status(a), a.starts_at, a.online,
    a.neighbourhood, a.buddies_needed, rules.spots_left(a), a.details, a.who_pays,
    a.youngest_age, a.oldest_age, a.same_gender, a.asker_id,
    p.first_name, rules.age(p.date_of_birth), rules.picture_to_show(p.picture_id),
    case when a.asker_id <> me.person_id then rules.km_between(me.neighbourhood, a.neighbourhood) end,
    rules.my_request_status(a.ask_id), rules.in_chat(a.ask_id)
  from public.asks a
  join public.profiles p on p.person_id = a.asker_id
  -- No row, and so no Ask, for someone without a profile.
  join public.profiles me on me.person_id = (select auth.uid())
  where a.ask_id = get_ask.ask_id and rules.may_receive(a, me);
$$;
grant execute on function public.get_ask to authenticated;

drop function public.get_my_asks();

-- As before, but with whether each one has a chat. The Asks the signed-in person
-- posted, newest first, including those no longer in the Feed.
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
  spots_left integer,
  -- Null for a One-off Ask.
  expires_at timestamptz,
  has_chat boolean
)
language sql stable security definer set search_path = ''
as $$
  select a.ask_id, a.title, a.category, a.kind, rules.ask_status(a), a.starts_at, a.online,
    a.neighbourhood, a.buddies_needed, rules.spots_left(a), rules.ask_expires_at(a),
    a.chat_opened_at is not null
  from public.asks a
  where a.asker_id = (select auth.uid())
  order by a.posted_at desc, a.ask_id;
$$;
grant execute on function public.get_my_asks to authenticated;
