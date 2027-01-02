import { expect, test, vi } from 'vitest';
import { cancelAsk, inFeed, meetingPointFor, postAsk } from './support/asks';
import { block, blockBetween, eitherWay, profileFor, unblock } from './support/blocks';
import {
  aMoment,
  chatFor,
  chatsOf,
  hearChanges,
  hears,
  peopleIn,
  readChat,
  say,
  textsFor,
} from './support/chats';
import { accept, askToJoin, becomeBuddy, leave, sentBy } from './support/join-requests';
import { copyOf, myPictureId, personWithPicture } from './support/pictures';
import { askToJoinSharingLinks, bothLinks, linksOf, personWithLinks } from './support/social-links';
import type { Person } from './support/people';

// Everyone here needs a picture, and the first one the server makes is slow.
vi.setConfig({ testTimeout: 60_000 });

const idsIn = async (person: Person, askId: string) =>
  (await peopleIn(person, askId)).map((one) => one.person_id).sort();

/** Ayesha's Ask, with Bilal and Hina as its Buddies. */
async function askWithTwoBuddies(buddies_needed = 2) {
  const ayesha = await personWithPicture({ first_name: 'Ayesha' });
  const bilal = await personWithPicture({ first_name: 'Bilal' });
  const hina = await personWithPicture({ first_name: 'Hina' });
  const askId = await postAsk(ayesha, { buddies_needed, meeting_point: 'Outside gate 4' });
  await becomeBuddy(bilal, askId, ayesha);
  await becomeBuddy(hina, askId, ayesha);
  return { ayesha, bilal, hina, askId };
}

test('two Buddies who are blocked both stay, but don’t see each other or each other’s messages', async () => {
  const { ayesha, bilal, hina, askId } = await askWithTwoBuddies();
  await say(ayesha, askId, 'Hello');
  await say(bilal, askId, 'From Bilal');
  await say(hina, askId, 'From Hina');

  await block(bilal, hina).throwOnError();
  await say(hina, askId, 'Later, from Hina');
  await say(bilal, askId, 'Later, from Bilal');

  expect(await textsFor(bilal, askId)).toEqual(['Later, from Bilal', 'From Bilal', 'Hello']);
  expect(await textsFor(hina, askId)).toEqual(['Later, from Hina', 'From Hina', 'Hello']);
  expect(await textsFor(ayesha, askId)).toHaveLength(5);
  expect(await idsIn(bilal, askId)).toEqual([ayesha.id, bilal.id].sort());
  expect(await idsIn(hina, askId)).toEqual([ayesha.id, hina.id].sort());
  expect(await idsIn(ayesha, askId)).toHaveLength(3);
  for (const person of [bilal, hina]) {
    expect(await chatFor(person, askId)).not.toBeNull();
    expect(await meetingPointFor(person, askId)).toBe('Outside gate 4');
    expect(await sentBy(person)).toMatchObject([{ status: 'Accepted' }]);
  }

  await unblock(bilal, hina).throwOnError();

  expect(await textsFor(bilal, askId)).toHaveLength(5);
  expect(await idsIn(hina, askId)).toHaveLength(3);
});

test('an earlier part of a chat leaves out a blocked Buddy’s messages too', async () => {
  const { ayesha, bilal, hina, askId } = await askWithTwoBuddies();
  await say(ayesha, askId, 'one');
  await say(hina, askId, 'two');
  await say(ayesha, askId, 'three');
  await say(ayesha, askId, 'four');
  await block(hina, bilal).throwOnError();

  const part = async (before?: number) =>
    (await bilal.rpc('get_chat_messages', { ask_id: askId, before, page_size: 2 }).throwOnError())
      .data;

  const newest = await part();
  expect(newest.map(({ text }) => text)).toEqual(['four', 'three']);
  expect((await part(newest[1].position)).map(({ text }) => text)).toEqual(['one']);
});

