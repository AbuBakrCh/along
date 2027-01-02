import { expect, test, vi } from 'vitest';
import { askDetails, editAsk, postAsk } from './support/asks';
import {
  accept,
  askToJoin,
  becomeBuddy,
  decline,
  receivedBy,
  sentBy,
  tryToJoin,
  withdraw,
} from './support/join-requests';
import { signedOutPerson, type Person } from './support/people';
import { personWithPicture, takePictureFrom } from './support/pictures';
import { setClock } from './support/stand-ins';

// Everyone here needs a picture, and the first one the server makes is slow.
vi.setConfig({ testTimeout: 60_000 });

/** What both sides, and the Ask's page, say became of someone's only Join Request. */
async function statusOf(requester: Person, asker: Person, askId: string) {
  const page = await requester.rpc('get_ask', { ask_id: askId }).single().throwOnError();
  const received = (await receivedBy(asker)).find((r) => r.requester_id === requester.id);
  return [(await sentBy(requester))[0].status, received?.status, page.data.join_request_status];
}

test('the Asker accepts one person and declines another, and everyone concerned sees it', async () => {
  const ayesha = await personWithPicture();
  const bilal = await personWithPicture();
  const hina = await personWithPicture();
  const askId = await postAsk(ayesha, { buddies_needed: 2 });
  const bilals = await askToJoin(bilal, askId);
  const hinas = await askToJoin(hina, askId);

  await accept(ayesha, bilals).throwOnError();
  await decline(ayesha, hinas).throwOnError();

  expect(await statusOf(bilal, ayesha, askId)).toEqual(['Accepted', 'Accepted', 'Accepted']);
  expect(await statusOf(hina, ayesha, askId)).toEqual(['Declined', 'Declined', 'Declined']);
});

test('only the Asker can accept or decline a Join Request', async () => {
  const ayesha = await personWithPicture();
  const bilal = await personWithPicture();
  const hina = await personWithPicture();
  const askId = await postAsk(ayesha);
  // Also an Asker, which lets her answer nobody else's.
  await postAsk(hina);
  const joinRequestId = await askToJoin(bilal, askId);

  for (const answer of [accept, decline]) {
    for (const person of [bilal, hina]) {
      for (const id of [joinRequestId, crypto.randomUUID()]) {
        expect((await answer(person, id)).error?.message).toBe(
          'This Join Request isn’t available.',
        );
      }
    }
    expect((await answer(signedOutPerson(), joinRequestId)).error?.message).toMatch(
      /permission denied/,
    );
  }
  expect(await statusOf(bilal, ayesha, askId)).toEqual(['Waiting', 'Waiting', 'Waiting']);
});

const full = 'This Ask is full.';
const alreadyDeclined = 'You’ve already declined this Join Request.';
const alreadyAccepted = 'You’ve already accepted this Join Request.';
const wasWithdrawn = 'This Join Request was withdrawn.';

test('accepting several people at the same moment never overfills an Ask', async () => {
  const ayesha = await personWithPicture();
  const askId = await postAsk(ayesha, { buddies_needed: 2 });
  const requests = [];
  for (let i = 0; i < 5; i++) requests.push(await askToJoin(await personWithPicture(), askId));

  const accepted = await Promise.all(requests.map((id) => accept(ayesha, id)));

  expect(accepted.flatMap(({ error }) => error?.message ?? [])).toEqual([full, full, full]);
  const statuses = (await receivedBy(ayesha)).map(({ status }) => status);
  expect(statuses.sort()).toEqual(['Accepted', 'Accepted', 'Waiting', 'Waiting', 'Waiting']);
});

test('accepting someone again, even at the same moment, takes up only one place', async () => {
  const ayesha = await personWithPicture();
  const bilal = await personWithPicture();
  const hina = await personWithPicture();
  const askId = await postAsk(ayesha, { buddies_needed: 2 });
  const bilals = await askToJoin(bilal, askId);

  for (const { error } of await Promise.all([1, 2, 3].map(() => accept(ayesha, bilals)))) {
    expect(error).toBeNull();
  }
  await becomeBuddy(hina, askId, ayesha);

  // Nor does it matter that the Ask is full by now.
  await accept(ayesha, bilals).throwOnError();
  expect((await receivedBy(ayesha)).map(({ status }) => status)).toEqual(['Accepted', 'Accepted']);
});

test('an answer can be repeated but not changed, and a withdrawn Join Request can’t be answered', async () => {
  const ayesha = await personWithPicture();
  const askId = await postAsk(ayesha, { buddies_needed: 3 });
  const buddys = await becomeBuddy(await personWithPicture(), askId, ayesha);
  const declined = await askToJoin(await personWithPicture(), askId);
  const bilal = await personWithPicture();
  const withdrawn = await askToJoin(bilal, askId);
  await decline(ayesha, declined).throwOnError();
  await withdraw(bilal, withdrawn).throwOnError();

  await decline(ayesha, declined).throwOnError();
  expect((await accept(ayesha, declined)).error?.message).toBe(alreadyDeclined);
  expect((await decline(ayesha, buddys)).error?.message).toBe(alreadyAccepted);
  expect((await accept(ayesha, withdrawn)).error?.message).toBe(wasWithdrawn);
  expect((await decline(ayesha, withdrawn)).error?.message).toBe(wasWithdrawn);

  expect((await receivedBy(ayesha)).map(({ status }) => status)).toEqual(['Accepted', 'Declined']);
  expect(await sentBy(bilal)).toMatchObject([{ status: 'Withdrawn' }]);
});

