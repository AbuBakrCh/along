import { expect, test, vi } from 'vitest';
import { askDetails, editAsk, inFeed, postAsk } from './support/asks';
import { personWithProfile, signedOutPerson, type Person } from './support/people';
import { personWithPicture, removePicture } from './support/pictures';
import { setClock } from './support/stand-ins';

// Askers need a picture, and the first one the server makes is slow.
vi.setConfig({ testTimeout: 60_000 });

/** What someone is told about one of their own Asks under My Asks. */
async function underMyAsks(asker: Person, askId: string) {
  const { data } = await asker.rpc('get_my_asks').throwOnError();
  return data.find((ask) => ask.ask_id === askId);
}

const notAvailable = 'This Ask isn’t available.';

test('a closed Ask leaves the Feed at once, and is shown as closed', async () => {
  const ayesha = await personWithPicture();
  const bilal = await personWithProfile();
  const askId = await postAsk(ayesha);
  expect(await inFeed(bilal, askId)).toBeDefined();
  expect(await underMyAsks(ayesha, askId)).toMatchObject({ status: 'Active' });

  await ayesha.rpc('close_ask', { ask_id: askId }).throwOnError();

  expect(await inFeed(bilal, askId)).toBeUndefined();
  expect(await underMyAsks(ayesha, askId)).toMatchObject({ status: 'Closed' });
  expect((await bilal.rpc('get_ask', { ask_id: askId }).single()).data).toMatchObject({
    status: 'Closed',
  });
});

test('nobody but its Asker can close an Ask', async () => {
  const ayesha = await personWithPicture();
  const bilal = await personWithPicture();
  const askId = await postAsk(ayesha);

  const refused = await bilal.rpc('close_ask', { ask_id: askId });
  expect(refused.error?.message).toBe(notAvailable);
  const signedOut = await signedOutPerson().rpc('close_ask', { ask_id: askId });
  expect(signedOut.error?.message).toMatch(/permission denied/);

  expect(await inFeed(bilal, askId)).toBeDefined();
});

test('an edited Ask changes for everyone, including its meeting point', async () => {
  await setClock('2027-03-01T12:00:00Z');
  const ayesha = await personWithPicture();
  const bilal = await personWithProfile();
  const askId = await postAsk(ayesha, {
    details: 'Bring a racket.',
    meeting_point: 'Outside gate 4',
    who_pays: 'Split',
    youngest_age: 20,
  });
  const edited = {
    title: 'Dune tonight',
    category: 'Events & Screenings',
    kind: 'One-off',
    online: false,
    neighbourhood: 'Gulberg',
    buddies_needed: 3,
    details: 'I have the tickets.',
    who_pays: 'Free',
    youngest_age: 18,
    oldest_age: 40,
    same_gender: true,
  } as const;

  await editAsk(ayesha, askId, {
    ...edited,
    title: ' Dune tonight ',
    starts_at: '2027-03-01T15:00:00Z',
    meeting_point: ' By the lifts ',
  });

  const changed = { ...edited, starts_at: '2027-03-01T15:00:00+00:00' };
  expect((await bilal.rpc('get_ask', { ask_id: askId }).single()).data).toMatchObject(changed);
  expect(await inFeed(bilal, askId)).toMatchObject({ title: 'Dune tonight', group_heading: 'Tonight' });
  expect((await ayesha.rpc('get_meeting_point', { ask_id: askId })).data).toBe('By the lifts');

  // Whatever the Asker leaves blank is cleared.
  await editAsk(ayesha, askId);
  expect((await bilal.rpc('get_ask', { ask_id: askId }).single()).data).toMatchObject({
    ...askDetails(),
    starts_at: null,
    details: '',
    who_pays: null,
    youngest_age: null,
    oldest_age: null,
    same_gender: false,
  });
  expect((await ayesha.rpc('get_meeting_point', { ask_id: askId })).data).toBeNull();
});

test('people outside an Ask’s edited limits stop receiving it', async () => {
  const ayesha = await personWithPicture({ gender: 'Woman' });
  const bilal = await personWithProfile({ gender: 'Man' });
  const askId = await postAsk(ayesha);

  await editAsk(ayesha, askId, { same_gender: true });

  expect(await inFeed(bilal, askId)).toBeUndefined();
  expect((await bilal.rpc('get_ask', { ask_id: askId })).data).toEqual([]);
});

