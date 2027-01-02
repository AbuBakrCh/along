import { expect, test, vi } from 'vitest';
import { ban, correct, suspend } from './support/access';
import { cancelAsk, editAsk, postAsk } from './support/asks';
import { block, eitherWay, blockBetween } from './support/blocks';
import { accept, askToJoin, becomeBuddy, decline, leave, remove, withdraw } from './support/join-requests';
import { phoneOf, pushServiceSays, saidOn, toldOn } from './support/notifications';
import { deleteAccount } from './support/people';
import { personWithPicture } from './support/pictures';
import { admin, removeAsk, reportAsk, restoreAsk } from './support/reports';
import { setClock } from './support/stand-ins';

vi.setConfig({ testTimeout: 60_000 });

const noon = '2027-03-01T12:00:00Z';
/** Once an edit made at noon is told of. */
const afterEdits = '2027-03-01T12:02:00Z';

/** An Ask of Ayesha's with Bilal as a Buddy, and a phone for each that has had nothing yet. */
async function askWithBuddy(details: Parameters<typeof postAsk>[1] = {}) {
  await setClock(noon);
  const ayesha = await personWithPicture();
  const bilal = await personWithPicture({ first_name: 'Bilal', gender: 'Man' });
  const ask = await postAsk(ayesha, { buddies_needed: 3, ...details });
  const request = await becomeBuddy(bilal, ask, ayesha);
  // Without a phone yet, what is due goes nowhere.
  await saidOn('', ayesha);
  await saidOn('', bilal);
  return {
    ayesha, bilal, ask, request,
    ayeshas: await phoneOf(ayesha), bilals: await phoneOf(bilal),
  };
}

test('an Asker is told of a new Join Request', async () => {
  const ayesha = await personWithPicture();
  const bilal = await personWithPicture({ first_name: 'Bilal' });
  const phone = await phoneOf(ayesha);
  const bilals = await phoneOf(bilal);
  const ask = await postAsk(ayesha);

  const request = await askToJoin(bilal, ask, 'Meet me by the fountain');

  const told = [
    {
      title: 'Beginner tennis',
      body: 'Bilal wants to join.',
      data: { person_id: ayesha.id, kind: 'Join Request', ask_id: ask, join_request_id: request },
    },
  ];
  expect(await toldOn(phone, ayesha)).toEqual(told);
  // Only once, and not the one who sent it.
  expect(await toldOn(phone, ayesha)).toEqual(told);
  expect(await toldOn(bilals, bilal)).toEqual([]);
});

test('an Asker isn’t told of a Join Request that was withdrawn meanwhile', async () => {
  const ayesha = await personWithPicture();
  const bilal = await personWithPicture();
  const phone = await phoneOf(ayesha);
  await withdraw(bilal, await askToJoin(bilal, await postAsk(ayesha))).throwOnError();

  expect(await toldOn(phone, ayesha)).toEqual([]);
});

test('whoever sent a Join Request is told that it was accepted or declined', async () => {
  const ayesha = await personWithPicture();
  const bilal = await personWithPicture();
  const phone = await phoneOf(bilal);
  const [first, second] = [await postAsk(ayesha), await postAsk(ayesha)];
  const accepted = await becomeBuddy(bilal, first, ayesha);
  // Doing it again changes nothing.
  await accept(ayesha, accepted).throwOnError();
  const declined = await askToJoin(bilal, second);
  await decline(ayesha, declined).throwOnError();

  expect(await toldOn(phone, bilal)).toEqual([
    {
      title: 'Beginner tennis',
      body: 'Ayesha accepted your Join Request.',
      data: { person_id: bilal.id, kind: 'Accepted', ask_id: first, join_request_id: accepted },
    },
    {
      title: 'Beginner tennis',
      body: 'Ayesha declined your Join Request.',
      data: { person_id: bilal.id, kind: 'Declined', ask_id: second, join_request_id: declined },
    },
  ]);
});

