import { expect, test, vi } from 'vitest';
import {
  askDetails,
  cancelAsk,
  editAsk,
  inFeed,
  meetingPointFor,
  postAsk,
  underMyAsks,
} from './support/asks';
import {
  accept,
  askToJoin,
  becomeBuddy,
  decline,
  leave,
  remove,
  sentBy,
  tryToJoin,
  withdraw,
} from './support/join-requests';
import { personWithProfile, signedOutPerson } from './support/people';
import { cannotOpen, getsFullPicture, personWithPicture, takePictureFrom } from './support/pictures';
import { setClock } from './support/stand-ins';

// Everyone here needs a picture, and the first one the server makes is slow.
vi.setConfig({ testTimeout: 60_000 });

const isCancelled = 'This Ask is cancelled.';

test('a cancelled Ask leaves the Feed and is shown as cancelled to its Asker and Buddies', async () => {
  const ayesha = await personWithPicture({ gender: 'Woman' });
  const bilal = await personWithPicture({ gender: 'Man' });
  const askId = await postAsk(ayesha, { buddies_needed: 2 });
  await becomeBuddy(bilal, askId, ayesha);
  const stranger = await personWithProfile();
  expect(await inFeed(stranger, askId)).toBeDefined();
  // Limits that leave a Buddy out don't stop him learning that it's off.
  await editAsk(ayesha, askId, { buddies_needed: 2, same_gender: true });

  await cancelAsk(ayesha, askId).throwOnError();

  expect(await inFeed(stranger, askId)).toBeUndefined();
  expect(await underMyAsks(ayesha, askId)).toMatchObject({ status: 'Cancelled' });
  expect(await sentBy(bilal)).toMatchObject([
    { status: 'Accepted', ask_status: 'Cancelled', title: 'Beginner tennis' },
  ]);
  const page = await bilal.rpc('get_ask', { ask_id: askId }).single().throwOnError();
  expect(page.data).toMatchObject({ status: 'Cancelled' });
});

test('cancelling an Ask ends its Buddies’ access to the meeting point and full-size pictures', async () => {
  const ayesha = await personWithPicture();
  const bilal = await personWithPicture();
  const hina = await personWithPicture();
  const askId = await postAsk(ayesha, { buddies_needed: 2, meeting_point: 'Outside gate 4' });
  await becomeBuddy(bilal, askId, ayesha);
  await becomeBuddy(hina, askId, ayesha);

  await cancelAsk(ayesha, askId).throwOnError();

  expect(await meetingPointFor(bilal, askId)).toBeNull();
  for (const [a, b] of [
    [ayesha, bilal],
    [bilal, ayesha],
    [bilal, hina],
  ]) {
    expect(await getsFullPicture(a, b)).toEqual(cannotOpen);
  }
});

test('nothing more can be done with a cancelled Ask, except withdrawing a waiting Join Request', async () => {
  const ayesha = await personWithPicture();
  const bilal = await personWithPicture();
  const hina = await personWithPicture();
  const askId = await postAsk(ayesha, { buddies_needed: 2 });
  const bilals = await becomeBuddy(bilal, askId, ayesha);
  const hinas = await askToJoin(hina, askId);
  await cancelAsk(ayesha, askId).throwOnError();

  for (const refused of [
    await cancelAsk(ayesha, askId),
    await ayesha.rpc('close_ask', { ask_id: askId }),
    await ayesha.rpc('renew_ask', { ask_id: askId }),
    await ayesha.rpc('edit_ask', { ask_id: askId, ...askDetails() }),
    await accept(ayesha, hinas),
    await decline(ayesha, hinas),
  ]) {
    expect(refused.error?.message).toBe(isCancelled);
  }
  expect((await tryToJoin(await personWithPicture(), askId)).error?.message).toBe(
    'This Ask isn’t taking Join Requests any more.',
  );
  // Nobody is a Buddy in it any more.
  expect((await leave(bilal, askId)).error?.message).toBe('You’re not a Buddy in this Ask.');
  expect((await remove(ayesha, bilals)).error?.message).toBe('They’re not a Buddy in this Ask.');

  await withdraw(hina, hinas).throwOnError();
});

test('nobody but its Asker can cancel an Ask, not even a Buddy', async () => {
  const ayesha = await personWithPicture();
  const bilal = await personWithPicture();
  const askId = await postAsk(ayesha);
  await becomeBuddy(bilal, askId, ayesha);

  for (const id of [askId, crypto.randomUUID()]) {
    expect((await cancelAsk(bilal, id)).error?.message).toBe('This Ask isn’t available.');
  }
  expect((await cancelAsk(signedOutPerson(), askId)).error?.message).toMatch(/permission denied/);
  expect(await underMyAsks(ayesha, askId)).toMatchObject({ status: 'Active' });
});

test('an Ask can be cancelled after it’s closed or expires, but not once it has started', async () => {
  await setClock('2027-03-01T12:00:00Z');
  const ayesha = await personWithPicture();
  const film = { kind: 'One-off', starts_at: '2027-03-20T15:00:00Z' } as const;
  const expired = await postAsk(ayesha);
  const closed = await postAsk(ayesha, film);
  await ayesha.rpc('close_ask', { ask_id: closed }).throwOnError();
  const closedThenStarted = await postAsk(ayesha, film);
  await ayesha.rpc('close_ask', { ask_id: closedThenStarted }).throwOnError();
  const started = await postAsk(ayesha, film);

  await setClock('2027-03-20T14:59:59Z');
  for (const askId of [expired, closed]) {
    await cancelAsk(ayesha, askId).throwOnError();
    expect(await underMyAsks(ayesha, askId)).toMatchObject({ status: 'Cancelled' });
  }

  await setClock('2027-03-20T15:00:00Z');
  for (const askId of [started, closedThenStarted]) {
    expect((await cancelAsk(ayesha, askId)).error?.message).toBe('This Ask has already started.');
  }
  // It doesn't go back to having started.
  expect(await underMyAsks(ayesha, closed)).toMatchObject({ status: 'Cancelled' });
});

test('cancelling an Ask makes room for another active one', async () => {
  const ayesha = await personWithPicture();
  const askId = await postAsk(ayesha);
  for (let i = 0; i < 2; i++) await postAsk(ayesha);
  const fourth = await ayesha.rpc('post_ask', askDetails());
  expect(fourth.error?.message).toMatch('You can have up to 3 active Asks.');

  await cancelAsk(ayesha, askId).throwOnError();

  await postAsk(ayesha);
});

test('someone who has removed their picture can still cancel an Ask', async () => {
  const ayesha = await personWithPicture();
  const askId = await postAsk(ayesha);
  await takePictureFrom(ayesha);

  await cancelAsk(ayesha, askId).throwOnError();

  expect(await underMyAsks(ayesha, askId)).toMatchObject({ status: 'Cancelled' });
});
