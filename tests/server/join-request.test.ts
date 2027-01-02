import { expect, test, vi } from 'vitest';
import { editAsk, inFeed, postAsk } from './support/asks';
import { askToJoin, receivedBy, sentBy, tryToJoin, withdraw } from './support/join-requests';
import { personWithProfile, signedInPerson, signedOutPerson, type Person } from './support/people';
import { myPictureId, personWithPicture, takePictureFrom } from './support/pictures';
import { setClock } from './support/stand-ins';

// Everyone here needs a picture, and the first one the server makes is slow.
vi.setConfig({ testTimeout: 60_000 });

test('someone who sends a Join Request sees it waiting, and the Asker sees who they are and their message', async () => {
  await setClock('2027-03-01T12:00:00Z');
  const ayesha = await personWithPicture({ first_name: 'Ayesha', neighbourhood: 'Model Town' });
  const bilal = await personWithPicture({
    first_name: 'Bilal',
    date_of_birth: '1999-06-15',
    neighbourhood: 'Model Town',
  });
  const askId = await postAsk(ayesha, { title: 'Beginner tennis' });

  const joinRequestId = await askToJoin(bilal, askId, '  I have a spare racket. ');

  expect(await sentBy(bilal)).toEqual([
    {
      join_request_id: joinRequestId,
      status: 'Waiting',
      message: 'I have a spare racket.',
      is_sharing_links: false,
      ask_id: askId,
      title: 'Beginner tennis',
      category: 'Sports',
      kind: 'Ongoing',
      ask_status: 'Active',
      starts_at: null,
      online: false,
      neighbourhood: 'Model Town',
      buddies_needed: 1,
      spots_left: 1,
      asker_first_name: 'Ayesha',
      asker_picture_id: await myPictureId(ayesha),
      asker_is_verified: false,
      distance_km: 0,
      has_blocked_buddy: false,
    },
  ]);
  expect(await receivedBy(ayesha)).toEqual([
    {
      join_request_id: joinRequestId,
      ask_id: askId,
      status: 'Waiting',
      message: 'I have a spare racket.',
      requester_id: bilal.id,
      requester_first_name: 'Bilal',
      requester_age: 27,
      requester_picture_id: await myPictureId(bilal),
      requester_is_verified: false,
    },
  ]);
});

const notAvailable = 'This Ask isn’t available.';
const notOpen = 'This Ask isn’t taking Join Requests any more.';

test('sending a Join Request without a picture is refused', async () => {
  const ayesha = await personWithPicture();
  const askId = await postAsk(ayesha);
  const withoutProfile = await signedInPerson();
  const withoutPicture = await personWithProfile();
  const removedTheirs = await personWithPicture();
  await takePictureFrom(removedTheirs);

  expect((await tryToJoin(withoutProfile, askId)).error?.message).toBe('Create your profile first.');
  for (const person of [withoutPicture, removedTheirs]) {
    expect((await tryToJoin(person, askId)).error?.message).toBe(
      'Add a picture before you send a Join Request.',
    );
  }
  expect((await tryToJoin(signedOutPerson(), askId)).error?.message).toMatch(
    /permission denied/,
  );
  expect(await receivedBy(ayesha)).toEqual([]);
});

test('a Join Request needs a message of up to 300 characters', async () => {
  const ayesha = await personWithPicture();
  const bilal = await personWithPicture();
  const askId = await postAsk(ayesha);

  for (const message of ['', ' \n ']) {
    expect((await tryToJoin(bilal, askId, message)).error?.message).toBe(
      'Say why you’d like to join.',
    );
  }
  expect((await tryToJoin(bilal, askId, 'a'.repeat(301))).error?.message).toBe(
    'Use 300 characters or fewer for your message.',
  );
  await askToJoin(bilal, askId, 'a'.repeat(300));
});

test('a Join Request to an Ask that is closed, has started or needs renewing is refused', async () => {
  await setClock('2027-03-01T12:00:00Z');
  const ayesha = await personWithPicture();
  const bilal = await personWithPicture();
  const closed = await postAsk(ayesha);
  const film = await postAsk(ayesha, { kind: 'One-off', starts_at: '2027-03-15T12:00:00Z' });
  const ongoing = await postAsk(ayesha);
  await ayesha.rpc('close_ask', { ask_id: closed }).throwOnError();
  await setClock('2027-03-15T12:00:00Z');

  for (const askId of [closed, film, ongoing]) {
    expect((await tryToJoin(bilal, askId)).error?.message).toBe(notOpen);
  }
  expect(await sentBy(bilal)).toEqual([]);

  await ayesha.rpc('renew_ask', { ask_id: ongoing }).throwOnError();
  await askToJoin(bilal, ongoing);
});

