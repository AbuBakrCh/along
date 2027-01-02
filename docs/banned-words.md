# Banned words

An Ask is refused if its title, details or meeting point has a word or phrase from a list. The message says which one, and which of the three to change. The list is in the database, in `rules.banned_words`, so changing it takes effect at once, without an app update. The app can't read it.

Only what changes is checked. An Ask that already has a word when it's banned stays up, and can still be renewed or closed, and edited in other ways. Remove it from the admin page if it's reported.

## Changing the list

Run these in the live Supabase project, in the **SQL Editor**. For the local server, use http://127.0.0.1:54323 or `npx supabase db query`.

Check whether some text would be refused. It gives what was found, or nothing:

```sql
select rules.find_banned_word('Evening tennis at Model Town');
```

Add words or phrases, in small letters from a to z, with one space between words. Each can have 3 to 60 characters:

```sql
insert into rules.banned_words (word) values ('first word'), ('second') on conflict do nothing;
```

Remove one:

```sql
delete from rules.banned_words where word = 'second';
```

See them all:

```sql
select word from rules.banned_words order by word;
```

A new server starts with the list in `supabase/migrations/20270124000000_banned_words.sql`. Don't edit that file once it has been used: changes made as above are kept when later migrations are applied.

## Choosing words

- List each form of a word, such as its plural. Only whole words match, so a banned word inside a longer one isn't refused.
- If a word has an innocent everyday use, or is a name or a place, ban phrases that have it instead.
- Don't ban words people use about who they are, such as gay or trans.
- After adding one, check a few ordinary sentences that could have it.
- The list is in English. Roman Urdu words can be added in the same way, one entry for each common spelling.

## What's caught

Capitals, accents, repeated letters, punctuation inside a word, single letters with spaces between them, digits and symbols that look like letters, `*` and similar hiding up to half of a word of 4 letters or more, look-alike letters from other alphabets, and invisible characters.

These get through, as catching them would refuse ordinary text too or isn't worth it:

- a word split into parts by a space, unless every part is a single letter
- spaced single letters with another single-letter word, such as "I" or "a", right before or after them, or with digits among them
- a phrase with a comma, full stop or new line in the middle, or with letters hidden by `*`
- a word with as many digits as letters, or more, which is more likely a road or a house number
- a word of which only the first letter shows, or whose last letter is hidden
- a word with 's after it
- other misspellings, and words joined together, unless they're listed

It can't tell what someone means, so "not looking for a relationship" is refused too. They can say it another way. Reports are for the rest.
