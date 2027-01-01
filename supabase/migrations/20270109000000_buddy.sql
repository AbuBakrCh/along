-- Everyone who is a current Buddy in an Ask: whoever's Join Request its Asker has accepted.
-- The one place that says so, for everything that depends on who the Buddies are.
create view rules.buddies as
select r.ask_id, r.requester_id as person_id from public.join_requests r
where r.status = 'Accepted';

-- Whether someone is a current Buddy in an Ask. Anything only for Buddies must check this.
create function rules.is_buddy(ask_id uuid, person_id uuid)
returns boolean
language sql stable set search_path = ''
as $$
  select exists (
    select from rules.buddies b
    where b.ask_id = is_buddy.ask_id and b.person_id = is_buddy.person_id
  );
$$;

-- How many Buddies an Ask has now.
create or replace function rules.buddy_count(ask_id uuid)
returns integer
language sql stable set search_path = ''
as $$ select count(*)::integer from rules.buddies b where b.ask_id = buddy_count.ask_id $$;

-- How many more Buddies an Ask needs. At none it's full, whatever its status: it leaves the
-- Feed and nobody else can join, but it still counts as one of its Asker's active Asks.
create function rules.spots_left(ask public.asks)
returns integer
language sql stable set search_path = ''
as $$ select ask.buddies_needed - rules.buddy_count(ask.ask_id) $$;

-- As before, but refused for a full Ask, and for people its Asker has accepted or declined.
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

-- A Join Request to one of the signed-in person's own Asks, if the Ask can still be
-- changed. Nothing else can change either until this transaction ends, so two answers
-- at the same moment are taken one after the other.
create function rules.my_request_to_answer(join_request_id uuid)
returns public.join_requests
language plpgsql set search_path = ''
as $$
declare
  request public.join_requests;
begin
  select r.* into request from public.join_requests r
  join public.asks a on a.ask_id = r.ask_id
  where r.join_request_id = my_request_to_answer.join_request_id
    and a.asker_id = (select auth.uid());
  -- The same for one to someone else's Ask as for none, so nobody learns which it is.
  if not found then
    raise exception 'This Join Request isn’t available.';
  end if;
  perform rules.my_ask_to_change(request.ask_id);

  -- Read again, as it may have been answered or withdrawn while waiting for the Ask.
  select r.* into request from public.join_requests r
  where r.join_request_id = my_request_to_answer.join_request_id
  for update;
  if request.status = 'Withdrawn' then
    raise exception 'This Join Request was withdrawn.';
  end if;
  return request;
end
$$;

-- Makes the person who sent a Join Request a Buddy. Accepting them again changes nothing. Only
-- for people with a picture. The app shows these messages to people as they are.
create function public.accept_join_request(join_request_id uuid)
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
end
$$;
grant execute on function public.accept_join_request to authenticated;

