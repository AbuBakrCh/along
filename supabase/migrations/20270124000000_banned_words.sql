-- Refuses Asks with banned words in their title, details or meeting point. docs/banned-words.md says how to
-- change the list, and what is and isn't caught.

-- Matches a banned word with any of its letters repeated. A double letter has to be at least double, so that
-- banning a word with "ss" doesn't ban the one with "s". A 1 can stand for an i or an l: see rules.readings.
create function rules.pattern_for(word text)
returns text
language sql immutable set search_path = ''
as $$
  select string_agg(
    case letters[2] when ' ' then ' ' when 'i' then '[i1]' when 'l' then '[l1]' else letters[2] end
      || case when letters[2] = ' ' then '' else '{' || char_length(letters[1]) || ',}' end,
    '' order by place
  )
  from regexp_matches(word, '((.)\2*)', 'g') with ordinality as found (letters, place)
$$;

-- Text without the differences that a pattern allows, so that a word can only match where its outline is.
create function rules.outline(text text)
returns text
language sql immutable set search_path = ''
as $$
  -- A pattern could do this, but takes minutes on long text.
  select string_agg(letter, '' order by place) filter (where letter is distinct from before)
  from (
    select letter, place, lag(letter) over (order by place) as before
    from string_to_table(translate(text, 'il', '11'), null) with ordinality as split (letter, place)
  ) letters
$$;

-- Words and phrases no Ask can include. Apart from what the app can reach, so nobody can read it there.
create table rules.banned_words (
  word text primary key
    constraint "Use small letters a to z, and one space between words"
      check (word ~ '^[a-z]+( [a-z]+)*$')
    -- Anything shorter would refuse too much.
    constraint "Use 3 to 60 characters" check (char_length(word) between 3 and 60),
  pattern text not null generated always as (rules.pattern_for(word)) stored,
  outline text not null generated always as (rules.outline(word)) stored
);

-- Text in small letters, with accents, invisible characters and letters that only look like English ones
-- undone.
create function rules.plain_letters(text text)
returns text
language sql immutable set search_path = ''
as $$
  select lower(translate(
    regexp_replace(
      -- Splits accents from their letters, and turns fancy letters, such as bold or circled, into usual ones.
      normalize(text, NFKD),
      -- Accents and other marks on letters, then characters that don't show.
      '[\u0300-\u036f\u0488\u0489\u1ab0-\u1aff\u1dc0-\u1dff\u20d0-\u20ff\ufe20-\ufe2f'
        '\u00ad\u061c\u115f\u1160\u17b4\u17b5\u180b-\u180f\u200b-\u200f\u202a-\u202e\u2060-\u206f'
        '\ufe00-\ufe0f\ufeff\U000e0000-\U000e0fff]',
      '', 'g'
    ),
    -- Cyrillic, Greek, others, then white letters in black circles and squares.
    'АВЕЅІЈКМНОРСТУХавеѕіјкмнорстухһԁӏԛԝғь' || 'ΑΒΕΖΗΙΚΜΝΟΡΤΥΧαβεηικνορτυχως'
      || 'øØłŁđĐıßɑɡƒħŧᴀʙᴄᴅᴇꜰɢʜɪᴊᴋʟᴍɴᴏᴘʀꜱᴛᴜᴠᴡʏᴢ'
      || '🅐🅑🅒🅓🅔🅕🅖🅗🅘🅙🅚🅛🅜🅝🅞🅟🅠🅡🅢🅣🅤🅥🅦🅧🅨🅩' || '🅰🅱🅲🅳🅴🅵🅶🅷🅸🅹🅺🅻🅼🅽🅾🅿🆀🆁🆂🆃🆄🆅🆆🆇🆈🆉',
    'abesijkmhopctyxabesijkmhopctyxhdlqwfb' || 'abezhikmnoptyxabenikvoptuxwc'
      || 'oollddisagfhtabcdefghijklmnoprstuvwyz'
      || 'abcdefghijklmnopqrstuvwxyz' || 'abcdefghijklmnopqrstuvwxyz'
  ))
$$;

