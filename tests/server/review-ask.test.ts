import { expect, test, vi } from 'vitest';
import {
  cancelAsk,
  editAsk,
  inFeed,
  meetingPointFor,
  postAsk,
  underMyAsks,
} from './support/asks';
import { blockBetween, eitherWay } from './support/blocks';
import { chatFor, say, textsFor, trySend } from './support/chats';
import {
  accept,
  askToJoin,
  becomeBuddy,
  decline,
  receivedBy,
  sentBy,
  tryToJoin,
  withdraw,
} from './support/join-requests';
import { deleteAccount, personWithProfile, type Person } from './support/people';
import { cannotOpen, getsFullPicture, opens, personWithPicture } from './support/pictures';
import { bothLinks, linksOf, noLinks, personWithLinks } from './support/social-links';
import {
  admin,
  dismiss,
  openReportsAbout,
  removeAsk,
  reportAsk,
  reportMessage,
  reportProfile,
  restoreAsk,
} from './support/reports';
import { setClock } from './support/stand-ins';

// Askers need a picture, and the first one the server makes is slow.
vi.setConfig({ testTimeout: 90_000 });

/** Has new people report an Ask, one after another, and gives them. */
async function reportedBy(count: number, askId: string) {
  const people = [];
  for (let number = 0; number < count; number++) {
    const person = await personWithProfile();
    await reportAsk(person, askId).throwOnError();
    people.push(person);
  }
  return people;
}

/** One Ask's page, or null if someone can't have it. */
const pageFor = async (person: Person, askId: string) =>
  (await person.rpc('get_ask', { ask_id: askId }).maybeSingle().throwOnError()).data;

/** The Asks that have been removed, of one Asker, as an admin gets them. */
async function removedAsksOf(admin: Person, asker: Pick<Person, 'id'>) {
  const { data } = await admin.rpc('admin_get_removed_asks').throwOnError();
  return data.filter((removed) => removed.asker_id === asker.id);
}

test('the third person to report an Ask hides it, however often anyone has reported it', async () => {
  const ayesha = await personWithPicture();
  const stranger = await personWithProfile();
  const askId = await postAsk(ayesha);
  const [first] = await reportedBy(2, askId);

  await reportAsk(first, askId).throwOnError();
  await reportAsk(first, askId, { reason: 'Spam or scam' }).throwOnError();
  expect(await inFeed(stranger, askId)).toBeDefined();

  await reportedBy(1, askId);

  expect(await inFeed(stranger, askId)).toBeUndefined();
  expect(await pageFor(stranger, askId)).toBeNull();
  expect(await underMyAsks(ayesha, askId)).toMatchObject({ status: 'Hidden' });
});

test('three people who report an Ask at the same moment hide it', async () => {
  const ayesha = await personWithPicture();
  const askId = await postAsk(ayesha);
  const people = await Promise.all([1, 2, 3].map(() => personWithProfile()));

  const answers = await Promise.all(people.map((person) => reportAsk(person, askId)));

  expect(answers.map(({ error }) => error)).toEqual([null, null, null]);
  expect(await underMyAsks(ayesha, askId)).toMatchObject({ status: 'Hidden' });
});

test('reports of its Asker, its messages or their other Asks don’t hide an Ask', async () => {
  const ayesha = await personWithPicture();
  const bilal = await personWithPicture();
  const askId = await postAsk(ayesha);
  const otherAskId = await postAsk(ayesha);
  await becomeBuddy(bilal, askId, ayesha);
  await reportMessage(bilal, await say(ayesha, askId)).throwOnError();
  for (const person of await reportedBy(2, askId)) {
    await reportProfile(person, ayesha).throwOnError();
  }
  await reportedBy(1, otherAskId);

  expect(await underMyAsks(ayesha, askId)).toMatchObject({ status: 'Active' });
  expect(await underMyAsks(ayesha, otherAskId)).toMatchObject({ status: 'Active' });
});

test('nobody new can join a hidden Ask, but its Buddies keep their places and the chat', async () => {
  const ayesha = await personWithPicture();
  const bilal = await personWithPicture();
  const hina = await personWithPicture();
  const askId = await postAsk(ayesha, { buddies_needed: 3, meeting_point: 'Outside gate 4' });
  await becomeBuddy(bilal, askId, ayesha);
  const waiting = await askToJoin(hina, askId);

  await reportedBy(3, askId);

  expect((await tryToJoin(await personWithPicture(), askId)).error?.message).toBe(
    'This Ask isn’t available.',
  );
  expect((await accept(ayesha, waiting)).error?.message).toBe(
    'This Ask is hidden while we check it, so you can’t accept anyone yet.',
  );
  expect(await sentBy(hina)).toMatchObject([{ status: 'Waiting', ask_id: null, title: null }]);
  expect(await pageFor(bilal, askId)).toMatchObject({ status: 'Hidden' });
  expect(await meetingPointFor(bilal, askId)).toBe('Outside gate 4');
  await say(bilal, askId, 'Still on?');
  expect(await textsFor(ayesha, askId)).toEqual(['Still on?']);

  await restoreAsk(await admin(), askId).throwOnError();

  await accept(ayesha, waiting).throwOnError();
  expect(await pageFor(hina, askId)).toMatchObject({ status: 'Active' });
});

