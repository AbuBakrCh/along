-- Keeps out someone suspended or banned who deletes their account and comes back with the same Google or
-- Apple account, and stops their phone number being used again
-- meanwhile.

-- A secret that makes the marks below useless to anyone who gets only them. Without it, every possible phone
-- number could be tried until one matched.
create table rules.mark_secret (secret bytea not null);
insert into rules.mark_secret values (extensions.gen_random_bytes(32));

-- Stands for a Google or Apple account or a phone number: the same one always gives the same mark, but it
-- can't be read back from it. The id is what Auth keeps for the account, which Google and Apple give each
-- time the same person signs in. It isn't their email address, which can change or be hidden.
create function rules.mark(kind text, id text)
returns bytea
language sql stable set search_path = ''
as $$ select extensions.hmac(convert_to(kind || ':' || id, 'UTF8'), s.secret, 'sha256') from rules.mark_secret s $$;

-- All that's kept of someone after they delete their account, and only if they're suspended or banned or a
-- report about them is open.
create table public.identity_marks (
  -- Who they were when they were suspended, banned or reported.
  person_id uuid not null,
  mark bytea not null,
  primary key (person_id, mark)
);
alter table public.identity_marks enable row level security;
create index on public.identity_marks (mark);

create function rules.is_in_force(restriction public.restrictions)
returns boolean
language sql stable set search_path = ''
as $$
  select restriction.lifted_at is null
    and (restriction.ends_at is null or restriction.ends_at > outside.now());
$$;

-- As before, but with those of anyone who has had the same Google or Apple account.
create or replace function rules.restrictions_on(person_id uuid)
returns setof public.restrictions
language sql stable set search_path = ''
as $$
  select r.* from public.restrictions r
  -- The first is also part of the second, but lets this use the index.
  where r.lifted_at is null and rules.is_in_force(r) and (
    r.person_id = restrictions_on.person_id
    or r.person_id in (
      select m.person_id from auth.identities i
      join public.identity_marks m on m.mark = rules.mark(i.provider, i.provider_id)
      where i.user_id = restrictions_on.person_id
    )
  );
$$;

-- Adds marks of everything someone has now to those kept of the person they are or were.
create function rules.mark_identities(person_id uuid, kept_for uuid)
returns void
language sql set search_path = ''
as $$
  insert into public.identity_marks (person_id, mark)
  select kept_for, rules.mark(i.provider, i.provider_id)
  from auth.identities i where i.user_id = mark_identities.person_id
  union
  select kept_for, rules.mark('phone number', n.phone_number)
  from public.phone_numbers n where n.person_id = mark_identities.person_id
  on conflict do nothing;
$$;

-- Deletes the marks that nothing needs any more: everyone's, or only one person's.
create function rules.forget_marks(person_id uuid default null)
returns void
language sql set search_path = ''
as $$
  delete from public.identity_marks m
  where (forget_marks.person_id is null or m.person_id = forget_marks.person_id)
    and not exists (
      select from public.restrictions r where r.person_id = m.person_id and rules.is_in_force(r)
    )
    and not exists (
      select from public.reports r where r.author_id = m.person_id and r.review_action_id is null
    );
$$;

-- Runs before an account is deleted, by any route, while what it had is still there. Suspensions end by
-- themselves, so this also clears up after those that have.
create function rules.keep_marks_of_deleted_account()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  perform rules.forget_marks();
  perform rules.mark_identities(old.id, kept.person_id)
  from (
    select r.person_id from rules.restrictions_on(old.id) r
    union
    select r.author_id from public.reports r
    where r.author_id = old.id and r.review_action_id is null
  ) kept;
  return old;
end
$$;
create trigger keep_marks_of_deleted_account before delete on auth.users
for each row execute function rules.keep_marks_of_deleted_account();

-- As before, but the last report about someone who has deleted their account was all that kept their marks.
create or replace function rules.close_report(report public.reports, action_id bigint)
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
  perform rules.forget_marks(report.author_id);
end
$$;

-- Someone's account, and any other that what's kept of them keeps out too: if they've come back.
create function rules.accounts_of(person_id uuid)
returns setof uuid
language sql stable set search_path = ''
as $$
  select accounts_of.person_id
  union
  select i.user_id from auth.identities i
  join public.identity_marks m on m.mark = rules.mark(i.provider, i.provider_id)
  where m.person_id = accounts_of.person_id;
$$;

-- Cancels some Asks, as if their Asker had: for good. Removed ones too, as they could be restored. Leaves One-off
-- Asks that have started.
create function rules.cancel_asks(ask_ids uuid[])
returns void
language sql set search_path = ''
as $$
  update public.asks a set cancelled_at = outside.now()
  where a.ask_id = any (ask_ids) and a.cancelled_at is null and not rules.has_started(a);
$$;

-- Ends the places that some Join Requests gave, as if whoever sent them had left, and withdraws those that
-- are waiting. For good: nothing gives these back. Leaves One-off Asks that are over, 7 days after they
-- started, as their chats are read-only. An Ongoing one can be renewed, and a removed one restored.
create function rules.end_places(join_request_ids uuid[])
returns void
language sql set search_path = ''
as $$
  update public.join_requests r set
    status = case r.status when 'Accepted' then 'Left' else 'Withdrawn' end::public.join_request_status,
    ended_at = case r.status when 'Accepted' then outside.now() end
  from public.asks a
  where a.ask_id = r.ask_id and r.join_request_id = any (join_request_ids)
    and r.status in ('Accepted', 'Waiting') and a.cancelled_at is null
    and (a.kind = 'Ongoing' or a.starts_at + interval '7 days' > outside.now());
