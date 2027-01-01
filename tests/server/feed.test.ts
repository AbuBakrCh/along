import { expect, test, vi } from 'vitest';
import type { FeedFilters } from '@/server/operations';
import { feedInParts, postAsk, wholeFeed } from './support/asks';
import { personWithProfile, type Person } from './support/people';
import { personWithPicture } from './support/pictures';
import { setClock } from './support/stand-ins';

// Askers need a picture, and the first one the server makes is slow.
vi.setConfig({ testTimeout: 60_000 });

/** Gives a way to post any number of Asks, from a new Asker after every 3, as that's all one may have. */
function askPoster() {
  let asker: Person;
  let posted = 0;
  return async (details: Parameters<typeof postAsk>[1]) => {
    if (posted++ % 3 === 0) asker = await personWithPicture();
    return postAsk(asker, details);
  };
}

/** Posts Asks with these titles, and gives a way to see only them in someone's Feed. */
async function postAsks(asks: Record<string, Parameters<typeof postAsk>[1]>) {
  const post = askPoster();
  const titles = new Map<string, string>();
  for (const [title, details] of Object.entries(asks)) {
    titles.set(await post({ title, ...details }), title);
  }
  return async (person: Person, filters?: FeedFilters) =>
    (await wholeFeed(person, filters)).filter((ask) => titles.has(ask.ask_id));
}

const titlesOf = (asks: { title: string }[]) => asks.map((ask) => ask.title);

test('today’s One-off Asks come first, soonest first, whatever else suits the person better', async () => {
  // 3 pm in Lahore, where the day ends at 7 pm UTC.
  await setClock('2027-03-01T10:00:00Z');
  const see = await postAsks({
    'Tomorrow just after midnight': { kind: 'One-off', starts_at: '2027-03-01T19:00:00Z' },
    'Any time': { kind: 'Ongoing' },
    'Late today': {
      kind: 'One-off',
      starts_at: '2027-03-01T18:59:00Z',
    },
    'Early today': {
      category: 'Business',
      neighbourhood: 'Raiwind',
      kind: 'One-off',
      starts_at: '2027-03-01T13:00:00Z',
    },
  });
  const bilal = await personWithProfile({ interests: ['Sports'], neighbourhood: 'Model Town' });

  const asks = await see(bilal);

  expect(titlesOf(asks)).toEqual([
    'Early today',
    'Late today',
    'Tomorrow just after midnight',
    'Any time',
  ]);
  expect(asks.map((ask) => ask.group_heading)).toEqual(['Today', 'Today', null, null]);
});

test('today’s group is headed Today before 5 pm in Lahore, and Tonight from then on', async () => {
  await setClock('2027-03-01T10:00:00Z');
  const see = await postAsks({ Film: { kind: 'One-off', starts_at: '2027-03-01T15:00:00Z' } });
  const bilal = await personWithProfile();

  await setClock('2027-03-01T11:59:59Z');
  expect(await see(bilal)).toMatchObject([{ group_heading: 'Today' }]);
  await setClock('2027-03-01T12:00:00Z');
  expect(await see(bilal)).toMatchObject([{ group_heading: 'Tonight' }]);
});

test('other Asks are ordered by matching interests, then distance, then how soon they happen', async () => {
  await setClock('2027-03-01T10:00:00Z');
  const near = { neighbourhood: 'Gulberg' };
  const tomorrow = { kind: 'One-off', starts_at: '2027-03-02T10:00:00Z' } as const;
  const nextWeek = { kind: 'One-off', starts_at: '2027-03-08T10:00:00Z' } as const;
  const see = await postAsks({
    'Outside interests, near, tomorrow': { category: 'Business', ...near, ...tomorrow },
    'Outside interests, far, tomorrow': { category: 'Business', neighbourhood: 'Raiwind', ...tomorrow },
    'Interest, far, tomorrow': { category: 'Sports', neighbourhood: 'Raiwind', ...tomorrow },
    'Interest, near, Ongoing': { category: 'Sports', ...near, kind: 'Ongoing' },
    'Interest, near, next week': { category: 'Study', ...near, ...nextWeek },
    'Interest, Online, tomorrow': { category: 'Sports', online: true, ...tomorrow },
  });
  const bilal = await personWithProfile({ interests: ['Study', 'Sports'], ...near });

  expect(titlesOf(await see(bilal))).toEqual([
    'Interest, Online, tomorrow',
    'Interest, near, next week',
    'Interest, near, Ongoing',
    'Interest, far, tomorrow',
    'Outside interests, near, tomorrow',
    'Outside interests, far, tomorrow',
  ]);
});

test('distance is in whole kilometres between neighbourhoods, and an Online Ask has none', async () => {
  const see = await postAsks({
    Same: { neighbourhood: 'Gulberg' },
    '2.46 km away': { neighbourhood: 'Garden Town' },
    '3.8 km away': { neighbourhood: 'Model Town' },
    '32.4 km away': { neighbourhood: 'Raiwind' },
    Online: { online: true },
  });
  const bilal = await personWithProfile({ neighbourhood: 'Gulberg' });

  const distances = (await see(bilal)).map((ask) => [ask.title, ask.distance_km]);

  expect(Object.fromEntries(distances)).toEqual({
    Same: 0,
    '2.46 km away': 2,
    '3.8 km away': 4,
    '32.4 km away': 32,
    Online: null,
  });
});