-- The ways a text can be read, one after another, each with a space around every word. They only join what
-- has no space in it, or single letters: joining whole words would find banned ones where there are none.
-- A | separates parts of a sentence, so that no phrase is found across them.
create function rules.readings(plain text)
returns text
language sql immutable set search_path = ''
as $$
  with pieces as (
    select
      place,
      -- A word with an apostrophe is one word, so that "a wife's" isn't "a wife".
      regexp_replace(
        regexp_replace(replace(piece, '&', ' and '), '[''’]', '', 'g'), '[^[:alpha:]]+', ' ', 'g'
      ) as words,
      regexp_replace(piece, '[^[:alpha:]]', '', 'g') as letters,
      regexp_replace(piece, '[^0-9]', '', 'g') as digits,
      -- Digits and symbols swapped for the letters they look like. A 1 could be an i or an l, so it stays.
      -- At the end of a word, ! is only a !.
      regexp_replace(
        translate(regexp_replace(piece, '[!|]+$', ''), '4@3€!|05$7+689©¢', 'aaee11ossttbbgcc'),
        '[^[:alpha:]1]', '', 'g'
      ) as swapped,
      case when piece ~ '^\(' then '| ' else '' end as before,
      case when piece ~ '[-–—.,;:!?)]["”’'']*$' then ' |' else '' end as after
    -- A new line ends a sentence.
    from regexp_split_to_table(regexp_replace(plain, '[\n\r]+', ' . ', 'g'), '\s+')
      with ordinality as split (piece, place)
  )
  select concat_ws(
    '|',
    -- Anything but a letter separates words.
    regexp_replace(' ' || string_agg(before || words || after, ' ' order by place) || ' ', ' +', ' ', 'g'),
    -- Single letters in a row are one word, whatever is between them.
    regexp_replace(
      -- Each longer word becomes a |, so that only these are read here.
      regexp_replace(
        regexp_replace(' ' || string_agg(words, ' ' order by place) || ' ', ' +', ' ', 'g'),
        '[[:alpha:]]{2,}', '|', 'g'
      ),
      '(?<= [[:alpha:]]) (?=[[:alpha:]] )', '', 'g'
    ),
    -- Anything but a letter inside a word is left out.
    ' ' || string_agg(before || letters || after, ' ' order by place) || ' ',
    -- With as many digits as letters, it's more likely a road or a house number than a word.
    ' ' || string_agg(
      before || case when char_length(letters) > char_length(digits) then swapped else '' end || after,
      ' ' order by place
    ) || ' '
  )
  from pieces
$$;

-- The first banned word or phrase in a text, much as it was written, or null if there's none.
create function rules.find_banned_word(text text)
returns text
language plpgsql stable set search_path = ''
as $$
declare
  plain text := rules.plain_letters(text);
  readings text := rules.readings(plain);
  outlines text := rules.outline(readings);
  found text;
begin
  -- Looking for outlines is quick, however long the list. Few words get as far as having their pattern tried,
  -- which is slow. "materialized" keeps each of these steps in this order.
  with likely as materialized (
    select b.pattern, strpos(outlines, ' ' || b.outline || ' ') as place from rules.banned_words b
    where strpos(outlines, ' ' || b.outline || ' ') > 0
  )
  select btrim(substring(readings from ' ' || l.pattern || ' ')) into found
  from likely l
  where readings ~ (' ' || l.pattern || ' ')
  order by l.place
  limit 1;

  -- Words with some letters hidden by symbols. Most must show, and short words are left alone, as in "A*s".
  if found is null then
    with masked as materialized (
      select m.word
      from regexp_split_to_table(plain, '\s+') as split (piece)
      cross join lateral btrim(piece, '.,;:!?()"“”‘’''') as m (word)
      where char_length(m.word) >= 4
        and m.word ~ '^[a-z][a-z*#@$%&_]*[*#@$%&_][a-z*#@$%&_]*[a-z]$'
        and char_length(regexp_replace(m.word, '[^a-z]', '', 'g')) * 2 >= char_length(m.word)
    )
    select m.word into found
    from masked m
    join rules.banned_words b on b.word like translate(m.word, '*#@$%&', '______')
    limit 1;
  end if;

  return case when char_length(found) > 60 then left(found, 60) || '…' else found end;
end
$$;

-- Names what was found, as it may be an innocent word, or hard to spot in long details.
create function rules.refuse_banned_words(text text, field text)
returns void
language plpgsql stable set search_path = ''
as $$
declare
  found text := rules.find_banned_word(text);
begin
  if found is not null then
    raise exception 'Asks can’t include “%”. Please change %.', found, field;
  end if;
end
$$;