test('Buddies are told once of everything that several edits changed, but never the meeting point', async () => {
  const { ayesha, bilal, ask, ayeshas, bilals } = await askWithBuddy({ meeting_point: 'Gate 1' });
  const place = { neighbourhood: 'Gulberg', meeting_point: 'Gate 2' };
  await editAsk(ayesha, ask, { buddies_needed: 3, ...place });
  await editAsk(ayesha, ask, { buddies_needed: 3, ...place, details: 'Bring water' });
  expect(await toldOn(bilals, bilal)).toEqual([]);

  await setClock(afterEdits);
  expect(await toldOn(bilals, bilal)).toEqual([
    {
      title: 'Beginner tennis',
      body: 'Ayesha changed the place, the meeting point and the details.',
      data: { person_id: bilal.id, kind: 'Ask changed', ask_id: ask },
    },
  ]);
  expect(await toldOn(ayeshas, ayesha)).toEqual([]);
});

test('Buddies are told of a new time, and of a later change too', async () => {
  const oneOff = { buddies_needed: 3, kind: 'One-off' } as const;
  const { ayesha, bilal, ask, bilals } = await askWithBuddy({
    ...oneOff, starts_at: '2027-03-05T12:00:00Z',
  });
  const later = { ...oneOff, starts_at: '2027-03-05T14:00:00Z' };
  await editAsk(ayesha, ask, later);
  await setClock(afterEdits);
  expect(await saidOn(bilals, bilal)).toEqual(['Ayesha changed the time.']);

  await editAsk(ayesha, ask, { ...later, meeting_point: 'Gate 2' });
  await setClock('2027-03-01T12:04:00Z');
  expect(await saidOn(bilals, bilal)).toEqual([
    'Ayesha changed the time.', 'Ayesha changed the meeting point.',
  ]);
});

test('saving an Ask as it was, or changing what no Buddy needs to know, tells nobody', async () => {
  const { ayesha, bilal, ask, bilals } = await askWithBuddy({ meeting_point: 'Gate 1' });
  const same = { buddies_needed: 3, meeting_point: 'Gate 1' };
  await editAsk(ayesha, ask, { ...same, details: 'Oops' });
  await editAsk(ayesha, ask, same);
  await editAsk(ayesha, ask, { ...same, buddies_needed: 5, oldest_age: 60 });
  await ayesha.rpc('renew_ask', { ask_id: ask }).throwOnError();
  await ayesha.rpc('close_ask', { ask_id: ask }).throwOnError();

  await setClock(afterEdits);
  expect(await toldOn(bilals, bilal)).toEqual([]);
});

test('Buddies are told that an Ask is cancelled, and not of changes before that', async () => {
  const { ayesha, bilal, ask, ayeshas, bilals } = await askWithBuddy();
  const waiting = await personWithPicture();
  await askToJoin(waiting, ask);
  const waitings = await phoneOf(waiting);
  await saidOn(ayeshas, ayesha);
  await editAsk(ayesha, ask, { buddies_needed: 3, details: 'Bring water' });
  await cancelAsk(ayesha, ask).throwOnError();

  await setClock(afterEdits);
  expect(await toldOn(bilals, bilal)).toEqual([
    {
      title: 'Beginner tennis',
      body: 'Ayesha cancelled this Ask.',
      data: { person_id: bilal.id, kind: 'Ask cancelled', ask_id: ask },
    },
  ]);
  expect(await saidOn(ayeshas, ayesha)).toEqual(['Ayesha wants to join.']);
  expect(await toldOn(waitings, waiting)).toEqual([]);
});

test('a ban or a correction that cancels an Ask looks like its Asker cancelling it', async () => {
  const founder = await admin();
  const banned = await askWithBuddy();
  const corrected = await askWithBuddy();
  const sameGender = await postAsk(corrected.ayesha, { same_gender: true });
  const sara = await personWithPicture();
  await becomeBuddy(sara, sameGender, corrected.ayesha);
  await saidOn('', sara);
  const saras = await phoneOf(sara);

  await ban(founder, banned.ayesha).throwOnError();
  await correct(founder, corrected.ayesha, { gender: 'Man' }).throwOnError();

  expect(await toldOn(banned.bilals, banned.bilal)).toEqual([
    {
      title: 'Beginner tennis',
      body: 'Ayesha cancelled this Ask.',
      data: { person_id: banned.bilal.id, kind: 'Ask cancelled', ask_id: banned.ask },
    },
  ]);
  expect(await saidOn(saras, sara)).toEqual(['Ayesha cancelled this Ask.']);
  expect(await toldOn(corrected.bilals, corrected.bilal)).toEqual([]);
});

