import { expect, test, vi } from 'vitest';
import { cancelAsk, editAsk, meetingPointFor, postAsk } from './support/asks';
import { chatFor, messagesFor, say, trySend } from './support/chats';
import {
  accept,
  askToJoin,
  becomeBuddy,
  decline,
  leave,
  remove,
  withdraw,
} from './support/join-requests';
import { personWithProfile, signedInPerson, signedOutPerson } from './support/people';
import { personWithPicture, removePicture } from './support/pictures';
import { setClock } from './support/stand-ins';

// Everyone here needs a picture, and the first one the server makes is slow.
vi.setConfig({ testTimeout: 60_000 });

const notAvailable = 'This chat isn’t available.';

test('an Ask’s chat opens at the first acceptance, for its Asker and Buddies', async () => {
  const ayesha = await personWithPicture({ first_name: 'Ayesha' });
  const bilal = await personWithPicture({ first_name: 'Bilal' });
  const askId = await postAsk(ayesha);
  const joinRequestId = await askToJoin(bilal, askId);
  for (const person of [ayesha, bilal]) {
    expect((await trySend(person, askId)).error?.message).toBe(notAvailable);
    expect(await chatFor(person, askId)).toBeNull();
  }

  await accept(ayesha, joinRequestId).throwOnError();

  await say(ayesha, askId, '  Glad you’re coming!\n');
  await say(bilal, askId, 'Thanks!');
  for (const person of [ayesha, bilal]) {
    expect(await chatFor(person, askId)).toMatchObject({ title: 'Beginner tennis' });
    expect(await messagesFor(person, askId)).toMatchObject([
      { text: 'Thanks!', sender_id: bilal.id, sender_first_name: 'Bilal' },
      { text: 'Glad you’re coming!', sender_id: ayesha.id, sender_first_name: 'Ayesha' },
    ]);
  }
});

test('nobody outside an Ask can read or write in its chat', async () => {
  const ayesha = await personWithPicture();
  const askId = await postAsk(ayesha, { buddies_needed: 5 });
  await becomeBuddy(await personWithPicture(), askId, ayesha);
  await say(ayesha, askId);
  const waiting = await personWithPicture();
  await askToJoin(waiting, askId);
  const declined = await personWithPicture();
  await decline(ayesha, await askToJoin(declined, askId)).throwOnError();
  const withdrew = await personWithPicture();
  await withdraw(withdrew, await askToJoin(withdrew, askId)).throwOnError();
  // Being the same Asker's Buddy in another Ask doesn't count.
  const elsewhere = await personWithPicture();
  await becomeBuddy(elsewhere, await postAsk(ayesha), ayesha);

  for (const person of [waiting, declined, withdrew, elsewhere, await signedInPerson()]) {
    expect(await chatFor(person, askId)).toBeNull();
    expect(await messagesFor(person, askId)).toEqual([]);
    for (const id of [askId, crypto.randomUUID()]) {
      expect((await trySend(person, id)).error?.message).toBe(notAvailable);
    }
  }
  expect((await trySend(signedOutPerson(), askId)).error?.message).toMatch(/permission denied/);
  expect(await messagesFor(ayesha, askId)).toHaveLength(1);
});

test('nobody can go around the app to read or change messages', async () => {
  const ayesha = await personWithPicture();
  const askId = await postAsk(ayesha);
  await becomeBuddy(await personWithPicture(), askId, ayesha);
  await say(ayesha, askId);

  for (const person of [signedOutPerson(), await personWithProfile(), ayesha]) {
    const read = await person.from('chat_messages').select();
    const changed = await person.from('chat_messages').update({ text: 'Hi' }).eq('ask_id', askId);
    const removed = await person.from('chat_messages').delete().eq('ask_id', askId);

    for (const refused of [read, changed, removed]) {
      expect(refused.error?.message).toMatch(/permission denied/);
    }
  }
});