test('an Asker can still edit, decline and cancel while an Ask is hidden, which doesn’t show it', async () => {
  const ayesha = await personWithPicture();
  const stranger = await personWithProfile();
  const askId = await postAsk(ayesha);
  const waiting = await askToJoin(await personWithPicture(), askId);
  await reportedBy(3, askId);

  await editAsk(ayesha, askId, { title: 'Beginner squash' });
  await ayesha.rpc('renew_ask', { ask_id: askId }).throwOnError();
  await decline(ayesha, waiting).throwOnError();

  expect(await underMyAsks(ayesha, askId)).toMatchObject({
    title: 'Beginner squash',
    status: 'Hidden',
  });
  expect(await inFeed(stranger, askId)).toBeUndefined();

  await cancelAsk(ayesha, askId).throwOnError();
  expect(await underMyAsks(ayesha, askId)).toMatchObject({ status: 'Cancelled' });
});

test('a hidden Ask counts towards the 3 someone can have', async () => {
  const ayesha = await personWithPicture();
  const askId = await postAsk(ayesha);
  await postAsk(ayesha);
  await postAsk(ayesha);
  await reportedBy(3, askId);

  await expect(postAsk(ayesha)).rejects.toThrow('You can have up to 3 active Asks.');

  await restoreAsk(await admin(), askId).throwOnError();
  expect(await underMyAsks(ayesha, askId)).toMatchObject({ status: 'Active' });
});

test('a hidden Ask comes back once an admin has dismissed every report of it', async () => {
  const ayesha = await personWithPicture();
  const stranger = await personWithProfile();
  const founder = await admin();
  const askId = await postAsk(ayesha);
  await reportedBy(3, askId);
  const [first, second, third] = await openReportsAbout(founder, ayesha);
  expect(first).toMatchObject({ kind: 'Ask', ask_state: 'Hidden' });

  await dismiss(founder, first.report_id).throwOnError();
  await dismiss(founder, second.report_id).throwOnError();
  expect(await inFeed(stranger, askId)).toBeUndefined();

  await dismiss(founder, third.report_id).throwOnError();
  expect(await inFeed(stranger, askId)).toBeDefined();
  expect(await openReportsAbout(founder, ayesha)).toEqual([]);
});

test('an admin can show a hidden Ask again, and the same people can’t hide it a second time', async () => {
  const ayesha = await personWithPicture();
  const founder = await admin();
  const askId = await postAsk(ayesha);
  const people = await reportedBy(3, askId);

  await restoreAsk(founder, askId).throwOnError();

  expect(await inFeed(people[0], askId)).toBeDefined();
  expect(await openReportsAbout(founder, ayesha)).toEqual([]);

  for (const person of people) await reportAsk(person, askId).throwOnError();
  // An admin still hears of them.
  expect(await openReportsAbout(founder, ayesha)).toHaveLength(3);
  await reportedBy(2, askId);
  expect(await underMyAsks(ayesha, askId)).toMatchObject({ status: 'Active' });

  await reportedBy(1, askId);
  expect(await underMyAsks(ayesha, askId)).toMatchObject({ status: 'Hidden' });
});

test('people who reported an Ask before it was reviewed count again once it has been edited', async () => {
  const ayesha = await personWithPicture();
  const askId = await postAsk(ayesha);
  const people = await reportedBy(3, askId);
  await restoreAsk(await admin(), askId).throwOnError();
  await editAsk(ayesha, askId, { title: 'Romantic dinner' });
  // It takes a new report from each of them.
  await reportAsk(people[0], askId).throwOnError();
  await reportAsk(people[1], askId).throwOnError();
  expect(await underMyAsks(ayesha, askId)).toMatchObject({ status: 'Active' });

  await reportAsk(people[2], askId).throwOnError();

  expect(await underMyAsks(ayesha, askId)).toMatchObject({ status: 'Hidden' });
});