test('the Chats tab takes no notice of a blocked Buddy’s messages', async () => {
  const { ayesha, bilal, hina, askId } = await askWithTwoBuddies();
  await block(bilal, hina).throwOnError();
  await say(hina, askId, 'From Hina');
  expect(await chatsOf(bilal)).toMatchObject([{ latest_text: null, is_unread: false }]);

  await say(ayesha, askId, 'Hello');
  for (const person of [bilal, hina]) await readChat(person, askId);
  await say(bilal, askId, 'From Bilal');
  await say(hina, askId, 'Later, from Hina');

  expect(await chatsOf(bilal)).toMatchObject([
    { latest_text: 'From Bilal', latest_sender_id: bilal.id, is_unread: false },
  ]);
  expect(await chatsOf(hina)).toMatchObject([
    { latest_text: 'Later, from Hina', latest_sender_id: hina.id, is_unread: false },
  ]);
  expect(await chatsOf(ayesha)).toMatchObject([
    { latest_text: 'Later, from Hina', is_unread: true },
  ]);
});

test('a blocked Buddy’s messages don’t move a chat up the Chats tab', async () => {
  const { ayesha, bilal, hina, askId } = await askWithTwoBuddies();
  const another = await postAsk(ayesha);
  await becomeBuddy(bilal, another, ayesha);
  await say(ayesha, another);
  await block(hina, bilal).throwOnError();

  await say(hina, askId);

  expect((await chatsOf(bilal)).map((chat) => chat.ask_id)).toEqual([another, askId]);
});

test('a cancelled Ask’s chat keeps blocked people apart too', async () => {
  const { ayesha, bilal, hina, askId } = await askWithTwoBuddies();
  await say(hina, askId, 'From Hina');
  await cancelAsk(ayesha, askId).throwOnError();

  await block(bilal, hina).throwOnError();

  expect(await textsFor(bilal, askId)).toEqual([]);
  expect(await idsIn(hina, askId)).toEqual([ayesha.id, hina.id].sort());
});

test('the places an Ask has left don’t give away a Buddy who is blocked', async () => {
  const { bilal, hina, askId } = await askWithTwoBuddies(3);
  const spotsFor = async (person: Person) => {
    const page = await person.rpc('get_ask', { ask_id: askId }).single().throwOnError();
    const feed = await inFeed(person, askId);
    const [sent] = await sentBy(person);
    return [page.data.spots_left, feed?.spots_left, sent?.spots_left];
  };

  await block(bilal, hina).throwOnError();

  // Each sees only the Asker and themselves in the chat, so they're told that two places are left.
  for (const person of [bilal, hina]) expect(await spotsFor(person)).toEqual([2, 2, 2]);
  // Nobody else can see who the Buddies are, so they're told how many places there really are.
  expect(await spotsFor(await personWithPicture())).toEqual([1, 1, undefined]);

  // Nothing changes for him when she goes.
  await leave(hina, askId).throwOnError();
  expect(await spotsFor(bilal)).toEqual([2, 2, 2]);
});

test('an Ask that is full only because of a blocked Buddy stays in the other Buddy’s Feed', async () => {
  const { bilal, hina, askId } = await askWithTwoBuddies();
  expect(await inFeed(bilal, askId)).toBeUndefined();

  await block(hina, bilal).throwOnError();

  // As it would be if she had left, so that it agrees with the places he's told are left.
  expect(await inFeed(bilal, askId)).toMatchObject({ spots_left: 1, join_request_status: 'Accepted' });
  expect(await inFeed(await personWithPicture(), askId)).toBeUndefined();
});

test('people who are blocked get neither copy of each other’s picture, even by its address', async () => {
  const { ayesha, bilal, hina } = await askWithTwoBuddies();
  const copies = async (viewer: Person, person: Person) => {
    const pictureId = await myPictureId(person);
    return [await copyOf('small', pictureId, viewer), await copyOf('full', pictureId, viewer)];
  };
  expect(await copies(bilal, hina)).not.toContain(null);

  await block(bilal, hina).throwOnError();

  expect(await copies(bilal, hina)).toEqual([null, null]);
  expect(await copies(hina, bilal)).toEqual([null, null]);
  for (const person of [bilal, hina]) {
    expect(await copies(person, person)).not.toContain(null);
    expect(await copies(person, ayesha)).not.toContain(null);
    expect(await copies(ayesha, person)).not.toContain(null);
  }
});

