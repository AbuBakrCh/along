-- Lets people report a profile, an Ask or a chat message, and admins review what was reported. Only admins
-- may learn of a report or who made it. At most, people in an Ask can see that it's hidden or removed.

-- Who may review reports. Nothing in Along adds anyone: it's done by hand in the database, as
-- docs/admin-page.md says. An admin needs no profile.
create table public.admins (
  person_id uuid primary key references auth.users (id) on delete cascade
);
alter table public.admins enable row level security;

create function rules.is_admin()
returns boolean
language sql stable set search_path = ''
as $$ select exists (select from public.admins a where a.person_id = (select auth.uid())) $$;

-- Every operation for admins must start with this, and has a name that starts with admin_.
create function rules.require_admin()
returns void
language plpgsql stable set search_path = ''
as $$
begin
  if not rules.is_admin() then
    raise exception 'Only an admin can do this.' using errcode = 'insufficient_privilege';
  end if;
end
$$;

-- So that the admin page can say so to anyone else.
create function public.am_i_admin()
returns boolean
language sql stable security definer set search_path = ''
as $$ select rules.is_admin() $$;
grant execute on function public.am_i_admin to authenticated;

create type public.report_kind as enum ('Profile', 'Ask', 'Message');

-- In the order they are shown.
create type public.report_reason as enum (
  'Romantic advances', 'Harassment or threats', 'Fake picture', 'False age or gender', 'No-show',
  'Offensive content', 'Spam or scam', 'Something else'
);

-- In the order they happen to a report or an Ask.
create type public.admin_action as enum ('Dismiss report', 'Remove Ask', 'Restore Ask');

-- Everything admins have done. Kept even once the admin, or what they did it to, is gone.
create table public.admin_actions (
  admin_action_id bigint generated always as identity primary key,
  admin_id uuid not null,
  action public.admin_action not null,
  -- Whichever of these it was done to.
  report_id uuid,
  ask_id uuid,
  done_at timestamptz not null default outside.now()
);
alter table public.admin_actions enable row level security;

-- Each has a copy of what was reported, as it was then, in case it's edited or deleted. So the ids refer
-- to people, Asks and messages that may be gone, and nothing here is deleted with them.
create table public.reports (
  report_id uuid primary key default gen_random_uuid(),
  kind public.report_kind not null,
  reason public.report_reason not null,
  details text not null,
  reported_at timestamptz not null default outside.now(),
  reporter_id uuid not null,
  -- Whose profile, Ask or message it is.
  author_id uuid not null,
  author jsonb not null,
  -- Their picture then, whose files are kept until the report is reviewed.
  picture_id uuid,
  -- The Ask, or the one whose chat the message is in. Null for a profile.
  ask_id uuid,
  ask jsonb,
  -- Both null unless it's about a message. The second has those around it too, oldest first.
  message_id uuid,
  messages jsonb,
  -- What an admin did about it. Null while it's open.
  reviewed_by bigint references public.admin_actions (admin_action_id)
);
alter table public.reports enable row level security;
create index on public.reports (reported_at) where reviewed_by is null;
create index on public.reports (ask_id);
create index on public.reports ((picture_id::text)) where reviewed_by is null;

-- What a report keeps of a person. Their Social Links are left out, as they're only for people they were
-- shared with.
create function rules.describe_person(person public.profiles)
returns jsonb
language sql stable set search_path = ''
as $$
  select jsonb_build_object(
    'first_name', person.first_name,
    'age', rules.age(person.date_of_birth),
    'gender', person.gender,
    'neighbourhood', person.neighbourhood,
    'interests', person.interests,
    'bio', person.bio,
    'is_verified', rules.is_verified(person.person_id)
  );
$$;

-- What a report keeps of an Ask, and what admins get of one. Its meeting point is left out, as it's only
-- for people in the Ask.
create function rules.describe_ask(ask public.asks)
returns jsonb
language sql stable set search_path = ''
as $$
  select jsonb_build_object(
    'ask_id', ask.ask_id,
    'asker_first_name', (
      select p.first_name from public.profiles p where p.person_id = ask.asker_id
    ),
    'title', ask.title,
    'category', ask.category,
    'kind', ask.kind,
    'starts_at', ask.starts_at,
    'online', ask.online,
    'neighbourhood', ask.neighbourhood,
    'buddies_needed', ask.buddies_needed,
    'details', ask.details,
    'who_pays', ask.who_pays,
    'youngest_age', ask.youngest_age,
    'oldest_age', ask.oldest_age,
    'same_gender', ask.same_gender,
    'verified_only', ask.verified_only
  );