test('an admin can remove an Ask, which ends it for everyone in it', async () => {
  const ayesha = await personWithLinks();
  const bilal = await personWithPicture();
  const hina = await personWithPicture();
  const founder = await admin();
  const askId = await postAsk(ayesha, {
    buddies_needed: 2,
    meeting_point: 'Outside gate 4',
    shares_links: true,
  });
  await becomeBuddy(bilal, askId, ayesha);
  const waiting = await askToJoin(hina, askId);
  await say(bilal, askId, 'Hello');
  await reportedBy(1, askId);

  await removeAsk(founder, askId).throwOnError();

  expect(await openReportsAbout(founder, ayesha)).toEqual([]);
  expect(await inFeed(hina, askId)).toBeUndefined();
  expect(await underMyAsks(ayesha, askId)).toMatchObject({ status: 'Removed' });
  // He learns that it was, as he would if it had been cancelled.
  expect(await sentBy(bilal)).toMatchObject([{ status: 'Accepted', ask_status: 'Removed' }]);
  expect(await meetingPointFor(bilal, askId)).toBeNull();
  expect(await getsFullPicture(bilal, ayesha)).toEqual(cannotOpen);
  expect(await linksOf(ayesha, bilal)).toEqual(noLinks);
  expect(await chatFor(bilal, askId)).toMatchObject({ is_read_only: true });
  for (const person of [ayesha, bilal]) {
    expect((await trySend(person, askId)).error?.message).toBe('This chat is read-only.');
  }
  for (const change of [
    await cancelAsk(ayesha, askId),
    await ayesha.rpc('renew_ask', { ask_id: askId }),
    await ayesha.rpc('close_ask', { ask_id: askId }),
    await accept(ayesha, waiting),
  ]) {
    expect(change.error?.message).toBe('This Ask was removed.');
  }
});

test('an admin can restore a removed Ask, and everyone in it has their place again', async () => {
  const ayesha = await personWithLinks();
  const bilal = await personWithPicture();
  const stranger = await personWithProfile();
  const founder = await admin();
  const askId = await postAsk(ayesha, {
    title: 'Beginner tennis',
    buddies_needed: 2,
    meeting_point: 'Outside gate 4',
    shares_links: true,
  });
  await becomeBuddy(bilal, askId, ayesha);
  await removeAsk(founder, askId).throwOnError();
  expect(await removedAsksOf(founder, ayesha)).toMatchObject([
    { ask: { ask_id: askId, title: 'Beginner tennis', asker_first_name: 'Ayesha' } },
  ]);

  await restoreAsk(founder, askId).throwOnError();

  expect(await removedAsksOf(founder, ayesha)).toEqual([]);
  expect(await inFeed(stranger, askId)).toBeDefined();
  expect(await meetingPointFor(bilal, askId)).toBe('Outside gate 4');
  expect(await getsFullPicture(bilal, ayesha)).toEqual(opens);
  expect(await linksOf(ayesha, bilal)).toEqual(bothLinks);
  await say(bilal, askId, 'Good to be back');
});

eitherWay('%s blocking the other while an Ask is removed shows only once it’s restored', async (blocker) => {
  const ayesha = await personWithPicture();
  const bilal = await personWithPicture();
  const founder = await admin();
  const askId = await postAsk(ayesha, { meeting_point: 'Outside gate 4' });
  await becomeBuddy(bilal, askId, ayesha);
  await removeAsk(founder, askId).throwOnError();

  const unblock = await blockBetween(blocker, ayesha, bilal);
  await unblock();
  // Neither could have ended his place meanwhile, so a change would give the block away.
  expect(await sentBy(bilal)).toMatchObject([{ status: 'Accepted', ask_status: 'Removed' }]);
  expect(await receivedBy(ayesha)).toMatchObject([{ status: 'Accepted' }]);

  const unblockAgain = await blockBetween(blocker, ayesha, bilal);
  await restoreAsk(founder, askId).throwOnError();
  expect(await meetingPointFor(bilal, askId)).toBeNull();
  await unblockAgain();
  expect(await sentBy(bilal)).toMatchObject([
    { status: blocker === 'the Asker' ? 'Removed' : 'Left', ask_status: 'Active' },
  ]);
});

test('someone waiting to join an Ask is told if it’s removed, but not while it’s only hidden', async () => {
  const ayesha = await personWithLinks();
  const hina = await personWithPicture();
  const stranger = await personWithPicture();
  const founder = await admin();
  const askId = await postAsk(ayesha, {
    title: 'Beginner tennis',
    meeting_point: 'Outside gate 4',
    shares_links: true,
  });
  await askToJoin(hina, askId);
  await reportedBy(3, askId);
  expect(await sentBy(hina)).toMatchObject([{ status: 'Waiting', ask_id: null, ask_status: null }]);
  expect(await pageFor(hina, askId)).toBeNull();

  await removeAsk(founder, askId).throwOnError();

  expect(await sentBy(hina)).toMatchObject([
    { status: 'Waiting', ask_id: askId, title: 'Beginner tennis', ask_status: 'Removed' },
  ]);
  expect(await pageFor(hina, askId)).toMatchObject({
    status: 'Removed',
    join_request_status: 'Waiting',
    has_chat: false,
  });
  expect(await pageFor(stranger, askId)).toBeNull();
  // It gives them nothing else.
  expect(await inFeed(hina, askId)).toBeUndefined();
  expect(await meetingPointFor(hina, askId)).toBeNull();
  expect(await chatFor(hina, askId)).toBeNull();
  expect(await getsFullPicture(hina, ayesha)).toEqual(cannotOpen);
  expect(await linksOf(ayesha, hina)).toEqual(noLinks);

  await restoreAsk(founder, askId).throwOnError();

  expect(await sentBy(hina)).toMatchObject([{ status: 'Waiting', ask_status: 'Active' }]);
  expect(await receivedBy(ayesha)).toMatchObject([{ status: 'Waiting' }]);
});