eitherWay(
  'Social Links shared either way stop being shared if %s blocks, and nobody is told they still are',
  async (blocker) => {
    const ayesha = await personWithLinks();
    const bilal = await personWithLinks();
    const hina = await personWithLinks();
    const askId = await postAsk(ayesha, { shares_links: true, buddies_needed: 2 });
    await accept(ayesha, await askToJoinSharingLinks(bilal, askId)).throwOnError();
    // Still waiting, so his Join Request isn't ended by being a Buddy's.
    const another = await postAsk(ayesha);
    await askToJoinSharingLinks(bilal, another);
    await accept(ayesha, await askToJoinSharingLinks(hina, askId)).throwOnError();
    expect(await linksOf(ayesha, bilal)).toEqual(bothLinks);

    const undo = await blockBetween(blocker, ayesha, bilal);

    expect(await profileFor(bilal, ayesha)).toBeNull();
    expect(await profileFor(ayesha, bilal)).toBeNull();
    expect(await linksOf(ayesha, hina)).toEqual(bothLinks);
    expect(await linksOf(hina, ayesha)).toEqual(bothLinks);

    await undo();
    // He was no longer a Buddy, so hers need sharing again.
    expect((await linksOf(ayesha, bilal)).facebook).toBeNull();
  },
);

test('an Asker isn’t told they’re sharing links when their only Buddy is blocked', async () => {
  const ayesha = await personWithLinks();
  const bilal = await personWithPicture();
  const askId = await postAsk(ayesha, { shares_links: true });
  await becomeBuddy(bilal, askId, ayesha);

  await block(bilal, ayesha).throwOnError();

  const { data } = await ayesha.rpc('get_my_asks').throwOnError();
  expect(data).toMatchObject([{ ask_id: askId, is_sharing_links: false }]);
});

test('nobody hears about anything a person they’re blocked with does in a chat', async () => {
  const { ayesha, bilal, hina, askId } = await askWithTwoBuddies(3);
  const ayeshas = await hearChanges(ayesha, ayesha.id);
  const bilals = await hearChanges(bilal, bilal.id);
  const hinas = await hearChanges(hina, hina.id);

  // So that neither goes on seeing the other in an open chat.
  await block(bilal, hina).throwOnError();
  for (const heard of [bilals, hinas]) await hears(heard, askId);

  await say(hina, askId);
  for (const heard of [ayeshas, hinas]) await hears(heard, askId);
  await aMoment();
  expect(bilals).toEqual([]);

  await say(bilal, askId);
  for (const heard of [ayeshas, bilals]) await hears(heard, askId);
  await aMoment();
  expect(hinas).toEqual([]);

  // Nor when one goes or comes back, which the one doing it does hear.
  await leave(hina, askId).throwOnError();
  for (const heard of [ayeshas, hinas]) await hears(heard, askId);
  await accept(ayesha, await askToJoin(hina, askId)).throwOnError();
  for (const heard of [ayeshas, hinas]) await hears(heard, askId);
  await aMoment();
  expect(bilals).toEqual([]);

  await say(ayesha, askId);
  for (const heard of [ayeshas, bilals, hinas]) await hears(heard, askId);
});

eitherWay(
  'if %s blocks, both hear at once that the chat has changed, and then only the Asker does',
  async (blocker) => {
    const { ayesha, bilal, askId } = await askWithTwoBuddies();
    const ayeshas = await hearChanges(ayesha, ayesha.id);
    const bilals = await hearChanges(bilal, bilal.id);

    await blockBetween(blocker, ayesha, bilal);
    for (const heard of [ayeshas, bilals]) await hears(heard, askId);

    await say(ayesha, askId);
    await hears(ayeshas, askId);
    await aMoment();
    expect(bilals).toEqual([]);
  },
);
