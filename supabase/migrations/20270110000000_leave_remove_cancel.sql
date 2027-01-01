-- Before Withdrawn so that, of a person's Join Requests to an Ask sent at the same moment, the
-- one that made them a Buddy comes before those it followed.
alter type public.join_request_status add value 'Removed' before 'Withdrawn';
alter type public.join_request_status add value 'Left' before 'Withdrawn';

alter table public.join_requests
  -- When the person stopped being a Buddy. Null unless they have.
  add column ended_at timestamptz;

-- Gives up the signed-in person's own place in an Ask, even one that is closed or has started. Everything
-- only for Buddies follows from rules.buddies, so they lose it at once and their place reopens.
create function public.leave_ask(ask_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  update public.join_requests r set status = 'Left', ended_at = outside.now()
  where r.ask_id = leave_ask.ask_id
    and r.requester_id = (select auth.uid())
    and r.status = 'Accepted'
    and rules.is_buddy(r.ask_id, r.requester_id);
  -- The same for an Ask they never joined as for none, so nobody learns which it is.
  if not found then
    raise exception 'You’re not a Buddy in this Ask.';
  end if;
end
$$;
grant execute on function public.leave_ask to authenticated;

-- A Join Request to one of the signed-in person's own Asks. Nothing else can change either
-- until this transaction ends.
create function rules.lock_my_received_request(join_request_id uuid)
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
  return request;
end
$$;

-- As before, but refused for people who have left or been removed. Two answers at the same
-- moment are taken one after the other.
create or replace function rules.my_request_to_answer(join_request_id uuid)
returns public.join_requests
language plpgsql set search_path = ''
as $$
declare
  request public.join_requests :=
    rules.lock_my_received_request(my_request_to_answer.join_request_id);
begin
  perform rules.my_ask_to_change(request.ask_id);
  if request.status = 'Withdrawn' then
    raise exception 'This Join Request was withdrawn.';
  elsif request.status = 'Left' then
    raise exception 'They’ve already left this Ask.';
  elsif request.status = 'Removed' then
    raise exception 'You’ve already removed them from this Ask.';
  end if;
  return request;
end
$$;

-- Takes a Buddy, given by the Join Request that made them one, out of one of the signed-in
-- person's own Asks for good, even one that is closed or has started. Removing them again
-- changes nothing.
create function public.remove_buddy(join_request_id uuid)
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
end
$$;
grant execute on function public.remove_buddy to authenticated;

-- As before, but refused for people its Asker has removed. Someone who left can send another.
-- Gives the new Join Request's id. Only for people with a picture.
create or replace function public.send_join_request(ask_id uuid, message text)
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
  elsif exists (
    select from public.join_requests r
    where r.ask_id = ask.ask_id and r.requester_id = me.person_id and r.status = 'Declined'
  ) then
    raise exception 'Your Join Request to this Ask was declined, so you can’t send another.';
  elsif exists (
    select from public.join_requests r
    where r.ask_id = ask.ask_id and r.requester_id = me.person_id and r.status = 'Removed'
  ) then
    raise exception 'You were removed from this Ask, so you can’t send it another Join Request.';
  elsif rules.is_buddy(ask.ask_id, me.person_id) then
    raise exception 'You’re already a Buddy in this Ask.';
  elsif rules.spots_left(ask) <= 0 then
    raise exception 'This Ask is full.';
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

alter type public.ask_status add value 'Cancelled';

alter table public.asks
  -- Null unless its Asker has cancelled it.
  add column cancelled_at timestamptz;

-- Whether an Ask is a One-off Ask whose time has come, even if it was closed before.
create function rules.has_started(ask public.asks)
returns boolean
language sql stable set search_path = ''
as $$ select ask.kind = 'One-off' and ask.starts_at <= outside.now() $$;

-- As before, but Cancelled, whatever else has become of it.
create or replace function rules.ask_status(ask public.asks)
returns public.ask_status
language sql stable set search_path = ''
as $$
  select case
    when ask.cancelled_at is not null then 'Cancelled'
    when ask.closed_at is not null then 'Closed'
    when rules.has_started(ask) then 'Past'
    when rules.ask_expires_at(ask) <= outside.now() then 'Expired'
    else 'Active'
  end::public.ask_status;
$$;

-- As before, but nobody is a current Buddy in a cancelled Ask.
create or replace view rules.buddies as
select r.ask_id, r.requester_id as person_id from public.join_requests r
join public.asks a on a.ask_id = r.ask_id
where r.status = 'Accepted' and a.cancelled_at is null;

-- As before, but so may whoever was a Buddy when it was cancelled, to learn that it was.
create or replace function rules.may_receive(ask public.asks, person public.profiles)
returns boolean
language sql stable set search_path = ''
as $$
  select ask.asker_id = person.person_id or exists (
    select from public.join_requests r
    where r.ask_id = ask.ask_id and r.requester_id = person.person_id and r.status = 'Accepted'
  ) or (
    (ask.youngest_age is null or rules.age(person.date_of_birth) >= ask.youngest_age)
    and (ask.oldest_age is null or rules.age(person.date_of_birth) <= ask.oldest_age)
    and (not ask.same_gender or person.gender = (
      select asker.gender from public.profiles asker where asker.person_id = ask.asker_id
    ))
  );
$$;

-- The signed-in person's own Ask, unless it's cancelled. Nothing else can change it until this
-- transaction ends.
create function rules.lock_my_ask(ask_id uuid)
returns public.asks
language plpgsql set search_path = ''
as $$
declare
  ask public.asks;
begin
  select a.* into ask from public.asks a
  where a.ask_id = lock_my_ask.ask_id and a.asker_id = (select auth.uid())
  for update;

  -- The same for someone else's Ask as for none, so nobody learns which it is.
  if not found then
    raise exception 'This Ask isn’t available.';
  elsif rules.ask_status(ask) = 'Cancelled' then
    raise exception 'This Ask is cancelled.';
  end if;
  return ask;
end
$$;

-- As before, but refused for a cancelled Ask.
create or replace function rules.my_ask_to_change(ask_id uuid)
returns public.asks
language plpgsql set search_path = ''
as $$
declare
  ask public.asks := rules.lock_my_ask(my_ask_to_change.ask_id);
begin
  if rules.ask_status(ask) = 'Closed' then
    raise exception 'This Ask is closed.';
  elsif rules.ask_status(ask) = 'Past' then
    raise exception 'This Ask has already started.';
  end if;
  return ask;
end
$$;

-- Ends one of the signed-in person's own Asks for everyone in it, for good. It may be closed
-- already, as its Buddies still count on it, but not started.
create function public.cancel_ask(ask_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  ask public.asks := rules.lock_my_ask(cancel_ask.ask_id);
begin
  if rules.has_started(ask) then
    raise exception 'This Ask has already started.';
  end if;
  update public.asks a set cancelled_at = outside.now() where a.ask_id = cancel_ask.ask_id;
end
$$;
grant execute on function public.cancel_ask to authenticated;
