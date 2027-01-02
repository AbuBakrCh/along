-- Lets a person stop sharing their Social Links with an Ask's Buddies, or with an Asker, at any time.

-- Everyone who may have someone else's Social Links now, and where they were shared: in a Join Request,
-- while it's waiting or they're a Buddy, or with an Ask's Buddies. Leaves out anyone without a link.
-- The one place that says so.
create view rules.shared_links as
select r.requester_id as person_id, a.asker_id as shared_with_id, a.ask_id, r.join_request_id
from public.join_requests r
join public.asks a on a.ask_id = r.ask_id
join public.profiles p on p.person_id = r.requester_id
where r.shares_links
  and r.status in ('Waiting', 'Accepted')
  and a.cancelled_at is null
  and (p.facebook_link is not null or p.instagram_link is not null)
union all
select a.asker_id, b.person_id, a.ask_id, null
from rules.buddies b
join public.asks a on a.ask_id = b.ask_id
join public.profiles p on p.person_id = a.asker_id
where a.shares_links
  and (p.facebook_link is not null or p.instagram_link is not null);

-- As before, but from rules.shared_links. Whether the signed-in person may have someone's Social Links:
-- their own, or those of someone sharing them with this person. Nobody else may ever be given them.
create or replace function rules.may_get_links(person_id uuid)
returns boolean
language sql stable set search_path = ''
as $$
  select may_get_links.person_id = (select auth.uid())
    or exists (
      select from rules.shared_links s
      where s.person_id = may_get_links.person_id and s.shared_with_id = (select auth.uid())
    );
$$;

-- Stops the Buddies of one of the signed-in person's own Asks seeing their Social Links because of it,
-- whatever has become of the Ask. Links shared with them anywhere else stay shared. Doing it again
-- changes nothing. Only editing the Ask can share them again.
create function public.stop_sharing_links_with_buddies(ask_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  update public.asks a set shares_links = false
  where a.ask_id = stop_sharing_links_with_buddies.ask_id and a.asker_id = (select auth.uid());
  -- The same for someone else's Ask as for none, so nobody learns which it is.
  if not found then
    raise exception 'This Ask isn’t available.';
  end if;
end
$$;
grant execute on function public.stop_sharing_links_with_buddies to authenticated;

drop function public.get_my_asks();
-- As before, but with whether any Buddy sees the Asker's Social Links. The Asks the signed-in person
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
  expires_at timestamptz,
  has_chat boolean,
  -- Whether anyone gets them now. The Asker's choice, shares_links in get_ask, can be yes before then.
  is_sharing_links boolean
)
language sql stable security definer set search_path = ''
as $$
  select a.ask_id, a.title, a.category, a.kind, rules.ask_status(a), a.starts_at, a.online,
    a.neighbourhood, a.buddies_needed, rules.spots_left(a), rules.ask_expires_at(a),
    a.chat_opened_at is not null,
    exists (
      select from rules.shared_links s where s.ask_id = a.ask_id and s.person_id = a.asker_id
    )
  from public.asks a
  where a.asker_id = (select auth.uid())
  order by a.posted_at desc, a.ask_id;
$$;
grant execute on function public.get_my_asks to authenticated;

-- Stops the Asker seeing the signed-in person's Social Links because of one of their own Join Requests,
-- whatever has become of it or its Ask. Links shared with them anywhere else stay shared. Doing it
-- again changes nothing. There is no way to share them again in the same Join Request.
create function public.stop_sharing_links_with_asker(join_request_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  update public.join_requests r set shares_links = false
  where r.join_request_id = stop_sharing_links_with_asker.join_request_id
    and r.requester_id = (select auth.uid());
  -- The same for someone else's as for none, so nobody learns which it is.
  if not found then
    raise exception 'This Join Request isn’t available.';
  end if;
end
$$;
grant execute on function public.stop_sharing_links_with_asker to authenticated;

drop function public.get_my_join_requests();
-- As before, but with whether the Asker sees the person's Social Links because of it. The Join Requests
-- the signed-in person sent, newest first, and the Ask each is for. If the Ask's limits have come to
-- leave them out, everything about it is null, unless they're a Buddy in it.
create function public.get_my_join_requests()
returns table (
  join_request_id uuid,
  status public.join_request_status,
  message text,
  -- Even while everything about the Ask is null.
  is_sharing_links boolean,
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
  select r.join_request_id, r.status, r.message,
    exists (select from rules.shared_links s where s.join_request_id = r.join_request_id),
    a.ask_id, a.title, a.category, a.kind,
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
