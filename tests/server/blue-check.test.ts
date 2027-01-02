import { expect, test } from 'vitest';
import { inFeed, postAsk } from './support/asks';
import { chatsOf, messagesFor, peopleIn, say } from './support/chats';
import { askToJoin, becomeBuddy, receivedBy, sentBy } from './support/join-requests';
import { personWithProfile, signedInPerson, signedOutPerson, type Person } from './support/people';
import { confirmNumber, myNumber, newNumber, verifiedPerson } from './support/phones';
import { personWithPicture } from './support/pictures';

const profileOf = async (viewer: Person, person: Person) =>
  (await viewer.rpc('get_profile', { person_id: person.id }).single().throwOnError()).data;

const pageOf = async (viewer: Person, askId: string) =>
  (await viewer.rpc('get_ask', { ask_id: askId }).single().throwOnError()).data;

test('everyone sees on someone’s profile whether they have the blue check', async () => {
  const ayesha = await personWithProfile();
  const bilal = await personWithProfile();
  expect((await profileOf(bilal, ayesha)).is_verified).toBe(false);

  await confirmNumber(ayesha);

  expect((await profileOf(bilal, ayesha)).is_verified).toBe(true);
  expect((await profileOf(ayesha, bilal)).is_verified).toBe(false);
});

test('an Asker’s blue check is beside their name wherever their Ask is shown', async () => {
  const ayesha = await personWithPicture();
  const bilal = await personWithPicture();
  const askId = await postAsk(ayesha);
  await askToJoin(bilal, askId);
  const shown = async () => [
    (await inFeed(bilal, askId))?.asker_is_verified,
    (await pageOf(bilal, askId)).asker_is_verified,
    (await sentBy(bilal))[0].asker_is_verified,
  ];
  expect(await shown()).toEqual([false, false, false]);

  await confirmNumber(ayesha);

  expect(await shown()).toEqual([true, true, true]);
});

test('an Asker sees whether someone who wants to join has the blue check', async () => {
  const ayesha = await personWithPicture();
  const bilal = await personWithPicture();
  await askToJoin(bilal, await postAsk(ayesha));
  expect((await receivedBy(ayesha))[0].requester_is_verified).toBe(false);

  await confirmNumber(bilal);

  expect((await receivedBy(ayesha))[0].requester_is_verified).toBe(true);
});

test('the blue check is beside names in a chat and in the Chats tab', async () => {
  const ayesha = await personWithPicture();
  const bilal = await personWithPicture();
  const askId = await postAsk(ayesha);
  await becomeBuddy(bilal, askId, ayesha);
  await confirmNumber(bilal);
  await say(ayesha, askId);
  expect((await chatsOf(bilal))[0].latest_sender_is_verified).toBe(false);
  await say(bilal, askId);

  const people = (await peopleIn(ayesha, askId)).map((p) => [p.person_id, p.is_verified]);
  expect(Object.fromEntries(people)).toEqual({ [ayesha.id]: false, [bilal.id]: true });
  const senders = (await messagesFor(ayesha, askId)).map((m) => [m.sender_id, m.sender_is_verified]);
  expect(senders).toEqual([[bilal.id, true], [ayesha.id, false]]);
  expect((await chatsOf(ayesha))[0].latest_sender_is_verified).toBe(true);
});

test('someone’s phone number is never given to anyone else', async () => {
  const ayesha = await personWithPicture();
  const number = await confirmNumber(ayesha);
  const bilal = await personWithPicture();
  const askId = await postAsk(ayesha);
  const joinable = [await inFeed(bilal, askId), await pageOf(bilal, askId)];
  await becomeBuddy(bilal, askId, ayesha);
  await say(ayesha, askId);

  const received = JSON.stringify([
    joinable,
    await profileOf(bilal, ayesha),
    await pageOf(bilal, askId),
    await sentBy(bilal),
    await peopleIn(bilal, askId),
    await messagesFor(bilal, askId),
    await chatsOf(bilal),
    (await bilal.rpc('get_my_profile')).data,
  ]);

  expect(received).toContain('"asker_is_verified":true');
  expect(received).not.toContain(number.replace('+92', ''));
  expect(await myNumber(ayesha)).toBe(number);
});

test('nobody can go around the app to read numbers or give themselves the blue check', async () => {
  const ayesha = await verifiedPerson();

  for (const person of [signedOutPerson(), await signedInPerson(), await personWithProfile(), ayesha]) {
    const mine = { person_id: ayesha.id };
    const tries = [
      await person.from('phone_numbers').select(),
      await person.from('phone_codes').select(),
      await person.from('phone_numbers').delete().eq('person_id', ayesha.id),
      await person.rpc('confirm_phone_number', { ...mine, phone_number: '+923001234567' }),
      await person.rpc('try_phone_code', mine),
      await person.rpc('fail_phone_code', mine),
      await person.rpc('start_phone_code', { ...mine, typed_number: '03001234567', by_sms: false }),
    ];
    for (const { error } of tries) expect(error?.message).toMatch(/permission denied/);
  }
});

test('a phone number can’t be used to sign in', async () => {
  const ayesha = await verifiedPerson();
  const phone = (await myNumber(ayesha))!;

  const signedIn = await signedOutPerson().auth.signInWithOtp({ phone });

  expect(signedIn.error?.code).toBe('phone_provider_disabled');
});

test('a number given to the sign-in service instead doesn’t give the blue check', async () => {
  const ayesha = await personWithProfile();
  const bilal = await personWithProfile();

  await ayesha.auth.updateUser({ phone: newNumber() });

  expect(await myNumber(ayesha)).toBeNull();
  expect((await profileOf(bilal, ayesha)).is_verified).toBe(false);
});
