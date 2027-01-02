import { expect, test, vi } from 'vitest';
import { editAsk, inFeed, meetingPointFor, postAsk } from './support/asks';
import { accept, askToJoin, becomeBuddy, receivedBy, tryToJoin } from './support/join-requests';
import { personWithProfile, type Person } from './support/people';
import { confirmNumber, verifiedPerson } from './support/phones';
import { personWithPicture } from './support/pictures';

// Askers need a picture, and the first one the server makes is slow.
vi.setConfig({ testTimeout: 60_000 });

/** Whether an Ask says it's Verified-only, in someone's Feed and on its page. */
async function saysVerifiedOnly(person: Person, askId: string) {
  const [feedAsk, page] = await Promise.all([
    inFeed(person, askId),
    person.rpc('get_ask', { ask_id: askId }).single().throwOnError(),
  ]);
  return { inFeed: feedAsk?.verified_only, onPage: page.data.verified_only };
}

const marked = { inFeed: true, onPage: true };
const notMarked = { inFeed: false, onPage: false };

test('everyone sees a Verified-only Ask, marked as one, whether or not they’re Verified', async () => {
  const asker = await personWithPicture();
  const people = [await personWithProfile(), await verifiedPerson()];
  const verifiedOnly = await postAsk(asker, { verified_only: true });
  const open = await postAsk(asker);

  for (const person of people) {
    expect(await saysVerifiedOnly(person, verifiedOnly)).toEqual(marked);
    expect(await saysVerifiedOnly(person, open)).toEqual(notMarked);
  }
});

test('an Asker can make an Ask Verified-only by editing it, and open it to everyone again', async () => {
  const asker = await personWithPicture();
  const person = await personWithProfile();
  const askId = await postAsk(asker);

  await editAsk(asker, askId, { verified_only: true });
  expect(await saysVerifiedOnly(person, askId)).toEqual(marked);

  await editAsk(asker, askId, { verified_only: false });
  expect(await saysVerifiedOnly(person, askId)).toEqual(notMarked);
});

const needsBlueCheck = 'Only people with a blue check can join this Ask. Get yours first.';

test('only someone Verified can send a Join Request to a Verified-only Ask', async () => {
  const asker = await personWithPicture();
  const bilal = await personWithPicture();
  const askId = await postAsk(asker, { verified_only: true });

  expect((await tryToJoin(bilal, askId)).error?.message).toBe(needsBlueCheck);
  expect(await receivedBy(asker)).toEqual([]);

  await confirmNumber(bilal);

  expect((await tryToJoin(bilal, askId)).error).toBeNull();
  expect(await receivedBy(asker)).toMatchObject([{ requester_id: bilal.id, status: 'Waiting' }]);
});

test('someone not Verified who was waiting when an Ask became Verified-only can’t be accepted until they are', async () => {
  const asker = await personWithPicture();
  const bilal = await personWithPicture({ first_name: 'Bilal' });
  const askId = await postAsk(asker);
  const joinRequestId = await askToJoin(bilal, askId);
  await editAsk(asker, askId, { verified_only: true });

  expect((await accept(asker, joinRequestId)).error?.message).toBe(
    'Bilal needs a blue check before you can accept them.',
  );
  expect(await receivedBy(asker)).toMatchObject([{ status: 'Waiting' }]);

  await confirmNumber(bilal);
  await accept(asker, joinRequestId).throwOnError();

  expect(await receivedBy(asker)).toMatchObject([{ status: 'Accepted' }]);
});

test('a Buddy who isn’t Verified keeps their place when an Ask becomes Verified-only', async () => {
  const asker = await personWithPicture();
  const bilal = await personWithPicture();
  const askId = await postAsk(asker, { meeting_point: 'Outside gate 4' });
  await becomeBuddy(bilal, askId, asker);

  await editAsk(asker, askId, { verified_only: true, meeting_point: 'Outside gate 4' });

  expect(await receivedBy(asker)).toMatchObject([{ status: 'Accepted' }]);
  expect(await meetingPointFor(bilal, askId)).toBe('Outside gate 4');
});
