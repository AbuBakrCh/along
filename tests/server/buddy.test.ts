import { expect, test, vi } from 'vitest';
import { editAsk, inFeed, postAsk } from './support/asks';
import { askToJoin, becomeBuddy, decline, sentBy, withdraw } from './support/join-requests';
import { personWithProfile, signedInPerson, signedOutPerson, type Person } from './support/people';
import { addPicture, copyOf, myPictureId, personWithPicture, removePicture } from './support/pictures';
import { setClock } from './support/stand-ins';

// Everyone here needs a picture, and the first one the server makes is slow.
vi.setConfig({ testTimeout: 60_000 });

/** One after another, as the server can't make many people's pictures at once. */
async function peopleWithPictures(count: number) {
  const people = [];
  while (people.length < count) people.push(await personWithPicture());
  return people;
}

/** How many more Buddies an Ask needs, everywhere someone who sent it a Join Request is told. */
async function spotsSeenBy(person: Person, askId: string) {
  const page = await person.rpc('get_ask', { ask_id: askId }).single().throwOnError();
  const sent = (await sentBy(person)).find((request) => request.ask_id === askId);
  return [page.data.spots_left, sent?.spots_left, (await inFeed(person, askId))?.spots_left];
}

test('an Ask leaves the Feed once it’s full, and returns if its Asker makes room', async () => {
  const ayesha = await personWithPicture();
  const bilal = await personWithPicture();
  const hina = await personWithPicture();
  const askId = await postAsk(ayesha, { buddies_needed: 2 });
  await askToJoin(hina, askId);
  const underMyAsks = async () => (await ayesha.rpc('get_my_asks').throwOnError()).data[0];
  expect(await spotsSeenBy(hina, askId)).toEqual([2, 2, 2]);

  await becomeBuddy(bilal, askId, ayesha);
  expect(await spotsSeenBy(hina, askId)).toEqual([1, 1, 1]);
  expect(await spotsSeenBy(bilal, askId)).toEqual([1, 1, 1]);
  expect(await underMyAsks()).toMatchObject({ buddies_needed: 2, spots_left: 1 });

  await becomeBuddy(await personWithPicture(), askId, ayesha);
  for (const person of [bilal, hina, await personWithProfile()]) {
    expect(await inFeed(person, askId)).toBeUndefined();
  }
  expect(await spotsSeenBy(hina, askId)).toEqual([0, 0, undefined]);
  expect(await underMyAsks()).toMatchObject({ status: 'Active', buddies_needed: 2, spots_left: 0 });

  await editAsk(ayesha, askId, { buddies_needed: 3 });
  expect(await spotsSeenBy(hina, askId)).toEqual([1, 1, 1]);
});

test('a full Ask still counts towards the 3 active Asks a person can have', async () => {
  const ayesha = await personWithPicture();
  const askId = await postAsk(ayesha);
  for (let i = 0; i < 2; i++) await postAsk(ayesha);
  await becomeBuddy(await personWithPicture(), askId, ayesha);

  await expect(postAsk(ayesha)).rejects.toThrow('You can have up to 3 active Asks.');
  // So making room in it never makes one too many.
  await editAsk(ayesha, askId, { buddies_needed: 2 });
});

const meetingPointFor = async (person: Person, askId: string) =>
  (await person.rpc('get_meeting_point', { ask_id: askId }).throwOnError()).data;

test('Buddies stay, and keep seeing the Ask, when its edited limits leave them out', async () => {
  const ayesha = await personWithPicture({ gender: 'Woman' });
  const bilal = await personWithPicture({ gender: 'Man' });
  const omar = await personWithPicture({ gender: 'Man' });
  const askId = await postAsk(ayesha, { buddies_needed: 3, meeting_point: 'Outside gate 4' });
  await becomeBuddy(bilal, askId, ayesha);
  await askToJoin(omar, askId);

  await editAsk(ayesha, askId, {
    title: 'Women’s tennis',
    buddies_needed: 3,
    meeting_point: 'Outside gate 5',
    same_gender: true,
  });

  const page = await bilal.rpc('get_ask', { ask_id: askId }).single().throwOnError();
  expect(page.data).toMatchObject({ title: 'Women’s tennis', join_request_status: 'Accepted' });
  expect(await sentBy(bilal)).toMatchObject([{ status: 'Accepted', title: 'Women’s tennis' }]);
  expect(await meetingPointFor(bilal, askId)).toBe('Outside gate 5');
  // Unlike someone who was only waiting.
  expect((await omar.rpc('get_ask', { ask_id: askId }).throwOnError()).data).toEqual([]);
});