-- Checks only what changed, so that a word banned later doesn't get in the way of other changes to an Ask.
create function rules.check_ask_words()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if tg_op = 'INSERT' or new.title is distinct from old.title then
    perform rules.refuse_banned_words(new.title, 'what you want company for');
  end if;
  if tg_op = 'INSERT' or new.details is distinct from old.details then
    perform rules.refuse_banned_words(new.details, 'the details');
  end if;
  return new;
end
$$;
-- Runs after check_ask, as triggers go by name, so the Ask is already tidied and not too long.
create trigger check_ask_words before insert or update of title, details on public.asks
  for each row execute function rules.check_ask_words();

create function rules.check_meeting_point_words()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  perform rules.refuse_banned_words(new.meeting_point, 'the meeting point');
  return new;
end
$$;
-- Runs after check_meeting_point, in the same way.
create trigger check_meeting_point_words before insert or update on public.ask_meeting_points
  for each row execute function rules.check_meeting_point_words();

-- As before, but a meeting point that didn't change is left as it is. Replaces everything the Asker filled
-- in: whatever is left out is cleared. Nobody is removed, even if new limits would leave them out:
-- rules.may_receive lets Buddies keep receiving the Ask.
create or replace function public.edit_ask(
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

  -- Left alone if it's the same once tidied as check_meeting_point does, so that it isn't checked again.
  if edit_ask.online or not exists (
    select from public.ask_meeting_points m
    where m.ask_id = edit_ask.ask_id
      and m.meeting_point = regexp_replace(edit_ask.meeting_point, '^\s+|\s+$', '', 'g')
  ) then
    delete from public.ask_meeting_points m where m.ask_id = edit_ask.ask_id;
    insert into public.ask_meeting_points (ask_id, meeting_point)
    values (edit_ask.ask_id, edit_ask.meeting_point);
  end if;
end
$$;

-- The first list. Words with an everyday or innocent use are left out, or are here only in phrases, as are
-- words people use about who they are. Each form of a word is listed, as endings aren't guessed.
insert into rules.banned_words (word) values
  -- Offensive.
  ('fuck'), ('fucks'), ('fucked'), ('fucker'), ('fuckers'), ('fuckin'), ('fucking'), ('fuckface'),
  ('fuckhead'), ('fuckwit'), ('fuckboy'), ('fuckboys'), ('phuck'), ('fvck'), ('fvcking'), ('phucking'),
  ('motherfucker'), ('motherfuckers'), ('motherfucking'), ('mindfuck'), ('shit'), ('shits'), ('shitty'),
  ('shitting'), ('shithead'), ('shitheads'), ('shithole'), ('shitshow'), ('bullshit'), ('horseshit'),
  ('dipshit'), ('bitch'), ('bitches'), ('bitchy'), ('bitching'), ('asshole'), ('assholes'), ('arsehole'),
  ('arseholes'), ('dumbass'), ('cunt'), ('cunts'), ('twat'), ('twats'), ('wanker'), ('wankers'), ('wank'),
  ('wanking'), ('dickhead'), ('dickheads'), ('bellend'), ('knobhead'), ('bastard'), ('bastards'),
  ('cocksucker'), ('cocksuckers'), ('cock sucker'), ('cock suckers'), ('douchebag'), ('douchebags'),
  ('whore'), ('whores'), ('slut'), ('sluts'), ('slutty'), ('skank'), ('skanks'), ('nigger'), ('niggers'),
  ('nigga'), ('niggas'), ('faggot'), ('faggots'), ('tranny'), ('trannies'), ('shemale'), ('shemales'),
  ('retard'), ('retards'), ('retarded'), ('kikes'), ('wogs'), ('gooks'), ('spics'), ('wetback'),
  ('wetbacks'), ('raghead'), ('ragheads'), ('towelhead'), ('towelheads'), ('chinky'), ('darkie'),
  ('darkies'), ('kill yourself'), ('kill yourselves'), ('piss off'), ('stfu'), ('gas the jews'),
  ('heil hitler'), ('wog'), ('gook'), ('fag'), ('fags'),
  -- Dating or sexual.
  ('porn'), ('porno'), ('porns'), ('pornhub'), ('pornstar'), ('pornstars'), ('onlyfans'), ('milf'),
  ('milfs'), ('dilf'), ('gilf'), ('horny'), ('hornier'), ('sexting'), ('blowjob'), ('blowjobs'),
  ('handjob'), ('handjobs'), ('rimjob'), ('rimjobs'), ('cumshot'), ('cumshots'), ('deepthroat'),
  ('gangbang'), ('gangbangs'), ('orgy'), ('orgies'), ('bdsm'), ('dildo'), ('dildos'), ('masturbate'),
  ('masturbates'), ('masturbating'), ('masturbation'), ('doggystyle'), ('fwb'), ('camgirl'), ('camgirls'),
  ('porn star'), ('blow job'), ('blow jobs'), ('hand job'), ('hand jobs'), ('doggy style'), ('jerk off'),
  ('jerking off'), ('jacking off'), ('having sex'), ('want sex'), ('wanting sex'), ('casual sex'),
  ('hot sex'), ('free sex'), ('paid sex'), ('anal sex'), ('oral sex'), ('phone sex'), ('sex chat'),
  ('sex tonight'), ('sex buddy'), ('sex buddies'), ('looking for sex'), ('sex with me'), ('kinky sex'),
  ('group sex'), ('rough sex'), ('sexual favours'), ('sexual favors'), ('sexual encounter'),
  ('sexual encounters'), ('erotic massage'), ('sensual massage'), ('happy ending massage'),
  ('escort service'), ('escort services'), ('call girl'), ('call girls'), ('dick pic'), ('dick pics'),
  ('big dick'), ('suck dick'), ('big cock'), ('my cock'), ('your cock'), ('suck cock'), ('my penis'),
  ('your penis'), ('my pussy'), ('your pussy'), ('wet pussy'), ('tight pussy'), ('my vagina'),
  ('your vagina'), ('big boobs'), ('nice boobs'), ('your boobs'), ('big tits'), ('nice tits'),
  ('your tits'), ('nice ass'), ('big ass'), ('sexy ass'), ('send nudes'), ('sending nudes'),
  ('trade nudes'), ('swap nudes'), ('nude pics'), ('nude photos'), ('naked pics'), ('naked photos'),
  ('friends with benefits'), ('friend with benefits'), ('one night stand'), ('one night stands'),
  ('casual encounter'), ('casual encounters'), ('booty call'), ('booty calls'), ('netflix and chill'),
  ('netflix n chill'), ('no strings fun'), ('no strings sex'), ('sugar daddy'), ('sugar daddies'),
  ('sugar mommy'), ('sugar mummy'), ('sugar baby'), ('sugar babies'), ('hook up with me'),
  ('want to hook up'), ('wanna hook up'), ('looking to hook up'), ('hook up tonight'), ('make out with'),
  ('making out with'), ('sleep with me'), ('cuddle buddy'), ('cuddle buddies'), ('hot girls'),
  ('hot guys'), ('hot women'), ('hot men'), ('sexy girl'), ('sexy girls'), ('sexy guy'), ('sexy guys'),
  ('sexy woman'), ('sexy women'), ('sexy man'), ('sexy men'), ('sexy lady'), ('sexy ladies'),
  ('sexy singles'), ('hot singles'), ('date me'), ('dating me'), ('speed dating'), ('looking for love'),
  ('looking for romance'), ('looking for a relationship'), ('looking for a serious relationship'),
  ('looking for girlfriend'), ('looking for boyfriend'), ('looking for a girlfriend'),
  ('looking for a boyfriend'), ('looking for a wife'), ('looking for a husband'), ('want a girlfriend'),
  ('want a boyfriend'), ('need a girlfriend'), ('need a boyfriend'), ('find a girlfriend'),
  ('find a boyfriend'), ('seeking a girlfriend'), ('seeking a boyfriend'), ('seeking a wife'),
  ('seeking a husband'), ('be my girlfriend'), ('be my boyfriend'), ('looking for a sex partner'),
  ('need a sex partner'), ('have sex with'), ('want to have sex'), ('wanna have sex'), ('lets have sex'),
  ('sex party'), ('sex parties'), ('sex with you'), ('suck my dick'), ('casual hookup'),
  ('casual hookups'), ('looking for a hookup'), ('looking for hookups'), ('want a hookup'),
  ('hookup tonight'), ('lets hook up'), ('have a threesome'), ('want a threesome'), ('threesome fun'),
  ('threesome tonight'), ('send nude'), ('friends w benefits'), ('go on a date'), ('going on a date'),
  ('looking for a gf'), ('looking for a bf'), ('need a gf'), ('need a bf'), ('want a gf'), ('want a bf'),
  ('girlfriend wanted'), ('boyfriend wanted'), ('gf wanted'), ('bf wanted');
