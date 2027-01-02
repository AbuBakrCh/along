import { expect, test, vi } from 'vitest';
import {
  accessOf,
  actionsAbout,
  ban,
  lift,
  lookUp,
  noAccess,
  suspend,
} from './support/access';
import { cancelAsk, inFeed, meetingPointFor, postAsk, underMyAsks } from './support/asks';
import { chatFor, peopleIn, say, textsFor, trySend } from './support/chats';
import {
  accept, askToJoin, becomeBuddy, receivedBy, remove, sentBy, tryToJoin,
} from './support/join-requests';
import { personWithProfile, signedInPerson, type Person } from './support/people';
import { personWithPicture } from './support/pictures';
import { admin, dismiss, openReportsAbout, removeAsk, reportAsk, reportProfile, restoreAsk } from './support/reports';
import { restartClock, setClock } from './support/stand-ins';

// Some people here need a picture, and the first one the server makes is slow.
vi.setConfig({ testTimeout: 60_000 });

const getAsk = async (person: Parameters<typeof inFeed>[0], askId: string) =>
  (await person.rpc('get_ask', { ask_id: askId }).maybeSingle().throwOnError()).data;

test('a suspended person is refused at once, told why and until when, and let back in when it ends', async () => {
  await setClock('2027-03-01T12:00:00Z');
  const ayesha = await personWithProfile();
  const founder = await admin();
  expect(await accessOf(ayesha)).toEqual({
    state: 'Allowed', reason: null, started_at: null, ends_at: null,
  });

  await suspend(founder, ayesha, { days: 7, reason: ' Rude messages ', note: 'Bilal told us' }).throwOnError();

  expect((await ayesha.rpc('get_my_profile')).error?.message).toBe(noAccess);
  // All they get, which leaves out the note.
  expect(await accessOf(ayesha)).toEqual({
    state: 'Suspended',
    reason: 'Rude messages',
    started_at: '2027-03-01T12:00:00+00:00',
    ends_at: '2027-03-08T12:00:00+00:00',
  });

  await setClock('2027-03-08T11:59:59Z');
  expect((await ayesha.rpc('get_my_profile')).error?.message).toBe(noAccess);
  await setClock('2027-03-08T12:00:00Z');
  expect((await ayesha.rpc('get_my_profile').single()).data).toMatchObject({ first_name: 'Ayesha' });
  expect(await accessOf(ayesha)).toMatchObject({ state: 'Allowed', reason: null });
});

test('a ban has no end, and only lifting a suspension gives back their own Asks', async () => {
  const ayesha = await personWithPicture();
  const bilal = await personWithPicture();
  const founder = await admin();
  const ayeshas = await postAsk(ayesha);
  await becomeBuddy(bilal, ayeshas, ayesha);
  await say(ayesha, ayeshas, 'Court 2');

  for (const restrict of [suspend, ban]) {
    await restrict(founder, ayesha).throwOnError();
    expect((await ayesha.rpc('get_my_asks')).error?.message).toBe(noAccess);
    if (restrict === ban) {
      expect(await accessOf(ayesha)).toMatchObject({ state: 'Banned', reason: 'Threats', ends_at: null });
      await setClock('2126-01-01T00:00:00Z');
      expect(await accessOf(ayesha)).toMatchObject({ state: 'Banned' });
      await restartClock();
    }
    await lift(founder, ayesha).throwOnError();

    expect(await accessOf(ayesha)).toMatchObject({ state: 'Allowed' });
    expect(await underMyAsks(ayesha, ayeshas)).toMatchObject({
      status: restrict === ban ? 'Cancelled' : 'Active',
    });
    expect(await textsFor(ayesha, ayeshas)).toEqual(['Court 2']);
  }
});

test('a suspension keeps someone’s places in other people’s Asks, but a ban ends them for good', async () => {
  const ayesha = await personWithPicture();
  const bilal = await personWithPicture();
  const hina = await personWithPicture();
  const founder = await admin();
  const joined = await postAsk(hina, { buddies_needed: 2 });
  const joinRequest = await becomeBuddy(ayesha, joined, hina);
  await becomeBuddy(bilal, joined, hina);
  const waiting = await askToJoin(ayesha, await postAsk(hina));

  await suspend(founder, ayesha).throwOnError();
  expect(await peopleIn(bilal, joined)).toHaveLength(3);
  await lift(founder, ayesha).throwOnError();
  expect(await chatFor(ayesha, joined)).not.toBeNull();

  await ban(founder, ayesha).throwOnError();
  // As if they had left, which says nothing of the ban.
  expect(await peopleIn(bilal, joined)).toHaveLength(2);
  expect(await underMyAsks(hina, joined)).toMatchObject({ spots_left: 1 });
  expect((await remove(hina, joinRequest)).error?.message).toBe(
    'They’ve already left this Ask.',
  );
  expect((await accept(hina, waiting)).error?.message).toBe('This Join Request was withdrawn.');

  await lift(founder, ayesha).throwOnError();
  expect(await chatFor(ayesha, joined)).toBeNull();
  expect((await sentBy(ayesha)).map(({ status }) => status).sort()).toEqual(['Left', 'Withdrawn']);
  await becomeBuddy(ayesha, joined, hina);
});

