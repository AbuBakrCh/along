import { expect, test, vi } from 'vitest';
import { suspend } from './support/access';
import { cancelAsk, editAsk, postAsk, underMyAsks } from './support/asks';
import { accept, askToJoin, becomeBuddy, leave, remove } from './support/join-requests';
import { phoneOf, pushServiceSays, saidOn, toldOn } from './support/notifications';
import type { Person } from './support/people';
import { personWithPicture } from './support/pictures';
import { admin, dismiss, openReportsAbout, removeAsk, reportedBy, restoreAsk } from './support/reports';
import { setClock, waitOfLastPush } from './support/stand-ins';

vi.setConfig({ testTimeout: 60_000 });

/** A moment on the day of most Asks here. Lahore is 5 hours ahead. */
const at = (time: string) => `2027-03-01T${time}:00Z`;
const startsAt = (time: string) => ({ kind: 'One-off', starts_at: at(time) }) as const;
const starting = (time: string) => `Coming up: this Ask starts at ${time}.`;
/** Posted or renewed at noon on 1 March. */
const expiring = 'This Ask expires on Monday 15 March at 5:00 pm. Renew it to keep it going.';

/** Ayesha's Ask, posted at noon, with Bilal as a Buddy. Each has a phone that has had nothing yet. */
async function askWithBuddy(details: Parameters<typeof postAsk>[1] = startsAt('18:00')) {
  await setClock(at('12:00'));
  const ayesha = await personWithPicture();
  const bilal = await personWithPicture({ first_name: 'Bilal' });
  const ask = await postAsk(ayesha, details);
  const request = await becomeBuddy(bilal, ask, ayesha);
  // Without a phone yet, what is due goes nowhere.
  await saidOn('', ayesha);
  await saidOn('', bilal);
  const [ayeshas, bilals] = [await phoneOf(ayesha), await phoneOf(bilal)];
  return {
    ayesha, bilal, ask, request, ayeshas, bilals,
    /** What the Asker and the Buddy have been told so far. */
    said: async () => [await saidOn(ayeshas, ayesha), await saidOn(bilals, bilal)],
  };
}

/** Someone's Ongoing Ask, posted at noon, and a phone that has had nothing yet. */
async function ongoingAsk() {
  await setClock(at('12:00'));
  const ayesha = await personWithPicture();
  return { ayesha, ask: await postAsk(ayesha), ayeshas: await phoneOf(ayesha) };
}

const renew = (asker: Person, ask_id: string) => asker.rpc('renew_ask', { ask_id }).throwOnError();
const close = (asker: Person, ask_id: string) => asker.rpc('close_ask', { ask_id }).throwOnError();

test('an Asker and a Buddy are reminded once, 2 hours before a One-off Ask, without its meeting point', async () => {
  const { ayesha, bilal, ask, ayeshas, bilals } = await askWithBuddy({
    ...startsAt('19:30'), meeting_point: 'Gate 1',
  });
  const people = [[ayesha, ayeshas], [bilal, bilals]] as const;

  await setClock('2027-03-01T17:29:59Z');
  for (const [person, phone] of people) expect(await toldOn(phone, person)).toEqual([]);
  for (const moment of [at('17:30'), at('18:30')]) {
    await setClock(moment);
    for (const [person, phone] of people) {
      expect(await toldOn(phone, person)).toEqual([
        {
          title: 'Beginner tennis',
          body: 'Coming up: this Ask starts at 12:30 am.',
          data: { person_id: person.id, kind: 'Ask starting', ask_id: ask },
        },
      ]);
    }
  }
});

