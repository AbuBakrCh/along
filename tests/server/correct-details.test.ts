import { expect, test, vi } from 'vitest';
import { actionsAbout, correct, lookUp } from './support/access';
import { inFeed, postAsk, underMyAsks } from './support/asks';
import { chatFor } from './support/chats';
import { accept, askToJoin, becomeBuddy, receivedBy, sentBy } from './support/join-requests';
import { deleteAccount, personWithProfile, signedInPerson, type Person } from './support/people';
import { personWithPicture } from './support/pictures';
import { admin, openReportsAbout, reportProfile } from './support/reports';
import { setClock } from './support/stand-ins';

// Some people here need a picture, and the first one the server makes is slow.
vi.setConfig({ testTimeout: 60_000 });

const detailsOf = async (person: Person) => {
  const { date_of_birth, gender } = (
    await person.rpc('get_my_profile').single().throwOnError()
  ).data;
  return { date_of_birth, gender };
};

test('an admin can correct a date of birth, a gender or both, which is recorded', async () => {
  const ayesha = await personWithProfile({ date_of_birth: '1999-06-15', gender: 'Woman' });
  const founder = await admin();

  await correct(founder, ayesha, { date_of_birth: '1989-06-15' }).throwOnError();
  expect(await detailsOf(ayesha)).toEqual({ date_of_birth: '1989-06-15', gender: 'Woman' });
  await correct(founder, ayesha, { gender: 'Other' }).throwOnError();
  expect(await detailsOf(ayesha)).toEqual({ date_of_birth: '1989-06-15', gender: 'Other' });
  await correct(
    founder, ayesha, { date_of_birth: '1990-01-01', gender: 'Man' }, { reason: 'Both wrong' },
  ).throwOnError();
  expect(await lookUp(founder, ayesha)).toMatchObject({ date_of_birth: '1990-01-01', gender: 'Man' });

  const actions = await actionsAbout(founder, ayesha);
  expect(actions).toHaveLength(3);
  expect(actions[0]).toMatchObject({
    action: 'Correct details',
    reason: 'Both wrong',
    admin_id: founder.id,
    changes: {
      date_of_birth: { from: '1989-06-15', to: '1990-01-01' },
      gender: { from: 'Other', to: 'Man' },
    },
  });
  expect(actions[1].changes).toEqual({ gender: { from: 'Woman', to: 'Other' } });
});

test('a correction can’t make anyone under 18, and needs a reason and something to correct', async () => {
  await setClock('2027-03-01T12:00:00Z');
  const ayesha = await personWithProfile({ date_of_birth: '1999-06-15', gender: 'Woman' });
  const founder = await admin();
  const refusal = async (...details: Parameters<typeof correct> extends [unknown, unknown, ...infer Rest] ? Rest : never) =>
    (await correct(founder, ayesha, ...details)).error?.message;

  expect(await refusal({ date_of_birth: '2009-03-02' })).toBe(
    'That would make them under 18. Ban them instead if it’s right.',
  );
  expect(await refusal({ date_of_birth: '1850-01-01' })).toBe('Enter their real date of birth.');
  expect(await refusal({ date_of_birth: '2030-01-01' })).toBe('Enter their real date of birth.');
  expect(await refusal({})).toBe('There’s nothing to correct.');
  expect(await refusal({ date_of_birth: '1999-06-15', gender: 'Woman' })).toBe(
    'There’s nothing to correct.',
  );
  expect(await refusal({ gender: 'Man' }, { reason: ' ' })).toBe('Say why.');
  expect((await correct(founder, await signedInPerson(), { gender: 'Man' })).error?.message).toBe(
    'They don’t have a profile.',
  );
  expect(await detailsOf(ayesha)).toEqual({ date_of_birth: '1999-06-15', gender: 'Woman' });
  expect(await actionsAbout(founder, ayesha)).toEqual([]);

  await correct(founder, ayesha, { date_of_birth: '2009-03-01' }).throwOnError();
});

test('correcting a gender cancels their own Same-gender Asks, and no others', async () => {
  const ayesha = await personWithPicture({ gender: 'Woman' });
  const hina = await personWithPicture({ gender: 'Woman' });
  const bilal = await personWithPicture({ gender: 'Man' });
  const founder = await admin();
  const women = await postAsk(ayesha, { same_gender: true });
  const anyone = await postAsk(ayesha);
  await becomeBuddy(hina, women, ayesha);

  // Their age has nothing to do with it.
  await correct(founder, ayesha, { date_of_birth: '1990-01-01' }).throwOnError();
  expect(await underMyAsks(ayesha, women)).toMatchObject({ status: 'Active' });
  await correct(founder, ayesha, { gender: 'Man' }).throwOnError();

  expect(await underMyAsks(ayesha, women)).toMatchObject({ status: 'Cancelled' });
  expect(await underMyAsks(ayesha, anyone)).toMatchObject({ status: 'Active' });
  expect(await sentBy(hina)).toMatchObject([{ ask_id: women, ask_status: 'Cancelled' }]);
  expect(await inFeed(bilal, women)).toBeUndefined();
});

