-- Lets admins suspend or ban someone, who loses access to everything at once but can learn why, and makes
-- them say why they do anything.

alter type public.admin_action add value 'Suspend person';
alter type public.admin_action add value 'Ban person';
alter type public.admin_action add value 'Lift suspension';
alter type public.admin_action add value 'Lift ban';

alter table public.admin_actions
  -- Who it was done to, if it was done to a person rather than to a report or an Ask.
  add column person_id uuid,
  -- Why. Null only if it was done before admins had to say. Someone suspended or banned is shown it.
  add column reason text,
  -- Anything else for admins alone.
  add column note text,
  -- What a correction changed, as {"gender": {"from": …, "to": …}}, so that a mistake can be undone.
  add column changes jsonb;
create index on public.admin_actions (person_id);
create index on public.admin_actions (ask_id);

-- Everyone who is or was suspended or banned. Kept even once they've deleted their account.
create table public.restrictions (
  restriction_id bigint generated always as identity primary key,
  person_id uuid not null,
  -- What the admin did, which has the reason.
  admin_action_id bigint not null references public.admin_actions (admin_action_id),
  started_at timestamptz not null default outside.now(),
  -- Null for a ban.
  ends_at timestamptz,
  -- When an admin lifted it or put another in its place. Null if it's left to end by itself.
  lifted_at timestamptz
);
alter table public.restrictions enable row level security;
create index on public.restrictions (person_id) where lifted_at is null;

-- What keeps someone out now, if anything. The one place that says so.
create function rules.restrictions_on(person_id uuid)
returns setof public.restrictions
language sql stable set search_path = ''
as $$
  select r.* from public.restrictions r
  where r.lifted_at is null and (r.ends_at is null or r.ends_at > outside.now())
    and r.person_id = restrictions_on.person_id;
$$;

-- Whether someone is suspended or banned. Anything that sends people something must check this, as nothing
-- else stops what they haven't asked for.
create function rules.is_restricted(person_id uuid)
returns boolean
language sql stable set search_path = ''
as $$ select exists (select from rules.restrictions_on(is_restricted.person_id)) $$;

-- Refuses someone who is suspended or banned. The same whichever it is: get_my_access says more.
create function rules.require_access(person_id uuid)
returns void
language plpgsql stable set search_path = ''
as $$
begin
  if rules.is_restricted(require_access.person_id) then
    -- Answered with the status 403.
    raise sqlstate 'PT403' using message = 'You can’t use Along at the moment.';
  end if;
end
$$;

-- The gates. Between them, these cover every way to get anything from the server.

-- 1. Everything asked of the database, which runs this first: every operation, including any added later,
-- and every table. Someone who is suspended or banned gets only what is named here.
create function public.check_request()
returns void
language plpgsql stable security definer set search_path = ''
as $$
begin
  if current_setting('request.path', true) is distinct from '/rpc/get_my_access' then
    perform rules.require_access((select auth.uid()));
  end if;
end
$$;
grant execute on function public.check_request to anon, authenticated, service_role;
alter role authenticator set pgrst.db_pre_request = 'public.check_request';
notify pgrst, 'reload config';

-- 2. The server's functions, which act for people with full access (supabase/functions/_shared).
create function public.require_access(person_id uuid)
returns void
language sql stable security definer set search_path = ''
as $$ select rules.require_access(require_access.person_id) $$;
grant execute on function public.require_access to service_role;

-- 3. Files and live updates.
create function rules.has_access()
returns boolean
language sql stable security definer set search_path = ''
as $$ select not rules.is_restricted((select auth.uid())) $$;
grant execute on function rules.has_access to authenticated;

alter policy "Get a picture" on storage.objects using (
  bucket_id = 'pictures'
  and storage.allow_only_operation('object.get_authenticated')
  and (select rules.has_access())
  and rules.may_get_picture(name)
);

alter policy "Hear about your own chats" on realtime.messages using (
  extension = 'broadcast'
  and (select realtime.topic()) = 'person:' || (select auth.uid())
  and (select rules.has_access())
);

-- That's checked only when someone starts listening, so nothing may be sent to whoever already was.
create or replace function rules.tell_chat_changed(ask_id uuid, person_id uuid)
returns void
language sql set search_path = ''
as $$
  select realtime.send(
    jsonb_build_object('ask_id', tell_chat_changed.ask_id),
    'chat-changed', 'person:' || tell_chat_changed.person_id, true
  )
  where not rules.is_restricted(tell_chat_changed.person_id);
$$;