test('someone accepted less than 2 hours ahead is reminded at once, after hearing they’re accepted', async () => {
  await setClock(at('12:00'));
  const ayesha = await personWithPicture();
  const bilal = await personWithPicture();
  const [ayeshas, bilals] = [await phoneOf(ayesha), await phoneOf(bilal)];
  const ask = await postAsk(ayesha, startsAt('18:00'));
  const request = await askToJoin(bilal, ask);
  await setClock(at('16:30'));
  const toAsker = ['Ayesha wants to join.', starting('11:00 pm')];
  expect(await saidOn(ayeshas, ayesha)).toEqual(toAsker);
  await accept(ayesha, request).throwOnError();

  const toBuddy = ['Ayesha accepted your Join Request.', starting('11:00 pm')];
  expect(await saidOn(bilals, bilal)).toEqual(toBuddy);
  await setClock(at('17:59'));
  expect(await saidOn(bilals, bilal)).toEqual(toBuddy);
  expect(await saidOn(ayeshas, ayesha)).toEqual(toAsker);
});

test('someone who leaves and is accepted again isn’t reminded twice', async () => {
  const { ayesha, bilal, ask, said } = await askWithBuddy();
  await setClock(at('16:00'));
  const once = [[starting('11:00 pm')], [starting('11:00 pm')]];
  expect(await said()).toEqual(once);
  await leave(bilal, ask).throwOnError();
  await becomeBuddy(bilal, ask, ayesha);

  const [, toBuddy] = await said();
  expect(toBuddy).toEqual([starting('11:00 pm'), 'Ayesha accepted your Join Request.']);
});

test('an Asker who posts an Ask less than 2 hours ahead isn’t reminded of it', async () => {
  await setClock(at('16:30'));
  const ayesha = await personWithPicture();
  const phone = await phoneOf(ayesha);
  await postAsk(ayesha, startsAt('18:00'));

  expect(await saidOn(phone, ayesha)).toEqual([]);
  await setClock(at('17:30'));
  expect(await saidOn(phone, ayesha)).toEqual([]);
});

test('an Ask that’s moved reminds of its new time, and not its old one', async () => {
  const { ayesha, ask, said } = await askWithBuddy();
  await editAsk(ayesha, ask, startsAt('20:00'));
  await setClock(at('16:00'));
  expect(await said()).toEqual([[], ['Ayesha changed the time.']]);

  await setClock(at('18:00'));
  expect(await said()).toEqual([
    [starting('1:00 am')], ['Ayesha changed the time.', starting('1:00 am')],
  ]);
});

test('an Ask moved after its reminder reminds of the new time, but never twice of the same one', async () => {
  const { ayesha, ask, said } = await askWithBuddy();
  await setClock(at('16:00'));
  await said();
  await editAsk(ayesha, ask, startsAt('20:00'));
  await editAsk(ayesha, ask, startsAt('18:00'));
  await setClock(at('16:10'));
  expect(await said()).toEqual([[starting('11:00 pm')], [starting('11:00 pm')]]);

  await editAsk(ayesha, ask, startsAt('20:00'));
  await setClock(at('18:00'));
  expect(await said()).toEqual([
    [starting('11:00 pm'), starting('1:00 am')],
    [starting('11:00 pm'), 'Ayesha changed the time.', starting('1:00 am')],
  ]);
});

test('an Ask moved to less than 2 hours ahead reminds everyone once its edits are over', async () => {
  const { ayesha, ask, said } = await askWithBuddy();
  await editAsk(ayesha, ask, startsAt('13:00'));
  await editAsk(ayesha, ask, startsAt('13:30'));
  expect(await said()).toEqual([[], []]);

  await setClock(at('12:02'));
  const [toAsker, toBuddy] = await said();
  expect(toAsker).toEqual([starting('6:30 pm')]);
  expect(toBuddy?.sort()).toEqual(['Ayesha changed the time.', starting('6:30 pm')]);
});

test('an Ask moved by mistake, and back once its reminder was due, still reminds everyone', async () => {
  const { ayesha, ask, said } = await askWithBuddy();
  await setClock(at('15:59'));
  await editAsk(ayesha, ask, startsAt('20:00'));
  await setClock(at('16:01'));
  await said();
  await editAsk(ayesha, ask, startsAt('18:00'));

  await setClock(at('16:03'));
  const [toAsker, toBuddy] = await said();
  expect(toAsker).toEqual([starting('11:00 pm')]);
  expect(toBuddy).toContain(starting('11:00 pm'));
});

