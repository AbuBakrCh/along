import { expect, test, vi } from 'vitest';
import { editAsk, inFeed, meetingPointFor, postAsk } from './support/asks';
import {
  accept,
  askToJoin,
  becomeBuddy,
  decline,
  leave,
  receivedBy,
  remove,
  sentBy,
  tryToJoin,
  withdraw,
} from './support/join-requests';
import { signedOutPerson } from './support/people';
import {
  cannotOpen,
  getsFullPicture,
  opens,
  personWithPicture,
  takePictureFrom,
} from './support/pictures';
import { setClock } from './support/stand-ins';

// Everyone here needs a picture, and the first one the server makes is slow.
vi.setConfig({ testTimeout: 60_000 });

const notABuddy = 'You’re not a Buddy in this Ask.';

test('a Buddy who leaves loses the meeting point and full-size pictures at once', async () => {
  const ayesha = await personWithPicture();
  const bilal = await personWithPicture();
  const hina = await personWithPicture();
  const askId = await postAsk(ayesha, { buddies_needed: 2, meeting_point: 'Outside gate 4' });
  await becomeBuddy(bilal, askId, ayesha);
  await becomeBuddy(hina, askId, ayesha);
  expect(await meetingPointFor(bilal, askId)).toBe('Outside gate 4');

  await leave(bilal, askId).throwOnError();

  expect(await meetingPointFor(bilal, askId)).toBeNull();
  for (const person of [ayesha, hina]) {
    expect(await getsFullPicture(bilal, person)).toEqual(cannotOpen);
    expect(await getsFullPicture(person, bilal)).toEqual(cannotOpen);
  }
  // Nothing changes for whoever stays.
  expect(await meetingPointFor(hina, askId)).toBe('Outside gate 4');
  expect(await getsFullPicture(hina, ayesha)).toEqual(opens);
});

test('someone who left is shown as having left, and can join again', async () => {
  const ayesha = await personWithPicture();
  const bilal = await personWithPicture();
  const askId = await postAsk(ayesha, { meeting_point: 'Outside gate 4' });
  await becomeBuddy(bilal, askId, ayesha);

  await leave(bilal, askId).throwOnError();

  expect(await sentBy(bilal)).toMatchObject([{ status: 'Left' }]);
  expect(await receivedBy(ayesha)).toMatchObject([{ status: 'Left' }]);
  expect(await inFeed(bilal, askId)).toMatchObject({ join_request_status: 'Left' });

  await becomeBuddy(bilal, askId, ayesha);
  expect(await meetingPointFor(bilal, askId)).toBe('Outside gate 4');
});

test('a full Ask returns to the Feed when a Buddy leaves, and someone else can take the place', async () => {
  const ayesha = await personWithPicture();
  const bilal = await personWithPicture();
  const hina = await personWithPicture();
  const askId = await postAsk(ayesha);
  await becomeBuddy(bilal, askId, ayesha);
  expect(await inFeed(hina, askId)).toBeUndefined();

  await leave(bilal, askId).throwOnError();

  expect(await inFeed(hina, askId)).toMatchObject({ spots_left: 1 });
  await becomeBuddy(hina, askId, ayesha);
});

test('only a current Buddy can leave an Ask', async () => {
  const ayesha = await personWithPicture();
  const buddy = await personWithPicture();
  const waiting = await personWithPicture();
  const askId = await postAsk(ayesha, { buddies_needed: 2 });
  await becomeBuddy(buddy, askId, ayesha);
  await askToJoin(waiting, askId);

  for (const person of [ayesha, waiting]) {
    expect((await leave(person, askId)).error?.message).toBe(notABuddy);
  }
  expect((await leave(buddy, crypto.randomUUID())).error?.message).toBe(notABuddy);
  expect((await leave(signedOutPerson(), askId)).error?.message).toMatch(/permission denied/);
  expect(await sentBy(waiting)).toMatchObject([{ status: 'Waiting' }]);

  await leave(buddy, askId).throwOnError();
  expect((await leave(buddy, askId)).error?.message).toBe(notABuddy);
});