test('Buddies are told that Along removed an Ask, and only that if its Asker is then banned', async () => {
  const { ayesha, bilal, ask, bilals, ayeshas } = await askWithBuddy();
  const founder = await admin();
  await removeAsk(founder, ask).throwOnError();
  const told = [
    {
      title: 'Beginner tennis',
      body: 'Along removed this Ask.',
      data: { person_id: bilal.id, kind: 'Ask removed', ask_id: ask },
    },
  ];
  expect(await toldOn(bilals, bilal)).toEqual(told);
  await ban(founder, ayesha).throwOnError();

  expect(await toldOn(bilals, bilal)).toEqual(told);
  expect(await toldOn(ayeshas, ayesha)).toEqual([]);
});

test('an Ask that is only hidden, or restored at once, tells nobody', async () => {
  const { bilal, ask, bilals } = await askWithBuddy();
  for (let reports = 0; reports < 3; reports++) {
    await reportAsk(await personWithPicture(), ask).throwOnError();
  }
  expect(await toldOn(bilals, bilal)).toEqual([]);
  const founder = await admin();
  await removeAsk(founder, ask).throwOnError();
  await restoreAsk(founder, ask).throwOnError();

  expect(await toldOn(bilals, bilal)).toEqual([]);
});

test('Buddies who were told an Ask was removed are told when it’s restored', async () => {
  const { ayesha, bilal, ask, ayeshas, bilals } = await askWithBuddy();
  const founder = await admin();
  await removeAsk(founder, ask).throwOnError();
  await toldOn(bilals, bilal);
  await restoreAsk(founder, ask).throwOnError();

  expect((await toldOn(bilals, bilal)).slice(1)).toEqual([
    {
      title: 'Beginner tennis',
      body: 'Along restored this Ask, so it’s back on.',
      data: { person_id: bilal.id, kind: 'Ask restored', ask_id: ask },
    },
  ]);
  expect(await toldOn(ayeshas, ayesha)).toEqual([]);
  // Removed again and restored before they hear of it, then removed for longer.
  await removeAsk(founder, ask).throwOnError();
  await restoreAsk(founder, ask).throwOnError();
  expect(await saidOn(bilals, bilal)).toHaveLength(2);
  await removeAsk(founder, ask).throwOnError();
  expect((await saidOn(bilals, bilal)).slice(2)).toEqual(['Along removed this Ask.']);
});

test('someone whose phone couldn’t be told that an Ask was removed isn’t told it’s restored', async () => {
  const { bilal, ask, bilals } = await askWithBuddy();
  const founder = await admin();
  await pushServiceSays(bilals, 'send', { status: 503 });
  await removeAsk(founder, ask).throwOnError();
  // Tried once, and told to try again in a minute.
  await saidOn(bilals, bilal);
  await saidOn(bilals, bilal);
  await pushServiceSays(bilals, 'send', null);
  await restoreAsk(founder, ask).throwOnError();

  await setClock('2027-03-01T12:01:00Z');
  expect(await saidOn(bilals, bilal)).toEqual(['Along removed this Ask.']);
});

test('nobody is told that an Ask was restored once it’s off again or has started', async () => {
  const startsAt = '2027-03-01T15:00:00Z';
  const cancelled = await askWithBuddy();
  const removed = await askWithBuddy();
  const started = await askWithBuddy({ kind: 'One-off', starts_at: startsAt });
  const founder = await admin();
  const all = [cancelled, removed, started];
  for (const { ask, bilal, bilals } of all) {
    await removeAsk(founder, ask).throwOnError();
    expect(await saidOn(bilals, bilal)).toEqual(['Along removed this Ask.']);
  }

  await restoreAsk(founder, cancelled.ask).throwOnError();
  await cancelAsk(cancelled.ayesha, cancelled.ask).throwOnError();
  await restoreAsk(founder, removed.ask).throwOnError();
  await removeAsk(founder, removed.ask).throwOnError();
  await setClock(startsAt);
  await restoreAsk(founder, started.ask).throwOnError();

  const said = await Promise.all(all.map(({ bilals, bilal }) => saidOn(bilals, bilal)));
  // As far as they know, it has been off all along.
  expect(said).toEqual(all.map(() => ['Along removed this Ask.']));
});

