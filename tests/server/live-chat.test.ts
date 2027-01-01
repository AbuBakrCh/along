import { expect, test, vi } from 'vitest';
import { cancelAsk, postAsk } from './support/asks';
import { hearChanges, hears, say } from './support/chats';
import { becomeBuddy, leave, remove } from './support/join-requests';
import { signedInPerson, signedOutPerson } from './support/people';
import { personWithPicture } from './support/pictures';

// Everyone here needs a picture, and the first one the server makes is slow.
vi.setConfig({ testTimeout: 60_000 });

const aMoment = () => new Promise((resolve) => setTimeout(resolve, 1000));

test('everyone in a chat hears at once that it has changed, and former Buddies don’t', async () => {
  const ayesha = await personWithPicture();
  const bilal = await personWithPicture();
  const hina = await personWithPicture();
  const askId = await postAsk(ayesha, { buddies_needed: 2 });
  await becomeBuddy(bilal, askId, ayesha);
  const ayeshas = await hearChanges(ayesha, ayesha.id);
  const bilals = await hearChanges(bilal, bilal.id);
  const hinas = await hearChanges(hina, hina.id);

  await say(bilal, askId);
  for (const heard of [ayeshas, bilals]) await hears(heard, askId);
  expect(hinas).toEqual([]);

  // Someone new, whose own list of chats changes too.
  const joinRequestId = await becomeBuddy(hina, askId, ayesha);
  for (const heard of [ayeshas, bilals, hinas]) await hears(heard, askId);

  // Whoever goes hears that, so an open chat can close, but nothing afterwards.
  await leave(bilal, askId).throwOnError();
  for (const heard of [ayeshas, bilals, hinas]) await hears(heard, askId);
  await say(ayesha, askId);
  await hears(hinas, askId);
  await remove(ayesha, joinRequestId).throwOnError();
  await hears(hinas, askId);
  // Long enough for everything so far to have reached her.
  await aMoment();
  ayeshas!.length = 0;
  await say(ayesha, askId);
  await hears(ayeshas, askId);
  await aMoment();
  expect([bilals, hinas]).toEqual([[], []]);
});

test('everyone in a chat hears that its Ask was cancelled', async () => {
  const ayesha = await personWithPicture();
  const bilal = await personWithPicture();
  const askId = await postAsk(ayesha);
  await becomeBuddy(bilal, askId, ayesha);
  const heard = await hearChanges(bilal, bilal.id);

  await cancelAsk(ayesha, askId).throwOnError();

  await hears(heard, askId);
});

test('nobody can listen for someone else’s chats, or claim that they changed', async () => {
  const ayesha = await personWithPicture();
  const bilal = await personWithPicture();
  const askId = await postAsk(ayesha);
  await becomeBuddy(bilal, askId, ayesha);
  const bilals = await hearChanges(bilal, bilal.id);

  for (const person of [ayesha, await signedInPerson(), signedOutPerson()]) {
    expect(await hearChanges(person, bilal.id)).toBeNull();
  }
  // Anyone may open a public channel by the same name, but nothing is sent there.
  const outsider = await signedInPerson();
  const overheard = await hearChanges(outsider, bilal.id, false);
  const sent = outsider.channel(`person:${bilal.id}`);
  await sent.send({ type: 'broadcast', event: 'chat-changed', payload: { ask_id: 'made up' } });

  await say(ayesha, askId);

  await hears(bilals, askId);
  await aMoment();
  expect(bilals).toEqual([]);
  expect(overheard ?? []).toEqual([]);
});
