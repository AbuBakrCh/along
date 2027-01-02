import { expect, test, vi } from 'vitest';
import { askDetails, postAsk } from './support/asks';
import { personWithProfile, signedInPerson } from './support/people';
import { personWithPicture, takePictureFrom } from './support/pictures';
import { setClock } from './support/stand-ins';

// Askers need a picture, and the first one the server makes is slow.
vi.setConfig({ testTimeout: 60_000 });

test('posting without a picture is refused', async () => {
  const withoutProfile = await signedInPerson();
  const withoutPicture = await personWithProfile();
  const removedTheirs = await personWithPicture();
  await takePictureFrom(removedTheirs);

  expect((await withoutProfile.rpc('post_ask', askDetails())).error?.message).toBe(
    'Create your profile first.',
  );
  for (const person of [withoutPicture, removedTheirs]) {
    expect((await person.rpc('post_ask', askDetails())).error?.message).toBe(
      'Add a picture before you post an Ask.',
    );
    expect((await person.rpc('get_my_asks')).data).toEqual([]);
  }
});

const needsDateAndTime = 'Choose a date and time in the future.';
const adultsOnly = 'Choose ages of 18 or over.';

test('posting or editing an Ask so that it breaks a rule is refused with a message that says why', async () => {
  await setClock('2027-03-01T12:00:00Z');
  const ayesha = await personWithPicture();
  const askId = await postAsk(ayesha);
  const before = (await ayesha.rpc('get_my_asks')).data;

  for (const [details, message] of [
    [{ title: ' \n ' }, 'Say what you want company for.'],
    [{ title: 'a'.repeat(61) }, 'Use 60 characters or fewer for what you want company for.'],
    [{ category: null }, 'Choose a Category.'],
    [{ kind: null }, 'Choose One-off or Ongoing.'],
    [{ online: null }, 'Choose a neighbourhood or Online.'],
    [{ online: false, neighbourhood: undefined }, 'Choose a neighbourhood or Online.'],
    [{ neighbourhood: 'Karachi' }, 'Choose a neighbourhood from the list.'],
    [{ buddies_needed: 0 }, 'Choose between 1 and 10 Buddies.'],
    [{ buddies_needed: 11 }, 'Choose between 1 and 10 Buddies.'],
    [{ buddies_needed: null }, 'Choose between 1 and 10 Buddies.'],
    [{ kind: 'One-off' }, needsDateAndTime],
    [{ kind: 'One-off', starts_at: '2027-03-01T12:00:00Z' }, needsDateAndTime],
    [{ kind: 'One-off', starts_at: 'infinity' }, needsDateAndTime],
    [{ details: 'a'.repeat(1001) }, 'Use 1,000 characters or fewer for the details.'],
    [{ meeting_point: 'a'.repeat(201) }, 'Use 200 characters or fewer for the meeting point.'],
    [{ youngest_age: 17 }, adultsOnly],
    [{ oldest_age: 17 }, adultsOnly],
    [{ youngest_age: 17, oldest_age: 30 }, adultsOnly],
    [{ youngest_age: 31, oldest_age: 30 }, 'The youngest age can’t be higher than the oldest.'],
  ] as const) {
    const broken = askDetails({ ...details } as object);
    const posted = await ayesha.rpc('post_ask', broken);
    expect(posted.error?.message, `Posting ${JSON.stringify(details)}`).toBe(message);
    const edited = await ayesha.rpc('edit_ask', { ask_id: askId, ...broken });
    expect(edited.error?.message, `Editing ${JSON.stringify(details)}`).toBe(message);
  }
  expect((await ayesha.rpc('get_my_asks')).data).toEqual(before);
});

test('an Ask with a made-up Category is refused', async () => {
  const ayesha = await personWithPicture();

  const posted = await ayesha.rpc('post_ask', askDetails({ category: 'Dating' } as object));

  expect(posted.error?.message).toMatch(/invalid input value for enum/);
});

test('an Ask needs 1 Buddy, and has no details or word on who pays, unless the Asker says', async () => {
  const ayesha = await personWithPicture();

  const askId = await postAsk(ayesha);

  expect((await ayesha.rpc('get_ask', { ask_id: askId }).single()).data).toMatchObject({
    buddies_needed: 1,
    details: '',
    who_pays: null,
  });
});

test('an Online Ask keeps no place, and an Ongoing Ask no date', async () => {
  await setClock('2027-03-01T12:00:00Z');
  const ayesha = await personWithPicture();

  const askId = await postAsk(ayesha, {
    kind: 'Ongoing',
    starts_at: '2027-03-02T12:00:00Z',
    online: true,
    neighbourhood: 'Gulberg',
    meeting_point: 'Outside gate 4',
  });

  expect((await ayesha.rpc('get_ask', { ask_id: askId }).single()).data).toMatchObject({
    starts_at: null,
    neighbourhood: null,
  });
  expect((await ayesha.rpc('get_meeting_point', { ask_id: askId })).data).toBeNull();
});