-- Tells someone who has Along open that get_my_access may say something else now, and nothing more.
create function rules.tell_access_changed(person_id uuid)
returns void
language sql set search_path = ''
as $$
  select realtime.send('{}', 'access-changed', 'person:' || tell_access_changed.person_id, true);
$$;

create type public.access_state as enum ('Allowed', 'Suspended', 'Banned');

-- What someone may know about what keeps them out, in full: a ban if there's one, or else whichever
-- suspension ends last.
create function rules.access_of(person_id uuid)
returns table (
  state public.access_state,
  reason text,
  note text,
  started_at timestamptz,
  ends_at timestamptz
)
language sql stable set search_path = ''
as $$
  select
    case
      when r.restriction_id is null then 'Allowed'
      when r.ends_at is null then 'Banned'
      else 'Suspended'
    end::public.access_state,
    a.reason, a.note, r.started_at, r.ends_at
  from (values (true)) always
  left join (
    select * from rules.restrictions_on(access_of.person_id) o
    order by o.ends_at desc nulls first, o.restriction_id desc limit 1
  ) r on true
  left join public.admin_actions a on a.admin_action_id = r.admin_action_id;
$$;

-- Whether the signed-in person may use Along, and if not, why and until when. All that someone suspended or
-- banned can get, so it must never say more, such as who reported them or what an admin noted.
create function public.get_my_access()
returns table (
  state public.access_state,
  reason text,
  started_at timestamptz,
  ends_at timestamptz
)
language sql stable security definer set search_path = ''
as $$
  select a.state, a.reason, a.started_at, a.ends_at from rules.access_of((select auth.uid())) a;
$$;
grant execute on function public.get_my_access to authenticated;

-- While someone is suspended or banned, their Asks are as good as hidden. Not a cancelled one, as a ban cancels
-- their Asks (rules.restrict_person) and that has to look the same as if they had done it.

create function rules.is_hidden(ask public.asks)
returns boolean
language sql stable set search_path = ''
as $$
  select ask.hidden_at is not null
    or (ask.cancelled_at is null and rules.is_restricted(ask.asker_id));
$$;

-- As before, but for rules.is_hidden.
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
    when rules.is_hidden(ask) then 'Hidden'
    else 'Active'
  end::public.ask_status;
$$;

-- Whether an Ask's limits let someone in, whatever else keeps them out.
create function rules.fits_limits(ask public.asks, person public.profiles)
returns boolean
language sql stable set search_path = ''
as $$
  select (ask.youngest_age is null or rules.age(person.date_of_birth) >= ask.youngest_age)
    and (ask.oldest_age is null or rules.age(person.date_of_birth) <= ask.oldest_age)
    and (not ask.same_gender or person.gender = (
      select asker.gender from public.profiles asker where asker.person_id = ask.asker_id
    ));
$$;

-- Whether someone may receive an Ask: its Asker, its current Buddies and anyone its limits let in,
-- but never someone blocked. Only the Asker and Buddies while it's hidden or removed. So may whoever was a
-- Buddy when it was cancelled or removed, or anyone its limits let in whose Join Request was waiting when it
-- was removed, to learn that it was. Anything that gives people Asks, or lets them act on one, must check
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
        case
          when ask.removed_at is not null then exists (
            select from public.join_requests r
            where r.ask_id = ask.ask_id and r.requester_id = person.person_id and r.status = 'Waiting'
          )
          else not rules.is_hidden(ask)
        end
        and rules.fits_limits(ask, person)
      )
    )
  );
$$;

-- As before, but without the waiting Join Requests of people who are suspended or banned.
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
    and not (r.status = 'Waiting' and rules.is_restricted(r.requester_id))
  order by r.sent_at, r.join_request_id;
$$;

-- As before, but refuses while the other person is suspended or banned.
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
  -- No admin can correct their age or gender until this is done.
  select p.* into requester from public.profiles p where p.person_id = request.requester_id for share;
  if ask.hidden_at is not null then
    raise exception 'This Ask is hidden while we check it, so you can’t accept anyone yet.';
  elsif rules.is_restricted(requester.person_id) then
    raise exception 'You can’t accept this person at the moment.';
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

-- What admins do from here on. Each needs a reason, and is recorded by this alone.
create function rules.record_action(
  action public.admin_action,
  reason text,
  person_id uuid default null,
  ask_id uuid default null,
  report_id uuid default null,
  note text default null,
  changes jsonb default null
)
returns bigint
language plpgsql set search_path = ''
as $$
declare
  action_id bigint;