test('someone outside an Ask’s limits is refused as if there were no such Ask', async () => {
  await setClock('2027-03-01T12:00:00Z');
  const ayesha = await personWithPicture({ gender: 'Woman', date_of_birth: '1999-06-15' });
  const bilal = await personWithPicture({ gender: 'Man', date_of_birth: '1999-06-15' });
  const women = await postAsk(ayesha, { same_gender: true });
  const older = await postAsk(ayesha, { youngest_age: 28 });
  await ayesha.rpc('close_ask', { ask_id: women }).throwOnError();

  for (const askId of [women, older, crypto.randomUUID()]) {
    expect((await tryToJoin(bilal, askId)).error?.message).toBe(notAvailable);
  }
  const men = await postAsk(bilal, { same_gender: true });
  const younger = await postAsk(bilal, { oldest_age: 26 });
  for (const askId of [men, younger]) {
    expect((await tryToJoin(ayesha, askId)).error?.message).toBe(notAvailable);
  }
  expect(await receivedBy(ayesha)).toEqual([]);
  expect(await receivedBy(bilal)).toEqual([]);
});

test('an Asker can’t send a Join Request to their own Ask', async () => {
  const ayesha = await personWithPicture();
  const askId = await postAsk(ayesha);

  expect((await tryToJoin(ayesha, askId)).error?.message).toBe('This is your own Ask.');
  expect(await receivedBy(ayesha)).toEqual([]);
});

const alreadyWaiting = 'You already have a Join Request waiting for this Ask.';
const noLongerWaiting = 'This Join Request is no longer waiting.';

test('a person can have only one Join Request waiting for an Ask, even when sending several at the same moment', async () => {
  const ayesha = await personWithPicture();
  const bilal = await personWithPicture();
  const askId = await postAsk(ayesha);

  const sent = await Promise.all(Array.from({ length: 4 }, () => tryToJoin(bilal, askId)));

  expect(sent.filter(({ error }) => !error)).toHaveLength(1);
  expect(sent.flatMap(({ error }) => error?.message ?? [])).toEqual(Array(3).fill(alreadyWaiting));
  expect(await receivedBy(ayesha)).toHaveLength(1);
});

test('a withdrawn Join Request is shown as withdrawn, leaves the Asker’s list, and can be sent again', async () => {
  const ayesha = await personWithPicture();
  const bilal = await personWithPicture();
  const askId = await postAsk(ayesha);
  const first = await askToJoin(bilal, askId);

  await withdraw(bilal, first).throwOnError();

  expect(await sentBy(bilal)).toMatchObject([{ join_request_id: first, status: 'Withdrawn' }]);
  expect(await receivedBy(ayesha)).toEqual([]);
  expect((await withdraw(bilal, first)).error?.message).toBe(noLongerWaiting);

  const second = await askToJoin(bilal, askId);
  expect(await sentBy(bilal)).toMatchObject([
    { join_request_id: second, status: 'Waiting' },
    { join_request_id: first, status: 'Withdrawn' },
  ]);
  expect(await receivedBy(ayesha)).toMatchObject([{ join_request_id: second }]);
});

test('only the person who sent a Join Request can withdraw it', async () => {
  const ayesha = await personWithPicture();
  const bilal = await personWithPicture();
  const hina = await personWithPicture();
  const joinRequestId = await askToJoin(bilal, await postAsk(ayesha));

  for (const person of [ayesha, hina]) {
    expect((await withdraw(person, joinRequestId)).error?.message).toBe(
      'This Join Request isn’t available.',
    );
  }
  expect((await withdraw(signedOutPerson(), joinRequestId)).error?.message).toMatch(
    /permission denied/,
  );
  expect(await sentBy(bilal)).toMatchObject([{ status: 'Waiting' }]);
});

test('a waiting Join Request can be withdrawn after its Ask closes, and without a picture', async () => {
  const ayesha = await personWithPicture();
  const bilal = await personWithPicture();
  const askId = await postAsk(ayesha);
  const joinRequestId = await askToJoin(bilal, askId);
  await ayesha.rpc('close_ask', { ask_id: askId }).throwOnError();
  await takePictureFrom(bilal);
  expect(await sentBy(bilal)).toMatchObject([{ status: 'Waiting', ask_status: 'Closed' }]);

  await withdraw(bilal, joinRequestId).throwOnError();

  expect(await sentBy(bilal)).toMatchObject([{ status: 'Withdrawn', ask_status: 'Closed' }]);
});

