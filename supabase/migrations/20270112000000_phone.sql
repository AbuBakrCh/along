-- The fixed code for every number on a local server, where nothing is ever sent. Null everywhere
-- else, so Twilio makes, sends and checks the codes. Only supabase/seed.sql may give one.
create function outside.fixed_phone_code()
returns text
language sql stable set search_path = ''
as $$ select null::text $$;

-- The phone number each Verified person has confirmed. Only ever shown to them.
create table public.phone_numbers (
  person_id uuid primary key references public.profiles (person_id) on delete cascade,
  phone_number text not null unique,
  confirmed_at timestamptz not null default outside.now()
);
alter table public.phone_numbers enable row level security;

-- Every time a code was sent to someone, or was meant to be. The codes themselves are never here.
create table public.phone_codes (
  phone_code_id bigint generated always as identity primary key,
  person_id uuid not null references public.profiles (person_id) on delete cascade,
  phone_number text not null,
  by_sms boolean not null,
  sent_at timestamptz not null default outside.now(),
  -- Until then, Twilio sends the same number the same code again, and counts every try together. So
  -- when the same person asks again, both of these carry over.
  expires_at timestamptz not null,
  tries integer not null default 0,
  -- Whether it has confirmed the number. It can't be used again.
  is_used boolean not null default false,
  -- Whether Twilio refused to send it. It then only counts as having tried WhatsApp.
  has_failed boolean not null default false
);
alter table public.phone_codes enable row level security;
create index on public.phone_codes (person_id, sent_at);
create index on public.phone_codes (phone_number, sent_at);

-- A Pakistani mobile number however it was typed, as +92 and 10 digits. Codes go nowhere else, as
-- sending to other countries is how sign-up forms are abused to run up a bill.
create function rules.read_phone_number(typed text)
returns text
language plpgsql immutable set search_path = ''
as $$
declare
  digits text := substring(
    regexp_replace(typed, '[\s().-]', '', 'g') from '^(?:\+92|0092|92)?0?(3\d{9})$'
  );
begin
  if digits is null then
    raise exception 'Enter a Pakistani mobile number, such as 0300 1234567.';
  end if;
  return '+92' || digits;
end
$$;

create function rules.refuse_if_used_up(code public.phone_codes)
returns void
language plpgsql set search_path = ''
as $$
begin
  if code.tries >= 5 then
    raise exception 'Too many wrong codes. Wait 10 minutes, then get a new one.';
  end if;
end
$$;

-- The four below are only for the my-phone function.

-- Records that a code is being sent to someone, unless they or the number have had too many. Gives
-- the number to send it to, and the fixed code if this is a local server.
create function public.start_phone_code(person_id uuid, typed_number text, by_sms boolean)
returns json
language plpgsql security definer set search_path = ''
as $$
declare
  number text;
  same_code public.phone_codes;
begin
  -- Makes each person's requests take turns, so that none is missed below.
  perform from public.profiles p where p.person_id = start_phone_code.person_id for no key update;
  if not found then
    raise exception 'Create your profile first.';
  end if;
  number := rules.read_phone_number(typed_number);
  -- And each number's, whoever asks.
  perform pg_advisory_xact_lock(hashtextextended('phone_codes ' || number, 0));

  if exists (
    select from public.phone_numbers n
    where n.person_id = start_phone_code.person_id and n.phone_number = number
  ) then
    raise exception 'You’ve already confirmed that number.';
  end if;
  if exists (
    select from public.phone_codes c
    where c.person_id = start_phone_code.person_id
      and not c.has_failed and c.sent_at > outside.now() - interval '1 minute'
  ) then
    raise exception 'Wait a minute before getting another code.';
  end if;

  select * into same_code from public.phone_codes c
  where c.person_id = start_phone_code.person_id and c.phone_number = number
    and not c.is_used and not c.has_failed and c.expires_at > outside.now()
  order by c.phone_code_id desc limit 1
  for update;
  perform rules.refuse_if_used_up(same_code);

  if (
    select count(*) filter (where c.person_id = start_phone_code.person_id) >= 5
      or count(*) filter (where c.phone_number = number) >= 5
    from public.phone_codes c
    where (c.person_id = start_phone_code.person_id or c.phone_number = number)
      and not c.has_failed and c.sent_at > outside.now() - interval '24 hours'
  ) then
    raise exception 'Too many codes have been sent. Try again tomorrow.';
  end if;

  -- An SMS costs several times as much as WhatsApp.
  if start_phone_code.by_sms then
    if not exists (
      select from public.phone_codes c
      where c.person_id = start_phone_code.person_id and c.phone_number = number
        and not c.by_sms and c.sent_at > outside.now() - interval '24 hours'
    ) then
      raise exception 'Get a code on WhatsApp first.';
    elsif (
      select count(*) >= 2 from public.phone_codes c
      where c.person_id = start_phone_code.person_id
        and c.by_sms and not c.has_failed and c.sent_at > outside.now() - interval '24 hours'
    ) then
      raise exception 'No more codes by SMS today. Get one on WhatsApp instead.';
    end if;
  end if;

  insert into public.phone_codes (person_id, phone_number, by_sms, expires_at, tries)
  values (
    start_phone_code.person_id, number, start_phone_code.by_sms,
    coalesce(same_code.expires_at, outside.now() + interval '10 minutes'),
    coalesce(same_code.tries, 0)
  );
  return json_build_object('phone_number', number, 'fixed_code', outside.fixed_phone_code());
