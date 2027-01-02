import { expect, test, vi } from 'vitest';
import { askDetails, inFeed, postAsk, wholeFeed } from './support/asks';
import { personWithProfile, signedInPerson, signedOutPerson } from './support/people';
import { givePicture, myPictureId, personWithPicture } from './support/pictures';
import { setClock } from './support/stand-ins';

// Askers need a picture, and the first one the server makes is slow.
vi.setConfig({ testTimeout: 60_000 });

test('someone with a profile sees another person’s Ask in their Feed', async () => {
  await setClock('2027-03-01T12:00:00Z');
  const ayesha = await personWithPicture({ first_name: 'Ayesha' });
  const bilal = await personWithProfile();

  const askId = await postAsk(ayesha, {
    title: '  Interstellar tonight ',
    category: 'Events & Screenings',
    kind: 'One-off',
    starts_at: '2027-03-01T15:00:00Z',
    online: false,
    neighbourhood: 'Gulberg',
    buddies_needed: 2,
  });

  expect(await inFeed(bilal, askId)).toEqual({
    ask_id: askId,
    title: 'Interstellar tonight',
    category: 'Events & Screenings',
    kind: 'One-off',
    starts_at: '2027-03-01T15:00:00+00:00',
    online: false,
    neighbourhood: 'Gulberg',
    buddies_needed: 2,
    spots_left: 2,
    verified_only: false,
    asker_first_name: 'Ayesha',
    asker_picture_id: null,
    asker_is_verified: false,
    distance_km: 0,
    join_request_status: null,
    group_heading: 'Tonight',
    feed_position: expect.any(String),
  });
});

test('a person’s own Asks are under My Asks, not in their Feed', async () => {
  const ayesha = await personWithPicture();
  const bilal = await personWithProfile();

  const askId = await postAsk(ayesha, { title: 'Beginner tennis' });

  expect(await inFeed(ayesha, askId)).toBeUndefined();
  expect((await ayesha.rpc('get_my_asks')).data).toMatchObject([
    { ask_id: askId, title: 'Beginner tennis' },
  ]);
  expect(await inFeed(bilal, askId)).toBeDefined();
  expect((await bilal.rpc('get_my_asks')).data).toEqual([]);
});

test('a One-off Ask leaves the Feed the moment it starts, and stays under My Asks', async () => {
  await setClock('2027-03-01T12:00:00Z');
  const ayesha = await personWithPicture();
  const bilal = await personWithProfile();
  const askId = await postAsk(ayesha, { kind: 'One-off', starts_at: '2027-03-01T15:00:00Z' });

  await setClock('2027-03-01T14:59:59Z');
  expect(await inFeed(bilal, askId)).toBeDefined();

  await setClock('2027-03-01T15:00:00Z');
  expect(await inFeed(bilal, askId)).toBeUndefined();
  expect((await ayesha.rpc('get_my_asks')).data).toMatchObject([{ ask_id: askId }]);
});

test('someone without a profile, or signed out, gets no Asks', async () => {
  const ayesha = await personWithPicture();
  const askId = await postAsk(ayesha);

  const withoutProfile = await signedInPerson();
  expect((await withoutProfile.rpc('get_feed')).data).toEqual([]);
  expect((await withoutProfile.rpc('get_ask', { ask_id: askId })).data).toEqual([]);

  const signedOut = signedOutPerson();
  for (const refused of [
    await signedOut.rpc('get_feed'),
    await signedOut.rpc('get_ask', { ask_id: askId }),
    await signedOut.rpc('get_my_asks'),
    await signedOut.rpc('get_meeting_point', { ask_id: askId }),
    await signedOut.rpc('post_ask', askDetails()),
  ]) {
    expect(refused.error?.message).toMatch(/permission denied/);
  }
});

test('an Ask’s page gives its details and who the Asker is', async () => {
  await setClock('2027-03-01T12:00:00Z');
  const ayesha = await personWithPicture({ first_name: 'Ayesha', date_of_birth: '1999-06-15' });
  const bilal = await personWithProfile();
  const askId = await postAsk(ayesha, {
    title: 'IELTS speaking practice',
    category: 'Study',
    kind: 'Ongoing',
    online: true,
    neighbourhood: undefined,
    buddies_needed: 3,
    details: ' Half an hour each evening. ',
    who_pays: 'Free',
  });

  expect((await bilal.rpc('get_ask', { ask_id: askId }).single()).data).toEqual({
    ask_id: askId,
    title: 'IELTS speaking practice',
    category: 'Study',
    kind: 'Ongoing',
    status: 'Active',
    starts_at: null,
    online: true,
    neighbourhood: null,
    buddies_needed: 3,
    spots_left: 3,
    details: 'Half an hour each evening.',
    who_pays: 'Free',
    youngest_age: null,
    oldest_age: null,
    same_gender: false,
    verified_only: false,
    asker_id: ayesha.id,
    asker_first_name: 'Ayesha',
    asker_age: 27,
    asker_picture_id: null,
    asker_is_verified: false,
    distance_km: null,
    join_request_status: null,
    has_chat: false,
    shares_links: null,
    has_blocked_buddy: false,
  });
});

test('the Asker’s picture comes with their Ask only for people who have one too', async () => {
  const ayesha = await personWithPicture();
  const askId = await postAsk(ayesha);
  const pictureId = await myPictureId(ayesha);
  const bilal = await personWithProfile();

  const seenByBilal = async () => [
    (await inFeed(bilal, askId))?.asker_picture_id,
    (await bilal.rpc('get_ask', { ask_id: askId }).single()).data?.asker_picture_id,
  ];

  expect(await seenByBilal()).toEqual([null, null]);
  await givePicture(bilal);
  expect(await seenByBilal()).toEqual([pictureId, pictureId]);
});

test('people who aren’t in an Ask don’t get its meeting point, but its Asker does', async () => {
  const ayesha = await personWithPicture();
  const askId = await postAsk(ayesha, { meeting_point: ' Outside gate 4 ' });
  const bilal = await personWithPicture();

  expect((await ayesha.rpc('get_meeting_point', { ask_id: askId })).data).toBe('Outside gate 4');

  for (const person of [bilal, await personWithProfile(), await signedInPerson()]) {
    expect((await person.rpc('get_meeting_point', { ask_id: askId })).data).toBeNull();
    const everythingElse = [
      await wholeFeed(person),
      await person.rpc('get_ask', { ask_id: askId }),
      await person.rpc('get_my_asks'),
    ];
    expect(JSON.stringify(everythingElse)).not.toMatch(/gate 4|meeting/);
  }
});

test('an Ask without a meeting point has none', async () => {
  const ayesha = await personWithPicture();
  const askId = await postAsk(ayesha);

  const meetingPoint = await ayesha.rpc('get_meeting_point', { ask_id: askId });

  expect(meetingPoint.error).toBeNull();
  expect(meetingPoint.data).toBeNull();
});

test('nobody can go around the app to read or change Asks', async () => {
  const ayesha = await personWithPicture();
  const askId = await postAsk(ayesha, { meeting_point: 'Outside gate 4' });

  for (const person of [signedOutPerson(), await personWithPicture(), ayesha]) {
    for (const table of ['asks', 'ask_meeting_points'] as const) {
      const read = await person.from(table).select();
      const removed = await person.from(table).delete().eq('ask_id', askId);
      expect(read.error?.message).toMatch(/permission denied/);
      expect(removed.error?.message).toMatch(/permission denied/);
    }
    const changed = await person.from('asks').update({ title: 'Mine' }).eq('ask_id', askId);
    expect(changed.error?.message).toMatch(/permission denied/);
  }
});
