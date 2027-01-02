import sharp from 'sharp';
import { messageIn } from './functions';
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

/**
 * For people who only need to have a picture. A whole photo takes the server much longer, and after
 * every few it has to start the my-picture function afresh.
 */
const smallPhoto = () =>
  sharp({ create: { width: 160, height: 160, channels: 3, background: 'red' } }).jpeg().toBuffer();

/** Adds or changes someone's picture, the way the app does. */
export async function addPicture(person: Pick<Person, 'functions'>, photo?: Buffer) {
  const { error } = await person.functions.invoke('my-picture', {
    body: new Uint8Array(photo ?? (await photoFromPhone())).buffer,
  });
  return error ? messageIn(error) : null;
}

export async function removePicture(person: Person) {
  const { error } = await person.functions.invoke('my-picture', { method: 'DELETE' });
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

/** A new person, signed in, who has a profile and a picture, so they may post Asks. */
export async function personWithPicture(details: Parameters<typeof personWithProfile>[0] = {}) {
  const person = await personWithProfile(details);
  const refusal = await addPicture(person, await smallPhoto());
  if (refusal) throw new Error(refusal);
  return person;
}
