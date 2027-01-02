-- Push notifications. What happens in Along only notes who may need to hear of it. A job then sends
-- what's due every 10 seconds, deciding afresh whether each person should still get it and what it says.
-- So nothing anyone does waits for the push service, or fails because of it.
create extension if not exists pg_net;
create extension if not exists pg_cron with schema pg_catalog;

-- The push service. Locally, supabase/seed.sql swaps in stand-ins.

drop function outside.send_push;

-- Asks Expo's push service something, and gives a number to get its answer with. Nothing leaves until this
-- transaction ends. Null if the service isn't set up, which docs/notifications.md explains.
create function outside.ask_push_service(path text, body jsonb)
returns bigint
language plpgsql set search_path = ''
as $$
declare
  access_token text := (
    select s.decrypted_secret from vault.decrypted_secrets s where s.name = 'expo_access_token'
  );
begin
  if coalesce(access_token, '') = '' then return null; end if;
  return net.http_post(
    url => 'https://exp.host/--/api/v2/push/' || path,
    body => ask_push_service.body,
    headers => jsonb_build_object(
      'Content-Type', 'application/json',
      'Accept', 'application/json',
      'Authorization', 'Bearer ' || access_token
    ),
    timeout_milliseconds => 10000
  );
end
$$;

-- What the push service answered, or no row if it hasn't yet. The status is null if it couldn't be reached
-- or took too long.
create function outside.push_service_answer(request_id bigint)
returns table (status integer, content jsonb)
language sql stable set search_path = ''
as $$
  select r.status_code, case when r.content is json then r.content::jsonb end
  from net._http_response r where r.id = push_service_answer.request_id;
$$;

-- Phones.

-- Where to send people's notifications. A phone belongs to one person at a time: whoever signed in on it
-- last. Nobody may read these.
create table rules.phones (
  -- The address Expo gave the phone.
  phone_token text primary key,
  person_id uuid not null references auth.users (id) on delete cascade,
  -- The sign-in it was given during. Each has one phone.
  session_id uuid not null unique,
  kept_at timestamptz not null
);
create index on rules.phones (person_id);

-- The phones someone is still signed in on. Signing out ends the session, whatever else the app does or
-- fails to do. The one place that says where notifications may go. By the real time, as sign-ins are.
create view rules.phones_in_use as
select p.phone_token, p.person_id, p.kept_at from rules.phones p
join auth.sessions s on s.id = p.session_id and s.user_id = p.person_id
where s.not_after is null or s.not_after > pg_catalog.now();

-- Sends the signed-in person's notifications to this phone from now on, and nobody else's, until they sign
-- out. Keeping it again changes nothing. A new address replaces the one it had.
create function public.keep_my_phone(phone_token text)
returns void
language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  session uuid := ((select auth.jwt()) ->> 'session_id')::uuid;
begin
  if keep_my_phone.phone_token is null
    or keep_my_phone.phone_token !~ '^Expo(nent)?PushToken\[[^][[:space:]]{1,200}\]$' then
    raise exception 'This phone can’t get notifications.';
  -- A request sent before signing out may arrive after it, when the phone could be someone else's.
  elsif not exists (
    select from auth.sessions s
    where s.id = session and s.user_id = (select auth.uid())
  ) then
    raise exception 'Sign in again to get notifications.';
  end if;

  delete from rules.phones p
  where p.session_id = session and p.phone_token <> keep_my_phone.phone_token;
  insert into rules.phones as p (phone_token, person_id, session_id, kept_at)
  values (
    keep_my_phone.phone_token, (select auth.uid()), session, outside.now()
  )
  on conflict (phone_token) do update set
    person_id = excluded.person_id, session_id = excluded.session_id, kept_at = excluded.kept_at;
end
$$;
grant execute on function public.keep_my_phone to authenticated;

-- What to tell people.

create type rules.notification_kind as enum (
  'Join Request', 'Accepted', 'Declined', 'Removed', 'Message',
  'Ask changed', 'Ask cancelled', 'Ask removed', 'Ask restored', 'Blocked Buddy'
);