$$;

-- Checks what someone says in a report, and gives the details tidied. Before looking for what they
-- report, so that a refusal never depends on it. The app shows these messages to people as they are.
create function rules.check_report(reason public.report_reason, details text)
returns text
language plpgsql set search_path = ''
as $$
begin
  details := regexp_replace(coalesce(details, ''), '^\s+|\s+$', '', 'g');
  if not rules.has_profile() then
    raise exception 'Create your profile first.';
  elsif reason is null then
    raise exception 'Choose a reason.';
  elsif char_length(details) > 1000 then
    raise exception 'Use 1,000 characters or fewer for the details.';
  end if;
  return details;
end
$$;

-- Keeps a report of someone's profile, or of their Ask or message if one is given. A message needs its Ask.
create function rules.file_report(
  reason public.report_reason,
  details text,
  author_id uuid,
  ask public.asks default null,
  message public.chat_messages default null
)
returns void
language plpgsql set search_path = ''
as $$
declare
  author public.profiles;
begin
  -- Their picture can't be replaced, and then deleted, until the report has it.
  select p.* into author from public.profiles p
  where p.person_id = file_report.author_id for share;
  if not found then return; end if;

  insert into public.reports (
    kind, reason, details, reporter_id, author_id, author, picture_id, ask_id, ask, message_id, messages
  )
  values (
    case
      when message.message_id is not null then 'Message'
      when ask.ask_id is not null then 'Ask'
      else 'Profile'
    end::public.report_kind,
    file_report.reason, file_report.details, (select auth.uid()), author.person_id,
    rules.describe_person(author), author.picture_id,
    ask.ask_id, case when ask.ask_id is not null then rules.describe_ask(ask) end,
    message.message_id,
    case when message.message_id is not null then rules.messages_around(message) end
  );
end
$$;

-- A chat message with up to 10 before it and 5 after, oldest first.
create function rules.messages_around(message public.chat_messages)
returns jsonb
language sql stable set search_path = ''
as $$
  select jsonb_agg(
    jsonb_build_object(
      'message_id', m.message_id,
      'sender_first_name', p.first_name,
      'text', m.text,
      'sent_at', m.sent_at
    ) order by m.position
  )
  from (
    (
      select m.* from public.chat_messages m
      where m.ask_id = message.ask_id and m.position <= message.position
      order by m.position desc limit 11
    )
    union all
    (
      select m.* from public.chat_messages m
      where m.ask_id = message.ask_id and m.position > message.position
      order by m.position limit 5
    )
  ) m
  join public.profiles p on p.person_id = m.sender_id;
$$;

-- The three below answer the same whether or not there's anything to report, or the person is blocked with
-- whoever it's about: saying so would let someone who is blocked tell that from an account being deleted.
-- Nor do they check that the person can still see it, as they may have lost that since. Ids can't be guessed,
-- so having one means having seen it.

-- Reports someone's profile.
create function public.report_profile(
  person_id uuid,
  reason public.report_reason,
  details text default ''
)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  details := rules.check_report(reason, details);
  if report_profile.person_id = (select auth.uid()) then
    raise exception 'You can’t report yourself.';
  end if;
  perform rules.file_report(reason, details, report_profile.person_id);
end
$$;
grant execute on function public.report_profile to authenticated;

alter table public.asks
  -- When enough people had reported it. Null once an admin has reviewed them all, or shown it again.
  add column hidden_at timestamptz,
  -- Null unless an admin has removed it.
  add column removed_at timestamptz;

-- Reports an Ask. The third person to do so hides it until an admin has reviewed the reports. Each counts
-- once, however often they report it, and not at all once an admin has reviewed a report of it from them, so
-- that the same three people can't keep hiding an Ask that an admin has let stay.
create function public.report_ask(ask_id uuid, reason public.report_reason, details text default '')
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  ask public.asks;
begin
  details := rules.check_report(reason, details);
  -- One at a time for each Ask, or three at once could each miss the others.
  select a.* into ask from public.asks a where a.ask_id = report_ask.ask_id for no key update;
  if not found then return; end if;
  if ask.asker_id = (select auth.uid()) then
    raise exception 'You can’t report your own Ask.';
  end if;
  perform rules.file_report(reason, details, ask.asker_id, ask);

  if ask.hidden_at is null and (
    select count(*) from (
      select from public.reports r
      where r.ask_id = ask.ask_id and r.kind = 'Ask'
      group by r.reporter_id
      having bool_and(r.reviewed_by is null)
    ) people
  ) >= 3 then
    update public.asks a set hidden_at = outside.now() where a.ask_id = ask.ask_id;
  end if;
