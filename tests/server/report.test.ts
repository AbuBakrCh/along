import { expect, test, vi } from 'vitest';
import { editAsk, postAsk } from './support/asks';
import { block } from './support/blocks';
import { say } from './support/chats';
import { askToJoin, becomeBuddy, leave } from './support/join-requests';
import { deleteAccount, personWithProfile, signedInPerson, signedOutPerson } from './support/people';
import { copyOf, isStored, myPictureId, personWithPicture, removePicture } from './support/pictures';
import {
  admin,
  dismiss,
  openReportsAbout,
  reportAsk,
  reportMessage,
  reportProfile,
} from './support/reports';
import { setClock } from './support/stand-ins';

// Some people here need a picture, and the first one the server makes is slow.
vi.setConfig({ testTimeout: 60_000 });

test('someone can report a profile, with a reason and details, and an admin sees it', async () => {
  await setClock('2027-03-01T12:00:00Z');
  const ayesha = await personWithProfile({ first_name: 'Ayesha' });
  const bilal = await personWithProfile({
    first_name: 'Bilal',
    date_of_birth: '1999-06-15',
    gender: 'Man',
  });

  await reportProfile(ayesha, bilal, {
    reason: 'False age or gender',
    details: '  He looks about 15. ',
  }).throwOnError();

  expect(await openReportsAbout(await admin(), bilal)).toMatchObject([
    {
      kind: 'Profile',
      reason: 'False age or gender',
      details: 'He looks about 15.',
      reported_at: '2027-03-01T12:00:00+00:00',
      reporter_first_name: 'Ayesha',
      author: {
        first_name: 'Bilal',
        age: 27,
        gender: 'Man',
        neighbourhood: 'Gulberg',
        interests: ['Study', 'Sports'],
        bio: '',
        is_verified: false,
      },
      ask: null,
      messages: null,
    },
  ]);
});

test('an admin gets a reported Ask as it was, even once it’s edited or its Asker’s account is deleted', async () => {
  const ayesha = await personWithPicture({ first_name: 'Ayesha' });
  const bilal = await personWithProfile();
  const founder = await admin();
  const askId = await postAsk(ayesha, {
    title: 'Romantic dinner',
    details: 'Just the two of us',
    meeting_point: 'Outside gate 4',
  });
  const asReported = { ask_id: askId, title: 'Romantic dinner', details: 'Just the two of us' };

  await reportAsk(bilal, askId).throwOnError();

  const [report] = await openReportsAbout(founder, ayesha);
  expect(report).toMatchObject({
    kind: 'Ask',
    author: { first_name: 'Ayesha' },
    ask: asReported,
    edited_ask: null,
    messages: null,
  });
  // Only people in the Ask may have it.
  expect(JSON.stringify(report)).not.toContain('gate 4');

  await editAsk(ayesha, askId, { title: 'Beginner tennis' });

  expect(await openReportsAbout(founder, ayesha)).toMatchObject([
    { ask: asReported, edited_ask: { title: 'Beginner tennis', details: '' } },
  ]);

  await deleteAccount(ayesha);

  expect(await openReportsAbout(founder, ayesha)).toMatchObject([
    { author: { first_name: 'Ayesha' }, ask: asReported, edited_ask: null, ask_state: null },
  ]);
});