test('correcting details ends places and Join Requests in Asks they don’t let someone into', async () => {
  const hina = await personWithPicture({ gender: 'Woman' });
  const ayesha = await personWithPicture({ gender: 'Woman', date_of_birth: '1999-06-15' });
  const founder = await admin();
  const women = await postAsk(hina, { same_gender: true });
  const young = await postAsk(hina, { youngest_age: 18, oldest_age: 35 });
  const anyone = await postAsk(hina);
  for (const askId of [women, young, anyone]) await becomeBuddy(ayesha, askId, hina);
  const sara = await personWithPicture({ gender: 'Woman' });
  const moreWomen = await postAsk(sara, { same_gender: true });
  const waiting = await askToJoin(ayesha, moreWomen);
  const inChats = async () =>
    Promise.all([women, young, anyone].map(async (id) => (await chatFor(ayesha, id)) !== null));
  expect(await inChats()).toEqual([true, true, true]);

  await correct(founder, ayesha, { gender: 'Man' }).throwOnError();
  expect(await inChats()).toEqual([false, true, true]);
  expect(await inFeed(ayesha, women)).toBeUndefined();
  expect(await receivedBy(sara)).toEqual([]);
  expect((await accept(sara, waiting)).error?.message).toBe('This Join Request was withdrawn.');
  // As if they had left, so there's room for someone else.
  expect(await underMyAsks(hina, women)).toMatchObject({ spots_left: 1 });

  await correct(founder, ayesha, { date_of_birth: '1970-06-15' }).throwOnError();
  expect(await inChats()).toEqual([false, false, true]);

  // Put right again, they can ask to join again.
  await correct(founder, ayesha, { gender: 'Woman', date_of_birth: '1999-06-15' }).throwOnError();
  await becomeBuddy(ayesha, women, hina);
});

test('correcting details leaves someone in the chats of One-off Asks that are over', async () => {
  await setClock('2027-03-01T12:00:00Z');
  const hina = await personWithPicture({ gender: 'Woman' });
  const ayesha = await personWithPicture({ gender: 'Woman' });
  const askId = await postAsk(hina, {
    kind: 'One-off', starts_at: '2027-03-02T12:00:00Z', same_gender: true,
  });
  await becomeBuddy(ayesha, askId, hina);
  await setClock('2027-03-09T12:00:00Z');

  await correct(await admin(), ayesha, { gender: 'Other' }).throwOnError();

  expect(await chatFor(ayesha, askId)).not.toBeNull();
});

test('what was corrected isn’t kept once someone deletes their account', async () => {
  const ayesha = await personWithProfile({ gender: 'Woman' });
  const founder = await admin();
  // An open report, so that an admin can still look them up.
  await reportProfile(await personWithProfile(), ayesha).throwOnError();
  await correct(founder, ayesha, { gender: 'Man' }).throwOnError();

  await deleteAccount(ayesha);

  expect(await actionsAbout(founder, ayesha)).toMatchObject([
    { action: 'Correct details', reason: 'Typed it wrongly', changes: null },
  ]);
});

test('correcting details leaves the place of someone who had only grown too old for it', async () => {
  await setClock('2027-03-01T12:00:00Z');
  const hina = await personWithPicture();
  const ayesha = await personWithPicture({ date_of_birth: '1997-03-02' });
  const founder = await admin();
  const askId = await postAsk(hina, { youngest_age: 18, oldest_age: 29 });
  await becomeBuddy(ayesha, askId, hina);
  await setClock('2027-03-02T12:00:00Z');

  await correct(founder, ayesha, { date_of_birth: '1996-03-02' }).throwOnError();

  expect(await chatFor(ayesha, askId)).not.toBeNull();
});

test('a correction can close the report it’s for', async () => {
  const ayesha = await personWithProfile({ gender: 'Woman' });
  const founder = await admin();
  await reportProfile(await personWithProfile(), ayesha, { reason: 'False age or gender' }).throwOnError();
  const [{ report_id }] = await openReportsAbout(founder, ayesha);

  await correct(founder, ayesha, { gender: 'Man' }, { reportId: report_id }).throwOnError();

  expect(await openReportsAbout(founder, ayesha)).toEqual([]);
});
