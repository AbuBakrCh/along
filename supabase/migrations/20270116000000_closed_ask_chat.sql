-- As before, but closing an Ongoing Ask no longer matters. Whether an Ask's chat has become read-only:
-- 7 days after a One-off Ask's start, 14 days after an Ongoing Ask was posted, last renewed or made
-- Ongoing, or when either is cancelled. Renewing an expired one, which a closed one can't be, makes it writable again.
create or replace function rules.chat_is_read_only(ask public.asks)
returns boolean
language sql stable set search_path = ''
as $$
  select case
    when ask.cancelled_at is not null then true
    when ask.kind = 'One-off' then ask.starts_at + interval '7 days' <= outside.now()
    else rules.ask_expires_at(ask) <= outside.now()
  end;
$$;