$$;

-- As before, but also for someone who has deleted their account, if anything is kept of it. Keeps marks of
-- everything they have now. A ban also cancels their Asks and ends their places in
-- other people's; a suspension doesn't.
create or replace function rules.restrict_person(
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
  if not exists (
    select from auth.users u where u.id = restrict_person.person_id
    union all
    select from public.identity_marks m where m.person_id = restrict_person.person_id
  ) then
    raise exception 'There’s no such person.';
  elsif exists (select from rules.restrictions_on(restrict_person.person_id) r where r.ends_at is null)
  then
    raise exception '%', case
      when restrict_person.ends_at is null then 'They’re already banned.'
      else 'They’re banned. Lift that first.'
    end;
  end if;

  update public.restrictions r set lifted_at = outside.now()
  where r.restriction_id in (
    select o.restriction_id from rules.restrictions_on(restrict_person.person_id) o
  );
  insert into public.restrictions (person_id, admin_action_id, ends_at)
  values (restrict_person.person_id, action_id, restrict_person.ends_at);
  perform rules.mark_identities(restrict_person.person_id, restrict_person.person_id);

  perform rules.close_report_about(restrict_person.person_id, restrict_person.report_id, action_id);

  -- So that there's always an admin who can get in, and lift this.
  if exists (
    select from public.admins a where exists (
      select from rules.restrictions_on(a.person_id) o where o.admin_action_id = action_id
    )
  ) then
    raise exception 'Admins can’t be suspended or banned. They have to stop being an admin first.';
  end if;
  perform rules.tell_access_changed(o.id) from rules.accounts_of(restrict_person.person_id) o (id);
  -- So that nobody expects to meet them. Once they're banned, or they'd be told of each chat that changes.
  if restrict_person.ends_at is null then
    perform rules.cancel_asks(array(
      select a.ask_id from public.asks a
      where a.asker_id in (select rules.accounts_of(restrict_person.person_id))
    ));
    perform rules.end_places(array(
      select r.join_request_id from public.join_requests r
      where r.requester_id in (select rules.accounts_of(restrict_person.person_id))
    ));
  end if;
end
$$;

-- Ends someone's suspension or ban, and so gives back everything they had, except the Asks and places
-- that a ban ended. Theirs may be from an account that they have since deleted.
create or replace function public.admin_lift_restriction(person_id uuid, reason text)
returns void
language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  state public.access_state;
  accounts uuid[];
  lifted public.restrictions;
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
  -- Before the marks that tell which they are can be forgotten.
  accounts := array(select rules.accounts_of(admin_lift_restriction.person_id));
  for lifted in select * from rules.restrictions_on(admin_lift_restriction.person_id) loop
    update public.restrictions r set lifted_at = outside.now()
    where r.restriction_id = lifted.restriction_id;
    perform rules.forget_marks(lifted.person_id);
  end loop;
  perform rules.tell_access_changed(o.id) from unnest(accounts) o (id);
end
$$;

-- As before, but with what was done to whoever's suspension or ban keeps them out, if they've come back.
create or replace function rules.actions_about(person_id uuid)
returns jsonb
language sql stable set search_path = ''
as $$
  with people as (
    select actions_about.person_id as id
    union
    select r.person_id from rules.restrictions_on(actions_about.person_id) r
  )
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'action', a.action, 'done_at', a.done_at, 'reason', a.reason, 'note', a.note,
      'admin_id', a.admin_id, 'admin_email', u.email, 'ask_id', a.ask_id
    ) order by a.admin_action_id desc
  ), '[]')
  from public.admin_actions a
  left join auth.users u on u.id = a.admin_id
  where a.person_id in (select id from people)
    or a.ask_id in (select k.ask_id from public.asks k where k.asker_id in (select id from people))
    or a.report_id in (
      select r.report_id from public.reports r where r.author_id in (select id from people)
    );
$$;

-- Confirms the number that a person entered the right code for, and replaces any they had. Says whether it's
-- theirs now: each belongs to one account only. Refuses the number of someone suspended or banned, which
-- only whoever can get codes on it learns.
create or replace function public.confirm_phone_number(person_id uuid, phone_number text)
returns boolean
language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_column
begin
  if exists (
    select from public.identity_marks m
    join public.restrictions r on r.person_id = m.person_id
    where m.mark = rules.mark('phone number', confirm_phone_number.phone_number)
      and rules.is_in_force(r)
  ) then
    raise exception 'That number can’t be used on Along.';
  end if;

  update public.phone_codes c set is_used = true
  where c.person_id = confirm_phone_number.person_id
    and c.phone_number = confirm_phone_number.phone_number;

  begin
    insert into public.phone_numbers (person_id, phone_number)
    values (confirm_phone_number.person_id, confirm_phone_number.phone_number)
    on conflict on constraint phone_numbers_pkey
    do update set phone_number = excluded.phone_number, confirmed_at = excluded.confirmed_at;
  exception
    when unique_violation then return false;
  end;
  return true;
end
$$;