test('a ban leaves someone in the chats of One-off Asks that are over', async () => {
  await setClock('2027-03-01T12:00:00Z');
  const ayesha = await personWithPicture();
  const hina = await personWithPicture();
  const founder = await admin();
  const over = await postAsk(hina, { kind: 'One-off', starts_at: '2027-03-02T12:00:00Z' });
  const recent = await postAsk(hina, { kind: 'One-off', starts_at: '2027-03-04T12:00:00Z' });
  const expired = await postAsk(hina, { kind: 'Ongoing', starts_at: undefined });
  for (const askId of [over, recent, expired]) await becomeBuddy(ayesha, askId, hina);
  const bilal = await personWithPicture();
  const removed = await postAsk(bilal, { kind: 'One-off', starts_at: '2027-03-10T12:00:00Z' });
  await becomeBuddy(ayesha, removed, bilal);
  // 7 days after it started, when its chat becomes read-only. The Ongoing one can still be renewed.
  await setClock('2027-03-09T12:00:00Z');

  await removeAsk(founder, removed).throwOnError();

  await ban(founder, ayesha).throwOnError();
  await lift(founder, ayesha).throwOnError();
  await restoreAsk(founder, removed).throwOnError();

  expect(await chatFor(ayesha, removed)).toBeNull();
  expect(await chatFor(ayesha, over)).not.toBeNull();
  expect(await chatFor(ayesha, recent)).toBeNull();
  expect(await chatFor(ayesha, expired)).toBeNull();
});

test('someone’s Asks leave the Feed at once when they’re suspended or banned, and take nobody new', async () => {
  const ayesha = await personWithPicture();
  const bilal = await personWithPicture();
  const hina = await personWithPicture();
  const founder = await admin();
  const askId = await postAsk(ayesha, { buddies_needed: 3 });
  await becomeBuddy(bilal, askId, ayesha);

  expect(await inFeed(hina, askId)).toBeDefined();

  await suspend(founder, ayesha).throwOnError();
  expect(await inFeed(hina, askId)).toBeUndefined();
  expect(await getAsk(hina, askId)).toBeNull();
  expect((await tryToJoin(hina, askId)).error?.message).toBe('This Ask isn’t available.');
  // As when it's hidden, whoever is already in it keeps it and its chat.
  expect(await getAsk(bilal, askId)).toMatchObject({ status: 'Hidden' });
  await say(bilal, askId);

  await lift(founder, ayesha).throwOnError();
  expect(await inFeed(hina, askId)).toBeDefined();
  await ban(founder, ayesha).throwOnError();
  expect(await inFeed(hina, askId)).toBeUndefined();
  expect((await tryToJoin(hina, askId)).error).not.toBeNull();
});

test('a ban looks to everyone in someone’s Ask just as if they had cancelled it', async () => {
  const bilal = await personWithPicture();
  const hina = await personWithPicture();
  const stranger = await personWithProfile();
  const founder = await admin();

  // What everyone is told once an Ask is off, however that came about.
  const seenOnceOff = async (end: (asker: Person, askId: string) => PromiseLike<{ error: unknown }>) => {
    const asker = await personWithPicture();
    const askId = await postAsk(asker, { buddies_needed: 3, meeting_point: 'Gate 4' });
    await becomeBuddy(bilal, askId, asker);
    await askToJoin(hina, askId);
    await say(asker, askId, 'Court 2');
    expect((await end(asker, askId)).error).toBeNull();

    const requestFrom = async (person: Person) => {
      const { status, ask_status, title } = (await sentBy(person)).find((r) => r.ask_id === askId)!;
      return { status, ask_status, title };
    };
    const pageFor = async (person: Person) => (await getAsk(person, askId))?.status;
    const chat = await chatFor(bilal, askId);
    return {
      requests: [await requestFrom(bilal), await requestFrom(hina)],
      pages: [await pageFor(bilal), await pageFor(hina), await pageFor(stranger)],
      chat: [chat?.status, chat?.is_read_only, await textsFor(bilal, askId)],
      people: (await peopleIn(bilal, askId)).length,
      sending: (await trySend(bilal, askId, 'Hello?')).error?.message,
      joining: (await tryToJoin(stranger, askId)).error?.message,
      meetingPoint: await meetingPointFor(bilal, askId),
    };
  };

  const banned = await seenOnceOff((asker) => ban(founder, asker));
  expect(banned).toMatchObject({
    requests: [{ status: 'Accepted', ask_status: 'Cancelled' }, { ask_status: 'Cancelled' }],
    chat: ['Cancelled', true, ['Court 2']],
    meetingPoint: null,
  });
  expect(banned).toEqual(await seenOnceOff((asker, askId) => cancelAsk(asker, askId)));
});

