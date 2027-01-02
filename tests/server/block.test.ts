import { expect, test, vi } from 'vitest';
import { block, blockedBy, profileFor, unblock } from './support/blocks';
import { personWithProfile, signedInPerson, signedOutPerson } from './support/people';
import { confirmNumber } from './support/phones';
import { setClock } from './support/stand-ins';

vi.setConfig({ testTimeout: 60_000 });

const noProfile = 'This profile isn’t available.';

test('blocking someone hides each person’s profile from the other, until they’re unblocked', async () => {
  const ayesha = await personWithProfile();
  const bilal = await personWithProfile();
  const hina = await personWithProfile();

  await block(ayesha, bilal).throwOnError();

  expect(await profileFor(ayesha, bilal)).toBeNull();
  expect(await profileFor(bilal, ayesha)).toBeNull();
  for (const person of [ayesha, bilal]) {
    expect(await profileFor(hina, person)).not.toBeNull();
    expect(await profileFor(person, hina)).not.toBeNull();
    expect(await profileFor(person, person)).not.toBeNull();
  }

  await unblock(ayesha, bilal).throwOnError();

  expect(await profileFor(ayesha, bilal)).not.toBeNull();
  expect(await profileFor(bilal, ayesha)).not.toBeNull();
});

test('someone sees whom they have blocked, latest first, and nobody sees who blocked them', async () => {
  const ayesha = await personWithProfile();
  const bilal = await personWithProfile({ first_name: 'Bilal' });
  const hina = await personWithProfile({ first_name: 'Hina' });
  await confirmNumber(hina);
  await setClock('2027-03-01T12:00:00Z');
  await block(ayesha, bilal).throwOnError();
  await setClock('2027-03-02T12:00:00Z');
  await block(ayesha, hina).throwOnError();

  expect(await blockedBy(ayesha)).toEqual([
    { person_id: hina.id, first_name: 'Hina', is_verified: true },
    { person_id: bilal.id, first_name: 'Bilal', is_verified: false },
  ]);
  expect(await blockedBy(bilal)).toEqual([]);

  await unblock(ayesha, hina).throwOnError();
  expect(await blockedBy(ayesha)).toMatchObject([{ person_id: bilal.id }]);
});

test('blocking and unblocking can be repeated', async () => {
  const ayesha = await personWithProfile();
  const bilal = await personWithProfile();

  await unblock(ayesha, bilal).throwOnError();
  await block(ayesha, bilal).throwOnError();
  await block(ayesha, bilal).throwOnError();
  expect(await blockedBy(ayesha)).toHaveLength(1);
  await unblock(ayesha, bilal).throwOnError();
  await unblock(ayesha, bilal).throwOnError();
  expect(await blockedBy(ayesha)).toEqual([]);
});

test('someone blocked can’t undo it, or learn of it by blocking back', async () => {
  const ayesha = await personWithProfile();
  const bilal = await personWithProfile();
  await block(ayesha, bilal).throwOnError();

  // Just as for someone who isn't on Along.
  for (const id of [ayesha.id, crypto.randomUUID()]) {
    expect((await block(bilal, { id })).error?.message).toBe(noProfile);
    expect((await unblock(bilal, { id })).error).toBeNull();
  }

  expect(await blockedBy(bilal)).toEqual([]);
  expect(await profileFor(bilal, ayesha)).toBeNull();
});

test('only one of two people who block each other at the same moment does', async () => {
  const ayesha = await personWithProfile();
  const bilal = await personWithProfile();

  const answers = await Promise.all([block(ayesha, bilal), block(bilal, ayesha)]);

  expect(answers.map(({ error }) => error?.message).filter(Boolean)).toEqual([noProfile]);
  expect([...(await blockedBy(ayesha)), ...(await blockedBy(bilal))]).toHaveLength(1);
});

test('blocking needs a profile, and nobody can block themselves', async () => {
  const ayesha = await personWithProfile();
  const withoutProfile = await signedInPerson();

  expect((await block(ayesha, ayesha)).error?.message).toBe('You can’t block yourself.');
  expect((await block(withoutProfile, ayesha)).error?.message).toBe('Create your profile first.');
  expect((await block(ayesha, withoutProfile)).error?.message).toBe(noProfile);
  for (const call of [block, unblock]) {
    expect((await call(signedOutPerson(), ayesha)).error?.message).toMatch(/permission denied/);
  }
});

test('nobody can go around the app to read or change who has blocked whom', async () => {
  const ayesha = await personWithProfile();
  const bilal = await personWithProfile();
  await block(ayesha, bilal).throwOnError();

  for (const person of [signedOutPerson(), bilal, ayesha]) {
    const read = await person.from('blocks').select();
    const added = await person.from('blocks').insert({ blocker_id: bilal.id, blocked_id: ayesha.id });
    const removed = await person.from('blocks').delete().eq('blocker_id', ayesha.id);
    for (const { error } of [read, added, removed]) {
      expect(error?.message).toMatch(/permission denied/);
    }
  }
});