-- What someone may need to hear, and when. To tell them something later, add it with that send_at; to call
-- it off, delete it. rules.write_notification has the last word when it's due.
create table rules.notifications (
  notification_id bigint generated always as identity primary key,
  person_id uuid not null references public.profiles (person_id) on delete cascade,
  kind rules.notification_kind not null,
  ask_id uuid not null references public.asks (ask_id) on delete cascade,
  -- Only for what's about one.
  join_request_id uuid references public.join_requests (join_request_id) on delete cascade,
  send_at timestamptz not null,
  -- Null until it's sent, which is once. Only something new to tell makes it null again.
  sent_at timestamptz,
  -- For messages: the position of the first to tell of, and of the newest they could see when it was sent.
  first_message bigint,
  last_message bigint,
  -- For a changed Ask: what it was like before.
  before jsonb,
  -- So nobody is told the same thing twice.
  unique nulls not distinct (person_id, kind, ask_id, join_request_id)
);
create index on rules.notifications (send_at) where sent_at is null;
create index on rules.notifications (ask_id);
create index on rules.notifications (join_request_id);

-- Tells someone something as soon as possible.
create function rules.notify(
  person_id uuid, kind rules.notification_kind, ask_id uuid, join_request_id uuid default null
)
returns void
language sql set search_path = ''
as $$
  insert into rules.notifications (person_id, kind, ask_id, join_request_id, send_at)
  values (notify.person_id, notify.kind, notify.ask_id, notify.join_request_id, outside.now())
  on conflict on constraint notifications_person_id_kind_ask_id_join_request_id_key
  do update set send_at = excluded.send_at, sent_at = null;
$$;

-- What a Buddy needs to know about an Ask, to tell whether it changed. Doesn't hold the meeting point
-- itself, as only get_meeting_point may give that.
create function rules.ask_facts(ask public.asks)
returns jsonb
language sql stable set search_path = ''
as $$
  select jsonb_build_object(
    'the title', ask.title,
    'the time', jsonb_build_array(ask.kind, extract(epoch from ask.starts_at)),
    'the place', jsonb_build_array(ask.online, ask.neighbourhood),
    'the meeting point', (
      select md5(m.meeting_point) from public.ask_meeting_points m where m.ask_id = ask.ask_id
    ),
    'the details', ask.details,
    'who pays', ask.who_pays
  );
$$;

-- Joins words as "a, b and c".
create function rules.in_words(words text[])
returns text
language sql immutable set search_path = ''
as $$
  select case when cardinality(words) < 2 then words[1]
    else array_to_string(words[:cardinality(words) - 1], ', ') || ' and ' || words[cardinality(words)]
  end;
$$;

-- What a notification says now, or null if the person shouldn't get it any more. Everything that decides
-- who is told what is here. It must never give the meeting point or quote a message, which could have it.
create function rules.write_notification(notification rules.notifications)
returns text
language plpgsql stable set search_path = ''
as $$
declare
  ask public.asks;
  request public.join_requests;
  asker text;
  names text[];