test('a ban cancels closed, expired and removed Asks for good, but not one that has started', async () => {
  await setClock('2027-03-01T12:00:00Z');
  const ayesha = await personWithPicture();
  const founder = await admin();
  const expired = await postAsk(ayesha);
  const started = await postAsk(ayesha, { kind: 'One-off', starts_at: '2027-03-20T11:00:00Z' });
  await setClock('2027-03-20T12:00:00Z');
  const closed = await postAsk(ayesha);
  await ayesha.rpc('close_ask', { ask_id: closed }).throwOnError();
  const removed = await postAsk(ayesha);
  await removeAsk(founder, removed).throwOnError();
  const canRestore = async () =>
    (await founder.rpc('admin_get_removed_asks').throwOnError()).data.some(
      ({ ask_id }) => ask_id === removed,
    );
  expect(await canRestore()).toBe(true);

  await ban(founder, ayesha).throwOnError();

  expect(await canRestore()).toBe(false);
  expect((await restoreAsk(founder, removed)).error?.message).toBe(
    'This Ask is cancelled, so it can’t be restored.',
  );
  await lift(founder, ayesha).throwOnError();
  for (const askId of [expired, closed, removed]) {
    expect(await underMyAsks(ayesha, askId)).toMatchObject({ status: 'Cancelled' });
  }
  expect(await underMyAsks(ayesha, started)).toMatchObject({ status: 'Past' });
});

test('a Join Request can’t be seen or accepted while whoever sent it is suspended', async () => {
  const ayesha = await personWithPicture();
  const bilal = await personWithPicture();
  const founder = await admin();
  const joinRequestId = await askToJoin(bilal, await postAsk(ayesha));

  await suspend(founder, bilal).throwOnError();
  expect(await receivedBy(ayesha)).toEqual([]);
  expect((await accept(ayesha, joinRequestId)).error?.message).toBe(
    'You can’t accept this person at the moment.',
  );

  await lift(founder, bilal).throwOnError();
  expect(await receivedBy(ayesha)).toMatchObject([{ status: 'Waiting' }]);
  await accept(ayesha, joinRequestId).throwOnError();
});

test('a suspension can be changed or become a ban, but a ban has to be lifted first', async () => {
  const ayesha = await signedInPerson();
  const founder = await admin();

  expect((await lift(founder, ayesha)).error?.message).toBe('They aren’t suspended or banned.');
  await suspend(founder, ayesha, { days: 30 }).throwOnError();
  await suspend(founder, ayesha, { days: 1, reason: 'Shorter' }).throwOnError();
  const { started_at, ends_at, reason } = await accessOf(ayesha);
  expect([Date.parse(ends_at) - Date.parse(started_at), reason]).toEqual([86_400_000, 'Shorter']);

  await ban(founder, ayesha).throwOnError();
  expect((await ban(founder, ayesha)).error?.message).toBe('They’re already banned.');
  expect((await suspend(founder, ayesha)).error?.message).toBe('They’re banned. Lift that first.');
  expect(await accessOf(ayesha)).toMatchObject({ state: 'Banned' });
  await lift(founder, ayesha).throwOnError();
  expect(await accessOf(ayesha)).toMatchObject({ state: 'Allowed' });
});

test('a suspension needs a sensible length, and someone to suspend', async () => {
  const ayesha = await signedInPerson();
  const founder = await admin();

  for (const days of [0, -1, 366]) {
    expect((await suspend(founder, ayesha, { days })).error?.message).toBe(
      'Choose from 1 to 365 days.',
    );
  }
  for (const restrict of [suspend, ban]) {
    expect((await restrict(founder, { id: crypto.randomUUID() })).error?.message).toBe(
      'There’s no such person.',
    );
  }
});

test('no admin can be suspended or banned, by another or by themselves', async () => {
  const founder = await admin();
  const other = await admin();

  for (const restrict of [suspend, ban]) {
    for (const person of [founder, other]) {
      expect((await restrict(founder, person)).error?.message).toBe(
        'Admins can’t be suspended or banned. They have to stop being an admin first.',
      );
    }
  }
  expect(await accessOf(other)).toMatchObject({ state: 'Allowed' });
});

