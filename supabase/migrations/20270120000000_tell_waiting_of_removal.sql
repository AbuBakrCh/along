-- Whether someone may receive an Ask: its Asker, its current Buddies and anyone its limits let in,
-- but never someone blocked. Only the Asker and Buddies while it's hidden or removed. So may whoever was a
-- Buddy when it was cancelled or removed, to learn that it was. Anything that gives people Asks, or lets
-- them act on one, must check this. As before, but so may anyone its limits let in whose Join Request was
-- waiting when it was removed.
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
          else ask.hidden_at is null
        end
        and (ask.youngest_age is null or rules.age(person.date_of_birth) >= ask.youngest_age)
        and (ask.oldest_age is null or rules.age(person.date_of_birth) <= ask.oldest_age)
        and (not ask.same_gender or person.gender = (
          select asker.gender from public.profiles asker where asker.person_id = ask.asker_id
        ))
      )
    )
  );
$$;