begin
  if rules.is_restricted(notification.person_id) then return null; end if;
  select a.* into ask from public.asks a where a.ask_id = notification.ask_id;
  select p.first_name into asker from public.profiles p where p.person_id = ask.asker_id;
  if ask.asker_id <> notification.person_id
    and rules.are_blocked(ask.asker_id, notification.person_id) then
    return null;
  end if;
  select r.* into request from public.join_requests r
  where r.join_request_id = notification.join_request_id;

  case notification.kind
  when 'Join Request' then
    if request.status <> 'Waiting' or rules.has_ended(ask) or rules.is_request_blocked(request)
      or rules.is_restricted(request.requester_id) then
      return null;
    end if;
    return (
      select p.first_name || ' wants to join.'
      from public.profiles p where p.person_id = request.requester_id
    );
  when 'Accepted' then
    if not rules.is_buddy(ask.ask_id, notification.person_id) then return null; end if;
    return asker || ' accepted your Join Request.';
  when 'Declined' then
    return asker || ' declined your Join Request.';
  when 'Removed' then
    return asker || ' removed you from this Ask.';
  when 'Message' then
    -- The latest to write comes first.
    select array_agg(w.first_name order by w.latest desc) into names
    from (
      select p.first_name, max(m.position) as latest
      from public.chat_messages m
      join public.profiles p on p.person_id = m.sender_id
      where m.ask_id = ask.ask_id
        and m.position >= notification.first_message
        and m.position > coalesce((
          select r.up_to from public.chat_reads r
          where r.ask_id = ask.ask_id and r.person_id = notification.person_id
        ), 0)
        and m.sender_id <> notification.person_id
        and not rules.are_blocked(m.sender_id, notification.person_id)
        and exists (
          select from rules.chat_members c
          where c.ask_id = ask.ask_id and c.person_id = notification.person_id
        )
      group by p.person_id
    ) w;
    if cardinality(names) > 2 then
      names := array[names[1], (cardinality(names) - 1) || ' others'];
    end if;
    return rules.in_words(names) || ' wrote in the chat.';
  when 'Ask changed' then
    if not rules.is_buddy(ask.ask_id, notification.person_id) then return null; end if;
    select array_agg(f.fact order by f.place) into names
    from unnest(array[
      'the title', 'the time', 'the place', 'the meeting point', 'the details', 'who pays'
    ]) with ordinality f (fact, place)
    where notification.before -> f.fact is distinct from rules.ask_facts(ask) -> f.fact;
    return asker || ' changed ' || rules.in_words(names) || '.';
  when 'Ask cancelled', 'Ask removed' then
    -- Nobody is a Buddy in it any more, so this looks for whoever was when it ended.
    if not exists (
      select from public.join_requests r
      where r.ask_id = ask.ask_id and r.requester_id = notification.person_id and r.status = 'Accepted'
    ) then
      return null;
    elsif notification.kind = 'Ask cancelled' then
      return asker || ' cancelled this Ask.';
    elsif ask.removed_at is not null then
      return 'Along removed this Ask.';
    end if;
  when 'Ask restored' then
    if rules.is_buddy(ask.ask_id, notification.person_id) and not rules.has_started(ask) then
      return 'Along restored this Ask, so it’s back on.';
    end if;
  when 'Blocked Buddy' then
    -- Mustn't say who. See rules.has_blocked_buddy.
    if rules.is_buddy(ask.ask_id, notification.person_id) and exists (
      select from rules.buddies b
      join rules.blocks_to_show k on k.blocked_id = b.person_id
      where b.ask_id = ask.ask_id and k.blocker_id = notification.person_id
    ) then
      return 'Someone you’ve blocked is also in this Ask.';
    end if;
  end case;
  return null;
end
$$;

-- What happens in Along that people are told of.

create function rules.notify_of_join_request()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.status = 'Waiting' then
    perform rules.notify(a.asker_id, 'Join Request', a.ask_id, new.join_request_id)
    from public.asks a where a.ask_id = new.ask_id;
  elsif new.status = 'Declined' then
    perform rules.notify(new.requester_id, 'Declined', new.ask_id, new.join_request_id);
  elsif new.status = 'Accepted' then
    perform rules.notify(new.requester_id, 'Accepted', new.ask_id, new.join_request_id);
    -- Whoever did the blocking, whether they or the other just joined. Only ever told of it if
    -- rules.blocks_to_show lets them be.
    perform rules.notify(k.blocker_id, 'Blocked Buddy', new.ask_id)
    from rules.buddies b
    join rules.blocks_to_show k on (k.blocker_id, k.blocked_id) in (
      (b.person_id, new.requester_id), (new.requester_id, b.person_id)
    )
    where b.ask_id = new.ask_id;
  end if;
  return null;
end
$$;
create trigger notify_of_new_join_request after insert on public.join_requests
  for each row execute function rules.notify_of_join_request();
create trigger notify_of_answered_join_request after update of status on public.join_requests
  for each row when (old.status <> new.status) execute function rules.notify_of_join_request();

-- Tells everyone else in the chat, at most once until they next open it or an hour passes. Messages in
-- between are left for them to find. send_message lets in one message at a time.
create function rules.notify_of_message()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  insert into rules.notifications as n (person_id, kind, ask_id, send_at, first_message)
  select c.person_id, 'Message', new.ask_id, outside.now(), new.position
  from rules.chat_members c
  where c.ask_id = new.ask_id and c.person_id <> new.sender_id
    and not rules.are_blocked(c.person_id, new.sender_id)
  on conflict on constraint notifications_person_id_kind_ask_id_join_request_id_key
  do update set send_at = excluded.send_at, sent_at = null, first_message = excluded.first_message
  where n.sent_at is not null and (
    n.sent_at <= outside.now() - interval '1 hour'
    or exists (
      select from public.chat_reads r
      where r.ask_id = n.ask_id and r.person_id = n.person_id and r.up_to >= n.last_message
    )
  );
  return null;
