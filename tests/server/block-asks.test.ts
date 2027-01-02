import { expect, test, vi } from 'vitest';
import { cancelAsk, editAsk, inFeed, meetingPointFor, postAsk, underMyAsks } from './support/asks';
import { block, blockBetween, eitherWay, unblock } from './support/blocks';
import { chatFor, chatsOf, peopleIn, say, textsFor, trySend } from './support/chats';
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
import { copyOf, myPictureId, personWithPicture } from './support/pictures';
import { stopSharingWithAsker } from './support/social-links';
import { setClock } from './support/stand-ins';
import type { Person } from './support/people';

// Everyone here needs a picture, and the first one the server makes is slow.
vi.setConfig({ testTimeout: 60_000 });

const askPage = async (person: Person, askId: string) =>
  (await person.rpc('get_ask', { ask_id: askId }).maybeSingle().throwOnError()).data;

/** What someone is told when they try everything they could do to an Ask that isn't theirs. */
async function triesOn(person: Person, askId: string) {
  const answers = [
    await person.rpc('get_ask', { ask_id: askId }),
    await person.rpc('get_meeting_point', { ask_id: askId }),
    await person.rpc('get_chat', { ask_id: askId }),
    await person.rpc('get_chat_people', { ask_id: askId }),
    await person.rpc('get_chat_messages', { ask_id: askId }),
    await person.rpc('mark_chat_read', { ask_id: askId, up_to: 1 }),
    await tryToJoin(person, askId),
    await trySend(person, askId),
    await leave(person, askId),
  ];
  return answers.map(({ data, error }) => ({ data, refusal: error?.message }));
}

/** What someone is told when they try everything they could do to a Join Request. */
async function triesOnRequest(person: Person, joinRequestId: string) {
  const answers = [];
  for (const act of [accept, decline, remove, withdraw, stopSharingWithAsker]) {
    answers.push((await act(person, joinRequestId)).error?.message);
  }
  return answers;
}

eitherWay('if %s blocks, neither gets the other’s Asks by any route', async (blocker) => {
  const ayesha = await personWithPicture();
  const bilal = await personWithPicture();
  const hina = await personWithPicture();
  const ayeshas = await postAsk(ayesha, { meeting_point: 'Outside gate 4' });
  const bilals = await postAsk(bilal, { meeting_point: 'Outside gate 5' });
  expect(await inFeed(bilal, ayeshas)).toBeDefined();

  const undo = await blockBetween(blocker, ayesha, bilal);

  for (const [person, askId] of [
    [ayesha, bilals],
    [bilal, ayeshas],
  ] as const) {
    expect(await inFeed(person, askId)).toBeUndefined();
    expect(await triesOn(person, askId)).toEqual(await triesOn(person, crypto.randomUUID()));
    expect(await inFeed(hina, askId)).toBeDefined();
  }
  expect(await askPage(ayesha, ayeshas)).not.toBeNull();

  await undo();

  expect(await inFeed(bilal, ayeshas)).toBeDefined();
  expect(await askPage(ayesha, bilals)).not.toBeNull();
});

eitherWay(
  'if %s blocks, Join Requests between them disappear for both, whatever became of them',
  async (blocker) => {
    const ayesha = await personWithPicture();
    const bilal = await personWithPicture();
    const answers = {
      waiting: async () => {},
      declined: (id: string) => decline(ayesha, id).throwOnError(),
      withdrawn: (id: string) => withdraw(bilal, id).throwOnError(),
      removed: async (id: string) => {
        await accept(ayesha, id).throwOnError();
        await remove(ayesha, id).throwOnError();
      },
      accepted: (id: string) => accept(ayesha, id).throwOnError(),
    };
    const requests: string[] = [];
    for (const answer of Object.values(answers)) {
      const askId = await postAsk(ayesha);
      const id = await askToJoin(bilal, askId);
      await answer(id);
      requests.push(id);
      // So that she can post another.
      await ayesha.rpc('close_ask', { ask_id: askId }).throwOnError();
    }
    expect(await sentBy(bilal)).toHaveLength(5);
    expect(await receivedBy(ayesha)).toHaveLength(4);

    await blockBetween(blocker, ayesha, bilal);

    expect(await sentBy(bilal)).toEqual([]);
    expect(await receivedBy(ayesha)).toEqual([]);
    for (const person of [ayesha, bilal]) {
      const none = await triesOnRequest(person, crypto.randomUUID());
      for (const id of requests) expect(await triesOnRequest(person, id)).toEqual(none);
    }
  },
);

