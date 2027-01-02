-- Reminders: to everyone in a One-off Ask 2 hours before it starts, and to the Asker of an Ongoing Ask 2
-- days before it expires. Each is planned as soon as its time is known. Whether it's still right is decided
-- when it's sent, in rules.write_notification.

alter table rules.notifications
  -- Only for a reminder: the start or expiry it's about.
  add column reminds_of timestamptz,
  drop constraint notifications_person_id_kind_ask_id_join_request_id_key,
  -- So nobody is told the same thing twice, nor reminded twice of the same time, even if an Ask is moved
  -- away from it and back. Named in the functions that add notifications.
  add constraint notifications_person_id_kind_ask_id_join_request_id_key
    unique nulls not distinct (person_id, kind, ask_id, join_request_id, reminds_of);

-- What an Ask's reminder is about, and when it's due.
create function rules.reminder_of(ask public.asks)
returns table (kind rules.notification_kind, reminds_of timestamptz, due_at timestamptz)
language sql stable set search_path = ''
as $$
  select 'Ask starting'::rules.notification_kind, ask.starts_at, ask.starts_at - interval '2 hours'
  where ask.kind = 'One-off'
  union all
  select 'Ask expiring', rules.ask_expires_at(ask), rules.ask_expires_at(ask) - interval '2 days'
  where ask.kind = 'Ongoing';
$$;

-- Plans to remind someone of an Ask, unless they already are or will be reminded of the same time. It goes
-- when it's due, but never before soonest. Without that, one that's already due isn't sent at all.
create function rules.plan_reminder(ask public.asks, person_id uuid, soonest timestamptz default null)
returns void
language sql set search_path = ''
as $$
  insert into rules.notifications (person_id, kind, ask_id, send_at, reminds_of)
  select plan_reminder.person_id, r.kind, ask.ask_id, greatest(r.due_at, soonest), r.reminds_of
  from rules.reminder_of(ask) r
  where r.reminds_of > outside.now() and (r.due_at > outside.now() or soonest is not null)
  on conflict on constraint notifications_person_id_kind_ask_id_join_request_id_key do nothing;
$$;

-- For an Ask that's posted, edited, renewed, or no longer hidden or removed.
create function rules.plan_reminders_of_ask()
returns trigger
language plpgsql set search_path = ''
as $$
declare
  -- Stays null for a new Ask: an Asker who has just posted one that starts within 2 hours needs no reminder.
  soonest timestamptz;
begin
  if tg_op = 'UPDATE' then
    if num_nonnulls(old.hidden_at, old.removed_at) > 0
      and num_nonnulls(new.hidden_at, new.removed_at) = 0 then
      soonest := outside.now();
    elsif (select r from rules.reminder_of(old) r) = (select r from rules.reminder_of(new) r) then
      return null;
    else
      -- Waits as long as rules.notify_of_edited_ask does, in case there's another edit.
      soonest := outside.now() + interval '2 minutes';
    end if;
    delete from rules.notifications n
    where n.ask_id = new.ask_id and n.sent_at is null and n.reminds_of is not null
      and not exists (
        select from rules.reminder_of(new) r where r.kind = n.kind and r.reminds_of = n.reminds_of
      );
  end if;

  perform rules.plan_reminder(new, new.asker_id, soonest);
  if new.kind = 'One-off' then
    perform rules.plan_reminder(new, b.person_id, soonest)
    from rules.buddies b where b.ask_id = new.ask_id;
  end if;
  return null;
end
$$;
create trigger plan_reminders_of_new_ask after insert on public.asks
  for each row execute function rules.plan_reminders_of_ask();
-- Editing an Ask always sets its title.
create trigger plan_reminders_of_changed_ask
  after update of title, renewed_at, hidden_at, removed_at on public.asks
  for each row execute function rules.plan_reminders_of_ask();

-- For a new Buddy, at once if the Ask starts within 2 hours. Named to run after
-- notify_of_answered_join_request, so that they're told they were accepted first.
create function rules.plan_reminder_of_buddy()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  perform rules.plan_reminder(a, new.requester_id, outside.now())
  from public.asks a where a.ask_id = new.ask_id and a.kind = 'One-off';
  return null;
end
$$;
create trigger plan_reminder_of_buddy after update of status on public.join_requests
  for each row when (old.status <> new.status and new.status = 'Accepted')
  execute function rules.plan_reminder_of_buddy();

-- As before, but writes reminders too.
create or replace function rules.write_notification(notification rules.notifications)
returns text
language plpgsql stable set search_path = ''
as $$
declare
  ask public.asks;
  request public.join_requests;
  asker text;
  names text[];
  -- For a reminder, in Lahore.
  ask_time timestamp := notification.reminds_of at time zone 'Asia/Karachi';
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
  when 'Ask starting', 'Ask expiring' then
    -- Only of a time that's still right and still ahead.
    if not exists (
      select from rules.reminder_of(ask) r
      where r.kind = notification.kind and r.reminds_of = notification.reminds_of
        and r.reminds_of > outside.now()
    ) then
      return null;
    elsif notification.kind = 'Ask expiring' then
      -- Nor if it's closed, or hidden, when the app doesn't offer to renew it.
      if rules.ask_status(ask) <> 'Active' then return null; end if;
      return 'This Ask expires on '
        || to_char(ask_time, 'FMDay FMDD FMMonth') || ' at ' || to_char(ask_time, 'FMHH12:MI am')
        || '. Renew it to keep it going.';
    elsif rules.has_ended(ask) then
      return null;
    elsif notification.person_id = ask.asker_id then
      -- Closed with nobody coming, it's as good as cancelled.
      if ask.closed_at is not null and rules.buddy_count(ask.ask_id) = 0 then return null; end if;
    elsif not rules.is_buddy(ask.ask_id, notification.person_id) then
      return null;
    end if;
    return 'Coming up: this Ask starts at ' || to_char(ask_time, 'FMHH12:MI am') || '.';
  end case;
  return null;
end
$$;

-- As before, but a phone that was off doesn't show a reminder once it's too late.
create or replace function rules.send_push(push rules.pushes)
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
      -- No use after a day, nor a reminder after what it reminds of.
      'ttl', least(86400, ceil(extract(epoch from notification.reminds_of - outside.now())))::integer,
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

-- For Asks from before there were reminders. What was already due is left.
select rules.plan_reminder(a, a.asker_id) from public.asks a where not rules.has_ended(a);
select rules.plan_reminder(a, b.person_id)
from rules.buddies b join public.asks a on a.ask_id = b.ask_id where a.kind = 'One-off';