end
$$;
grant execute on function public.report_ask to authenticated;

-- Reports a chat message. Comes to nothing if the person has never been in its chat.
create function public.report_message(
  message_id uuid,
  reason public.report_reason,
  details text default ''
)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  message public.chat_messages;
  ask public.asks;
begin
  details := rules.check_report(reason, details);
  select m.* into message from public.chat_messages m
  where m.message_id = report_message.message_id;
  if not found then return; end if;
  select a.* into ask from public.asks a where a.ask_id = message.ask_id;
  if message.sender_id = me then
    raise exception 'You can’t report your own message.';
  elsif ask.asker_id <> me and not exists (
    select from public.join_requests r
    where r.ask_id = ask.ask_id and r.requester_id = me and r.status in ('Accepted', 'Left', 'Removed')
  ) then
    return;
  end if;
  perform rules.file_report(reason, details, message.sender_id, ask, message);
end
$$;
grant execute on function public.report_message to authenticated;

-- What has been done about an Ask, as admins are told, whatever its Asker has done to it.
create type public.ask_moderation as enum ('Visible', 'Hidden', 'Removed');

-- The reports nobody has reviewed, oldest first. The only place that says who made one.
create function public.admin_get_open_reports()
returns table (
  report_id uuid,
  kind public.report_kind,
  reason public.report_reason,
  details text,
  reported_at timestamptz,
  -- Whether it has waited more than 24 hours.
  is_overdue boolean,
  -- Null if they've deleted their profile.
  reporter_first_name text,
  author_id uuid,
  author jsonb,
  picture_id uuid,
  ask_id uuid,
  ask jsonb,
  -- What the Ask says now. Null unless that has changed.
  edited_ask jsonb,
  -- Null if there's no Ask, or it has been deleted.
  ask_state public.ask_moderation,
  message_id uuid,
  messages jsonb
)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform rules.require_admin();
  return query
  select r.report_id, r.kind, r.reason, r.details, r.reported_at,
    r.reported_at < outside.now() - interval '24 hours', p.first_name, r.author_id, r.author,
    r.picture_id, r.ask_id, r.ask,
    case
      when now_says.ask - 'asker_first_name' <> r.ask - 'asker_first_name' then now_says.ask
    end,
    case
      when a.ask_id is null then null
      when a.removed_at is not null then 'Removed'
      when a.hidden_at is not null then 'Hidden'
      else 'Visible'
    end::public.ask_moderation,
    r.message_id, r.messages
  from public.reports r
  left join public.profiles p on p.person_id = r.reporter_id
  left join public.asks a on a.ask_id = r.ask_id
  left join lateral (select rules.describe_ask(a) as ask where a.ask_id is not null) now_says on true
  where r.reviewed_by is null
  order by r.reported_at, r.report_id;
end
$$;
grant execute on function public.admin_get_open_reports to authenticated;