test('an edit that leaves the time alone doesn’t remind again', async () => {
  const { ayesha, ask, said } = await askWithBuddy();
  await setClock(at('16:00'));
  await said();
  await editAsk(ayesha, ask, { ...startsAt('18:00'), details: 'Bring water' });

  await setClock(at('16:02'));
  expect(await said()).toEqual([
    [starting('11:00 pm')], [starting('11:00 pm'), 'Ayesha changed the details.'],
  ]);
});

test('nobody is reminded of a cancelled or removed Ask, or one they’re no longer in', async () => {
  const cancelled = await askWithBuddy();
  const removed = await askWithBuddy();
  const left = await askWithBuddy();
  const putOut = await askWithBuddy();
  await cancelAsk(cancelled.ayesha, cancelled.ask).throwOnError();
  await removeAsk(await admin(), removed.ask).throwOnError();
  await leave(left.bilal, left.ask).throwOnError();
  await remove(putOut.ayesha, putOut.request).throwOnError();

  await setClock(at('16:00'));
  expect(await cancelled.said()).toEqual([[], ['Ayesha cancelled this Ask.']]);
  expect(await removed.said()).toEqual([[], ['Along removed this Ask.']]);
  expect(await left.said()).toEqual([[starting('11:00 pm')], []]);
  expect(await putOut.said()).toEqual([
    [starting('11:00 pm')], ['Ayesha removed you from this Ask.'],
  ]);
});

test('an Ask restored after its reminder was due still reminds everyone', async () => {
  const { ask, said } = await askWithBuddy();
  const founder = await admin();
  await removeAsk(founder, ask).throwOnError();
  await setClock(at('16:30'));
  expect(await said()).toEqual([[], ['Along removed this Ask.']]);
  await restoreAsk(founder, ask).throwOnError();

  const [toAsker, toBuddy] = await said();
  expect(toAsker).toEqual([starting('11:00 pm')]);
  expect(toBuddy?.slice(1).sort()).toEqual([
    'Along restored this Ask, so it’s back on.', starting('11:00 pm'),
  ]);
});

test('a closed or hidden One-off Ask still reminds those in it, but not an Asker with nobody coming', async () => {
  const closed = await askWithBuddy();
  const hidden = await askWithBuddy();
  const alone = await askWithBuddy();
  await close(closed.ayesha, closed.ask);
  await reportedBy(3, hidden.ask);
  expect((await underMyAsks(hidden.ayesha, hidden.ask))?.status).toBe('Hidden');
  await close(alone.ayesha, alone.ask);
  await leave(alone.bilal, alone.ask).throwOnError();

  await setClock(at('16:00'));
  const both = [[starting('11:00 pm')], [starting('11:00 pm')]];
  expect(await closed.said()).toEqual(both);
  expect(await hidden.said()).toEqual(both);
  expect(await alone.said()).toEqual([[], []]);
});

test('someone suspended isn’t reminded', async () => {
  const { ayesha, bilal, said } = await askWithBuddy();
  const founder = await admin();
  await suspend(founder, bilal).throwOnError();
  await suspend(founder, ayesha).throwOnError();

  await setClock(at('16:00'));
  expect(await said()).toEqual([[], []]);
});

test('a reminder that’s late isn’t sent once the Ask has started, and waits no longer for a phone', async () => {
  const late = await askWithBuddy();
  const { bilal, bilals, ...waiting } = await askWithBuddy();
  await pushServiceSays(bilals, 'send', { status: 503 });
  await setClock(at('17:59'));
  await waiting.said();
  await waiting.said();
  expect(await waitOfLastPush(bilals)).toBe(60);
  await pushServiceSays(bilals, 'send', null);

  await setClock(at('18:00'));
  expect(await late.said()).toEqual([[], []]);
  // The one try, which the push service didn't take.
  expect(await saidOn(bilals, bilal)).toHaveLength(1);
});

