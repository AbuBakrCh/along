import sharp from 'sharp';
import { expect, test, vi } from 'vitest';
import { personWithProfile, signedInPerson, signedOutPerson, type Person } from './support/people';
import {
  addPicture,
  copyOf,
  isStored,
  myPictureId,
  photoFromPhone,
  removePicture,
} from './support/pictures';

// The server downloads its image tools the first time it's given a picture.
vi.setConfig({ testTimeout: 60_000 });

test('someone who adds a picture gets back a small low-quality copy and a full-size one', async () => {
  const ayesha = await personWithProfile();
  expect(await myPictureId(ayesha)).toBeNull();

  expect(await addPicture(ayesha)).toBeNull();

  const pictureId = await myPictureId(ayesha);
  const small = await copyOf('small', pictureId, ayesha);
  const full = await copyOf('full', pictureId, ayesha);
  expect(await sharp(small!).metadata()).toMatchObject({ format: 'jpeg', width: 160, height: 160 });
  expect(await sharp(full!).metadata()).toMatchObject({ format: 'jpeg', width: 900, height: 1200 });
  expect(small!.length).toBeLessThan(10_000);
});

test('both copies are upright and say nothing about where the picture was taken', async () => {
  const photo = await photoFromPhone();
  expect((await sharp(photo).metadata()).exif?.includes('Test phone')).toBe(true);
  const ayesha = await personWithProfile();

  await addPicture(ayesha, photo);

  const pictureId = await myPictureId(ayesha);
  for (const size of ['small', 'full'] as const) {
    const copy = (await copyOf(size, pictureId, ayesha))!;
    const { exif, xmp, iptc, orientation } = await sharp(copy).metadata();
    expect({ exif, xmp, iptc, orientation }).toEqual({});
    const { data, info } = await sharp(copy).raw().toBuffer({ resolveWithObject: true });
    const [red, , blue] = data.subarray(0, 3);
    const [lastRed, , lastBlue] = data.subarray(data.length - info.channels);
    expect(red).toBeGreaterThan(blue + 100);
    expect(lastBlue).toBeGreaterThan(lastRed + 100);
  }
});

/** The id other people get for someone's picture. */
async function pictureIdSeenBy(viewer: Person, person: Person) {
  const { data } = await viewer.rpc('get_profile', { person_id: person.id }).single().throwOnError();
  return data.picture_id;
}

test('someone gets small copies of others’ pictures only while they have their own', async () => {
  const ayesha = await personWithProfile();
  await addPicture(ayesha);
  const pictureId = await myPictureId(ayesha);
  const bilal = await personWithProfile();

  expect(await pictureIdSeenBy(bilal, ayesha)).toBeNull();
  expect(await copyOf('small', pictureId, bilal)).toBeNull();

  await addPicture(bilal);
  expect(await pictureIdSeenBy(bilal, ayesha)).toBe(pictureId);
  expect(await copyOf('small', pictureId, bilal)).toEqual(await copyOf('small', pictureId, ayesha));

  expect(await removePicture(bilal)).toBeNull();
  expect(await myPictureId(bilal)).toBeNull();
  expect(await pictureIdSeenBy(bilal, ayesha)).toBeNull();
  expect(await copyOf('small', pictureId, bilal)).toBeNull();
});

test('nobody gets the full-size copy of a picture but its owner, unless they’re in the same Ask', async () => {
  const ayesha = await personWithProfile();
  const bilal = await personWithProfile();
  await addPicture(ayesha);
  await addPicture(bilal);
  const pictureId = await myPictureId(ayesha);

  expect(await copyOf('full', pictureId, ayesha)).not.toBeNull();
  for (const person of [bilal, await personWithProfile(), await signedInPerson(), signedOutPerson()]) {
    expect(await copyOf('full', pictureId, person)).toBeNull();
  }
});

test('nobody can go around the app to browse, share, add or remove picture files', async () => {
  const ayesha = await personWithProfile();
  await addPicture(ayesha);
  const pictureId = await myPictureId(ayesha);
  const file = `small/${pictureId}.jpg`;
  const bilal = await personWithProfile();
  await addPicture(bilal);

  for (const person of [ayesha, bilal, signedOutPerson()]) {
    const pictures = person.storage.from('pictures');
    expect((await pictures.list('small')).data ?? []).toEqual([]);
    expect((await pictures.createSignedUrl(file, 60)).error).not.toBeNull();
    expect((await pictures.upload('small/mine.jpg', await photoFromPhone())).error).not.toBeNull();
    expect((await pictures.update(file, await photoFromPhone())).error).not.toBeNull();
    expect((await pictures.copy(file, 'small/copy.jpg')).error).not.toBeNull();
    await pictures.remove([file]);
    const started = await person.rpc('start_picture', { person_id: ayesha.id });
    expect(started.error?.message).toMatch(/permission denied/);
    const set = await person.rpc('set_picture', { person_id: ayesha.id });
    expect(set.error?.message).toMatch(/permission denied/);
  }
  expect(await copyOf('small', pictureId, ayesha)).not.toBeNull();
});

test('replaced and removed pictures are deleted from storage', async () => {
  const ayesha = await personWithProfile();
  await addPicture(ayesha);
  const first = await myPictureId(ayesha);
  expect(await isStored(first)).toEqual({ small: true, full: true });

  await addPicture(ayesha);
  const second = await myPictureId(ayesha);
  expect(second).not.toBe(first);
  expect(await isStored(first)).toEqual({ small: false, full: false });
  expect(await isStored(second)).toEqual({ small: true, full: true });

  await removePicture(ayesha);
  expect(await isStored(second)).toEqual({ small: false, full: false });
});

test('someone without a profile, or signed out, can’t add a picture', async () => {
  const withoutProfile = await signedInPerson();

  expect(await addPicture(withoutProfile)).toBe('Create your profile first.');
  expect(await addPicture(signedOutPerson())).toBe('Sign in first.');
});

test('a file that isn’t a usable picture is refused, and the old picture stays', async () => {
  const ayesha = await personWithProfile();
  await addPicture(ayesha);
  const pictureId = await myPictureId(ayesha);
  const png = await sharp({ create: { width: 9, height: 9, channels: 3, background: 'red' } })
    .png()
    .toBuffer();
  const huge = await sharp({ create: { width: 4000, height: 3000, channels: 3, background: 'red' } })
    .jpeg()
    .toBuffer();

  for (const file of [Buffer.from('not a picture'), png, huge]) {
    expect(await addPicture(ayesha, file)).toBe('That picture couldn’t be read. Try another.');
  }
  expect(await addPicture(ayesha, Buffer.alloc(11 * 1024 * 1024))).toBe(
    'That picture is too big. Try another.',
  );
  expect(await myPictureId(ayesha)).toBe(pictureId);
});