test('only the Asker and current Buddies get the meeting point', async () => {
  await setClock('2027-03-01T12:00:00Z');
  const ayesha = await personWithPicture();
  const askId = await postAsk(ayesha, {
    kind: 'One-off',
    starts_at: '2027-03-01T15:00:00Z',
    buddies_needed: 5,
    meeting_point: 'Outside gate 4',
  });
  const [buddy, waiting, declined, withdrew, elsewhere, stranger] = await peopleWithPictures(6);
  await askToJoin(waiting, askId);
  await decline(ayesha, await askToJoin(declined, askId)).throwOnError();
  await withdraw(withdrew, await askToJoin(withdrew, askId)).throwOnError();
  // Being the same Asker's Buddy in another Ask doesn't count.
  await becomeBuddy(elsewhere, await postAsk(ayesha), ayesha);
  await askToJoin(elsewhere, askId);
  expect(await meetingPointFor(buddy, askId)).toBeNull();

  await becomeBuddy(buddy, askId, ayesha);

  expect(await meetingPointFor(ayesha, askId)).toBe('Outside gate 4');
  expect(await meetingPointFor(buddy, askId)).toBe('Outside gate 4');
  for (const person of [waiting, declined, withdrew, elsewhere, stranger, await signedInPerson()]) {
    expect(await meetingPointFor(person, askId)).toBeNull();
  }
  // Nor does any other operation give it away, even to a Buddy.
  for (const person of [buddy, waiting]) {
    const everythingElse = await Promise.all([
      person.rpc('get_feed').throwOnError(),
      person.rpc('get_ask', { ask_id: askId }).throwOnError(),
      person.rpc('get_my_join_requests').throwOnError(),
    ]);
    expect(JSON.stringify(everythingElse.map(({ data }) => data))).not.toMatch(/gate 4/);
  }

  // They may still be on their way when it starts.
  await setClock('2027-03-01T15:00:00Z');
  expect(await meetingPointFor(buddy, askId)).toBe('Outside gate 4');
});

/** Whether someone gets another person's full-size picture, and is told that they can. */
async function getsFullPicture(viewer: Person, person: Person) {
  const profile = await viewer.rpc('get_profile', { person_id: person.id }).single().throwOnError();
  const copy = await copyOf('full', await myPictureId(person), viewer);
  return { told: profile.data.can_open_picture, given: copy !== null };
}

const opens = { told: true, given: true };
const cannotOpen = { told: false, given: false };

test('an Ask’s Asker and Buddies get each other’s full-size pictures, and nobody else’s', async () => {
  const ayesha = await personWithPicture();
  const askId = await postAsk(ayesha, { buddies_needed: 3 });
  const [bilal, hina, waiting, declined, elsewhere] = await peopleWithPictures(5);
  await askToJoin(waiting, askId);
  await decline(ayesha, await askToJoin(declined, askId)).throwOnError();
  await becomeBuddy(elsewhere, await postAsk(ayesha), ayesha);
  await becomeBuddy(bilal, askId, ayesha);
  expect(await getsFullPicture(hina, bilal)).toEqual(cannotOpen);
  await becomeBuddy(hina, askId, ayesha);

  for (const [a, b] of [
    [ayesha, bilal],
    [ayesha, hina],
    [bilal, hina],
  ]) {
    expect(await getsFullPicture(a, b)).toEqual(opens);
    expect(await getsFullPicture(b, a)).toEqual(opens);
  }
  for (const outsider of [waiting, declined]) {
    for (const person of [ayesha, bilal]) {
      expect(await getsFullPicture(outsider, person)).toEqual(cannotOpen);
      expect(await getsFullPicture(person, outsider)).toEqual(cannotOpen);
    }
  }
  // In another of the same Asker's Asks, so with her but not with her other Buddies.
  expect(await getsFullPicture(elsewhere, ayesha)).toEqual(opens);
  expect(await getsFullPicture(elsewhere, bilal)).toEqual(cannotOpen);
  expect(await copyOf('full', await myPictureId(ayesha), signedOutPerson())).toBeNull();
});

test('Buddies get full-size pictures only while they have a picture of their own', async () => {
  const ayesha = await personWithPicture();
  const bilal = await personWithPicture();
  await becomeBuddy(bilal, await postAsk(ayesha), ayesha);

  const removed = await myPictureId(bilal);
  await removePicture(bilal);
  expect(await getsFullPicture(bilal, ayesha)).toEqual(cannotOpen);
  // There is none to give.
  const his = await ayesha.rpc('get_profile', { person_id: bilal.id }).single().throwOnError();
  expect(his.data).toMatchObject({ picture_id: null, can_open_picture: false });
  expect(await copyOf('full', removed, ayesha)).toBeNull();

  await addPicture(bilal);
  expect(await getsFullPicture(bilal, ayesha)).toEqual(opens);
  expect(await getsFullPicture(ayesha, bilal)).toEqual(opens);
});
