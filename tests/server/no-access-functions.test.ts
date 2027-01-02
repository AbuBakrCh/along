import { expect, test, vi } from 'vitest';
import { ban, lift, noAccess, suspend } from './support/access';
import { addPicture, myPictureId, personWithPicture, removePicture } from './support/pictures';
import { askForCode, enterCode, myNumber, newNumber, confirmNumber, wrongCode } from './support/phones';
import { deleteAccount, personWithProfile } from './support/people';
import { admin } from './support/reports';

// Changing a picture can be slow.
vi.setConfig({ testTimeout: 60_000 });

test('someone suspended or banned can’t change their picture or phone number', async () => {
  const ayesha = await personWithPicture();
  const founder = await admin();
  const pictureId = await myPictureId(ayesha);
  // On its way when they lose access.
  expect(await askForCode(ayesha, newNumber())).toBeNull();

  for (const restrict of [suspend, ban]) {
    await restrict(founder, ayesha).throwOnError();
    expect(await addPicture(ayesha)).toBe(noAccess);
    expect(await removePicture(ayesha)).toBe(noAccess);
    expect(await askForCode(ayesha, newNumber())).toBe(noAccess);
    expect(await enterCode(ayesha)).toBe(noAccess);
  }

  await lift(founder, ayesha).throwOnError();
  expect(await myPictureId(ayesha)).toBe(pictureId);
  expect(await myNumber(ayesha)).toBeNull();
});

test('the phone number of someone banned can’t be used again until the ban is lifted', async () => {
  const ayesha = await personWithProfile();
  const number = await confirmNumber(ayesha);
  const founder = await admin();
  await ban(founder, ayesha).throwOnError();
  await deleteAccount(ayesha);
  const bilal = await personWithProfile();

  expect(await askForCode(bilal, number)).toBeNull();
  // Only whoever has the phone finds out.
  expect(await enterCode(bilal, wrongCode)).toMatch(/isn’t right/);
  expect(await enterCode(bilal)).toBe('That number can’t be used on Along.');
  expect(await myNumber(bilal)).toBeNull();

  await lift(founder, ayesha).throwOnError();
  expect(await enterCode(bilal)).toBeNull();
  expect(await myNumber(bilal)).toBe(number);
});

test('the phone number of someone who wasn’t banned can be used again', async () => {
  const ayesha = await personWithProfile();
  const number = await confirmNumber(ayesha);
  await deleteAccount(ayesha);
  const bilal = await personWithProfile();

  expect(await askForCode(bilal, number)).toBeNull();
  expect(await enterCode(bilal)).toBeNull();
});
