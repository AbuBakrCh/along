-- Lets admins correct a date of birth or gender, which people can't change themselves.

alter type public.admin_action add value 'Correct details';
-- What a correction changed, as {"gender": {"from": …, "to": …}}, so that a mistake can be undone.
alter table public.admin_actions add column changes jsonb;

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
  report public.reports;
  action_id bigint;
begin
  perform rules.require_admin();
  perform rules.lock_person_for_admin(admin_correct_details.person_id);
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
    report_id => admin_correct_details.report_id, note => admin_correct_details.note
  );
  update public.admin_actions a set changes = jsonb_strip_nulls(jsonb_build_object(
    'date_of_birth', case when after.date_of_birth <> before.date_of_birth then
      jsonb_build_object('from', before.date_of_birth, 'to', after.date_of_birth) end,
    'gender', case when after.gender <> before.gender then
      jsonb_build_object('from', before.gender, 'to', after.gender) end
  ))
  where a.admin_action_id = action_id;

  update public.profiles p set date_of_birth = after.date_of_birth, gender = after.gender
  where p.person_id = before.person_id;

  if after.gender <> before.gender then
    -- Removed ones too, as they can be restored.
    update public.asks a set cancelled_at = outside.now()
    where a.asker_id = before.person_id and a.same_gender
      and a.cancelled_at is null and not rules.has_started(a);
  end if;
  update public.join_requests r set
    status = case r.status when 'Accepted' then 'Left' else 'Withdrawn' end::public.join_request_status,
    ended_at = case r.status when 'Accepted' then outside.now() end
  from public.asks a
  where a.ask_id = r.ask_id and r.requester_id = before.person_id
    and r.status in ('Accepted', 'Waiting') and a.cancelled_at is null
    and rules.fits_limits(a, before) and not rules.fits_limits(a, after);

  if admin_correct_details.report_id is not null then
    report := rules.lock_report_for_admin(admin_correct_details.report_id);
    if report.author_id <> before.person_id then
      raise exception 'This report is about someone else.';
    end if;
    perform rules.close_report(report, action_id);
  end if;
end
$$;
grant execute on function public.admin_correct_details to authenticated;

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