test('an admin gets a reported message with its Ask and those around it, even once they’re all deleted', async () => {
  const ayesha = await personWithPicture({ first_name: 'Ayesha' });
  const bilal = await personWithPicture({ first_name: 'Bilal' });
  const founder = await admin();
  const askId = await postAsk(ayesha, { title: 'Beginner tennis' });
  await becomeBuddy(bilal, askId, ayesha);
  for (let number = 1; number <= 12; number++) await say(bilal, askId, `Before ${number}`);
  const messageId = await say(ayesha, askId, 'You look lovely');
  for (let number = 1; number <= 6; number++) await say(bilal, askId, `After ${number}`);

  await reportMessage(bilal, messageId).throwOnError();
  await deleteAccount(ayesha);

  const reports = await openReportsAbout(founder, ayesha);
  expect(reports).toMatchObject([
    {
      kind: 'Message',
      author: { first_name: 'Ayesha' },
      ask: { title: 'Beginner tennis', asker_first_name: 'Ayesha' },
      message_id: messageId,
    },
  ]);
  const messages = reports[0].messages as { sender_first_name: string; text: string }[];
  expect(messages.map(({ sender_first_name, text }) => `${sender_first_name}: ${text}`)).toEqual([
    ...[3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((number) => `Bilal: Before ${number}`),
    'Ayesha: You look lovely',
    ...[1, 2, 3, 4, 5].map((number) => `Bilal: After ${number}`),
  ]);
});

test('an admin gets the Asks that someone who reports a profile has been in with that person', async () => {
  const ayesha = await personWithPicture();
  const bilal = await personWithPicture();
  const hina = await personWithPicture();
  const founder = await admin();
  const shared = await postAsk(ayesha, { title: 'Beginner tennis', buddies_needed: 2 });
  await becomeBuddy(bilal, shared, ayesha);
  await becomeBuddy(hina, shared, ayesha);
  await leave(bilal, shared).throwOnError();
  // He has only asked to join this one.
  await askToJoin(bilal, await postAsk(ayesha, { title: 'Beginner squash' }));

  await reportProfile(bilal, hina, { reason: 'No-show' }).throwOnError();
  await reportProfile(bilal, ayesha, { reason: 'No-show' }).throwOnError();
  await reportProfile(await personWithProfile(), ayesha).throwOnError();

  const asks = [{ ask_id: shared, title: 'Beginner tennis' }];
  expect(await openReportsAbout(founder, hina)).toMatchObject([{ ask: null, shared_asks: asks }]);
  expect(await openReportsAbout(founder, ayesha)).toMatchObject([
    { shared_asks: asks },
    { shared_asks: [] },
  ]);
});

test('an admin gets the picture a reported person had, until the report is reviewed', async () => {
  const ayesha = await personWithPicture();
  const bilal = await personWithProfile();
  const founder = await admin();
  const pictureId = await myPictureId(ayesha);
  expect(await copyOf('small', pictureId, founder)).toBeNull();

  await reportProfile(bilal, ayesha, { reason: 'Fake picture' }).throwOnError();
  await removePicture(ayesha);

  const [report] = await openReportsAbout(founder, ayesha);
  expect(report.picture_id).toBe(pictureId);
  expect(await copyOf('small', pictureId, founder)).not.toBeNull();
  // That's only ever for people in the same Ask.
  expect(await copyOf('full', pictureId, founder)).toBeNull();
  for (const person of [ayesha, bilal, await personWithPicture(), signedOutPerson()]) {
    expect(await copyOf('small', pictureId, person)).toBeNull();
  }

  await dismiss(founder, report.report_id).throwOnError();

  expect(await copyOf('small', pictureId, founder)).toBeNull();
  // Files are deleted whenever anyone's picture next changes.
  await removePicture(ayesha);
  expect(await isStored(pictureId)).toEqual({ small: false, full: false });
});

test.for(['the person who reports', 'the person reported'])(
  'being blocked by %s doesn’t stop a report, or show in the answer',
  async (blocker) => {
    const ayesha = await personWithPicture();
    const bilal = await personWithPicture();
    const askId = await postAsk(ayesha);
    await becomeBuddy(bilal, askId, ayesha);
    const messageId = await say(ayesha, askId);
    const [by, whom] = blocker === 'the person who reports' ? [bilal, ayesha] : [ayesha, bilal];
    await block(by, whom).throwOnError();

    const answers = [
      await reportProfile(bilal, ayesha),
      await reportAsk(bilal, askId),
      await reportMessage(bilal, messageId),
    ];
    const nobody = { id: crypto.randomUUID() };
    const answersAboutNothing = [
      await reportProfile(bilal, nobody),
      await reportAsk(bilal, nobody.id),
      await reportMessage(bilal, nobody.id),
    ];

    expect(answers).toEqual(answersAboutNothing);
    expect(answers.map(({ error }) => error)).toEqual([null, null, null]);
    const reports = await openReportsAbout(await admin(), ayesha);
    expect(reports.map(({ kind }) => kind)).toEqual(['Profile', 'Ask', 'Message']);
  },
);

test('someone can report an Ask its limits have come to leave them out of, and a chat they have left', async () => {
  const ayesha = await personWithPicture({ gender: 'Woman' });
  const bilal = await personWithPicture({ gender: 'Man' });
  const askId = await postAsk(ayesha);
  await becomeBuddy(bilal, askId, ayesha);
  const messageId = await say(ayesha, askId);
  await leave(bilal, askId).throwOnError();
  await editAsk(ayesha, askId, { same_gender: true });

  await reportAsk(bilal, askId).throwOnError();
  await reportMessage(bilal, messageId).throwOnError();

  const reports = await openReportsAbout(await admin(), ayesha);
  expect(reports.map(({ kind }) => kind)).toEqual(['Ask', 'Message']);
});

test('a report of a message from someone who was never in its chat comes to nothing', async () => {
  const ayesha = await personWithPicture();
  const bilal = await personWithPicture();
  const askId = await postAsk(ayesha);
  await becomeBuddy(bilal, askId, ayesha);
  const messageId = await say(ayesha, askId);

  const answer = await reportMessage(await personWithProfile(), messageId);

  expect(answer.error).toBeNull();
  expect(await openReportsAbout(await admin(), ayesha)).toEqual([]);
});

test('a report needs a reason and someone else to be about, and its details have a limit', async () => {
  const ayesha = await personWithPicture();
  const bilal = await personWithPicture();
  const askId = await postAsk(ayesha);
  await becomeBuddy(bilal, askId, ayesha);
  const messageId = await say(ayesha, askId);

  const refusals = [
    await reportProfile(ayesha, ayesha),
    await reportAsk(ayesha, askId),
    await reportMessage(ayesha, messageId),
    await reportProfile(bilal, ayesha, { details: 'a'.repeat(1001) }),
    // The app can't leave it out, but someone going around it could.
    await bilal.rpc('report_profile', { person_id: ayesha.id, reason: null! }),
  ];

  expect(refusals.map(({ error }) => error?.message)).toEqual([
    'You can’t report yourself.',
    'You can’t report your own Ask.',
    'You can’t report your own message.',
    'Use 1,000 characters or fewer for the details.',
    'Choose a reason.',
  ]);
  expect(await openReportsAbout(await admin(), ayesha)).toEqual([]);
});

test('someone without a profile, or signed out, can’t report anything', async () => {
  const ayesha = await personWithProfile();
  const nothing = crypto.randomUUID();
  const withoutProfile = await signedInPerson();

  for (const [person, refusal] of [
    [withoutProfile, 'Create your profile first.'],
    [signedOutPerson(), /permission denied/],
  ] as const) {
    for (const answer of [
      await reportProfile(person, ayesha),
      await reportAsk(person, nothing),
      await reportMessage(person, nothing),
    ]) {
      expect(answer.error?.message).toMatch(refusal);
    }
  }
});

test('reports are marked once they’re older than 24 hours, and the oldest comes first', async () => {
  await setClock('2027-03-01T12:00:00Z');
  const ayesha = await personWithProfile();
  const bilal = await personWithProfile();
  const founder = await admin();
  await reportProfile(bilal, ayesha, { details: 'first' }).throwOnError();
  await setClock('2027-03-01T13:00:00Z');
  await reportProfile(bilal, ayesha, { details: 'second' }).throwOnError();

  const marked = async () =>
    (await openReportsAbout(founder, ayesha)).map(({ details, is_overdue }) => [details, is_overdue]);

  await setClock('2027-03-02T12:00:00Z');
  expect(await marked()).toEqual([['first', false], ['second', false]]);
  await setClock('2027-03-02T12:00:01Z');
  expect(await marked()).toEqual([['first', true], ['second', false]]);
});