end
$$;
create trigger notify_of_message after insert on public.chat_messages
  for each row execute function rules.notify_of_message();

-- For a saved Ask. Waits 2 minutes, so that several edits in a row are told of as one, and only if they add
-- up to a change. Runs before edit_ask changes the meeting point.
create function rules.notify_of_edited_ask()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  insert into rules.notifications as n (person_id, kind, ask_id, send_at, before)
  select b.person_id, 'Ask changed', b.ask_id, outside.now() + interval '2 minutes', rules.ask_facts(old)
  from rules.buddies b where b.ask_id = new.ask_id
  on conflict on constraint notifications_person_id_kind_ask_id_join_request_id_key
  do update set send_at = excluded.send_at, sent_at = null, before = excluded.before
  where n.sent_at is not null;
  return null;
end
$$;
create trigger notify_of_edited_ask after update of title on public.asks
  for each row execute function rules.notify_of_edited_ask();

-- For an Ask that its Asker, or a ban, cancels, or that an admin removes or restores. Cancelled and removed
-- look the same to its Buddies as in the app. They're told only of what differs from what they last heard:
-- not that one they know is off is cancelled as well, nor that one they never heard was removed is restored.
create function rules.notify_of_ended_ask()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if rules.has_ended(old) = rules.has_ended(new) or rules.has_started(new) then return null; end if;
  if not rules.has_ended(new) then
    perform rules.notify(n.person_id, 'Ask restored', new.ask_id)
    from rules.notifications n
    where n.ask_id = new.ask_id and n.kind = 'Ask removed' and n.sent_at is not null
      -- Still to be tried again, so they haven't heard. Now it never will be.
      and not exists (
        select from rules.pushes p
        where p.notification_id = n.notification_id and p.ticket_id is null and p.request_id is null
      );
    return null;
  end if;
  perform rules.notify(
    r.requester_id,
    case when new.cancelled_at is null then 'Ask removed' else 'Ask cancelled' end::rules.notification_kind,
    new.ask_id
  )
  from public.join_requests r
  where r.ask_id = new.ask_id and r.status = 'Accepted' and not exists (
    select from rules.notifications n
    where n.ask_id = new.ask_id and n.person_id = r.requester_id
      and n.kind = 'Ask restored' and n.sent_at is null
  );
  delete from rules.notifications n
  where n.ask_id = new.ask_id and n.kind = 'Ask restored' and n.sent_at is null;
  return null;
end
$$;
create trigger notify_of_ended_ask after update of cancelled_at, removed_at on public.asks
  for each row execute function rules.notify_of_ended_ask();