test('a Join Request accepted and withdrawn at the same moment ends up as only one of them', async () => {
  const ayesha = await personWithPicture();
  const bilal = await personWithPicture();
  const askId = await postAsk(ayesha);
  for (let i = 0; i < 5; i++) {
    const joinRequestId = await askToJoin(bilal, askId);

    const [accepted, withdrew] = await Promise.all([
      accept(ayesha, joinRequestId),
      withdraw(bilal, joinRequestId),
    ]);

    expect([accepted.error, withdrew.error].filter((error) => error === null)).toHaveLength(1);
    const { status } = (await sentBy(bilal))[0];
    expect(status).toBe(withdrew.error ? 'Accepted' : 'Withdrawn');
    if (status === 'Accepted') return;
  }
});

test('Join Requests to an Ask that is closed or has started can’t be answered', async () => {
  await setClock('2027-03-01T12:00:00Z');
  const ayesha = await personWithPicture();
  const bilal = await personWithPicture();
  const closed = await postAsk(ayesha);
  const started = await postAsk(ayesha, { kind: 'One-off', starts_at: '2027-03-01T15:00:00Z' });
  const toClosed = await askToJoin(bilal, closed);
  const toStarted = await askToJoin(bilal, started);
  await ayesha.rpc('close_ask', { ask_id: closed }).throwOnError();
  await setClock('2027-03-01T15:00:00Z');

  for (const answer of [accept, decline]) {
    expect((await answer(ayesha, toClosed)).error?.message).toBe('This Ask is closed.');
    expect((await answer(ayesha, toStarted)).error?.message).toBe('This Ask has already started.');
  }
  expect(await sentBy(bilal)).toMatchObject([{ status: 'Waiting' }, { status: 'Waiting' }]);
});

test('an Asker who has removed their picture can decline people but not accept them', async () => {
  const ayesha = await personWithPicture();
  const askId = await postAsk(ayesha);
  const joinRequestId = await askToJoin(await personWithPicture(), askId);
  await takePictureFrom(ayesha);

  expect((await accept(ayesha, joinRequestId)).error?.message).toBe(
    'Add a picture before you accept a Join Request.',
  );
  await decline(ayesha, joinRequestId).throwOnError();
});

test('someone who no longer fits an Ask’s edited limits can be declined, or accepted once they fit', async () => {
  await setClock('2027-03-01T12:00:00Z');
  const ayesha = await personWithPicture({ gender: 'Woman' });
  const bilal = await personWithPicture({
    first_name: 'Bilal',
    gender: 'Man',
    date_of_birth: '1999-06-15',
  });
  const askId = await postAsk(ayesha);
  const joinRequestId = await askToJoin(bilal, askId);
  const outsideLimits =
    'Bilal no longer fits this Ask’s age or gender limits, so you can’t accept them.';

  for (const limits of [{ same_gender: true }, { youngest_age: 28 }, { oldest_age: 26 }]) {
    await editAsk(ayesha, askId, limits);
    expect((await accept(ayesha, joinRequestId)).error?.message).toBe(outsideLimits);
  }
  expect(await sentBy(bilal)).toMatchObject([{ status: 'Waiting' }]);

  await editAsk(ayesha, askId, { youngest_age: 27, oldest_age: 27 });
  await accept(ayesha, joinRequestId).throwOnError();
});

test('an Asker can’t ask for fewer Buddies than they’ve accepted, even while accepting one', async () => {
  const ayesha = await personWithPicture();
  const askId = await postAsk(ayesha, { buddies_needed: 3 });
  await becomeBuddy(await personWithPicture(), askId, ayesha);
  const waiting = await askToJoin(await personWithPicture(), askId);
  const askFor = (buddies_needed: number) =>
    ayesha.rpc('edit_ask', { ask_id: askId, ...askDetails({ buddies_needed }) });

  const [accepted, edited] = await Promise.all([accept(ayesha, waiting), askFor(1)]);

  const tooFew = 'You’ve already accepted 2 Buddies, so you can’t ask for fewer.';
  // Whichever came first, the other was refused.
  expect([
    [null, tooFew],
    [full, null],
  ]).toContainEqual([accepted.error?.message ?? null, edited.error?.message ?? null]);

  await askFor(2).throwOnError();
  await accept(ayesha, waiting).throwOnError();
  expect((await askFor(1)).error?.message).toBe(tooFew);
  await askFor(2).throwOnError();
});

test('someone declined can’t send that Ask another Join Request, and nor can a Buddy', async () => {
  const ayesha = await personWithPicture();
  const bilal = await personWithPicture();
  const hina = await personWithPicture();
  const askId = await postAsk(ayesha, { buddies_needed: 2 });
  const another = await postAsk(ayesha);
  await decline(ayesha, await askToJoin(bilal, askId)).throwOnError();
  await becomeBuddy(hina, askId, ayesha);

  expect((await tryToJoin(bilal, askId)).error?.message).toBe(
    'Your Join Request to this Ask was declined, so you can’t send another.',
  );
  expect((await tryToJoin(hina, askId)).error?.message).toBe('You’re already a Buddy in this Ask.');
  expect(await receivedBy(ayesha)).toHaveLength(2);

  await askToJoin(bilal, another);
});

test('a full Ask takes no more Join Requests until its Asker makes room', async () => {
  const ayesha = await personWithPicture();
  const bilal = await personWithPicture();
  const askId = await postAsk(ayesha);
  await becomeBuddy(await personWithPicture(), askId, ayesha);

  expect((await tryToJoin(bilal, askId)).error?.message).toBe(full);

  await editAsk(ayesha, askId, { buddies_needed: 2 });
  await becomeBuddy(bilal, askId, ayesha);
});