test('Join Requests to and from other people stay', async () => {
  const ayesha = await personWithPicture();
  const bilal = await personWithPicture();
  const hina = await personWithPicture();
  const ayeshas = await postAsk(ayesha);
  const hinas = await postAsk(hina);
  await askToJoin(hina, ayeshas);
  await askToJoin(bilal, hinas);

  await block(ayesha, bilal).throwOnError();

  expect(await receivedBy(ayesha)).toMatchObject([{ requester_id: hina.id }]);
  expect(await sentBy(bilal)).toMatchObject([{ ask_id: hinas, status: 'Waiting' }]);
});

eitherWay('if %s blocks a Buddy or their Asker, the place ends at once', async (blocker) => {
  const ayesha = await personWithPicture();
  const bilal = await personWithPicture();
  const hina = await personWithPicture();
  const details = { buddies_needed: 2, meeting_point: 'Outside gate 4' };
  const askId = await postAsk(ayesha, details);
  await becomeBuddy(bilal, askId, ayesha);
  await becomeBuddy(hina, askId, ayesha);
  await say(bilal, askId, 'Hello');
  await say(ayesha, askId, 'Hi!');
  expect(await inFeed(await personWithPicture(), askId)).toBeUndefined();

  const undo = await blockBetween(blocker, ayesha, bilal);

  expect(await triesOn(bilal, askId)).toEqual(await triesOn(bilal, crypto.randomUUID()));
  expect(await chatsOf(bilal)).toEqual([]);
  expect(await copyOf('full', await myPictureId(ayesha), bilal)).toBeNull();
  // It reopens, and nothing changes for the other Buddy.
  expect(await underMyAsks(ayesha, askId)).toMatchObject({ spots_left: 1 });
  expect(await inFeed(await personWithPicture(), askId)).toMatchObject({ spots_left: 1 });
  expect(await meetingPointFor(hina, askId)).toBe('Outside gate 4');
  expect((await peopleIn(ayesha, askId)).map((person) => person.person_id)).toEqual([
    ayesha.id,
    hina.id,
  ]);
  // His messages stay for her, but not for the Asker.
  expect(await textsFor(hina, askId)).toEqual(['Hi!', 'Hello']);
  expect(await textsFor(ayesha, askId)).toEqual(['Hi!']);

  await undo();

  expect(await meetingPointFor(bilal, askId)).toBeNull();
  expect(await chatFor(bilal, askId)).toBeNull();
  expect(await chatsOf(bilal)).toEqual([]);
  expect(await underMyAsks(ayesha, askId)).toMatchObject({ spots_left: 1 });
});

test('after unblocking, a Buddy the Asker blocked counts as removed, and one who blocked them as having left', async () => {
  const ayesha = await personWithPicture();
  const bilal = await personWithPicture();
  const hina = await personWithPicture();
  const askId = await postAsk(ayesha, { buddies_needed: 2 });
  await becomeBuddy(bilal, askId, ayesha);
  await becomeBuddy(hina, askId, ayesha);

  await block(ayesha, bilal).throwOnError();
  await unblock(ayesha, bilal).throwOnError();
  await block(hina, ayesha).throwOnError();
  await unblock(hina, ayesha).throwOnError();

  expect(await sentBy(bilal)).toMatchObject([{ status: 'Removed', ask_id: askId }]);
  expect((await tryToJoin(bilal, askId)).error?.message).toMatch(/^You were removed/);
  expect(await sentBy(hina)).toMatchObject([{ status: 'Left', ask_id: askId }]);
  await becomeBuddy(hina, askId, ayesha);
});