-- Closes a report without doing anything else. Once every report of a hidden Ask is closed, it shows again.
create function public.admin_dismiss_report(report_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  report public.reports;
  action_id bigint;
begin
  perform rules.require_admin();
  select r.* into report from public.reports r where r.report_id = admin_dismiss_report.report_id;
  if not found then
    raise exception 'There’s no such report.';
  end if;
  -- Nobody can report the Ask until this is done. In the order report_ask locks them: the Ask first.
  perform from public.asks a where a.ask_id = report.ask_id for no key update;

  insert into public.admin_actions (admin_id, action, report_id)
  values ((select auth.uid()), 'Dismiss report', report.report_id)
  returning admin_action_id into action_id;
  update public.reports r set reviewed_by = action_id
  where r.report_id = report.report_id and r.reviewed_by is null;
  if not found then
    raise exception 'This report has already been reviewed.';
  end if;

  update public.asks a set hidden_at = null
  where a.ask_id = report.ask_id and a.hidden_at is not null and not exists (
    select from public.reports r
    where r.ask_id = a.ask_id and r.kind = 'Ask' and r.reviewed_by is null
  );
end
$$;
grant execute on function public.admin_dismiss_report to authenticated;

-- An Ask for an admin to act on. Nothing else can change it, and nobody can report it, until this
-- transaction ends.
create function rules.lock_ask_for_admin(ask_id uuid)
returns public.asks
language plpgsql set search_path = ''
as $$
declare
  ask public.asks;
begin
  perform rules.require_admin();
  select a.* into ask from public.asks a where a.ask_id = lock_ask_for_admin.ask_id for no key update;
  if not found then
    raise exception 'This Ask has been deleted.';
  end if;
  return ask;
end
$$;

-- Records what an admin did to an Ask, which closes every open report of it.
create function rules.review_ask(ask_id uuid, action public.admin_action)
returns void
language plpgsql set search_path = ''
as $$
declare
  action_id bigint;
begin
  insert into public.admin_actions (admin_id, action, ask_id)
  values ((select auth.uid()), review_ask.action, review_ask.ask_id)
  returning admin_action_id into action_id;
  update public.reports r set reviewed_by = action_id
  where r.ask_id = review_ask.ask_id and r.kind = 'Ask' and r.reviewed_by is null;
end
$$;

-- Ends an Ask for everyone in it, as cancelling it would, but it can be restored.
create function public.admin_remove_ask(ask_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  ask public.asks := rules.lock_ask_for_admin(admin_remove_ask.ask_id);
begin
  if ask.removed_at is not null then
    raise exception 'This Ask is already removed.';
  end if;
  update public.asks a set removed_at = outside.now() where a.ask_id = ask.ask_id;
  perform rules.review_ask(ask.ask_id, 'Remove Ask');
end
$$;
grant execute on function public.admin_remove_ask to authenticated;

-- Undoes the removing or hiding of an Ask, so that it's as it would have been by now.
create function public.admin_restore_ask(ask_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  ask public.asks := rules.lock_ask_for_admin(admin_restore_ask.ask_id);
begin
  if ask.removed_at is null and ask.hidden_at is null then
    raise exception 'This Ask isn’t hidden or removed.';
  end if;
  update public.asks a set removed_at = null, hidden_at = null where a.ask_id = ask.ask_id;
  perform rules.review_ask(ask.ask_id, 'Restore Ask');
end
$$;
grant execute on function public.admin_restore_ask to authenticated;

-- The Asks that are removed, latest first, so that they can be restored.
create function public.admin_get_removed_asks()
returns table (asker_id uuid, ask_id uuid, ask jsonb, removed_at timestamptz)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform rules.require_admin();
  return query
  select a.asker_id, a.ask_id, rules.describe_ask(a), a.removed_at
  from public.asks a
  where a.removed_at is not null
  order by a.removed_at desc, a.ask_id;
end
$$;
grant execute on function public.admin_get_removed_asks to authenticated;

-- Everything below is as before, but for Asks that are hidden or removed, and pictures in reports.

alter type public.ask_status add value 'Removed';
alter type public.ask_status add value 'Hidden';

-- Where an Ask is in its life. Only an Active one can be in the Feed. A removed one is as good as
-- cancelled, unless it's restored. A hidden one is otherwise as it was.
create or replace function rules.ask_status(ask public.asks)
returns public.ask_status
language sql stable set search_path = ''
as $$
  select case
    when ask.cancelled_at is not null then 'Cancelled'
    when ask.removed_at is not null then 'Removed'
    when ask.closed_at is not null then 'Closed'
    when rules.has_started(ask) then 'Past'
    when rules.ask_expires_at(ask) <= outside.now() then 'Expired'
    when ask.hidden_at is not null then 'Hidden'
    else 'Active'
  end::public.ask_status;
$$;

-- Everyone who is a current Buddy in an Ask: whoever's Join Request its Asker has accepted. Nobody is in
-- a cancelled or removed one. The one place that says so, for everything that depends on who the Buddies
-- are.
create or replace view rules.buddies as
select r.ask_id, r.requester_id as person_id from public.join_requests r
join public.asks a on a.ask_id = r.ask_id
where r.status = 'Accepted' and a.cancelled_at is null and a.removed_at is null;

-- Whether someone may receive an Ask: its Asker, its current Buddies and anyone its limits let in,
-- but never someone blocked. Only the Asker and Buddies while it's hidden or removed. So may whoever was a
-- Buddy when it was cancelled or removed, to learn that it was. Anything that gives people Asks, or lets
-- them act on one, must check this.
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
        ask.hidden_at is null and ask.removed_at is null
        and (ask.youngest_age is null or rules.age(person.date_of_birth) >= ask.youngest_age)
        and (ask.oldest_age is null or rules.age(person.date_of_birth) <= ask.oldest_age)
        and (not ask.same_gender or person.gender = (
          select asker.gender from public.profiles asker where asker.person_id = ask.asker_id
        ))
      )
    )
  );
$$;

-- The signed-in person's own Ask, unless it's cancelled or removed. Nothing else can change it until this
-- transaction ends.
create or replace function rules.lock_my_ask(ask_id uuid)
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
  elsif rules.ask_status(ask) = 'Removed' then
    raise exception 'This Ask was removed.';
  end if;
  return ask;
