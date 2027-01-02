-- Lets admins correct a date of birth or gender, which people can't change themselves.

alter type public.admin_action add value 'Correct details';

-- Corrects someone's date of birth, gender or both. What they wouldn't have had with the right details ends:
-- * Their own Same-gender Asks that haven't started are cancelled, as those in them came for another gender.
-- * They leave Asks whose limits their old details fitted but the new ones don't, and their waiting Join
--   Requests to those are withdrawn. Correcting them back lets them ask to join again.
-- Closes one report about them, if it's given.
create function public.admin_correct_details(
  person_id uuid,
  reason text,
  date_of_birth date default null,
  gender public.gender default null,
  note text default null,
  report_id uuid default null
)
returns void
language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  before public.profiles;
  after public.profiles;
  action_id bigint;
begin
  perform rules.require_admin();
  perform rules.lock_person_for_admin(admin_correct_details.person_id);
  -- In the order accept_join_request locks them: Join Requests first.
  perform from public.join_requests r
  where r.requester_id = admin_correct_details.person_id and r.status in ('Accepted', 'Waiting')
  order by r.join_request_id for update;
  select p.* into before from public.profiles p
  where p.person_id = admin_correct_details.person_id for update;
  if not found then
    raise exception 'They don’t have a profile.';
  end if;
  after := before;
  after.date_of_birth := coalesce(admin_correct_details.date_of_birth, before.date_of_birth);
  after.gender := coalesce(admin_correct_details.gender, before.gender);

  if after = before then
    raise exception 'There’s nothing to correct.';
  -- The same limits as for creating a profile, which are checked again when it's saved.
  elsif after.date_of_birth not between rules.today() - interval '120 years' and rules.today() then
    raise exception 'Enter their real date of birth.';
  elsif rules.age(after.date_of_birth) < 18 then
    raise exception 'That would make them under 18. Ban them instead if it’s right.';
  end if;

  action_id := rules.record_action(
    'Correct details', admin_correct_details.reason, before.person_id,
    report_id => admin_correct_details.report_id, note => admin_correct_details.note,
    changes => jsonb_strip_nulls(jsonb_build_object(
      'date_of_birth', case when after.date_of_birth <> before.date_of_birth then
        jsonb_build_object('from', before.date_of_birth, 'to', after.date_of_birth) end,
      'gender', case when after.gender <> before.gender then
        jsonb_build_object('from', before.gender, 'to', after.gender) end
    ))
  );

  update public.profiles p set date_of_birth = after.date_of_birth, gender = after.gender
  where p.person_id = before.person_id;

  if after.gender <> before.gender then
    -- Removed ones too, as they can be restored.
    update public.asks a set cancelled_at = outside.now()
    where a.asker_id = before.person_id and a.same_gender
      and a.cancelled_at is null and not rules.has_started(a);
  end if;
  perform rules.end_places(array(
    select r.join_request_id from public.join_requests r
    join public.asks a on a.ask_id = r.ask_id
    where r.requester_id = before.person_id
      and rules.fits_limits(a, before) and not rules.fits_limits(a, after)
  ));
  perform rules.close_report_about(before.person_id, admin_correct_details.report_id, action_id);
end
$$;
grant execute on function public.admin_correct_details to authenticated;

-- Nobody needs to undo a correction once they've deleted their account, so their details go with it. Who did
-- it, when and why stays.
create function rules.forget_corrections()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  update public.admin_actions a set changes = null where a.person_id = old.id and a.changes is not null;
  return old;
end
$$;
create trigger forget_corrections before delete on auth.users
for each row execute function rules.forget_corrections();

-- As before, but with what was corrected.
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
      'admin_id', a.admin_id, 'admin_email', u.email, 'ask_id', a.ask_id, 'changes', a.changes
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
