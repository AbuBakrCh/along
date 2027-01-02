-- Lets an Asker limit who can join an Ask, though not who sees it, to people who are Verified.
alter table public.asks add column verified_only boolean not null default false;

drop function public.post_ask;
-- As before, but it can be a Verified-only Ask.
create function public.post_ask(
  title text,
  category public.category,
  kind public.ask_kind,
  online boolean,
  starts_at timestamptz default null,
  neighbourhood text default null,
  buddies_needed integer default 1,
  details text default '',
  meeting_point text default null,
  who_pays public.who_pays default null,
  youngest_age integer default null,
  oldest_age integer default null,
  same_gender boolean default false,
  verified_only boolean default false
)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  new_id uuid;
begin
  if not rules.has_profile() then
    raise exception 'Create your profile first.';
  elsif not rules.has_picture() then
    raise exception 'Add a picture before you post an Ask.';
  end if;

  insert into public.asks (
    asker_id, title, category, kind, starts_at, online, neighbourhood, buddies_needed, details,
    who_pays, youngest_age, oldest_age, same_gender, verified_only
  )
  values (
    (select auth.uid()), title, category, kind, starts_at, online, neighbourhood, buddies_needed,
    details, who_pays, youngest_age, oldest_age, same_gender, verified_only
  )
  returning ask_id into new_id;

  insert into public.ask_meeting_points (ask_id, meeting_point) values (new_id, meeting_point);
  return new_id;
end
$$;
grant execute on function public.post_ask to authenticated;

drop function public.get_feed;
-- As before, but says which are Verified-only Asks. They stay in everyone's Feed, so that people
-- learn what the blue check is for.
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
  verified_only boolean,
  asker_first_name text,
  asker_picture_id uuid,
  asker_is_verified boolean,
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
    a.buddies_needed, rules.spots_left(a), a.verified_only, p.first_name,
    rules.picture_to_show(p.picture_id), rules.is_verified(p.person_id), d.km,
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
-- As before, but says whether it's a Verified-only Ask. One Ask's page, for its current Buddies and
-- anyone its limits let receive it. To anyone else it looks as if there is no such Ask. The Asker's
-- id is here so their profile can be opened.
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
  verified_only boolean,
  asker_id uuid,
  asker_first_name text,
  asker_age integer,
  asker_picture_id uuid,
  asker_is_verified boolean,
  -- Null for an Online Ask, and for the Asker.
  distance_km integer,
  -- The person's own latest Join Request to it. Null if they haven't sent one.
  join_request_status public.join_request_status,
  has_chat boolean
)
language sql stable security definer set search_path = ''
as $$
  select a.ask_id, a.title, a.category, a.kind, rules.ask_status(a), a.starts_at, a.online,
    a.neighbourhood, a.buddies_needed, rules.spots_left(a), a.details, a.who_pays,
    a.youngest_age, a.oldest_age, a.same_gender, a.verified_only, a.asker_id,
    p.first_name, rules.age(p.date_of_birth), rules.picture_to_show(p.picture_id),
    rules.is_verified(p.person_id),
    case when a.asker_id <> me.person_id then rules.km_between(me.neighbourhood, a.neighbourhood) end,
    rules.my_request_status(a.ask_id), rules.in_chat(a.ask_id)
  from public.asks a
  join public.profiles p on p.person_id = a.asker_id
  -- No row, and so no Ask, for someone without a profile.
  join public.profiles me on me.person_id = (select auth.uid())
  where a.ask_id = get_ask.ask_id and rules.may_receive(a, me);
$$;
grant execute on function public.get_ask to authenticated;

drop function public.edit_ask;
-- As before, but whether it's a Verified-only Ask can change too. Replaces everything the Asker
-- filled in: whatever is left out is cleared. Nobody is removed, even if new limits would leave
-- them out: rules.may_receive lets Buddies keep receiving the Ask.
create function public.edit_ask(
  ask_id uuid,
  title text,
  category public.category,
  kind public.ask_kind,
  online boolean,
  starts_at timestamptz default null,
  neighbourhood text default null,
  buddies_needed integer default 1,
  details text default '',
  meeting_point text default null,
  who_pays public.who_pays default null,
  youngest_age integer default null,
  oldest_age integer default null,
  same_gender boolean default false,
  verified_only boolean default false
)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform rules.my_ask_to_change(edit_ask.ask_id);
  if not rules.has_picture() then
    raise exception 'Add a picture before you edit an Ask.';
  end if;

  update public.asks a set
    title = edit_ask.title,
    category = edit_ask.category,
    kind = edit_ask.kind,
    -- Becoming Ongoing starts its 14 days, however long ago it was posted.
    renewed_at = case
      when a.kind = 'One-off' and edit_ask.kind = 'Ongoing' then outside.now()
      else a.renewed_at
    end,
    starts_at = edit_ask.starts_at,
    online = edit_ask.online,
    neighbourhood = edit_ask.neighbourhood,
    buddies_needed = edit_ask.buddies_needed,
    details = edit_ask.details,
    who_pays = edit_ask.who_pays,
    youngest_age = edit_ask.youngest_age,
    oldest_age = edit_ask.oldest_age,
    same_gender = edit_ask.same_gender,
    verified_only = edit_ask.verified_only
  where a.ask_id = edit_ask.ask_id;

  delete from public.ask_meeting_points m where m.ask_id = edit_ask.ask_id;
  insert into public.ask_meeting_points (ask_id, meeting_point)
  values (edit_ask.ask_id, edit_ask.meeting_point);
end
$$;
grant execute on function public.edit_ask to authenticated;

-- As before, but refused for a Verified-only Ask unless the person is Verified. Gives the new Join
-- Request's id. Only for people with a picture. The app shows these messages to people as they are.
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
  elsif ask.verified_only and not rules.is_verified(me.person_id) then
    raise exception 'Only people with a blue check can join this Ask. Get yours first.';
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

-- As before, but someone who isn't Verified can't be accepted to a Verified-only Ask. It may have
-- become one since they sent the Join Request. Makes the person who sent it a Buddy, and opens the
-- Ask's chat. Accepting them again changes nothing. Only for people with a picture.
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
  if rules.spots_left(ask) <= 0 then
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