test('someone the Asker removes is told, and hears nothing of the Ask after that', async () => {
  const { ayesha, bilal, ask, request, bilals } = await askWithBuddy();
  await editAsk(ayesha, ask, { buddies_needed: 3, details: 'Bring water' });
  await remove(ayesha, request).throwOnError();
  await remove(ayesha, request).throwOnError();
  await cancelAsk(ayesha, ask).throwOnError();

  await setClock(afterEdits);
  expect(await toldOn(bilals, bilal)).toEqual([
    {
      title: 'Beginner tennis',
      body: 'Ayesha removed you from this Ask.',
      data: { person_id: bilal.id, kind: 'Removed', ask_id: ask, join_request_id: request },
    },
  ]);
});

test('someone who left hears nothing of the Ask, even of what happened before', async () => {
  const { ayesha, bilal, ask, bilals } = await askWithBuddy();
  await editAsk(ayesha, ask, { buddies_needed: 3, details: 'Bring water' });
  await leave(bilal, ask).throwOnError();

  await setClock(afterEdits);
  expect(await toldOn(bilals, bilal)).toEqual([]);
});

eitherWay('a place or a Join Request that a block by %s ends tells nobody', async (blocker) => {
  const { ayesha, bilal, ayeshas, bilals } = await askWithBuddy();
  await askToJoin(bilal, await postAsk(ayesha));
  await blockBetween(blocker, ayesha, bilal);

  expect(await toldOn(bilals, bilal)).toEqual([]);
  expect(await toldOn(ayeshas, ayesha)).toEqual([]);
});

test('a place that a ban or a correction ends tells nobody', async () => {
  const founder = await admin();
  for (const end of [ban, (by: typeof founder, whom: typeof founder) =>
    correct(by, whom, { date_of_birth: '1960-01-01' })]) {
    const { ayesha, bilal, ayeshas, bilals } = await askWithBuddy({ oldest_age: 50 });
    await end(founder, bilal).throwOnError();

    expect(await toldOn(bilals, bilal)).toEqual([]);
    expect(await toldOn(ayeshas, ayesha)).toEqual([]);
  }
});

test('someone suspended after something happened isn’t told of it', async () => {
  const { ayesha, bilal, ask, bilals } = await askWithBuddy();
  await cancelAsk(ayesha, ask).throwOnError();
  await suspend(await admin(), bilal).throwOnError();

  expect(await toldOn(bilals, bilal)).toEqual([]);
});

test('a deleted account’s phone gets nothing', async () => {
  const { ayesha, bilal, ask, bilals } = await askWithBuddy();
  await cancelAsk(ayesha, ask).throwOnError();
  await deleteAccount(bilal);

  expect(await toldOn(bilals, bilal)).toEqual([]);
});

test('only whoever did the blocking is warned of a Buddy they’ve blocked, without a name', async () => {
  const { ayesha, bilal, ask, bilals } = await askWithBuddy();
  const sara = await personWithPicture({ first_name: 'Sara' });
  const saras = await phoneOf(sara);
  await block(bilal, sara).throwOnError();
  await becomeBuddy(sara, ask, ayesha);

  expect(await toldOn(bilals, bilal)).toEqual([
    {
      title: 'Beginner tennis',
      body: 'Someone you’ve blocked is also in this Ask.',
      data: { person_id: bilal.id, kind: 'Blocked Buddy', ask_id: ask },
    },
  ]);
  expect(await saidOn(saras, sara)).toEqual(['Ayesha accepted your Join Request.']);
});

test('what’s a day late isn’t sent', async () => {
  const { ayesha, bilal, ask, bilals } = await askWithBuddy();
  await cancelAsk(ayesha, ask).throwOnError();

  await setClock('2027-03-02T12:00:00Z');
  expect(await toldOn(bilals, bilal)).toEqual([]);
});
