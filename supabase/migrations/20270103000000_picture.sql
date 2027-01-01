-- The picture a person has now, if any. Its two copies are files in the
-- pictures bucket, small/<id>.jpg and full/<id>.jpg. Only the my-picture
-- function (supabase/functions) makes and deletes them.
alter table public.profiles add column picture_id uuid;
create unique index on public.profiles ((picture_id::text));

insert into storage.buckets (id, name, public) values ('pictures', 'pictures', false);

-- Pictures nobody has, whose files still have to be deleted. Only the storage
-- service can delete files, so this remembers them until it has. A new picture
-- waits here too while it's uploaded, in case that is never finished.
create table public.pictures_to_delete (
  picture_id uuid primary key,
  delete_after timestamptz not null default outside.now()
);
alter table public.pictures_to_delete enable row level security;

create function rules.discard_picture()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.pictures_to_delete (picture_id) values (old.picture_id);
  return null;
end
$$;
create trigger discard_replaced_picture after update of picture_id on public.profiles
  for each row when (old.picture_id is distinct from new.picture_id and old.picture_id is not null)
  execute function rules.discard_picture();
create trigger discard_picture_of_deleted_profile after delete on public.profiles
  for each row when (old.picture_id is not null)
  execute function rules.discard_picture();

-- The four below are only for the my-picture function.

-- Gives the id for a new picture. Its files are kept for an hour, or for good
-- once set_picture is called.
create function public.start_picture(person_id uuid)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  new_id uuid := gen_random_uuid();
begin
  if not exists (select from public.profiles p where p.person_id = start_picture.person_id) then
    raise exception 'Create your profile first.';
  end if;
  insert into public.pictures_to_delete (picture_id, delete_after)
  values (new_id, outside.now() + interval '1 hour');
  return new_id;
end
$$;

-- With no picture, removes the one the person has.
create function public.set_picture(person_id uuid, picture_id uuid default null)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if set_picture.picture_id is not null then
    delete from public.pictures_to_delete d where d.picture_id = set_picture.picture_id;
    if not found then
      raise exception 'That took too long. Try again.';
    end if;
  end if;
  update public.profiles p set picture_id = set_picture.picture_id
  where p.person_id = set_picture.person_id;
  if not found then
    raise exception 'Create your profile first.';
  end if;
end
$$;

create function public.get_pictures_to_delete()
returns setof uuid
language sql stable security definer set search_path = ''
as $$
  select d.picture_id from public.pictures_to_delete d
  where d.delete_after <= outside.now()
  limit 100;
$$;

create function public.forget_deleted_pictures(picture_ids uuid[])
returns void
language sql security definer set search_path = ''
as $$ delete from public.pictures_to_delete d where d.picture_id = any(picture_ids) $$;

grant execute on function
  public.start_picture, public.set_picture, public.get_pictures_to_delete, public.forget_deleted_pictures
to service_role;

drop function public.get_my_profile();
create function public.get_my_profile()
returns table (
  first_name text,
  date_of_birth date,
  age integer,
  gender public.gender,
  neighbourhood text,
  interests public.category[],
  bio text,
  picture_id uuid
)
language sql stable security definer set search_path = ''
as $$
  select p.first_name, p.date_of_birth, rules.age(p.date_of_birth), p.gender, p.neighbourhood,
    p.interests, p.bio, p.picture_id
  from public.profiles p
  where p.person_id = (select auth.uid());
$$;
grant execute on function public.get_my_profile to authenticated;

-- Anything for people with a picture only must check this first.
create function rules.has_picture()
returns boolean
language sql stable set search_path = ''
as $$
  select exists (
    select from public.profiles p
    where p.person_id = (select auth.uid()) and p.picture_id is not null
  );
$$;

-- People without a picture of their own aren't told about anyone else's.
drop function public.get_profile(uuid);
create function public.get_profile(person_id uuid)
returns table (
  first_name text,
  age integer,
  gender public.gender,
  neighbourhood text,
  interests public.category[],
  bio text,
  picture_id uuid
)
language sql stable security definer set search_path = ''
as $$
  select p.first_name, rules.age(p.date_of_birth), p.gender, p.neighbourhood, p.interests, p.bio,
    case when rules.has_picture() then p.picture_id end
  from public.profiles p
  where p.person_id = get_profile.person_id and rules.has_profile();
$$;
grant execute on function public.get_profile to authenticated;

-- Which files in the pictures bucket the signed-in person may get: small copies
-- of anyone's picture if they have one too, but only their own full-size copy.
create function rules.may_get_picture(file text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select from public.profiles p
    where p.picture_id::text = split_part(split_part(file, '/', 2), '.', 1)
      and case split_part(file, '/', 1)
        when 'small' then rules.has_picture()
        when 'full' then p.person_id = (select auth.uid())
        else false
      end
  );
$$;
-- The policy below runs as the person, who still can't reach the schema itself.
grant execute on function rules.may_get_picture to authenticated;

-- Getting one file is all anyone may do. Listing them would be a way to browse
-- people (ADR-0001), and a signed link would outlive these rules.
create policy "Get a picture" on storage.objects for select to authenticated
using (
  bucket_id = 'pictures'
  and storage.allow_only_operation('object.get_authenticated')
  and rules.may_get_picture(name)
);