begin
  reason := regexp_replace(coalesce(reason, ''), '^\s+|\s+$', '', 'g');
  note := nullif(regexp_replace(coalesce(note, ''), '^\s+|\s+$', '', 'g'), '');
  if reason = '' then
    raise exception 'Say why.';
  elsif char_length(reason) > 500 then
    raise exception 'Use 500 characters or fewer to say why.';
  elsif char_length(note) > 1000 then
    raise exception 'Use 1,000 characters or fewer for the note.';
  end if;
  insert into public.admin_actions (admin_id, action, reason, person_id, ask_id, report_id, note, changes)
  values ((select auth.uid()), action, reason, person_id, ask_id, report_id, note, changes)
  returning admin_action_id into action_id;
  return action_id;
end
$$;

-- A report for an admin to close. Nobody can report its Ask until this transaction ends. In the order
-- report_ask locks them: the Ask first.
create function rules.lock_report_for_admin(report_id uuid)
returns public.reports
language plpgsql set search_path = ''
as $$
declare
  report public.reports;
begin
  select r.* into report from public.reports r where r.report_id = lock_report_for_admin.report_id;
  if not found then
    raise exception 'There’s no such report.';
  end if;
  perform from public.asks a where a.ask_id = report.ask_id for no key update;
  select r.* into report from public.reports r where r.report_id = report.report_id for update;
  if report.review_action_id is not null then
    raise exception 'This report has already been reviewed.';
  end if;
  return report;
end
$$;

-- Closes a report because of what an admin did. Once every report of a hidden Ask is closed, it shows again.
create function rules.close_report(report public.reports, action_id bigint)
returns void
language plpgsql set search_path = ''
as $$
begin
  update public.reports r set review_action_id = action_id where r.report_id = report.report_id;
  update public.asks a set hidden_at = null
  where a.ask_id = report.ask_id and a.hidden_at is not null and not exists (
    select from public.reports r
    where r.ask_id = a.ask_id and r.kind = 'Ask' and r.review_action_id is null
  );
end
$$;

-- Closes the report that something done to a person was for, if it's given.
create function rules.close_report_about(person_id uuid, report_id uuid, action_id bigint)
returns void
language plpgsql set search_path = ''
as $$
declare
  report public.reports;
begin
  if close_report_about.report_id is null then return; end if;
  report := rules.lock_report_for_admin(close_report_about.report_id);
  if report.author_id <> close_report_about.person_id then
    raise exception 'This report is about someone else.';
  end if;
  perform rules.close_report(report, action_id);
end
$$;

-- Without a reason, these refuse rather than being missing, so that the admin page can say so.
drop function public.admin_dismiss_report(uuid);
create function public.admin_dismiss_report(report_id uuid, reason text default '')
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  report public.reports;
begin
  perform rules.require_admin();
  report := rules.lock_report_for_admin(admin_dismiss_report.report_id);
  perform rules.close_report(
    report, rules.record_action('Dismiss report', reason, report_id => report.report_id)
  );
end
$$;
grant execute on function public.admin_dismiss_report to authenticated;

drop function rules.review_ask(uuid, public.admin_action);
create function rules.review_ask(ask_id uuid, action public.admin_action, reason text)
returns void
language plpgsql set search_path = ''
as $$
declare
  action_id bigint := rules.record_action(action, reason, ask_id => review_ask.ask_id);
begin
  update public.reports r set review_action_id = action_id
  where r.ask_id = review_ask.ask_id and r.kind = 'Ask' and r.review_action_id is null;
end
$$;

drop function public.admin_remove_ask(uuid);
create function public.admin_remove_ask(ask_id uuid, reason text default '')
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  ask public.asks;
begin
  perform rules.require_admin();
  ask := rules.lock_ask_for_admin(admin_remove_ask.ask_id);
  if ask.removed_at is not null then
    raise exception 'This Ask is already removed.';
  end if;
  update public.asks a set removed_at = outside.now() where a.ask_id = ask.ask_id;
  perform rules.review_ask(ask.ask_id, 'Remove Ask', reason);
end
$$;
grant execute on function public.admin_remove_ask to authenticated;