-- As before, but tells them. Only here, as a block or an admin restoring an Ask can also make someone
-- Removed, and they aren't told of that.
create or replace function public.remove_buddy(join_request_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  request public.join_requests := rules.lock_my_received_request(remove_buddy.join_request_id);
begin
  if request.status = 'Removed' then return; end if;
  if request.status = 'Left' then
    raise exception 'They’ve already left this Ask.';
  elsif not rules.is_buddy(request.ask_id, request.requester_id) then
    raise exception 'They’re not a Buddy in this Ask.';
  end if;
  update public.join_requests r set status = 'Removed', ended_at = outside.now()
  where r.join_request_id = request.join_request_id;
  perform rules.notify(request.requester_id, 'Removed', request.ask_id, request.join_request_id);
end
$$;

-- Sending.

-- A notification on its way to one phone. First it's sent, which gets a ticket. Later the ticket gets a
-- receipt, which says what became of it.
create table rules.pushes (
  push_id bigint generated always as identity primary key,
  notification_id bigint not null references rules.notifications (notification_id) on delete cascade,
  phone_token text not null,
  -- When to send it, or ask for its receipt.
  next_at timestamptz not null,
  tries integer not null default 0,
  sent_at timestamptz,
  ticket_id text,
  -- What the push service was last asked about it, until it answers.
  request_id bigint,
  asked_at timestamptz
);
create index on rules.pushes (notification_id);
create index on rules.pushes (next_at);

-- Sends one, if it still should be.
create function rules.send_push(push rules.pushes)
returns void
language plpgsql set search_path = ''
as $$
declare
  notification rules.notifications;
  body text;
  asked bigint;
  about text;
begin
  select n.* into notification from rules.notifications n
  where n.notification_id = push.notification_id;
  -- If there's something new to tell, that goes instead.
  if notification.sent_at is not null and exists (
    select from rules.phones_in_use p
    where p.phone_token = push.phone_token and p.person_id = notification.person_id
  ) then
    body := rules.write_notification(notification);
  end if;
  if body is not null then
    -- A newer one about the same thing takes its place on the phone.
    about := md5(concat_ws(' ', notification.kind, notification.ask_id, notification.join_request_id));
    asked := outside.ask_push_service('send', jsonb_build_array(jsonb_build_object(
      'to', push.phone_token,
      'title', (select a.title from public.asks a where a.ask_id = notification.ask_id),
      'body', body,
      'data', jsonb_strip_nulls(jsonb_build_object(
        -- So that the app doesn't open it for anyone who signs in on the phone later.
        'person_id', notification.person_id,
        'kind', notification.kind,
        'ask_id', notification.ask_id,
        'join_request_id', notification.join_request_id
      )),
      'sound', 'default',
      -- The app makes this channel before it asks for an address: see src/notifications/phone.ts.
      'channelId', 'default',
      'priority', 'high',
      -- No use after a day.
      'ttl', 86400,
      'tag', about,
      'collapseId', about
    )));
  end if;
  if asked is null then
    delete from rules.pushes p where p.push_id = push.push_id;
  else
    update rules.pushes p set
      request_id = asked, tries = p.tries + 1,
      asked_at = outside.now(), sent_at = outside.now()
    where p.push_id = push.push_id;
  end if;
end
$$;

-- Deals with what the push service says went wrong with one, and forgets it. Anything the founder has to put
-- right goes in the database's log.
create function rules.fail_push(push rules.pushes, error text)
returns void
language plpgsql set search_path = ''
as $$
begin
  if error = 'DeviceNotRegistered' then
    -- Unless the app has been opened on it since, which makes the address good again.
    delete from rules.phones p where p.phone_token = push.phone_token and p.kept_at <= push.sent_at;
  else
    raise warning 'A notification wasn’t delivered: %', coalesce(error, 'no reason given');
  end if;
  delete from rules.pushes p where p.push_id = push.push_id;
end
$$;

-- Reads the push service's answer about one. Never sends one again unless the service said it didn't take
-- it, as it could arrive twice.
create function rules.read_push_answer(push rules.pushes)
returns void
language plpgsql set search_path = ''
as $$
declare
  answer record;
  result jsonb;
  busy boolean;
begin
  select a.* into answer from outside.push_service_answer(push.request_id) a;
  if not found and push.asked_at > outside.now() - interval '10 minutes' then return; end if;
  busy := coalesce(answer.status = 429 or answer.status >= 500, false);

  if push.ticket_id is null then
    result := answer.content -> 'data' -> 0;
    if busy and push.tries < 5 then
      -- After 1, 2, 4 and 8 minutes.
      update rules.pushes p set
        request_id = null, next_at = outside.now() + interval '1 minute' * 2 ^ (p.tries - 1)
      where p.push_id = push.push_id;
    elsif answer.status = 200 and result ->> 'status' = 'ok' then
      update rules.pushes p set
        request_id = null, ticket_id = result ->> 'id', next_at = outside.now() + interval '15 minutes'
      where p.push_id = push.push_id;
    else
      perform rules.fail_push(push, coalesce(
        result -> 'details' ->> 'error', answer.content -> 'errors' -> 0 ->> 'code',
        'status ' || answer.status, 'no answer'
      ));
    end if;
    return;
  end if;

  result := answer.content -> 'data' -> push.ticket_id;
  if result ->> 'status' = 'ok' then
    delete from rules.pushes p where p.push_id = push.push_id;
  elsif result is not null then
    perform rules.fail_push(push, result -> 'details' ->> 'error');
  -- Expo keeps receipts for a day.
  elsif push.sent_at <= outside.now() - interval '1 day' then
    delete from rules.pushes p where p.push_id = push.push_id;
  else
    update rules.pushes p set request_id = null, next_at = outside.now() + interval '30 minutes'
    where p.push_id = push.push_id;
  end if;
end
$$;

-- Sends everything due, and follows up what was sent. Runs every 10 seconds. Tests give the people they
-- made, as other tests go by other clocks. One that goes wrong doesn't hold up the rest.
create function rules.send_notifications(only_to uuid[] default null)
returns void
language plpgsql set search_path = ''
as $$
declare
  notification rules.notifications;
  push rules.pushes;
  tickets jsonb;
  asked bigint;
begin
  for push in
    select p.* from rules.pushes p
    join rules.notifications n on n.notification_id = p.notification_id
    where p.request_id is not null and (only_to is null or n.person_id = any (only_to))
    order by p.push_id limit 1000 for update of p skip locked
  loop
    begin
      perform rules.read_push_answer(push);
    exception when others then
      raise warning 'Reading about push % failed: %', push.push_id, sqlerrm;
      delete from rules.pushes p where p.push_id = push.push_id;
    end;
  end loop;

  for notification in
    select n.* from rules.notifications n
    where n.sent_at is null and n.send_at <= outside.now()
      and (only_to is null or n.person_id = any (only_to))
    order by n.send_at, n.notification_id limit 500 for update skip locked
  loop
    begin
      -- After a day, as when sending has stopped for some reason, it would only confuse.
      if notification.send_at > outside.now() - interval '1 day'
        and exists (select from rules.phones_in_use p where p.person_id = notification.person_id)
        and rules.write_notification(notification) is not null then
        update rules.notifications n set
          sent_at = outside.now(),
          last_message = case when n.kind = 'Message' then (
            select max(m.position) from public.chat_messages m
            where m.ask_id = n.ask_id and not rules.are_blocked(m.sender_id, n.person_id)
          ) end
        where n.notification_id = notification.notification_id;
        insert into rules.pushes (notification_id, phone_token, next_at)
        select notification.notification_id, p.phone_token, outside.now()
        from rules.phones_in_use p where p.person_id = notification.person_id;
      else
        delete from rules.notifications n where n.notification_id = notification.notification_id;
      end if;
    exception when others then
      raise warning 'Notification % failed: %', notification.notification_id, sqlerrm;
      delete from rules.notifications n where n.notification_id = notification.notification_id;
    end;
  end loop;

  for push in
    select p.* from rules.pushes p
    join rules.notifications n on n.notification_id = p.notification_id
    where p.request_id is null and p.ticket_id is null and p.next_at <= outside.now()
      and (only_to is null or n.person_id = any (only_to))
    order by p.push_id limit 500 for update of p skip locked
  loop
    begin
      perform rules.send_push(push);
    exception when others then
      raise warning 'Sending push % failed: %', push.push_id, sqlerrm;
      delete from rules.pushes p where p.push_id = push.push_id;
    end;
  end loop;

  -- Up to 1000 receipts can be asked for at once.
  select jsonb_agg(due.ticket_id) into tickets from (
    select p.ticket_id from rules.pushes p
    join rules.notifications n on n.notification_id = p.notification_id
    where p.request_id is null and p.ticket_id is not null and p.next_at <= outside.now()
      and (only_to is null or n.person_id = any (only_to))
    order by p.push_id limit 1000 for update of p skip locked
  ) due;
  if tickets is not null then
    asked := outside.ask_push_service('getReceipts', jsonb_build_object('ids', tickets));
    update rules.pushes p set request_id = asked, asked_at = outside.now()
    where tickets ? p.ticket_id;
  end if;
end
$$;

-- Clears up what's no longer needed. Goes by the real time for what cron itself records.
create function rules.tidy_notifications()
returns void
language sql set search_path = ''
as $$
  delete from rules.phones p where not exists (select from auth.sessions s where s.id = p.session_id);
  delete from rules.notifications n where n.sent_at < outside.now() - interval '30 days';
  delete from cron.job_run_details d where d.end_time < pg_catalog.now() - interval '7 days';
$$;

select cron.schedule('send-notifications', '10 seconds', 'select rules.send_notifications()');
select cron.schedule('tidy-notifications', '15 22 * * *', 'select rules.tidy_notifications()');
