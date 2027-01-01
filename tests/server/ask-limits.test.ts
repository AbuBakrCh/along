import { expect, test, vi } from 'vitest';
import { inFeed, postAsk, wholeFeed } from './support/asks';
import { tryToJoin } from './support/join-requests';
import { personWithProfile, type Person } from './support/people';
import { personWithPicture } from './support/pictures';
import { setClock } from './support/stand-ins';

// Askers need a picture, and the first one the server makes is slow.
vi.setConfig({ testTimeout: 60_000 });

/** Whether someone gets an Ask in their Feed, and whether they do from a direct link. */
async function receives(person: Person, askId: string) {
  const [feedAsk, page] = await Promise.all([
    inFeed(person, askId),
    person.rpc('get_ask', { ask_id: askId }).throwOnError(),
  ]);
  return { inFeed: feedAsk !== undefined, byLink: page.data.length > 0 };
}

const received = { inFeed: true, byLink: true };
const notReceived = { inFeed: false, byLink: false };

test('only people of the Asker’s gender receive a Same-gender Ask', async () => {
  const genders = ['Woman', 'Man', 'Other'] as const;
  const people = await Promise.all(genders.map((gender) => personWithProfile({ gender })));

  for (const askerGender of genders) {
    const asker = await personWithPicture({ gender: askerGender });
    const askId = await postAsk(asker, { same_gender: true });

    const results = await Promise.all(people.map((person) => receives(person, askId)));
    for (const [i, gender] of genders.entries()) {
      expect(results[i], `${askerGender}’s Ask, ${gender}`).toEqual(
        gender === askerGender ? received : notReceived,
      );
    }
  }
});

test('only people within the age range receive the Ask, both ends included', async () => {
  // Already 2 March in Lahore.
  await setClock('2027-03-01T19:30:00Z');
  const asker = await personWithPicture();
  const people = await Promise.all(
    Object.entries({
      24: '2002-03-03',
      25: '2002-03-02',
      30: '1996-03-03',
      31: '1996-03-02',
    }).map(async ([age, date_of_birth]) => ({
      age: Number(age),
      person: await personWithProfile({ date_of_birth }),
    })),
  );

  for (const [limits, agesReceiving] of [
    [{ youngest_age: 25, oldest_age: 30 }, [25, 30]],
    [{ youngest_age: 25 }, [25, 30, 31]],
    [{ oldest_age: 30 }, [24, 25, 30]],
    [{ youngest_age: 30, oldest_age: 30 }, [30]],
    [{}, [24, 25, 30, 31]],
  ] as const) {
    const askId = await postAsk(asker, limits);
    const results = await Promise.all(people.map(({ person }) => receives(person, askId)));
    for (const [i, { age }] of people.entries()) {
      expect(results[i], `${JSON.stringify(limits)}, aged ${age}`).toEqual(
        (agesReceiving as readonly number[]).includes(age) ? received : notReceived,
      );
    }
    // To make room for the next, as one person may only have 3.
    await asker.rpc('close_ask', { ask_id: askId }).throwOnError();
  }
});

test('someone stops receiving an Ask on the birthday that takes them past its oldest age', async () => {
  await setClock('2027-03-01T12:00:00Z');
  const asker = await personWithPicture();
  const bilal = await personWithProfile({ date_of_birth: '1996-03-02' });
  const askId = await postAsk(asker, { oldest_age: 30 });
  expect(await receives(bilal, askId)).toEqual(received);

  await setClock('2027-03-02T12:00:00Z');
  expect(await receives(bilal, askId)).toEqual(notReceived);
});

test('someone must meet the age and gender limits together', async () => {
  await setClock('2027-03-01T12:00:00Z');
  const asker = await personWithPicture({ gender: 'Woman' });
  const askId = await postAsk(asker, { youngest_age: 25, same_gender: true });

  const meetsBoth = await personWithProfile({ gender: 'Woman', date_of_birth: '1996-01-01' });
  const tooYoung = await personWithProfile({ gender: 'Woman', date_of_birth: '2006-01-01' });
  const otherGender = await personWithProfile({ gender: 'Man', date_of_birth: '1996-01-01' });

  expect(await receives(meetsBoth, askId)).toEqual(received);
  expect(await receives(tooYoung, askId)).toEqual(notReceived);
  expect(await receives(otherGender, askId)).toEqual(notReceived);
});

test('an Ask’s page gives its limits to those who receive it, and to its Asker whatever their age', async () => {
  await setClock('2027-03-01T12:00:00Z');
  const asker = await personWithPicture({ date_of_birth: '1980-01-01' });
  const ayesha = await personWithProfile({ date_of_birth: '1999-06-15' });
  const limits = { youngest_age: 20, oldest_age: 30, same_gender: true };
  const limited = await postAsk(asker, limits);
  const open = await postAsk(asker);

  for (const person of [asker, ayesha]) {
    expect((await person.rpc('get_ask', { ask_id: limited }).single()).data).toMatchObject(limits);
    expect((await person.rpc('get_ask', { ask_id: open }).single()).data).toMatchObject({
      youngest_age: null,
      oldest_age: null,
      same_gender: false,
    });
  }
});

test('someone outside an Ask’s limits gets nothing about it from any operation or table', async () => {
  const asker = await personWithPicture({ gender: 'Woman' });
  const askId = await postAsk(asker, {
    title: 'Women’s tennis',
    meeting_point: 'Outside gate 4',
    same_gender: true,
  });
  const bilal = await personWithPicture({ gender: 'Man' });

  const answers = await Promise.all([
    bilal.rpc('get_ask', { ask_id: askId }).throwOnError(),
    bilal.rpc('get_my_asks').throwOnError(),
    bilal.rpc('get_meeting_point', { ask_id: askId }).throwOnError(),
    bilal.rpc('get_profile', { person_id: asker.id }).throwOnError(),
    tryToJoin(bilal, askId).then(({ error }) => ({ data: error?.message })),
  ]);
  const feeds = await Promise.all([
    wholeFeed(bilal),
    wholeFeed(bilal, { only_category: 'Sports', dates: 'Ongoing' }),
  ]);
  const given = JSON.stringify([answers.map(({ data }) => data), feeds]);
  expect(given).not.toMatch(new RegExp(`${askId}|Women’s tennis|gate 4`));

  for (const table of ['asks', 'ask_meeting_points'] as const) {
    expect((await bilal.from(table).select()).error?.message).toMatch(/permission denied/);
  }
});