drop function public.admin_restore_ask(uuid);
-- Undoes the removing or hiding of an Ask, so that it's as it would have been by now. So if its Asker and a
-- Buddy are blocked, which block_person leaves for now if it's removed, that Buddy's place ends here.
create function public.admin_restore_ask(ask_id uuid, reason text default '')
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  ask public.asks;
begin
  perform rules.require_admin();
  ask := rules.lock_ask_for_admin(admin_restore_ask.ask_id);
  -- First, as an Ask that isn't hidden needs no reason to be refused.
  if regexp_replace(coalesce(reason, ''), '\s', '', 'g') = '' then
    raise exception 'Say why.';
  elsif ask.removed_at is null and ask.hidden_at is null then
    raise exception 'This Ask isn’t hidden or removed.';
  elsif ask.removed_at is not null and ask.cancelled_at is not null then
    raise exception 'This Ask is cancelled, so it can’t be restored.';
  end if;
  update public.asks a set removed_at = null, hidden_at = null where a.ask_id = ask.ask_id;
  -- As if they had left, if they were the first to block the other, or else been removed by the Asker.
  update public.join_requests r set
    status = case
      when (
        select b.blocker_id from public.blocks b
        where (b.blocker_id, b.blocked_id) in (
          (r.requester_id, ask.asker_id), (ask.asker_id, r.requester_id)
        )
        order by b.position limit 1
      ) = r.requester_id then 'Left'
      else 'Removed'
    end::public.join_request_status,
    ended_at = outside.now()
  where r.ask_id = ask.ask_id and r.status = 'Accepted' and ask.cancelled_at is null
    and rules.are_blocked(r.requester_id, ask.asker_id);
  perform rules.review_ask(ask.ask_id, 'Restore Ask', reason);
end
$$;
grant execute on function public.admin_restore_ask to authenticated;

-- As before, but without cancelled ones, which can't be restored.
create or replace function public.admin_get_removed_asks()
returns table (asker_id uuid, ask_id uuid, ask jsonb, removed_at timestamptz)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform rules.require_admin();
  return query
  select a.asker_id, a.ask_id, rules.describe_ask(a), a.removed_at
  from public.asks a
  where a.removed_at is not null and a.cancelled_at is null
  order by a.removed_at desc, a.ask_id;
end
$$;

-- Locks what an admin does to one person, so that two admins take turns.
create function rules.lock_person_for_admin(person_id uuid)
returns void
language sql set search_path = ''
as $$
  select pg_advisory_xact_lock(
    hashtextextended('admin_actions ' || lock_person_for_admin.person_id, 0)
  );
$$;

-- Keeps someone out, until a moment or for good, in place of any suspension they have. Closes one report
-- about them, if it's given.
create function rules.restrict_person(
  person_id uuid,
  action public.admin_action,
  ends_at timestamptz,
  reason text,
  note text,
  report_id uuid
)
returns void
language plpgsql set search_path = ''
as $$
#variable_conflict use_column
declare
  action_id bigint;
begin
  perform rules.lock_person_for_admin(restrict_person.person_id);
  action_id := rules.record_action(
    restrict_person.action, restrict_person.reason, restrict_person.person_id,
    report_id => restrict_person.report_id, note => restrict_person.note
  );
  if not exists (select from auth.users u where u.id = restrict_person.person_id) then
    raise exception 'There’s no such person.';
  elsif exists (select from rules.restrictions_on(restrict_person.person_id) r where r.ends_at is null)
  then
    raise exception '%', case
      when restrict_person.ends_at is null then 'They’re already banned.'
      else 'They’re banned. Lift that first.'
    end;
  end if;

  perform rules.close_report_about(restrict_person.person_id, restrict_person.report_id, action_id);

  update public.restrictions r set lifted_at = outside.now()
  where r.restriction_id in (
    select o.restriction_id from rules.restrictions_on(restrict_person.person_id) o
  );
  insert into public.restrictions (person_id, admin_action_id, ends_at)
  values (restrict_person.person_id, action_id, restrict_person.ends_at);

  -- So that there's always an admin who can get in, and lift this.
  if exists (
    select from public.admins a where exists (
      select from rules.restrictions_on(a.person_id) o where o.admin_action_id = action_id
    )
  ) then
    raise exception 'Admins can’t be suspended or banned. They have to stop being an admin first.';
  end if;
  perform rules.tell_access_changed(restrict_person.person_id);
end
$$;

-- Keeps someone out for some days. They're shown the reason, so it mustn't say who reported them: the note
-- is for that.
create function public.admin_suspend_person(
  person_id uuid,
  days integer,
  reason text,
  note text default null,
  report_id uuid default null
)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform rules.require_admin();
  if days between 1 and 365 is not true then
    raise exception 'Choose from 1 to 365 days.';
  end if;
  perform rules.restrict_person(
    person_id, 'Suspend person', outside.now() + make_interval(days => days), reason, note, report_id
  );
end
$$;
grant execute on function public.admin_suspend_person to authenticated;