test('an Asker is reminded once, 2 days before an Ongoing Ask expires, and can renew it then', async () => {
  const { ayesha, ask, ayeshas } = await ongoingAsk();
  await setClock('2027-03-13T11:59:59Z');
  expect(await toldOn(ayeshas, ayesha)).toEqual([]);

  await setClock('2027-03-13T12:00:00Z');
  const told = [
    {
      title: 'Beginner tennis',
      body: expiring,
      data: { person_id: ayesha.id, kind: 'Ask expiring', ask_id: ask },
    },
  ];
  expect(await toldOn(ayeshas, ayesha)).toEqual(told);
  await renew(ayesha, ask);
  expect(await underMyAsks(ayesha, ask)).toMatchObject({
    status: 'Active', expires_at: '2027-03-27T12:00:00+00:00',
  });
  await setClock('2027-03-15T12:00:00Z');
  expect(await toldOn(ayeshas, ayesha)).toEqual(told);

  await setClock('2027-03-25T12:00:00Z');
  expect((await saidOn(ayeshas, ayesha)).slice(1)).toEqual([
    'This Ask expires on Saturday 27 March at 5:00 pm. Renew it to keep it going.',
  ]);
});

test('an Ongoing Ask renewed several times reminds only of its last expiry', async () => {
  const { ayesha, ask, ayeshas } = await ongoingAsk();
  for (const moment of ['2027-03-02T12:00:00Z', '2027-03-03T12:00:00Z']) {
    await setClock(moment);
    await renew(ayesha, ask);
  }

  await setClock('2027-03-14T12:00:00Z');
  expect(await saidOn(ayeshas, ayesha)).toEqual([]);
  await setClock('2027-03-15T12:00:00Z');
  expect(await saidOn(ayeshas, ayesha)).toEqual([
    'This Ask expires on Wednesday 17 March at 5:00 pm. Renew it to keep it going.',
  ]);
});

test('only its Asker is reminded that an Ongoing Ask expires', async () => {
  const { said } = await askWithBuddy({});
  await setClock('2027-03-13T12:00:00Z');
  expect(await said()).toEqual([[expiring], []]);
});

test('an Ongoing Ask that’s closed, cancelled, removed or now One-off doesn’t say it expires', async () => {
  const [closed, cancelled, removed, changed] = [
    await ongoingAsk(), await ongoingAsk(), await ongoingAsk(), await ongoingAsk(),
  ];
  await close(closed.ayesha, closed.ask);
  await cancelAsk(cancelled.ayesha, cancelled.ask).throwOnError();
  await removeAsk(await admin(), removed.ask).throwOnError();
  await editAsk(changed.ayesha, changed.ask, { kind: 'One-off', starts_at: '2027-03-20T12:00:00Z' });

  await setClock('2027-03-13T12:00:00Z');
  for (const { ayesha, ayeshas } of [closed, cancelled, removed, changed]) {
    expect(await saidOn(ayeshas, ayesha)).toEqual([]);
  }
  await setClock('2027-03-20T10:00:00Z');
  expect(await saidOn(changed.ayeshas, changed.ayesha)).toEqual([starting('5:00 pm')]);
});

test('a hidden Ongoing Ask says that it expires only once it’s shown again', async () => {
  const { ayesha, ask, ayeshas } = await ongoingAsk();
  await reportedBy(3, ask);
  await setClock('2027-03-13T12:00:00Z');
  expect(await saidOn(ayeshas, ayesha)).toEqual([]);

  const founder = await admin();
  for (const { report_id } of await openReportsAbout(founder, ayesha)) {
    await dismiss(founder, report_id).throwOnError();
  }
  expect(await saidOn(ayeshas, ayesha)).toEqual([expiring]);
});