end
$$;

-- Refuses an Ask that would become a person's fourth active one, by any route but an admin restoring it.
-- A hidden one still counts, so that hiding someone's Asks doesn't make room for more.
create or replace function rules.limit_active_asks()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if rules.ask_status(new) not in ('Active', 'Hidden') then return new; end if;
  if tg_op = 'UPDATE' and (rules.ask_status(old) in ('Active', 'Hidden') or old.removed_at is not null)
  then
    return new;
  end if;

  -- One at a time for each person, or two at once could both be let through.
  perform from public.profiles p where p.person_id = new.asker_id for no key update;
  if (
    select count(*) from public.asks a
    where a.asker_id = new.asker_id and a.ask_id <> new.ask_id
      and rules.ask_status(a) in ('Active', 'Hidden')
  ) >= 3 then
    raise exception 'You can have up to 3 active Asks. Close one first.';
  end if;
  return new;
end
$$;

-- Makes the person who sent a Join Request a Buddy, and opens the Ask's chat. Accepting them again changes
-- nothing. Only for people with a picture. The app shows these messages to people as they are.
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
  if ask.hidden_at is not null then
    raise exception 'This Ask is hidden while we check it, so you can’t accept anyone yet.';
  elsif rules.spots_left(ask) <= 0 then
    raise exception 'This Ask is full.';
  -- Its limits may have been edited since the Join Request was sent.
  elsif not rules.may_receive(ask, requester) then
    raise exception '% no longer fits this Ask’s age or gender limits, so you can’t accept them.',
      requester.first_name;
  elsif ask.verified_only and not rules.is_verified(requester.person_id) then
    raise exception '% needs a blue check before you can accept them.', requester.first_name;
  end if;
  update public.join_requests r set status = 'Accepted'
  where r.join_request_id = request.join_request_id;
  update public.asks a set chat_opened_at = outside.now()
  where a.ask_id = request.ask_id and a.chat_opened_at is null;
end
$$;

-- Whether an Ask's chat has become read-only: 7 days after a One-off Ask's start, 14 days after an Ongoing
-- Ask was posted, last renewed or made Ongoing, or when either is cancelled or removed. Renewing an expired
-- one, which a closed one can't be, makes it writable again.
create or replace function rules.chat_is_read_only(ask public.asks)
returns boolean
language sql stable set search_path = ''
as $$
  select case
    when ask.cancelled_at is not null or ask.removed_at is not null then true
    when ask.kind = 'One-off' then ask.starts_at + interval '7 days' <= outside.now()
    else rules.ask_expires_at(ask) <= outside.now()
  end;
$$;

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
  and a.cancelled_at is null and a.removed_at is null
  and not rules.are_blocked(r.requester_id, a.asker_id)
  and (p.facebook_link is not null or p.instagram_link is not null)
union all
select a.asker_id, b.person_id, a.ask_id, null
from rules.buddies b
join public.asks a on a.ask_id = b.ask_id
join public.profiles p on p.person_id = a.asker_id
where a.shares_links
  and (p.facebook_link is not null or p.instagram_link is not null);

-- Whether a picture is kept for an open report, even once nobody has it.
create function rules.is_picture_reported(picture_id text)
returns boolean
language sql stable set search_path = ''
as $$
  select exists (
    select from public.reports r
    where r.picture_id::text = is_picture_reported.picture_id and r.reviewed_by is null
  );
$$;

-- Which files in the pictures bucket the signed-in person may get: small copies of anyone's picture if
-- they have one too, and the full-size copies of people in the same Ask. Admins also get the small copies
-- in open reports.
create or replace function rules.may_get_picture(file text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select from public.profiles p
    where p.picture_id::text = f.picture_id
      and not rules.are_blocked((select auth.uid()), p.person_id)
      and case f.copy
        when 'small' then rules.has_picture()
        when 'full' then rules.may_open_picture(p.person_id)
        else false
      end
  ) or (f.copy = 'small' and rules.is_admin() and rules.is_picture_reported(f.picture_id))
  from (
    select split_part(file, '/', 1) as copy, split_part(split_part(file, '/', 2), '.', 1) as picture_id
  ) f;
$$;

-- Pictures nobody has, whose files can be deleted now.
create or replace function public.get_pictures_to_delete()
returns setof uuid
language sql stable security definer set search_path = ''
as $$
  select d.picture_id from public.pictures_to_delete d
  where d.delete_after <= outside.now() and not rules.is_picture_reported(d.picture_id::text)
  limit 100;
$$;