test('a Buddy can leave an Ask that is closed or has started, which doesn’t put it back in the Feed', async () => {
  await setClock('2027-03-01T12:00:00Z');
  const ayesha = await personWithPicture();
  const bilal = await personWithPicture();
  const closed = await postAsk(ayesha);
  const started = await postAsk(ayesha, { kind: 'One-off', starts_at: '2027-03-01T15:00:00Z' });
  for (const askId of [closed, started]) await becomeBuddy(bilal, askId, ayesha);
  await ayesha.rpc('close_ask', { ask_id: closed }).throwOnError();
  await setClock('2027-03-01T15:00:00Z');

  for (const askId of [closed, started]) {
    await leave(bilal, askId).throwOnError();
    expect(await inFeed(bilal, askId)).toBeUndefined();
    expect((await tryToJoin(bilal, askId)).error?.message).toBe(
      'This Ask isn’t taking Join Requests any more.',
    );
  }
  expect(await getsFullPicture(ayesha, bilal)).toEqual(cannotOpen);
});

test('someone who leaves an Ask whose edited limits leave them out stops receiving it', async () => {
  const ayesha = await personWithPicture({ gender: 'Woman' });
  const bilal = await personWithPicture({ gender: 'Man' });
  const askId = await postAsk(ayesha);
  await becomeBuddy(bilal, askId, ayesha);
  await editAsk(ayesha, askId, { same_gender: true });

  await leave(bilal, askId).throwOnError();

  expect((await bilal.rpc('get_ask', { ask_id: askId }).throwOnError()).data).toEqual([]);
  expect(await sentBy(bilal)).toMatchObject([{ status: 'Left', ask_id: null, title: null }]);
});

test('a Buddy who is removed loses the meeting point and full-size pictures at once', async () => {
  const ayesha = await personWithPicture();
  const bilal = await personWithPicture();
  const hina = await personWithPicture();
  const askId = await postAsk(ayesha, { buddies_needed: 2, meeting_point: 'Outside gate 4' });
  const bilals = await becomeBuddy(bilal, askId, ayesha);
  await becomeBuddy(hina, askId, ayesha);
  expect(await inFeed(hina, askId)).toBeUndefined();

  await remove(ayesha, bilals).throwOnError();

  expect(await meetingPointFor(bilal, askId)).toBeNull();
  for (const person of [ayesha, hina]) {
    expect(await getsFullPicture(bilal, person)).toEqual(cannotOpen);
    expect(await getsFullPicture(person, bilal)).toEqual(cannotOpen);
  }
  expect(await meetingPointFor(hina, askId)).toBe('Outside gate 4');
  // Their place reopens, and both sides are told what happened.
  expect(await inFeed(hina, askId)).toMatchObject({ spots_left: 1 });
  expect(await sentBy(bilal)).toMatchObject([{ status: 'Removed' }]);
  expect(await receivedBy(ayesha)).toMatchObject([{ status: 'Removed' }, { status: 'Accepted' }]);
});

test('someone removed can’t send that Ask another Join Request, even if they once left it', async () => {
  const ayesha = await personWithPicture();
  const bilal = await personWithPicture();
  const askId = await postAsk(ayesha);
  const another = await postAsk(ayesha);
  await becomeBuddy(bilal, askId, ayesha);
  await leave(bilal, askId).throwOnError();
  await remove(ayesha, await becomeBuddy(bilal, askId, ayesha)).throwOnError();

  expect((await tryToJoin(bilal, askId)).error?.message).toBe(
    'You were removed from this Ask, so you can’t send it another Join Request.',
  );

  await askToJoin(bilal, another);
});

test('only the Asker can remove a Buddy', async () => {
  const ayesha = await personWithPicture();
  const bilal = await personWithPicture();
  const hina = await personWithPicture();
  const askId = await postAsk(ayesha, { buddies_needed: 2 });
  // Also an Asker, which lets her remove nobody else's.
  await postAsk(hina);
  const bilals = await becomeBuddy(bilal, askId, ayesha);
  await becomeBuddy(hina, askId, ayesha);

  for (const person of [bilal, hina]) {
    for (const id of [bilals, crypto.randomUUID()]) {
      expect((await remove(person, id)).error?.message).toBe('This Join Request isn’t available.');
    }
  }
  expect((await remove(signedOutPerson(), bilals)).error?.message).toMatch(/permission denied/);
  expect(await sentBy(bilal)).toMatchObject([{ status: 'Accepted' }]);
});

