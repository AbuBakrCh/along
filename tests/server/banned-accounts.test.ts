import { expect, test } from 'vitest';
import {
  accessOf,
  actionsAbout,
  ban,
  connect,
  lift,
  lookUp,
  newAccount,
  noAccess,
  signedInWith,
  suspend,
} from './support/access';
import { postAsk } from './support/asks';
import { accessChanged, hearChanges, hears, peopleIn } from './support/chats';
import { becomeBuddy } from './support/join-requests';
import { deleteAccount, personWithProfile, profileDetails } from './support/people';
import { personWithPicture } from './support/pictures';
import { admin, dismiss, openReportsAbout, reportProfile } from './support/reports';
import { setClock } from './support/stand-ins';

test.each(['google', 'apple'] as const)(
  'someone banned can’t return with the same %s account after deleting theirs',
  async (provider) => {
    const account = newAccount(provider);
    const ayesha = await signedInWith(account);
    const founder = await admin();
    await ban(founder, ayesha).throwOnError();
    await deleteAccount(ayesha);

    const again = await signedInWith(account);

    expect(await accessOf(again)).toMatchObject({ state: 'Banned', reason: 'Threats' });
    expect((await again.rpc('create_my_profile', profileDetails())).error?.message).toBe(noAccess);
    // Nor by deleting that one too.
    await deleteAccount(again);
    expect(await accessOf(await signedInWith(account))).toMatchObject({ state: 'Banned' });
    // The other kind of account may have the same id, by chance.
    const other = provider === 'google' ? 'apple' : 'google';
    expect(await accessOf(await signedInWith({ ...account, provider: other }))).toMatchObject({
      state: 'Allowed',
    });
  },
);

test('a ban covers every account someone has used, even one they only add later', async () => {
  const google = newAccount('google');
  const apple = newAccount('apple');
  const later = newAccount('apple');
  const ayesha = await signedInWith(google);
  await ban(await admin(), ayesha).throwOnError();
  await connect(ayesha, apple);
  await deleteAccount(ayesha);

  const again = await signedInWith(apple);
  expect(await accessOf(again)).toMatchObject({ state: 'Banned' });
  await connect(again, later);
  await deleteAccount(again);
  for (const account of [google, later]) {
    expect(await accessOf(await signedInWith(account))).toMatchObject({ state: 'Banned' });
  }
});

test('deleting an account doesn’t end a suspension early, but it still ends', async () => {
  await setClock('2027-03-01T12:00:00Z');
  const account = newAccount();
  const ayesha = await signedInWith(account);
  await suspend(await admin(), ayesha, { days: 1 }).throwOnError();
  await deleteAccount(ayesha);

  const again = await signedInWith(account);
  expect(await accessOf(again)).toMatchObject({
    state: 'Suspended', ends_at: '2027-03-02T12:00:00+00:00',
  });
  await setClock('2027-03-02T12:00:00Z');
  expect(await accessOf(again)).toMatchObject({ state: 'Allowed' });
});

test('banning someone who deleted their account and came back ends the places they have now', async () => {
  const account = newAccount();
  const ayesha = await signedInWith(account);
  await ayesha.rpc('create_my_profile', profileDetails()).throwOnError();
  const founder = await admin();
  await reportProfile(await personWithProfile(), ayesha).throwOnError();
  await deleteAccount(ayesha);
  const again = await personWithPicture();
  await connect(again, account);
  const hina = await personWithPicture();
  const askId = await postAsk(hina);
  await becomeBuddy(again, askId, hina);
  const heard = await hearChanges(again, again.id);

  // From the report, which is about the account they deleted.
  await ban(founder, ayesha).throwOnError();

  await hears(heard, accessChanged);
  expect(await accessOf(again)).toMatchObject({ state: 'Banned' });
  expect(await peopleIn(hina, askId)).toHaveLength(1);
  await lift(founder, ayesha).throwOnError();
  await hears(heard, accessChanged);
});

test('a ban can be lifted after the account is deleted, or from the new one', async () => {
  const account = newAccount();
  const founder = await admin();
  let person = await signedInWith(account);

  for (const from of ['old', 'new']) {
    await ban(founder, person).throwOnError();
    await deleteAccount(person);
    const again = await signedInWith(account);
    expect(await actionsAbout(founder, again)).toContainEqual(
      expect.objectContaining({ action: 'Ban person' }),
    );

    await lift(founder, from === 'old' ? person : again).throwOnError();

    expect(await accessOf(again)).toMatchObject({ state: 'Allowed' });
    await again.rpc('create_my_profile', profileDetails()).throwOnError();
    person = again;
  }
});

test('someone reported can still be banned after deleting their account, until the report is closed', async () => {
  const account = newAccount();
  const founder = await admin();
  const reported = async () => {
    const ayesha = await personWithProfile();
    await connect(ayesha, account);
    await reportProfile(await personWithProfile(), ayesha).throwOnError();
    await deleteAccount(ayesha);
    const [{ report_id }] = await openReportsAbout(founder, ayesha);
    return { ayesha, report_id };
  };

  const first = await reported();
  await dismiss(founder, first.report_id).throwOnError();
  expect((await ban(founder, first.ayesha)).error?.message).toBe('There’s no such person.');

  const second = await reported();
  expect(await lookUp(founder, second.ayesha)).toMatchObject({ email: null, state: 'Allowed' });
  const again = await signedInWith(account);
  expect(await accessOf(again)).toMatchObject({ state: 'Allowed' });
  await ban(founder, second.ayesha, { reportId: second.report_id }).throwOnError();
  expect(await accessOf(again)).toMatchObject({ state: 'Banned' });
});

test('someone who wasn’t banned can start again with the same account', async () => {
  const account = newAccount();
  await deleteAccount(await signedInWith(account));

  const again = await signedInWith(account);

  expect(await accessOf(again)).toMatchObject({ state: 'Allowed' });
  await again.rpc('create_my_profile', profileDetails()).throwOnError();
});

test('an admin can’t be banned through an account they used before', async () => {
  const account = newAccount();
  const founder = await admin();
  const before = await personWithProfile();
  await connect(before, account);
  await reportProfile(await personWithProfile(), before).throwOnError();
  await deleteAccount(before);
  await connect(founder, account);

  expect((await ban(founder, before)).error?.message).toMatch(/^Admins can’t be suspended or banned/);
  expect(await accessOf(founder)).toMatchObject({ state: 'Allowed' });
});