-- Turns down a Join Request for good: whoever sent it can't send that Ask another.
create function public.decline_join_request(join_request_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  request public.join_requests := rules.my_request_to_answer(decline_join_request.join_request_id);
begin
  if request.status = 'Accepted' then
    raise exception 'You’ve already accepted this Join Request.';
  end if;
  update public.join_requests r set status = 'Declined'
  where r.join_request_id = request.join_request_id;
end
$$;
grant execute on function public.decline_join_request to authenticated;

-- As before, but current Buddies always may too, so that editing an Ask's limits never takes
-- it away from them.
create or replace function rules.may_receive(ask public.asks, person public.profiles)
returns boolean
language sql stable set search_path = ''
as $$
  select ask.asker_id = person.person_id or rules.is_buddy(ask.ask_id, person.person_id) or (
    (ask.youngest_age is null or rules.age(person.date_of_birth) >= ask.youngest_age)
    and (ask.oldest_age is null or rules.age(person.date_of_birth) <= ask.oldest_age)
    and (not ask.same_gender or person.gender = (
      select asker.gender from public.profiles asker where asker.person_id = ask.asker_id
    ))
  );
$$;

-- As before, but for current Buddies too. Null if there is none, or if it isn't for this
-- person: only the Asker and current Buddies may have it.
create or replace function public.get_meeting_point(ask_id uuid)
returns text
language sql stable security definer set search_path = ''
as $$
  select m.meeting_point
  from public.ask_meeting_points m
  join public.asks a on a.ask_id = m.ask_id
  where m.ask_id = get_meeting_point.ask_id and (
      a.asker_id = (select auth.uid()) or rules.is_buddy(a.ask_id, (select auth.uid()))
    );
$$;

-- Whether two people are in the same Ask, as its Asker and a current Buddy or as two current
-- Buddies. At least one of them is a Buddy either way.
create function rules.in_same_ask(person_id uuid, other_id uuid)
returns boolean
language sql stable set search_path = ''
as $$
  select exists (
    select from rules.buddies b
    join public.asks a on a.ask_id = b.ask_id
    where (
      b.person_id = in_same_ask.person_id
      and (a.asker_id = other_id or rules.is_buddy(a.ask_id, other_id))
    ) or (b.person_id = other_id and a.asker_id = in_same_ask.person_id)
  );
$$;

-- Whether the signed-in person may have someone's full-size picture: their own, or that of
-- someone in the same Ask while they have a picture too.
create function rules.may_open_picture(person_id uuid)
returns boolean
language sql stable set search_path = ''
as $$
  select may_open_picture.person_id = (select auth.uid())
    or (rules.has_picture() and rules.in_same_ask((select auth.uid()), may_open_picture.person_id));
$$;

-- Which files in the pictures bucket the signed-in person may get. As before, but with the
-- full-size copies of people in the same Ask.
create or replace function rules.may_get_picture(file text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select from public.profiles p
    where p.picture_id::text = split_part(split_part(file, '/', 2), '.', 1)
      and case split_part(file, '/', 1)
        when 'small' then rules.has_picture()
        when 'full' then rules.may_open_picture(p.person_id)
        else false
      end
  );
$$;

drop function public.get_profile(uuid);

-- As before, but saying whether their picture can be opened full size.
create function public.get_profile(person_id uuid)
returns table (
  first_name text,
  age integer,
  gender public.gender,
  neighbourhood text,
  interests public.category[],
  bio text,
  picture_id uuid,
  can_open_picture boolean
)
language sql stable security definer set search_path = ''
as $$
  select p.first_name, rules.age(p.date_of_birth), p.gender, p.neighbourhood, p.interests, p.bio,
    rules.picture_to_show(p.picture_id),
    p.picture_id is not null and rules.may_open_picture(p.person_id)
  from public.profiles p
  where p.person_id = get_profile.person_id and rules.has_profile();
$$;
grant execute on function public.get_profile to authenticated;

drop function public.get_feed;

-- As before, but without full Asks, and with how many more Buddies each one needs.
create function public.get_feed(
  only_category public.category default null,
  -- Lets every Online Ask through.
  within_km integer default null,
  -- The next 7 days are on top of today.
  dates public.feed_dates default null,
  after text default null,
  page_size integer default 20
)
returns table (
  ask_id uuid,
  title text,
  category public.category,
  kind public.ask_kind,
  starts_at timestamptz,
  online boolean,
  neighbourhood text,
  buddies_needed integer,
  spots_left integer,
  asker_first_name text,
  asker_picture_id uuid,
  -- Null for an Online Ask.
  distance_km integer,
  -- The person's own latest Join Request to it. Null if they haven't sent one.
  join_request_status public.join_request_status,
  -- What today's Asks are grouped under. Null for the rest.
  group_heading text,
  feed_position text
)
language sql stable security definer set search_path = ''
as $$
  select a.ask_id, a.title, a.category, a.kind, a.starts_at, a.online, a.neighbourhood,
    a.buddies_needed, rules.spots_left(a), p.first_name, rules.picture_to_show(p.picture_id), d.km,
    rules.my_request_status(a.ask_id),
    case
      when not t.is_today then null
      when extract(hour from f.loaded_at at time zone 'Asia/Karachi') < 17 then 'Today'
      else 'Tonight'
    end,
    o.feed_position::text
  from public.asks a
  join public.profiles p on p.person_id = a.asker_id
  -- No row, and so no Asks, for someone without a profile.
  join public.profiles me on me.person_id = (select auth.uid())
  cross join (
    select coalesce((get_feed.after::rules.feed_position).loaded_at, outside.now()) as loaded_at
  ) f
  cross join lateral (select rules.km_between(me.neighbourhood, a.neighbourhood) as km) d
  cross join lateral (
    select coalesce(
      rules.day_in_lahore(a.starts_at) = rules.day_in_lahore(f.loaded_at), false
    ) as is_today
  ) t
  cross join lateral (
    select row(
      f.loaded_at,
      case when t.is_today then 0 else 1 end,
      case when t.is_today or a.category = any (me.interests) then 0 else 1 end,
      case when t.is_today then 0 else coalesce(d.km, 0) end,
      coalesce(a.starts_at, 'infinity'),
      -extract(epoch from a.posted_at),
      a.ask_id
    )::rules.feed_position as feed_position
  ) o
  where a.asker_id <> me.person_id
    and rules.may_receive(a, me)
    and rules.ask_status(a) = 'Active'
    and rules.spots_left(a) > 0
    and (only_category is null or a.category = only_category)
    and (within_km is null or a.online or d.km <= within_km)
    and case dates
      when 'Today' then t.is_today
      when 'Next 7 days' then
        rules.day_in_lahore(a.starts_at) <= rules.day_in_lahore(f.loaded_at) + 7
      when 'Ongoing' then a.kind = 'Ongoing'
      else true
    end
    and (get_feed.after is null or o.feed_position > get_feed.after::rules.feed_position)
  order by o.feed_position
  limit least(page_size, 50);
$$;
grant execute on function public.get_feed to authenticated;

drop function public.get_ask(uuid);

-- As before, but with how many more Buddies it needs. One Ask's page, for its current Buddies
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
  join_request_status public.join_request_status
)
language sql stable security definer set search_path = ''
as $$
  select a.ask_id, a.title, a.category, a.kind, rules.ask_status(a), a.starts_at, a.online,
    a.neighbourhood, a.buddies_needed, rules.spots_left(a), a.details, a.who_pays,
    a.youngest_age, a.oldest_age, a.same_gender, a.asker_id,
    p.first_name, rules.age(p.date_of_birth), rules.picture_to_show(p.picture_id),
    case when a.asker_id <> me.person_id then rules.km_between(me.neighbourhood, a.neighbourhood) end,
    rules.my_request_status(a.ask_id)
  from public.asks a
  join public.profiles p on p.person_id = a.asker_id
  -- No row, and so no Ask, for someone without a profile.
  join public.profiles me on me.person_id = (select auth.uid())
  where a.ask_id = get_ask.ask_id and rules.may_receive(a, me);