end
$$;

-- Records that Twilio refused to send the code just started for someone, so that it doesn't count
-- towards their limits.
create function public.fail_phone_code(person_id uuid)
returns void
language sql security definer set search_path = ''
as $$
  update public.phone_codes c set has_failed = true
  where c.phone_code_id = (
    select max(l.phone_code_id) from public.phone_codes l
    where l.person_id = fail_phone_code.person_id
  );
$$;

-- Counts a try at the latest code someone was sent, unless it has run out of time or tries. Gives
-- the number it was sent to, and the fixed code if this is a local server.
create function public.try_phone_code(person_id uuid)
returns json
language plpgsql security definer set search_path = ''
as $$
declare
  latest public.phone_codes;
begin
  select * into latest from public.phone_codes c
  where c.person_id = try_phone_code.person_id and not c.has_failed
  order by c.phone_code_id desc limit 1
  for update;
  if latest.phone_code_id is null or latest.is_used then
    raise exception 'Get a code first.';
  elsif latest.expires_at <= outside.now() then
    raise exception 'That code has expired. Get a new one.';
  end if;
  perform rules.refuse_if_used_up(latest);

  update public.phone_codes c set tries = c.tries + 1
  where c.phone_code_id = latest.phone_code_id;
  return json_build_object(
    'phone_number', latest.phone_number, 'fixed_code', outside.fixed_phone_code()
  );
end
$$;

-- Gives someone the blue check for a number once its code was right, in place of any they had. False
-- if the number already belongs to another account. Either way, the code is used.
create function public.confirm_phone_number(person_id uuid, phone_number text)
returns boolean
language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_column
begin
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

grant execute on function
  public.start_phone_code, public.fail_phone_code, public.try_phone_code,
  public.confirm_phone_number
to service_role;

drop function public.get_my_profile();

-- As before, but with the phone number they have confirmed, or null if they aren't Verified.
create function public.get_my_profile()
returns table (
  first_name text,
  date_of_birth date,
  age integer,
  gender public.gender,
  neighbourhood text,
  interests public.category[],
  bio text,
  picture_id uuid,
  phone_number text
)
language sql stable security definer set search_path = ''
as $$
  select p.first_name, p.date_of_birth, rules.age(p.date_of_birth), p.gender, p.neighbourhood,
    p.interests, p.bio, p.picture_id, n.phone_number
  from public.profiles p
  left join public.phone_numbers n on n.person_id = p.person_id
  where p.person_id = (select auth.uid());
$$;
grant execute on function public.get_my_profile to authenticated;

-- Whether someone is Verified. The blue check beside their name shows it.
create function rules.is_verified(person_id uuid)
returns boolean
language sql stable set search_path = ''
as $$
  select exists (select from public.phone_numbers n where n.person_id = is_verified.person_id);
$$;

-- Everything below is as before, but says whether each person named is Verified.

drop function public.get_profile(uuid);
-- What other people may know about someone, given their id.
create function public.get_profile(person_id uuid)
returns table (
  first_name text,
  age integer,
  gender public.gender,
  neighbourhood text,
  interests public.category[],
  bio text,
  picture_id uuid,
  can_open_picture boolean,
  is_verified boolean
)
language sql stable security definer set search_path = ''
as $$
  select p.first_name, rules.age(p.date_of_birth), p.gender, p.neighbourhood, p.interests, p.bio,
    rules.picture_to_show(p.picture_id),
    p.picture_id is not null and rules.may_open_picture(p.person_id),
    rules.is_verified(p.person_id)
  from public.profiles p
  where p.person_id = get_profile.person_id and rules.has_profile();
$$;
grant execute on function public.get_profile to authenticated;

drop function public.get_feed;
-- The Asks the signed-in person could join, a part at a time.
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
    a.buddies_needed, rules.spots_left(a), p.first_name, rules.picture_to_show(p.picture_id),
    rules.is_verified(p.person_id), d.km,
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
-- One Ask's page, for its current Buddies and anyone its limits let receive it. To anyone else it
-- looks as if there is no such Ask. The Asker's id is here so their profile can be opened.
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
    a.youngest_age, a.oldest_age, a.same_gender, a.asker_id,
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