test('a Buddy who leaves or is removed loses the chat at once, and the others keep it', async () => {
  const ayesha = await personWithPicture();
  const bilal = await personWithPicture({ first_name: 'Bilal' });
  const hina = await personWithPicture();
  const askId = await postAsk(ayesha, { buddies_needed: 2 });
  await becomeBuddy(bilal, askId, ayesha);
  const hinas = await becomeBuddy(hina, askId, ayesha);
  await say(bilal, askId, 'I’ll bring rackets.');

  await leave(bilal, askId).throwOnError();
  await remove(ayesha, hinas).throwOnError();

  for (const person of [bilal, hina]) {
    expect(await chatFor(person, askId)).toBeNull();
    expect(await messagesFor(person, askId)).toEqual([]);
    expect((await trySend(person, askId)).error?.message).toBe(notAvailable);
  }
  // Nobody is left but the Asker.
  await say(ayesha, askId, 'Oh well.');
  expect(await messagesFor(ayesha, askId)).toMatchObject([
    { text: 'Oh well.' },
    { text: 'I’ll bring rackets.', sender_first_name: 'Bilal' },
  ]);

  // Joining again gives him back what was said, including while he was away.
  await becomeBuddy(bilal, askId, ayesha);
  expect(await messagesFor(bilal, askId)).toHaveLength(2);
});

const readOnly = 'This chat is read-only.';

test('a One-off Ask’s chat becomes read-only 7 days after its start, even if it’s closed', async () => {
  await setClock('2027-03-01T12:00:00Z');
  const ayesha = await personWithPicture();
  const bilal = await personWithPicture();
  const film = { kind: 'One-off', starts_at: '2027-03-10T15:00:00Z' } as const;
  const kept = await postAsk(ayesha, film);
  const closed = await postAsk(ayesha, film);
  for (const askId of [kept, closed]) await becomeBuddy(bilal, askId, ayesha);
  await ayesha.rpc('close_ask', { ask_id: closed }).throwOnError();

  await setClock('2027-03-17T14:59:59Z');
  for (const askId of [kept, closed]) {
    expect(await chatFor(bilal, askId)).toMatchObject({ is_read_only: false });
    await say(bilal, askId, 'That was fun.');
  }

  await setClock('2027-03-17T15:00:00Z');
  for (const askId of [kept, closed]) {
    for (const person of [ayesha, bilal]) {
      expect((await trySend(person, askId)).error?.message).toBe(readOnly);
      expect(await chatFor(person, askId)).toMatchObject({ is_read_only: true });
      expect(await messagesFor(person, askId)).toMatchObject([{ text: 'That was fun.' }]);
    }
  }
});

test.for([
  { since: 'posted', renewed: false, lastMoment: '2027-03-15T11:59:59Z', end: '2027-03-15T12:00:00Z' },
  { since: 'renewed', renewed: true, lastMoment: '2027-03-24T11:59:59Z', end: '2027-03-24T12:00:00Z' },
])(
  'a closed Ongoing Ask’s chat stays open until 14 days after it was $since',
  async ({ renewed, lastMoment, end }) => {
    await setClock('2027-03-01T12:00:00Z');
    const ayesha = await personWithPicture();
    const bilal = await personWithPicture();
    const askId = await postAsk(ayesha);
    await becomeBuddy(bilal, askId, ayesha);
    await setClock('2027-03-10T12:00:00Z');
    if (renewed) await ayesha.rpc('renew_ask', { ask_id: askId }).throwOnError();

    await ayesha.rpc('close_ask', { ask_id: askId }).throwOnError();

    await setClock(lastMoment);
    for (const person of [ayesha, bilal]) {
      await say(person, askId);
      expect(await chatFor(person, askId)).toMatchObject({ is_read_only: false, status: 'Closed' });
    }
    await setClock(end);
    for (const person of [ayesha, bilal]) {
      expect((await trySend(person, askId)).error?.message).toBe(readOnly);
      expect(await chatFor(person, askId)).toMatchObject({ is_read_only: true, status: 'Closed' });
      expect(await messagesFor(person, askId)).toHaveLength(2);
    }
  },
);

test('a closed Ongoing Ask’s chat becomes read-only when it’s cancelled', async () => {
  const ayesha = await personWithPicture();
  const bilal = await personWithPicture();
  const askId = await postAsk(ayesha);
  await becomeBuddy(bilal, askId, ayesha);
  await ayesha.rpc('close_ask', { ask_id: askId }).throwOnError();
  await say(bilal, askId);

  await cancelAsk(ayesha, askId).throwOnError();

  for (const person of [ayesha, bilal]) {
    expect((await trySend(person, askId)).error?.message).toBe(readOnly);
    expect(await chatFor(person, askId)).toMatchObject({ is_read_only: true });
  }
});

