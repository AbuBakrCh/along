-- Lets a person add their Social Links, and choose who sees them.
alter table public.profiles
  -- Only what these give out may leave this table: get_my_profile to the person themselves, and
  -- get_profile to whoever they share their links with.
  add column facebook_link text,
  add column instagram_link text;

-- The Facebook profile an address leads to, always written the same way and without what Facebook
-- adds to say who shared it. Null if nothing was typed. Anything not shaped like a profile's address is
-- refused, even on Facebook, as some pages there send people on to other sites.
create function rules.read_facebook_link(typed text)
returns text
language plpgsql immutable set search_path = ''
as $$
declare
  address text := regexp_replace(typed, '^\s+|\s+$', '', 'g');
  site constant text := '^(?:https?://)?(?:[a-z-]+\.)?(?:facebook|fb)\.com/';
  path text;
begin
  if coalesce(address, '') = '' then return null; end if;
  path := coalesce(
    'profile.php?id='
      || (regexp_match(address, site || 'profile\.php\?(?:[^#]*&)?id=([0-9]{1,30})(?:[&#].*)?$', 'i'))[1],
    -- Someone's username, their name and number, or what the Facebook app copies.
    (regexp_match(
      address,
      site || '((?![^/?#]*\.php)[a-z0-9][a-z0-9.]{0,49}|people/[a-z0-9%._-]{1,200}/(?:[0-9]{1,30}|pfbid[a-z0-9]{1,100})|share/[a-z0-9]{1,50})/?(?:[?#].*)?$',
      'i'
    ))[1]
  );
  if path is null then
    raise exception 'Enter a link to your Facebook profile, such as facebook.com/yourname.';
  end if;
  return 'https://www.facebook.com/' || path;
end
$$;

-- The same for Instagram.
create function rules.read_instagram_link(typed text)
returns text
language plpgsql immutable set search_path = ''
as $$
declare
  address text := regexp_replace(typed, '^\s+|\s+$', '', 'g');
  username text;
begin
  if coalesce(address, '') = '' then return null; end if;
  username := (regexp_match(
    address,
    '^(?:https?://)?(?:[a-z-]+\.)?instagram\.com/([a-z0-9_][a-z0-9._]{0,29})/?(?:[?#].*)?$',
    'i'
  ))[1];
  if username is null then
    raise exception 'Enter a link to your Instagram profile, such as instagram.com/yourname.';
  end if;
  return 'https://www.instagram.com/' || username;
end
$$;

-- As before, but with Social Links. Every profile is tidied and checked here, however it is written.
-- The app shows these messages to people as they are.
create or replace function rules.check_profile()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.first_name := regexp_replace(new.first_name, '^\s+|\s+$', '', 'g');
  new.bio := regexp_replace(new.bio, '^\s+|\s+$', '', 'g');
  new.interests := array(
    select distinct i from unnest(new.interests) i where i is not null order by i
  );

  if coalesce(new.first_name, '') = '' then
    raise exception 'Enter your first name.';
  elsif char_length(new.first_name) > 50 then
    raise exception 'Use 50 characters or fewer for your first name.';
  elsif new.date_of_birth between rules.today() - interval '120 years' and rules.today() is not true then
    raise exception 'Enter your real date of birth.';
  elsif rules.age(new.date_of_birth) < 18 then
    raise exception 'You need to be 18 or older to use Along.';
  elsif not exists (select from public.neighbourhoods n where n.name = new.neighbourhood) then
    raise exception 'Choose a neighbourhood from the list.';
  elsif cardinality(new.interests) = 0 then
    raise exception 'Choose at least one interest.';
  elsif char_length(new.bio) > 300 then
    raise exception 'Use 300 characters or fewer for your bio.';
  end if;
  new.facebook_link := rules.read_facebook_link(new.facebook_link);
  new.instagram_link := rules.read_instagram_link(new.instagram_link);
  return new;
end
$$;

drop function public.update_my_profile;
-- As before, but with Social Links. Replaces everything here, so a link that is left out is removed.
-- Gender and date of birth are left out on purpose: they can't be changed.
create function public.update_my_profile(
  first_name text,
  neighbourhood text,
  interests public.category[],
  bio text,
  facebook_link text default null,
  instagram_link text default null
)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  update public.profiles p
  set first_name = update_my_profile.first_name,
    neighbourhood = update_my_profile.neighbourhood,
    interests = update_my_profile.interests,
    bio = coalesce(update_my_profile.bio, ''),
    facebook_link = update_my_profile.facebook_link,
    instagram_link = update_my_profile.instagram_link
  where p.person_id = (select auth.uid());
  if not found then
    raise exception 'Create your profile first.';
  end if;
end
$$;
grant execute on function public.update_my_profile to authenticated;

drop function public.get_my_profile();
-- As before, but with their Social Links.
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
  phone_number text,
  facebook_link text,
  instagram_link text
)
language sql stable security definer set search_path = ''
as $$
  select p.first_name, p.date_of_birth, rules.age(p.date_of_birth), p.gender, p.neighbourhood,
    p.interests, p.bio, p.picture_id, n.phone_number, p.facebook_link, p.instagram_link
  from public.profiles p
  left join public.phone_numbers n on n.person_id = p.person_id
  where p.person_id = (select auth.uid());
$$;
grant execute on function public.get_my_profile to authenticated;

alter table public.join_requests
  -- Whether the Asker sees the Social Links of whoever sent it, while it's waiting or they're a Buddy.
  add column shares_links boolean not null default false;

