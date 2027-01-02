import sharp from 'sharp';
import { onTestFinished } from 'vitest';
import { functionsFor, messageIn } from './functions';
import { personWithProfile, testControls, type Person } from './people';

/**
 * A photo as a phone saves it: stored sideways with a note to turn it, and with
 * the place it was taken. Seen upright it is 900 by 1200, red above blue.
 */
export async function photoFromPhone() {
  const upright = sharp({ create: { width: 900, height: 1200, channels: 3, background: 'blue' } })
    .composite([
      {
        input: { create: { width: 900, height: 600, channels: 3, background: 'red' } },
        gravity: 'north',
      },
    ])
    .png();
  return sharp(await upright.toBuffer())
    .rotate(-90)
    .withExif({
      IFD0: { Make: 'Test phone' },
      IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '31/1 31/1 12/1', GPSLongitudeRef: 'E', GPSLongitude: '74/1 20/1 24/1' },
    })
    .withMetadata({ orientation: 6 })
    .jpeg({ quality: 95 })
    .toBuffer();
}

/** Adds or changes someone's picture, the way the app does. */
export async function addPicture(person: Pick<Person, 'functions'>, photo?: Buffer) {
  const { error } = await functionsFor(person).invoke('my-picture', {
    body: new Uint8Array(photo ?? (await photoFromPhone())).buffer,
  });
  return error ? messageIn(error) : null;
}

export async function removePicture(person: Person) {
  const { error } = await functionsFor(person).invoke('my-picture', { method: 'DELETE' });
  return error ? messageIn(error) : null;
}

/** The id of someone's own picture, if they have one. */
export async function myPictureId(person: Person) {
  const { data } = await person.rpc('get_my_profile').single().throwOnError();
  return data.picture_id;
}

/** One copy of a picture, or null if the server won't give it to this person. */
export async function copyOf(
  size: 'small' | 'full',
  pictureId: string | null,
  person: Pick<Person, 'storage'>,
) {
  const { data } = await person.storage.from('pictures').download(`${size}/${pictureId}.jpg`);
  return data && Buffer.from(await data.arrayBuffer());
}

/** Whether someone gets another person's full-size picture, and is told that they can. */
export async function getsFullPicture(viewer: Person, person: Person) {
  const profile = await viewer.rpc('get_profile', { person_id: person.id }).single().throwOnError();
  const copy = await copyOf('full', await myPictureId(person), viewer);
  return { told: profile.data.can_open_picture, given: copy !== null };
}

/** What `getsFullPicture` gives. */
export const opens = { told: true, given: true };
export const cannotOpen = { told: false, given: false };

/**
 * Whether a picture's files still exist. Nobody using the app could tell, so
 * this is the one result checked with the test controls.
 */
export async function isStored(pictureId: string | null) {
  const stored = async (size: 'small' | 'full') => {
    const { data, error } = await testControls()
      .storage.from('pictures')
      .list(size, { search: `${pictureId}.jpg` });
    if (error) throw error;
    return data.length > 0;
  };
  return { small: await stored('small'), full: await stored('full') };
}

const plainPicture = sharp({ create: { width: 160, height: 160, channels: 3, background: 'red' } })
  .jpeg()
  .toBuffer();

/**
 * Gives someone a picture, or a different one, without the my-picture function. Files that run
 * beside others can't use that (see `functionsFor`), and it takes longer.
 */
export async function givePicture({ id: person_id }: Pick<Person, 'id'>) {
  const controls = testControls();
  const pictures = controls.storage.from('pictures');
  const { data: picture_id } = await controls.rpc('start_picture', { person_id }).throwOnError();
  const files = [`small/${picture_id}.jpg`, `full/${picture_id}.jpg`];
  onTestFinished(async () => {
    // Refused if their account is gone, and then they have no picture anyway.
    await controls.rpc('set_picture', { person_id });
    const { error } = await pictures.remove(files);
    if (error) throw error;
    await controls.rpc('forget_deleted_pictures', { picture_ids: [picture_id] }).throwOnError();
  });
  for (const file of files) {
    const { error } = await pictures.upload(file, await plainPicture, { contentType: 'image/jpeg' });
    if (error) throw error;
  }
  await controls.rpc('set_picture', { person_id, picture_id }).throwOnError();
}

/** Leaves someone without a picture, as if they had removed it. */
export async function takePictureFrom({ id }: Pick<Person, 'id'>) {
  await testControls().rpc('set_picture', { person_id: id }).throwOnError();
}

/** A new person, signed in, who has a profile and a picture, so they may post Asks. */
export async function personWithPicture(details: Parameters<typeof personWithProfile>[0] = {}) {
  const person = await personWithProfile(details);
  await givePicture(person);
  return person;
}