test('an Ongoing Ask’s chat becomes read-only when it expires, until it’s renewed', async () => {
  await setClock('2027-03-01T12:00:00Z');
  const ayesha = await personWithPicture();
  const bilal = await personWithPicture();
  const askId = await postAsk(ayesha);
  await becomeBuddy(bilal, askId, ayesha);

  await setClock('2027-03-15T11:59:59Z');
  await say(bilal, askId);
  await setClock('2027-03-15T12:00:00Z');
  expect((await trySend(bilal, askId)).error?.message).toBe(readOnly);
  expect(await chatFor(bilal, askId)).toMatchObject({ is_read_only: true, status: 'Expired' });

  await ayesha.rpc('renew_ask', { ask_id: askId }).throwOnError();
  await say(bilal, askId);
  expect(await chatFor(bilal, askId)).toMatchObject({ is_read_only: false });
});

test('a cancelled Ask’s chat can only be read, by its Asker and whoever was a Buddy then', async () => {
  await setClock('2027-03-01T12:00:00Z');
  const ayesha = await personWithPicture({ gender: 'Woman' });
  const bilal = await personWithPicture({ gender: 'Man' });
  const left = await personWithPicture();
  const details = {
    kind: 'One-off',
    starts_at: '2027-03-10T15:00:00Z',
    meeting_point: 'Outside gate 4',
    buddies_needed: 2,
  } as const;
  const askId = await postAsk(ayesha, details);
  await becomeBuddy(bilal, askId, ayesha);
  await becomeBuddy(left, askId, ayesha);
  await leave(left, askId).throwOnError();
  await say(bilal, askId);
  // Limits that leave a Buddy out make no difference.
  await editAsk(ayesha, askId, { ...details, same_gender: true });

  await cancelAsk(ayesha, askId).throwOnError();

  for (const person of [ayesha, bilal]) {
    expect((await trySend(person, askId)).error?.message).toBe(readOnly);
    expect(await chatFor(person, askId)).toMatchObject({ is_read_only: true, status: 'Cancelled' });
    expect(await messagesFor(person, askId)).toHaveLength(1);
  }
  expect(await meetingPointFor(bilal, askId)).toBeNull();
  expect(await chatFor(left, askId)).toBeNull();
  expect(await messagesFor(left, askId)).toEqual([]);
});

test('sending needs a picture, but reading doesn’t', async () => {
  const ayesha = await personWithPicture();
  const bilal = await personWithPicture();
  const askId = await postAsk(ayesha);
  await becomeBuddy(bilal, askId, ayesha);
  await say(ayesha, askId);
  await removePicture(bilal);

  expect((await trySend(bilal, askId)).error?.message).toBe('Add a picture before you send a message.');
  expect(await messagesFor(bilal, askId)).toHaveLength(1);
});

test('a message needs some words, and no more than 1,000 characters', async () => {
  const ayesha = await personWithPicture();
  const askId = await postAsk(ayesha);
  await becomeBuddy(await personWithPicture(), askId, ayesha);

  expect((await trySend(ayesha, askId, ' \n ')).error?.message).toBe('Write a message first.');
  expect((await trySend(ayesha, askId, 'a'.repeat(1001))).error?.message).toBe(
    'Use 1,000 characters or fewer for your message.',
  );
  await say(ayesha, askId, 'a'.repeat(1000));
  expect(await messagesFor(ayesha, askId)).toHaveLength(1);
});

test('sending a message again after losing the reply doesn’t repeat it', async () => {
  const ayesha = await personWithPicture();
  const bilal = await personWithPicture();
  const askId = await postAsk(ayesha);
  await becomeBuddy(bilal, askId, ayesha);
  const messageId = await say(ayesha, askId, 'Hello');

  await trySend(ayesha, askId, 'Hello', messageId).throwOnError();

  expect(await messagesFor(bilal, askId)).toMatchObject([{ message_id: messageId, text: 'Hello' }]);
  // Nobody can pass off or replace someone else's.
  expect((await trySend(bilal, askId, 'Bye', messageId)).error).not.toBeNull();
  expect(await messagesFor(bilal, askId)).toMatchObject([{ sender_id: ayesha.id, text: 'Hello' }]);
});