test('someone who withdraws from a removed Ask no longer gets it', async () => {
  const ayesha = await personWithPicture();
  const hina = await personWithPicture();
  const askId = await postAsk(ayesha);
  const waiting = await askToJoin(hina, askId);
  await removeAsk(await admin(), askId).throwOnError();

  await withdraw(hina, waiting).throwOnError();

  expect(await pageFor(hina, askId)).toBeNull();
});

test('someone waiting whom an Ask’s limits have come to leave out isn’t told that it’s removed', async () => {
  const ayesha = await personWithPicture();
  const bilal = await personWithPicture({ gender: 'Man' });
  const askId = await postAsk(ayesha);
  await askToJoin(bilal, askId);
  await editAsk(ayesha, askId, { same_gender: true });
  const before = await sentBy(bilal);
  expect(before).toMatchObject([{ status: 'Waiting', ask_id: null, ask_status: null }]);

  await removeAsk(await admin(), askId).throwOnError();

  expect(await sentBy(bilal)).toEqual(before);
  expect(await pageFor(bilal, askId)).toBeNull();
});

eitherWay('%s blocking the other leaves someone waiting with nothing about a removed Ask', async (blocker) => {
  const ayesha = await personWithPicture();
  const hina = await personWithPicture();
  const askId = await postAsk(ayesha);
  await askToJoin(hina, askId);
  await blockBetween(blocker, ayesha, hina);
  const before = await sentBy(hina);

  await removeAsk(await admin(), askId).throwOnError();

  expect(await sentBy(hina)).toEqual(before);
  expect(await pageFor(hina, askId)).toBeNull();
});

test('a removed Ask makes room for another, and can still be restored after that', async () => {
  const ayesha = await personWithPicture();
  const founder = await admin();
  const askId = await postAsk(ayesha);
  await postAsk(ayesha);
  await postAsk(ayesha);

  await removeAsk(founder, askId).throwOnError();
  await postAsk(ayesha);
  await restoreAsk(founder, askId).throwOnError();

  expect(await underMyAsks(ayesha, askId)).toMatchObject({ status: 'Active' });
  await expect(postAsk(ayesha)).rejects.toThrow('You can have up to 3 active Asks.');
});

test('a restored Ask is as it would have been by now', async () => {
  await setClock('2027-03-01T12:00:00Z');
  const ayesha = await personWithPicture();
  const founder = await admin();
  const askId = await postAsk(ayesha, { kind: 'One-off', starts_at: '2027-03-01T15:00:00Z' });
  await removeAsk(founder, askId).throwOnError();
  await setClock('2027-03-01T16:00:00Z');
  expect(await underMyAsks(ayesha, askId)).toMatchObject({ status: 'Removed' });

  await restoreAsk(founder, askId).throwOnError();

  expect(await underMyAsks(ayesha, askId)).toMatchObject({ status: 'Past' });
});

test('an admin is told if what they’re reviewing has been dealt with or deleted', async () => {
  const ayesha = await personWithPicture();
  const founder = await admin();
  const askId = await postAsk(ayesha);
  await reportedBy(1, askId);
  const [report] = await openReportsAbout(founder, ayesha);

  expect((await restoreAsk(founder, askId)).error?.message).toBe('This Ask isn’t hidden or removed.');
  await dismiss(founder, report.report_id).throwOnError();
  expect((await dismiss(founder, report.report_id)).error?.message).toBe(
    'This report has already been reviewed.',
  );
  expect((await dismiss(founder, crypto.randomUUID())).error?.message).toBe(
    'There’s no such report.',
  );
  await removeAsk(founder, askId).throwOnError();
  expect((await removeAsk(founder, askId)).error?.message).toBe('This Ask is already removed.');

  await deleteAccount(ayesha);
  for (const change of [await removeAsk(founder, askId), await restoreAsk(founder, askId)]) {
    expect(change.error?.message).toBe('This Ask has been deleted.');
  }
});