test('everything an admin does is recorded with who, when and why, and refused without a reason', async () => {
  await setClock('2027-03-01T12:00:00Z');
  const ayesha = await personWithPicture();
  const bilal = await personWithProfile();
  const founder = await admin();
  const askId = await postAsk(ayesha);
  await reportProfile(bilal, ayesha).throwOnError();
  const [{ report_id }] = await openReportsAbout(founder, ayesha);

  for (const reason of ['', '  \n']) {
    for (const attempt of [
      founder.rpc('admin_dismiss_report', { report_id, reason }),
      founder.rpc('admin_remove_ask', { ask_id: askId, reason }),
      founder.rpc('admin_restore_ask', { ask_id: askId, reason }),
      suspend(founder, ayesha, { reason }),
      ban(founder, ayesha, { reason }),
      lift(founder, ayesha, reason),
    ]) {
      expect((await attempt).error?.message).toBe('Say why.');
    }
  }
  expect((await ban(founder, ayesha, { reason: 'a'.repeat(501) })).error?.message).toBe(
    'Use 500 characters or fewer to say why.',
  );
  expect(await actionsAbout(founder, ayesha)).toEqual([]);

  await dismiss(founder, report_id, 'Nothing wrong').throwOnError();
  await removeAsk(founder, askId, 'Spam').throwOnError();
  await restoreAsk(founder, askId, 'Not spam').throwOnError();
  await suspend(founder, ayesha, { reason: 'Rude', note: 'Second time' }).throwOnError();
  await lift(founder, ayesha, 'Sorry').throwOnError();
  await ban(founder, ayesha, { reason: 'Threats' }).throwOnError();
  await lift(founder, ayesha, 'Mistake').throwOnError();

  const actions = await actionsAbout(founder, ayesha);
  expect(actions.map(({ action, reason, note }) => [action, reason, note])).toEqual([
    ['Lift ban', 'Mistake', null],
    ['Ban person', 'Threats', null],
    ['Lift suspension', 'Sorry', null],
    ['Suspend person', 'Rude', 'Second time'],
    ['Restore Ask', 'Not spam', null],
    ['Remove Ask', 'Spam', null],
    ['Dismiss report', 'Nothing wrong', null],
  ]);
  for (const action of actions) {
    expect(action).toMatchObject({
      admin_id: founder.id, admin_email: founder.email, done_at: '2027-03-01T12:00:00+00:00',
    });
  }
});

test('acting on someone closes the report it’s for, and no other', async () => {
  const ayesha = await personWithPicture();
  const bilal = await personWithProfile();
  const founder = await admin();
  await reportProfile(bilal, ayesha).throwOnError();
  await reportAsk(bilal, await postAsk(ayesha)).throwOnError();
  await reportProfile(ayesha, bilal).throwOnError();
  const [first, second] = await openReportsAbout(founder, ayesha);
  const [aboutBilal] = await openReportsAbout(founder, bilal);

  expect(
    (await suspend(founder, ayesha, { reportId: aboutBilal.report_id })).error?.message,
  ).toBe('This report is about someone else.');
  expect(await accessOf(ayesha)).toMatchObject({ state: 'Allowed' });

  await suspend(founder, ayesha, { reportId: first.report_id }).throwOnError();
  expect(await openReportsAbout(founder, ayesha)).toMatchObject([{ report_id: second.report_id }]);
  expect((await ban(founder, ayesha, { reportId: first.report_id })).error?.message).toBe(
    'This report has already been reviewed.',
  );
  await ban(founder, ayesha, { reportId: second.report_id }).throwOnError();
  expect(await openReportsAbout(founder, ayesha)).toEqual([]);
});

test('an admin can look someone up by email, and list everyone suspended or banned', async () => {
  const ayesha = await personWithProfile({ date_of_birth: '1999-06-15' });
  const founder = await admin();
  const byEmail = async (email: string) =>
    (await founder.rpc('admin_get_person', { id_or_email: email }).maybeSingle().throwOnError()).data;
  const restricted = async () =>
    (await founder.rpc('admin_get_restricted_people').throwOnError()).data.find(
      ({ person_id }) => person_id === ayesha.id,
    );

  expect(await byEmail(` ${ayesha.email.toUpperCase()} `)).toMatchObject({
    person_id: ayesha.id, email: ayesha.email, first_name: 'Ayesha', gender: 'Woman',
    date_of_birth: '1999-06-15', is_admin: false, state: 'Allowed', reason: null, actions: [],
  });
  expect(await byEmail('nobody@along.test')).toBeNull();
  expect(await lookUp(founder, founder)).toMatchObject({ is_admin: true, first_name: null });
  expect(await restricted()).toBeUndefined();

  await suspend(founder, ayesha, { note: 'Watch' }).throwOnError();
  const now = { state: 'Suspended', reason: 'Rude messages', note: 'Watch' };
  expect(await lookUp(founder, ayesha)).toMatchObject(now);
  expect(await restricted()).toMatchObject({ ...now, first_name: 'Ayesha', email: ayesha.email });

  await lift(founder, ayesha).throwOnError();
  expect(await restricted()).toBeUndefined();
});