drop function public.get_my_join_requests();
-- The Join Requests the signed-in person sent, newest first, and the Ask each is for. If the Ask's
-- limits have come to leave them out, everything about it is null, unless they're a Buddy in it.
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
  asker_is_verified boolean,
  -- Null for an Online Ask.
  distance_km integer
)
language sql stable security definer set search_path = ''
as $$
  select r.join_request_id, r.status, r.message, a.ask_id, a.title, a.category, a.kind,
    case when a.ask_id is not null then rules.ask_status(a) end, a.starts_at, a.online,
    a.neighbourhood, a.buddies_needed,
    case when a.ask_id is not null then rules.spots_left(a) end, p.first_name,
    rules.picture_to_show(p.picture_id),
    case when a.ask_id is not null then rules.is_verified(p.person_id) end,
    rules.km_between(me.neighbourhood, a.neighbourhood)
  from public.join_requests r
  join public.profiles me on me.person_id = r.requester_id
  left join public.asks a on a.ask_id = r.ask_id and rules.may_receive(a, me)
  left join public.profiles p on p.person_id = a.asker_id
  where r.requester_id = (select auth.uid())
  order by r.sent_at desc, r.status, r.join_request_id;
$$;
grant execute on function public.get_my_join_requests to authenticated;

drop function public.get_requests_to_my_asks();
-- The Join Requests to the signed-in person's own Asks, apart from withdrawn ones, longest waiting
-- first. Nobody else may know who wants to join an Ask, or what they said. The ids are here so their
-- profiles can be opened.
create function public.get_requests_to_my_asks()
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
  order by r.sent_at, r.join_request_id;
$$;
grant execute on function public.get_requests_to_my_asks to authenticated;

drop function public.get_chat_people(uuid);
-- Everyone in an Ask's chat, its Asker first. Empty for anyone who isn't. Their ids are here so
-- their profiles can be opened.
create function public.get_chat_people(ask_id uuid)
returns table (person_id uuid, first_name text, picture_id uuid, is_verified boolean)
language sql stable security definer set search_path = ''
as $$
  select p.person_id, p.first_name, rules.picture_to_show(p.picture_id),
    rules.is_verified(p.person_id)
  from rules.chat_members m
  join public.asks a on a.ask_id = m.ask_id
  join public.profiles p on p.person_id = m.person_id
  where m.ask_id = get_chat_people.ask_id and rules.in_chat(m.ask_id)
  order by p.person_id = a.asker_id desc, p.first_name, p.person_id;
$$;
grant execute on function public.get_chat_people to authenticated;

drop function public.get_chat_messages;
-- The messages in an Ask's chat, newest first: the first part, or those before a position. Includes
-- those of former Buddies, and those sent before the person joined. The sender's id is here so their
-- profile can be opened.
create function public.get_chat_messages(
  ask_id uuid,
  before bigint default null,
  page_size integer default 50
)
returns table (
  message_id uuid,
  sender_id uuid,
  sender_first_name text,
  sender_is_verified boolean,
  text text,
  sent_at timestamptz,
  "position" bigint
)
language sql stable security definer set search_path = ''
as $$
  select m.message_id, m.sender_id, p.first_name, rules.is_verified(p.person_id), m.text, m.sent_at,
    m.position
  from public.chat_messages m
  join public.profiles p on p.person_id = m.sender_id
  where m.ask_id = get_chat_messages.ask_id and rules.in_chat(m.ask_id)
    and (before is null or m.position < before)
  order by m.position desc
  limit least(page_size, 50);
$$;
grant execute on function public.get_chat_messages to authenticated;

drop function public.get_my_chats();
-- The chats the signed-in person is in, most recently active first.
create function public.get_my_chats()
returns table (
  ask_id uuid,
  title text,
  category public.category,
  -- All four are null if nobody has written yet.
  latest_text text,
  latest_sender_id uuid,
  latest_sender_first_name text,
  latest_sender_is_verified boolean,
  -- Whether anyone else has written since they last read it.
  is_unread boolean
)
language sql stable security definer set search_path = ''
as $$
  select a.ask_id, a.title, a.category, latest.text, latest.sender_id, latest.first_name,
    latest.is_verified,
    exists (
      select from public.chat_messages m
      where m.ask_id = a.ask_id and m.sender_id <> mine.person_id
        and m.position > coalesce(r.up_to, 0)
    )
  from rules.chat_members mine
  join public.asks a on a.ask_id = mine.ask_id
  left join public.chat_reads r on r.ask_id = a.ask_id and r.person_id = mine.person_id
  left join lateral (
    select m.text, m.sender_id, p.first_name, rules.is_verified(p.person_id) as is_verified,
      m.sent_at
    from public.chat_messages m
    join public.profiles p on p.person_id = m.sender_id
    where m.ask_id = a.ask_id
    order by m.position desc
    limit 1
  ) latest on true
  where mine.person_id = (select auth.uid())
  order by coalesce(latest.sent_at, a.chat_opened_at) desc, a.ask_id;
$$;
grant execute on function public.get_my_chats to authenticated;