-- Keeps someone out until an admin lifts it. For good, it also cancels their own Asks and ends their places in
-- other people's. They're shown the reason here too.
create function public.admin_ban_person(
  person_id uuid,
  reason text,
  note text default null,
  report_id uuid default null
)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform rules.require_admin();
  perform rules.restrict_person(person_id, 'Ban person', null, reason, note, report_id);
end
$$;
grant execute on function public.admin_ban_person to authenticated;

-- Ends someone's suspension or ban, and so gives back everything they had.
create function public.admin_lift_restriction(person_id uuid, reason text)
returns void
language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  state public.access_state;
  ids bigint[];
begin
  perform rules.require_admin();
  perform rules.lock_person_for_admin(admin_lift_restriction.person_id);
  select a.state into state from rules.access_of(admin_lift_restriction.person_id) a;
  perform rules.record_action(
    case when state = 'Banned' then 'Lift ban' else 'Lift suspension' end::public.admin_action,
    admin_lift_restriction.reason, admin_lift_restriction.person_id
  );
  if state = 'Allowed' then
    raise exception 'They aren’t suspended or banned.';
  end if;
  select array_agg(o.restriction_id) into ids
  from rules.restrictions_on(admin_lift_restriction.person_id) o;
  update public.restrictions r set lifted_at = outside.now() where r.restriction_id = any (ids);
  perform rules.tell_access_changed(admin_lift_restriction.person_id);
end
$$;
grant execute on function public.admin_lift_restriction to authenticated;

-- What admins have done to a person, their Asks and the reports about them, latest first.
create function rules.actions_about(person_id uuid)
returns jsonb
language sql stable set search_path = ''
as $$
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'action', a.action, 'done_at', a.done_at, 'reason', a.reason, 'note', a.note,
      'admin_id', a.admin_id, 'admin_email', u.email, 'ask_id', a.ask_id
    ) order by a.admin_action_id desc
  ), '[]')
  from public.admin_actions a
  left join auth.users u on u.id = a.admin_id
  where a.person_id = actions_about.person_id
    or a.ask_id in (select k.ask_id from public.asks k where k.asker_id = actions_about.person_id)
    or a.report_id in (select r.report_id from public.reports r where r.author_id = actions_about.person_id);
$$;

-- One person, by id or by the whole of their email address, or no row if there's none. Most columns are null
-- for someone without a profile. Someone who has deleted their account is found only by id.
create function public.admin_get_person(id_or_email text)
returns table (
  person_id uuid,
  email text,
  first_name text,
  date_of_birth date,
  gender public.gender,
  is_admin boolean,
  -- What they're told about their access, and the note that they aren't.
  state public.access_state,
  reason text,
  note text,
  started_at timestamptz,
  ends_at timestamptz,
  actions jsonb
)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
begin
  perform rules.require_admin();
  return query
  select who.id, u.email::text, p.first_name, p.date_of_birth, p.gender,
    exists (select from public.admins a where a.person_id = who.id),
    o.state, o.reason, o.note, o.started_at, o.ends_at, rules.actions_about(who.id)
  from (
    select u.id from auth.users u
    where btrim(lower(id_or_email)) in (u.id::text, lower(u.email))
    union
    select r.person_id from public.restrictions r where r.person_id::text = btrim(lower(id_or_email))
    union
    select r.author_id from public.reports r where r.author_id::text = btrim(lower(id_or_email))
  ) who
  left join auth.users u on u.id = who.id
  left join public.profiles p on p.person_id = who.id
  cross join lateral rules.access_of(who.id) o;
end
$$;
grant execute on function public.admin_get_person to authenticated;

-- Everyone suspended or banned now, latest first, so that it can be lifted. No name or email for someone who
-- has deleted their account.
create function public.admin_get_restricted_people()
returns table (
  person_id uuid,
  email text,
  first_name text,
  state public.access_state,
  reason text,
  note text,
  started_at timestamptz,
  ends_at timestamptz
)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
begin
  perform rules.require_admin();
  return query
  select who.person_id, u.email::text, p.first_name, o.state, o.reason, o.note, o.started_at, o.ends_at
  from (select distinct r.person_id from public.restrictions r where r.lifted_at is null) who
  left join auth.users u on u.id = who.person_id
  left join public.profiles p on p.person_id = who.person_id
  cross join lateral rules.access_of(who.person_id) o
  where o.state <> 'Allowed'
  order by o.started_at desc, who.person_id;
end
$$;
grant execute on function public.admin_get_restricted_people to authenticated;