test('nobody but its Asker can edit an Ask, or learn from trying whether there is one', async () => {
  const ayesha = await personWithPicture();
  const bilal = await personWithPicture();
  const askId = await postAsk(ayesha, { title: 'Beginner tennis' });
  const edit = (ask_id: string) => ({ ask_id, ...askDetails({ title: 'Mine now' }) });

  for (const id of [askId, crypto.randomUUID()]) {
    expect((await bilal.rpc('edit_ask', edit(id))).error?.message).toBe(notAvailable);
  }
  const signedOut = await signedOutPerson().rpc('edit_ask', edit(askId));
  expect(signedOut.error?.message).toMatch(/permission denied/);

  expect(await inFeed(bilal, askId)).toMatchObject({ title: 'Beginner tennis' });
});

test('an Ask that is closed or has started can’t be edited or closed', async () => {
  await setClock('2027-03-01T12:00:00Z');
  const ayesha = await personWithPicture();
  const film = { kind: 'One-off', starts_at: '2027-03-01T15:00:00Z' } as const;
  const closed = await postAsk(ayesha);
  const started = await postAsk(ayesha, film);
  await ayesha.rpc('close_ask', { ask_id: closed }).throwOnError();
  await setClock('2027-03-01T15:00:00Z');
  expect(await underMyAsks(ayesha, started)).toMatchObject({ status: 'Past' });

  for (const [ask_id, message] of [
    [closed, 'This Ask is closed.'],
    [started, 'This Ask has already started.'],
  ] as const) {
    const later = askDetails({ ...film, starts_at: '2027-03-09T15:00:00Z' });
    const edited = await ayesha.rpc('edit_ask', { ask_id, ...later });
    expect(edited.error?.message).toBe(message);
    expect((await ayesha.rpc('close_ask', { ask_id })).error?.message).toBe(message);
  }
});

test('someone who has removed their picture can close an Ask but not edit it', async () => {
  const ayesha = await personWithPicture();
  const askId = await postAsk(ayesha);
  await removePicture(ayesha);

  const edited = await ayesha.rpc('edit_ask', { ask_id: askId, ...askDetails() });
  expect(edited.error?.message).toBe('Add a picture before you edit an Ask.');
  await ayesha.rpc('close_ask', { ask_id: askId }).throwOnError();
});

const renew = (person: Person, ask_id: string) => person.rpc('renew_ask', { ask_id });

test('an Ongoing Ask leaves the Feed 14 days after posting, until its Asker renews it', async () => {
  await setClock('2027-03-01T12:00:00Z');
  const ayesha = await personWithPicture();
  const bilal = await personWithProfile();
  const askId = await postAsk(ayesha);

  await setClock('2027-03-15T11:59:59Z');
  expect(await inFeed(bilal, askId)).toBeDefined();
  expect(await underMyAsks(ayesha, askId)).toMatchObject({
    status: 'Active',
    expires_at: '2027-03-15T12:00:00+00:00',
  });
  await setClock('2027-03-15T12:00:00Z');
  expect(await inFeed(bilal, askId)).toBeUndefined();
  expect(await underMyAsks(ayesha, askId)).toMatchObject({ status: 'Expired' });

  await setClock('2027-04-01T12:00:00Z');
  await renew(ayesha, askId).throwOnError();

  expect(await inFeed(bilal, askId)).toBeDefined();
  expect(await underMyAsks(ayesha, askId)).toMatchObject({
    status: 'Active',
    expires_at: '2027-04-15T12:00:00+00:00',
  });
  await setClock('2027-04-15T12:00:00Z');
  expect(await inFeed(bilal, askId)).toBeUndefined();
});

test('renewing an Ongoing Ask early gives it 14 days from then', async () => {
  await setClock('2027-03-01T12:00:00Z');
  const ayesha = await personWithPicture();
  const askId = await postAsk(ayesha);

  await setClock('2027-03-10T12:00:00Z');
  await renew(ayesha, askId).throwOnError();

  expect(await underMyAsks(ayesha, askId)).toMatchObject({
    expires_at: '2027-03-24T12:00:00+00:00',
  });
});