test('an Ask’s page gives the same distance, except to its own Asker', async () => {
  const ayesha = await personWithPicture({ neighbourhood: 'Gulberg' });
  const bilal = await personWithProfile({ neighbourhood: 'Gulberg' });
  const askId = await postAsk(ayesha, { neighbourhood: 'Model Town' });

  const seenBy = async (person: Person) =>
    (await person.rpc('get_ask', { ask_id: askId }).single().throwOnError()).data.distance_km;

  expect(await seenBy(bilal)).toBe(4);
  expect(await seenBy(ayesha)).toBeNull();
});

test('the Category, distance and date filters narrow the Feed, alone and together', async () => {
  await setClock('2027-03-01T10:00:00Z');
  const at = (starts_at: string) => ({ kind: 'One-off', starts_at }) as const;
  const see = await postAsks({
    'Sports, 4 km, today': { neighbourhood: 'Model Town', ...at('2027-03-01T18:59:00Z') },
    'Sports, 9 km, in 7 days': { neighbourhood: 'DHA Phases 5–8', ...at('2027-03-08T18:59:00Z') },
    'Sports, Online, in 8 days': { online: true, ...at('2027-03-08T19:00:00Z') },
    'Study, 4 km, Ongoing': { category: 'Study', neighbourhood: 'Model Town' },
  });
  const bilal = await personWithProfile({ neighbourhood: 'Gulberg' });
  const seen = async (filters: FeedFilters) => titlesOf(await see(bilal, filters)).sort();

  expect(await seen({ only_category: 'Study' })).toEqual(['Study, 4 km, Ongoing']);
  // Online Asks are never too far.
  expect(await seen({ within_km: 4 })).toEqual([
    'Sports, 4 km, today',
    'Sports, Online, in 8 days',
    'Study, 4 km, Ongoing',
  ]);
  expect(await seen({ within_km: 3 })).toEqual(['Sports, Online, in 8 days']);
  expect(await seen({ dates: 'Today' })).toEqual(['Sports, 4 km, today']);
  expect(await seen({ dates: 'Next 7 days' })).toEqual([
    'Sports, 4 km, today',
    'Sports, 9 km, in 7 days',
  ]);
  expect(await seen({ dates: 'Ongoing' })).toEqual(['Study, 4 km, Ongoing']);

  expect(
    await seen({ only_category: 'Sports', within_km: 5, dates: 'Next 7 days' }),
  ).toEqual(['Sports, 4 km, today']);
  expect(await seen({ only_category: 'Study', within_km: 5, dates: 'Today' })).toEqual([]);
});

test('the Feed can’t be filtered by gender or by person', async () => {
  const bilal = await personWithProfile();

  for (const filter of [{ gender: 'Woman' }, { asker_id: bilal.id }, { first_name: 'Ayesha' }]) {
    const refused = await bilal.rpc('get_feed', filter as FeedFilters);
    expect(refused.error?.message).toMatch(/could not find the function/i);
  }
});

test('the Feed loads in parts that add up to all of it, in order', async () => {
  await setClock('2027-03-01T10:00:00Z');
  const today = { kind: 'One-off', starts_at: '2027-03-01T13:00:00Z' } as const;
  const post = askPoster();
  // Those with the same title are alike in everything that decides the order.
  const posted: string[] = [];
  for (const details of [{}, today, {}, today, {}]) {
    posted.push(await post({ title: details === today ? 'Today' : 'Any time', ...details }));
  }
  const bilal = await personWithProfile();

  const parts = await Array.fromAsync(feedInParts(bilal, 2));

  expect(parts.slice(0, -1).every((part) => part.length === 2)).toBe(true);
  const seen = parts.flat().filter((ask) => posted.includes(ask.ask_id));
  expect(titlesOf(seen)).toEqual(['Today', 'Today', 'Any time', 'Any time', 'Any time']);
  expect(seen.map((ask) => ask.ask_id).sort()).toEqual(posted.sort());
});

test('nothing is repeated or missed when the Feed changes while it loads', async () => {
  // Ten minutes before midnight in Lahore.
  await setClock('2027-03-01T18:50:00Z');
  const postAny = askPoster();
  const post = (title: string, starts_at: string) =>
    postAny({ title, kind: 'One-off', starts_at });
  const mine = [
    await post('Tonight', '2027-03-01T18:55:00Z'),
    await post('Tomorrow, early', '2027-03-01T20:00:00Z'),
    await post('Tomorrow, late', '2027-03-02T15:00:00Z'),
    await postAny({ title: 'Any time' }),
  ];
  const bilal = await personWithProfile();

  const seen: string[] = [];
  for await (const [ask] of feedInParts(bilal, 1)) {
    if (!ask || !mine.includes(ask.ask_id)) continue;
    seen.push(ask.title);
    if (ask.title === 'Tomorrow, early') {
      // Tonight's Ask starts, one is posted that belongs above, and tomorrow becomes today.
      await setClock('2027-03-01T19:05:00Z');
      mine.push(await post('Posted since', '2027-03-01T19:30:00Z'));
    }
  }

  expect(seen).toEqual(['Tonight', 'Tomorrow, early', 'Tomorrow, late', 'Any time']);
});