test('places end in every Ask between the two, in either’s, even if it’s closed or has started', async () => {
  await setClock('2027-03-01T12:00:00Z');
  const ayesha = await personWithPicture();
  const bilal = await personWithPicture();
  const closed = await postAsk(ayesha);
  const started = await postAsk(ayesha, { kind: 'One-off', starts_at: '2027-03-01T15:00:00Z' });
  const bilals = await postAsk(bilal);
  for (const askId of [closed, started]) await becomeBuddy(bilal, askId, ayesha);
  await becomeBuddy(ayesha, bilals, bilal);
  await ayesha.rpc('close_ask', { ask_id: closed }).throwOnError();
  await setClock('2027-03-01T15:00:00Z');

  await block(bilal, ayesha).throwOnError();

  expect((await chatsOf(bilal)).map((chat) => chat.ask_id)).toEqual([bilals]);
  const ids = (await chatsOf(ayesha)).map((chat) => chat.ask_id);
  expect(ids.sort()).toEqual([closed, started].sort());
  for (const askId of [closed, started]) {
    expect(await peopleIn(ayesha, askId)).toMatchObject([{ person_id: ayesha.id }]);
  }
  await unblock(bilal, ayesha).throwOnError();
  expect(await chatsOf(bilal)).toHaveLength(1);
});

eitherWay(
  'a cancelled Ask is gone while %s blocks the other, and afterwards is as it was',
  async (blocker) => {
    const ayesha = await personWithPicture();
    const bilal = await personWithPicture();
    const askId = await postAsk(ayesha);
    await becomeBuddy(bilal, askId, ayesha);
    await say(ayesha, askId, 'Hello');
    await say(bilal, askId, 'Hi!');
    await cancelAsk(ayesha, askId).throwOnError();
    const sent = await sentBy(bilal);
    const received = await receivedBy(ayesha);

    const undo = await blockBetween(blocker, ayesha, bilal);

    expect(await triesOn(bilal, askId)).toEqual(await triesOn(bilal, crypto.randomUUID()));
    expect(await chatsOf(bilal)).toEqual([]);
    expect(await peopleIn(ayesha, askId)).toMatchObject([{ person_id: ayesha.id }]);
    expect(await textsFor(ayesha, askId)).toEqual(['Hello']);

    await undo();

    // Nobody can leave or be removed from a cancelled Ask, so either would give the block away.
    expect(await sentBy(bilal)).toEqual(sent);
    expect(await receivedBy(ayesha)).toEqual(received);
    expect(await textsFor(bilal, askId)).toEqual(['Hi!', 'Hello']);
  },
);

test('a waiting Join Request is withdrawn if the person who sent it blocks the Asker', async () => {
  const ayesha = await personWithPicture();
  const bilal = await personWithPicture();
  const askId = await postAsk(ayesha);
  await askToJoin(bilal, askId);

  await block(bilal, ayesha).throwOnError();
  await unblock(bilal, ayesha).throwOnError();

  expect(await receivedBy(ayesha)).toEqual([]);
  expect(await sentBy(bilal)).toMatchObject([{ status: 'Withdrawn' }]);
});

test('a waiting Join Request is as it was if the Asker blocks and then unblocks the person', async () => {
  const ayesha = await personWithPicture();
  const bilal = await personWithPicture();
  const askId = await postAsk(ayesha);
  const joinRequestId = await askToJoin(bilal, askId);

  await block(ayesha, bilal).throwOnError();
  await unblock(ayesha, bilal).throwOnError();

  // Otherwise he'd see that something had happened to it.
  expect(await sentBy(bilal)).toMatchObject([{ status: 'Waiting' }]);
  await accept(ayesha, joinRequestId).throwOnError();
});

test('a Buddy who blocks the Asker as someone is accepted or removed never keeps a place', async () => {
  const ayesha = await personWithPicture();
  for (const act of [accept, remove]) {
    const bilal = await personWithPicture();
    const askId = await postAsk(ayesha);
    const joinRequestId =
      act === accept ? await askToJoin(bilal, askId) : await becomeBuddy(bilal, askId, ayesha);

    await Promise.all([act(ayesha, joinRequestId), block(bilal, ayesha).throwOnError()]);

    expect(await underMyAsks(ayesha, askId)).toMatchObject({ spots_left: 1 });
    await unblock(bilal, ayesha).throwOnError();
    expect(await chatsOf(bilal)).toEqual([]);
  }
});

test('editing an Ask doesn’t bring back someone who is blocked', async () => {
  const ayesha = await personWithPicture();
  const bilal = await personWithPicture();
  const askId = await postAsk(ayesha);
  await becomeBuddy(bilal, askId, ayesha);
  await block(ayesha, bilal).throwOnError();

  await editAsk(ayesha, askId, { buddies_needed: 3 });

  expect(await inFeed(bilal, askId)).toBeUndefined();
  expect(await askPage(bilal, askId)).toBeNull();
});