drop function public.send_join_request;
-- As before, but the person chooses whether the Asker sees their Social Links. Gives the new Join
-- Request's id. Only for people with a picture. The app shows these messages to people as they are.
create function public.send_join_request(
  ask_id uuid,
  message text,
  shares_links boolean default false
)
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

  insert into public.join_requests (ask_id, requester_id, message, shares_links)
  values (ask.ask_id, me.person_id, message, shares_links)
  returning join_request_id into new_id;
  return new_id;
end
$$;
grant execute on function public.send_join_request to authenticated;

alter table public.asks
  -- Whether its Buddies see the Asker's Social Links.
  add column shares_links boolean not null default false;

drop function public.post_ask;
-- As before, but the Asker chooses whether its Buddies see their Social Links.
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
  verified_only boolean default false,
  shares_links boolean default false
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
    who_pays, youngest_age, oldest_age, same_gender, verified_only, shares_links
  )
  values (
    (select auth.uid()), title, category, kind, starts_at, online, neighbourhood, buddies_needed,
    details, who_pays, youngest_age, oldest_age, same_gender, verified_only,
    shares_links
  )
  returning ask_id into new_id;

  insert into public.ask_meeting_points (ask_id, meeting_point) values (new_id, meeting_point);
  return new_id;
end
$$;
grant execute on function public.post_ask to authenticated;

drop function public.edit_ask;
-- As before, but whether its Buddies see the Asker's Social Links can change too. Replaces everything
-- the Asker filled in: whatever is left out is cleared. Nobody is removed, even if new limits would
-- leave them out: rules.may_receive lets Buddies keep receiving the Ask.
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
  verified_only boolean default false,
  shares_links boolean default false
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
    verified_only = edit_ask.verified_only,
    shares_links = edit_ask.shares_links
  where a.ask_id = edit_ask.ask_id;

  delete from public.ask_meeting_points m where m.ask_id = edit_ask.ask_id;
  insert into public.ask_meeting_points (ask_id, meeting_point)
  values (edit_ask.ask_id, edit_ask.meeting_point);
end
$$;
grant execute on function public.edit_ask to authenticated;

drop function public.get_ask(uuid);
-- As before, but says whether its Buddies see the Asker's Social Links. One Ask's page, for its
-- current Buddies and anyone its limits let receive it. To anyone else it looks as if there is no such
-- Ask. The Asker's id is here so their profile can be opened.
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
  has_chat boolean,
  -- Whether its Buddies see the Asker's Social Links. Null for anyone but the Asker.
  shares_links boolean
)
language sql stable security definer set search_path = ''
as $$
  select a.ask_id, a.title, a.category, a.kind, rules.ask_status(a), a.starts_at, a.online,
    a.neighbourhood, a.buddies_needed, rules.spots_left(a), a.details, a.who_pays,
    a.youngest_age, a.oldest_age, a.same_gender, a.verified_only, a.asker_id,
    p.first_name, rules.age(p.date_of_birth), rules.picture_to_show(p.picture_id),
    rules.is_verified(p.person_id),
    case when a.asker_id <> me.person_id then rules.km_between(me.neighbourhood, a.neighbourhood) end,
    rules.my_request_status(a.ask_id), rules.in_chat(a.ask_id),
    case when a.asker_id = me.person_id then a.shares_links end
  from public.asks a
  join public.profiles p on p.person_id = a.asker_id
  -- No row, and so no Ask, for someone without a profile.
  join public.profiles me on me.person_id = (select auth.uid())
  where a.ask_id = get_ask.ask_id and rules.may_receive(a, me);
$$;
grant execute on function public.get_ask to authenticated;

-- Whether the signed-in person may have someone's Social Links: their own, those of someone who shared
-- them in a Join Request to one of the person's Asks, or those of an Asker who shares them with
-- Buddies while the person is one. Nobody else may ever be given them.
create function rules.may_get_links(person_id uuid)
returns boolean
language sql stable set search_path = ''
as $$
  select may_get_links.person_id = (select auth.uid())
    or exists (
      select from public.join_requests r
      join public.asks a on a.ask_id = r.ask_id
      where r.requester_id = may_get_links.person_id
        and a.asker_id = (select auth.uid())
        and r.shares_links
        and r.status in ('Waiting', 'Accepted')
        and a.cancelled_at is null
    )
    or exists (
      select from rules.buddies b
      join public.asks a on a.ask_id = b.ask_id
      where b.person_id = (select auth.uid())
        and a.asker_id = may_get_links.person_id
        and a.shares_links
    );
$$;

drop function public.get_profile(uuid);
-- As before, but with their Social Links, which are null unless they shared them with this person.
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
  is_verified boolean,
  facebook_link text,
  instagram_link text
)
language sql stable security definer set search_path = ''
as $$
  select p.first_name, rules.age(p.date_of_birth), p.gender, p.neighbourhood, p.interests, p.bio,
    rules.picture_to_show(p.picture_id),
    p.picture_id is not null and rules.may_open_picture(p.person_id),
    rules.is_verified(p.person_id),
    case when l.may_get then p.facebook_link end, case when l.may_get then p.instagram_link end
  from public.profiles p
  cross join lateral (select rules.may_get_links(p.person_id) as may_get) l
  where p.person_id = get_profile.person_id and rules.has_profile();
$$;
grant execute on function public.get_profile to authenticated;