test('a person can send 10 Join Requests a day in Lahore, withdrawn ones included', async () => {
  // Just before midnight on 1 March in Lahore.
  await setClock('2027-03-01T18:59:00Z');
  const ayesha = await personWithPicture();
  const bilal = await personWithPicture();
  const askId = await postAsk(ayesha);
  const another = await postAsk(ayesha);
  const tooMany = 'You can send up to 10 Join Requests a day. Try again tomorrow.';

  for (let i = 0; i < 9; i++) await withdraw(bilal, await askToJoin(bilal, askId)).throwOnError();
  // One left, however many are sent at once.
  const sent = await Promise.all([tryToJoin(bilal, askId), tryToJoin(bilal, another)]);
  expect(sent.flatMap(({ error }) => error?.message ?? [])).toEqual([tooMany]);
  const hina = await personWithPicture();
  await askToJoin(hina, askId);

  await setClock('2027-03-01T19:00:00Z');
  const waiting = (await sentBy(bilal)).find(({ status }) => status === 'Waiting');
  await askToJoin(bilal, waiting?.ask_id === askId ? another : askId);
});

test('nobody but its Asker and sender can learn of a Join Request or read its message', async () => {
  const ayesha = await personWithPicture();
  const bilal = await personWithPicture({ first_name: 'Bilal' });
  const hina = await personWithPicture();
  const askId = await postAsk(ayesha);
  await askToJoin(bilal, askId, 'I have a spare racket.');
  // Also an Asker, and also wanting to join, so neither lets her see more.
  await postAsk(hina);
  await askToJoin(hina, askId, 'Me too.');

  expect(await receivedBy(hina)).toEqual([]);
  expect(await sentBy(hina)).toMatchObject([{ message: 'Me too.' }]);
  const page = (await hina.rpc('get_ask', { ask_id: askId }).throwOnError()).data;
  const given = JSON.stringify([page, await inFeed(hina, askId)]);
  expect(given).not.toMatch(new RegExp(`${bilal.id}|Bilal|spare racket`));
  for (const person of [ayesha, bilal, hina]) {
    expect((await person.from('join_requests').select()).error?.message).toMatch(
      /permission denied/,
    );
  }
  for (const operation of ['get_my_join_requests', 'get_requests_to_my_asks'] as const) {
    expect((await signedOutPerson().rpc(operation)).error?.message).toMatch(/permission denied/);
  }
});

test('an Asker without a picture still sees Join Requests, but no pictures', async () => {
  const ayesha = await personWithPicture();
  const bilal = await personWithPicture({ first_name: 'Bilal' });
  await askToJoin(bilal, await postAsk(ayesha));
  await takePictureFrom(ayesha);

  expect(await receivedBy(ayesha)).toMatchObject([
    { requester_first_name: 'Bilal', requester_picture_id: null },
  ]);
});

test('someone left out by an Ask’s edited limits keeps their Join Request, but nothing about the Ask', async () => {
  const ayesha = await personWithPicture({ first_name: 'Ayesha', gender: 'Woman' });
  const bilal = await personWithPicture({ gender: 'Man' });
  const askId = await postAsk(ayesha, { title: 'Beginner tennis' });
  const joinRequestId = await askToJoin(bilal, askId);

  await editAsk(ayesha, askId, { title: 'Women’s tennis', same_gender: true });

  const [left] = await sentBy(bilal);
  expect(left).toMatchObject({ join_request_id: joinRequestId, status: 'Waiting', title: null });
  expect(JSON.stringify(left)).not.toMatch(new RegExp(`${askId}|tennis|Ayesha|Model Town`));
  await withdraw(bilal, joinRequestId).throwOnError();
});

test('an Ask’s page and the Feed give someone the status of their own latest Join Request', async () => {
  await setClock('2027-03-01T12:00:00Z');
  const ayesha = await personWithPicture();
  const bilal = await personWithPicture();
  const hina = await personWithProfile();
  const askId = await postAsk(ayesha);
  const shownTo = async (person: Person) => [
    (await person.rpc('get_ask', { ask_id: askId }).single().throwOnError()).data
      .join_request_status,
    (await inFeed(person, askId))?.join_request_status,
  ];
  expect(await shownTo(bilal)).toEqual([null, null]);

  const first = await askToJoin(bilal, askId);
  expect(await shownTo(bilal)).toEqual(['Waiting', 'Waiting']);
  expect(await shownTo(hina)).toEqual([null, null]);
  expect(await shownTo(ayesha)).toEqual([null, undefined]);

  await withdraw(bilal, first).throwOnError();
  expect(await shownTo(bilal)).toEqual(['Withdrawn', 'Withdrawn']);
  await askToJoin(bilal, askId);
  expect(await shownTo(bilal)).toEqual(['Waiting', 'Waiting']);
});