test('editing an Ongoing Ask doesn’t renew it, but making a One-off Ask Ongoing gives it 14 days', async () => {
  await setClock('2027-03-01T12:00:00Z');
  const ayesha = await personWithPicture();
  const ongoing = await postAsk(ayesha);
  const oneOff = await postAsk(ayesha, { kind: 'One-off', starts_at: '2027-03-30T12:00:00Z' });
  expect(await underMyAsks(ayesha, oneOff)).toMatchObject({ expires_at: null });

  await setClock('2027-03-20T12:00:00Z');
  await editAsk(ayesha, ongoing, { title: 'Evening tennis' });
  await editAsk(ayesha, oneOff, { kind: 'Ongoing' });

  expect(await underMyAsks(ayesha, ongoing)).toMatchObject({
    title: 'Evening tennis',
    status: 'Expired',
  });
  expect(await underMyAsks(ayesha, oneOff)).toMatchObject({
    status: 'Active',
    expires_at: '2027-04-03T12:00:00+00:00',
  });
});

test('only the Asker, with a picture, can renew an Ask, and only an Ongoing one that isn’t closed', async () => {
  await setClock('2027-03-01T12:00:00Z');
  const ayesha = await personWithPicture();
  const bilal = await personWithPicture();
  const ongoing = await postAsk(ayesha);
  const oneOff = await postAsk(ayesha, { kind: 'One-off', starts_at: '2027-03-30T12:00:00Z' });
  const closed = await postAsk(ayesha);
  await ayesha.rpc('close_ask', { ask_id: closed }).throwOnError();

  expect((await renew(bilal, ongoing)).error?.message).toBe(notAvailable);
  const signedOut = await signedOutPerson().rpc('renew_ask', { ask_id: ongoing });
  expect(signedOut.error?.message).toMatch(/permission denied/);
  expect((await renew(ayesha, oneOff)).error?.message).toBe('Only an Ongoing Ask can be renewed.');
  expect((await renew(ayesha, closed)).error?.message).toBe('This Ask is closed.');

  await removePicture(ayesha);
  expect((await renew(ayesha, ongoing)).error?.message).toBe(
    'Add a picture before you renew an Ask.',
  );
});

const tooMany = 'You can have up to 3 active Asks. Close one first.';

test('a person can have 3 active Asks, and not one more even when posting at the same moment', async () => {
  const ayesha = await personWithPicture();

  const posts = await Promise.all(
    Array.from({ length: 6 }, () => ayesha.rpc('post_ask', askDetails())),
  );

  expect(posts.filter(({ error }) => !error)).toHaveLength(3);
  expect(posts.flatMap(({ error }) => error?.message ?? [])).toEqual([tooMany, tooMany, tooMany]);
  expect((await ayesha.rpc('get_my_asks')).data).toHaveLength(3);
});

test('an Ask that is closed, has started or needs renewing doesn’t count towards the 3', async () => {
  await setClock('2027-03-01T12:00:00Z');
  const ayesha = await personWithPicture();
  const closed = await postAsk(ayesha);
  const ongoing = await postAsk(ayesha);
  await postAsk(ayesha, { kind: 'One-off', starts_at: '2027-03-02T12:00:00Z' });
  const posting = async () => (await ayesha.rpc('post_ask', askDetails())).error?.message;

  expect(await posting()).toBe(tooMany);
  await ayesha.rpc('close_ask', { ask_id: closed }).throwOnError();
  expect(await posting()).toBeUndefined();

  expect(await posting()).toBe(tooMany);
  await setClock('2027-03-02T12:00:00Z');
  expect(await posting()).toBeUndefined();

  expect(await posting()).toBe(tooMany);
  // Still active, so neither of these adds one.
  await editAsk(ayesha, ongoing);
  await renew(ayesha, ongoing).throwOnError();

  await setClock('2027-03-20T12:00:00Z');
  for (let i = 0; i < 3; i++) expect(await posting()).toBeUndefined();
  expect(await posting()).toBe(tooMany);
});

test('an Ask can’t become active again by renewing or editing it when 3 others are', async () => {
  await setClock('2027-03-01T12:00:00Z');
  const ayesha = await personWithPicture();
  const expired = await postAsk(ayesha);
  await setClock('2027-03-15T12:00:00Z');
  const another = await postAsk(ayesha);
  for (let i = 0; i < 2; i++) await postAsk(ayesha);

  const asOneOff = askDetails({ kind: 'One-off', starts_at: '2027-03-30T12:00:00Z' });
  const edited = await ayesha.rpc('edit_ask', { ask_id: expired, ...asOneOff });
  expect(edited.error?.message).toBe(tooMany);
  expect((await renew(ayesha, expired)).error?.message).toBe(tooMany);

  await ayesha.rpc('close_ask', { ask_id: another }).throwOnError();
  await renew(ayesha, expired).throwOnError();
});