test('removing someone can be repeated, but only a Buddy can be removed', async () => {
  const ayesha = await personWithPicture();
  const askId = await postAsk(ayesha, { buddies_needed: 5 });
  const removed = await becomeBuddy(await personWithPicture(), askId, ayesha);
  const leaver = await personWithPicture();
  const left = await becomeBuddy(leaver, askId, ayesha);
  await leave(leaver, askId).throwOnError();
  const waiting = await askToJoin(await personWithPicture(), askId);
  const declined = await askToJoin(await personWithPicture(), askId);
  await decline(ayesha, declined).throwOnError();
  const bilal = await personWithPicture();
  const withdrawn = await askToJoin(bilal, askId);
  await withdraw(bilal, withdrawn).throwOnError();

  await remove(ayesha, removed).throwOnError();
  await remove(ayesha, removed).throwOnError();
  expect((await remove(ayesha, left)).error?.message).toBe('They’ve already left this Ask.');
  for (const id of [waiting, declined, withdrawn]) {
    expect((await remove(ayesha, id)).error?.message).toBe('They’re not a Buddy in this Ask.');
  }
  expect((await receivedBy(ayesha)).map(({ status }) => status)).toEqual([
    'Removed',
    'Left',
    'Waiting',
    'Declined',
  ]);
});

test('someone who left or was removed can’t be accepted or declined again', async () => {
  const ayesha = await personWithPicture();
  const askId = await postAsk(ayesha, { buddies_needed: 2 });
  const removed = await becomeBuddy(await personWithPicture(), askId, ayesha);
  await remove(ayesha, removed).throwOnError();
  const leaver = await personWithPicture();
  const left = await becomeBuddy(leaver, askId, ayesha);
  await leave(leaver, askId).throwOnError();

  for (const answer of [accept, decline]) {
    expect((await answer(ayesha, left)).error?.message).toBe('They’ve already left this Ask.');
    expect((await answer(ayesha, removed)).error?.message).toBe(
      'You’ve already removed them from this Ask.',
    );
  }
  expect((await receivedBy(ayesha)).map(({ status }) => status)).toEqual(['Removed', 'Left']);
});

test('an Asker can remove a Buddy once an Ask is closed or has started, and without a picture', async () => {
  await setClock('2027-03-01T12:00:00Z');
  const ayesha = await personWithPicture();
  const bilal = await personWithPicture();
  const details = { meeting_point: 'Outside gate 4' };
  const closed = await postAsk(ayesha, details);
  const started = await postAsk(ayesha, {
    ...details,
    kind: 'One-off',
    starts_at: '2027-03-01T15:00:00Z',
  });
  const toClosed = await becomeBuddy(bilal, closed, ayesha);
  const toStarted = await becomeBuddy(bilal, started, ayesha);
  await ayesha.rpc('close_ask', { ask_id: closed }).throwOnError();
  await takePictureFrom(ayesha);
  await setClock('2027-03-01T15:00:00Z');

  await remove(ayesha, toClosed).throwOnError();
  await remove(ayesha, toStarted).throwOnError();

  expect(await meetingPointFor(bilal, closed)).toBeNull();
  expect(await meetingPointFor(bilal, started)).toBeNull();
});

test('a Buddy who leaves as they’re removed ends up as only one of them', async () => {
  const ayesha = await personWithPicture();
  const bilal = await personWithPicture();
  const askId = await postAsk(ayesha);
  const joinRequestId = await becomeBuddy(bilal, askId, ayesha);

  const [left, removed] = await Promise.all([leave(bilal, askId), remove(ayesha, joinRequestId)]);

  expect([left.error, removed.error].filter((error) => error === null)).toHaveLength(1);
  expect(await sentBy(bilal)).toMatchObject([{ status: left.error ? 'Removed' : 'Left' }]);
});