$$;
grant execute on function public.get_ask to authenticated;

drop function public.get_my_asks();

-- As before, but with how many more Buddies each one needs. The Asks the signed-in person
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
  expires_at timestamptz
)
language sql stable security definer set search_path = ''
as $$
  select a.ask_id, a.title, a.category, a.kind, rules.ask_status(a), a.starts_at, a.online,
    a.neighbourhood, a.buddies_needed, rules.spots_left(a), rules.ask_expires_at(a)
  from public.asks a
  where a.asker_id = (select auth.uid())
  order by a.posted_at desc, a.ask_id;
$$;
grant execute on function public.get_my_asks to authenticated;

drop function public.get_my_join_requests();

-- As before, but with how many more Buddies each Ask needs. The Join Requests the signed-in
-- person sent, newest first, and the Ask each is for. If the Ask's limits have come to leave
-- them out, everything about it is null, unless they're a Buddy in it.
create function public.get_my_join_requests()
returns table (
  join_request_id uuid,
  status public.join_request_status,
  message text,
  ask_id uuid,
  title text,
  category public.category,
  kind public.ask_kind,
  ask_status public.ask_status,
  starts_at timestamptz,
  online boolean,
  neighbourhood text,
  buddies_needed integer,
  spots_left integer,
  asker_first_name text,
  asker_picture_id uuid,
  -- Null for an Online Ask.
  distance_km integer
)
language sql stable security definer set search_path = ''
as $$
  select r.join_request_id, r.status, r.message, a.ask_id, a.title, a.category, a.kind,
    case when a.ask_id is not null then rules.ask_status(a) end, a.starts_at, a.online,
    a.neighbourhood, a.buddies_needed,
    case when a.ask_id is not null then rules.spots_left(a) end, p.first_name,
    rules.picture_to_show(p.picture_id), rules.km_between(me.neighbourhood, a.neighbourhood)
  from public.join_requests r
  join public.profiles me on me.person_id = r.requester_id
  left join public.asks a on a.ask_id = r.ask_id and rules.may_receive(a, me)
  left join public.profiles p on p.person_id = a.asker_id
  where r.requester_id = (select auth.uid())
  order by r.sent_at desc, r.status, r.join_request_id;
$$;
grant execute on function public.get_my_join_requests to authenticated;
