import { expect, test } from 'vitest';
import { personWithProfile, type Person } from './support/people';
import {
  askForCode,
  askForCodeThatFails,
  confirmNumber,
  enterCode,
  myNumber,
  newNumber,
  wrongCode,
} from './support/phones';
import { setClock } from './support/stand-ins';

const waitAMinute = 'Wait a minute before getting another code.';
const tooManyCodes = 'Too many codes have been sent. Try again tomorrow.';
const tooManyWrong = 'Too many wrong codes. Wait 10 minutes, then get a new one.';

test('changing number takes a new code, and the old number stays until then', async () => {
  await setClock('2027-03-01T12:00:00Z');
  const ayesha = await personWithProfile();
  const old = await confirmNumber(ayesha);
  const number = newNumber();

  await setClock('2027-03-01T12:01:00Z');
  expect(await enterCode(ayesha)).toBe('Get a code first.');
  expect(await askForCode(ayesha, number)).toBeNull();
  expect(await myNumber(ayesha)).toBe(old);
  expect(await enterCode(ayesha, wrongCode)).not.toBeNull();
  expect(await myNumber(ayesha)).toBe(old);

  expect(await enterCode(ayesha)).toBeNull();
  expect(await myNumber(ayesha)).toBe(number);
});

test('no code is sent to a number the person has already confirmed', async () => {
  await setClock('2027-03-01T12:00:00Z');
  const ayesha = await personWithProfile();
  const number = await confirmNumber(ayesha);

  await setClock('2027-03-01T12:01:00Z');
  expect(await askForCode(ayesha, number)).toBe('You’ve already confirmed that number.');
});

test('a code expires after 10 minutes, even if it was sent again', async () => {
  await setClock('2027-03-01T12:00:00Z');
  const ayesha = await personWithProfile();
  const number = newNumber();
  await askForCode(ayesha, number);
  await setClock('2027-03-01T12:09:00Z');
  expect(await askForCode(ayesha, number)).toBeNull();

  await setClock('2027-03-01T12:10:00Z');
  expect(await enterCode(ayesha)).toBe('That code has expired. Get a new one.');
  expect(await myNumber(ayesha)).toBeNull();

  expect(await askForCode(ayesha, number)).toBeNull();
  expect(await enterCode(ayesha)).toBeNull();
});

test('a code can be tried 5 times, even all at once', async () => {
  await setClock('2027-03-01T12:00:00Z');
  const ayesha = await personWithProfile();
  const number = newNumber();
  await askForCode(ayesha, number);

  const refusals = await Promise.all(Array.from({ length: 8 }, () => enterCode(ayesha, wrongCode)));
  expect(refusals.filter((refusal) => refusal === tooManyWrong)).toHaveLength(3);
  expect(await enterCode(ayesha)).toBe(tooManyWrong);

  // Sending the same code again doesn't give more tries.
  await setClock('2027-03-01T12:09:59Z');
  expect(await askForCode(ayesha, number)).toBe(tooManyWrong);
  await setClock('2027-03-01T12:10:00Z');
  expect(await askForCode(ayesha, number)).toBeNull();
  expect(await enterCode(ayesha)).toBeNull();
});

test('getting the same code again doesn’t give more tries', async () => {
  await setClock('2027-03-01T12:00:00Z');
  const ayesha = await personWithProfile();
  const number = newNumber();
  await askForCode(ayesha, number);
  for (let tries = 0; tries < 3; tries += 1) await enterCode(ayesha, wrongCode);

  await setClock('2027-03-01T12:01:00Z');
  expect(await askForCode(ayesha, number)).toBeNull();
  for (let tries = 0; tries < 2; tries += 1) await enterCode(ayesha, wrongCode);

  expect(await enterCode(ayesha)).toBe(tooManyWrong);
});

test('someone waits a minute between codes, even for another number', async () => {
  await setClock('2027-03-01T12:00:00Z');
  const ayesha = await personWithProfile();
  const atOnce = await Promise.all([newNumber(), newNumber()].map((n) => askForCode(ayesha, n)));
  expect(atOnce.toSorted()).toEqual([waitAMinute, null].toSorted());

  await setClock('2027-03-01T12:00:59Z');
  expect(await askForCode(ayesha, newNumber())).toBe(waitAMinute);
  await setClock('2027-03-01T12:01:00Z');
  expect(await askForCode(ayesha, newNumber())).toBeNull();
});

test('someone gets at most 5 codes in 24 hours', async () => {
  const ayesha = await personWithProfile();
  for (let hour = 10; hour < 15; hour += 1) {
    await setClock(`2027-03-01T${hour}:00:00Z`);
    expect(await askForCode(ayesha, newNumber())).toBeNull();
  }

  await setClock('2027-03-02T09:59:59Z');
  expect(await askForCode(ayesha, newNumber())).toBe(tooManyCodes);
  await setClock('2027-03-02T10:00:00Z');
  expect(await askForCode(ayesha, newNumber())).toBeNull();
});

test('a number gets at most 5 codes in 24 hours, whoever asks', async () => {
  const number = newNumber();
  const people: Person[] = [];
  for (let count = 0; count < 6; count += 1) people.push(await personWithProfile());
  await setClock('2027-03-01T12:00:00Z');

  const refusals = await Promise.all(people.map((person) => askForCode(person, number)));
  expect(refusals.filter((refusal) => refusal === null)).toHaveLength(5);
  expect(refusals.filter((refusal) => refusal !== null)).toEqual([tooManyCodes]);

  await setClock('2027-03-02T12:00:00Z');
  expect(await askForCode(people[0], number)).toBeNull();
});

test('SMS is only a backup, for a number that was sent a code on WhatsApp', async () => {
  await setClock('2027-03-01T12:00:00Z');
  const ayesha = await personWithProfile();
  const number = newNumber();

  expect(await askForCode(ayesha, number, 'SMS')).toBe('Get a code on WhatsApp first.');
  await askForCode(ayesha, newNumber());
  await setClock('2027-03-01T12:01:00Z');
  expect(await askForCode(ayesha, number, 'SMS')).toBe('Get a code on WhatsApp first.');
  expect(await askForCode(ayesha, number)).toBeNull();
  expect(await askForCode(ayesha, number, 'SMS')).toBe(waitAMinute);

  await setClock('2027-03-01T12:02:00Z');
  expect(await askForCode(ayesha, number, 'SMS')).toBeNull();
  expect(await enterCode(ayesha)).toBeNull();
  expect(await myNumber(ayesha)).toBe(number);
});

test('someone gets at most 2 codes by SMS in 24 hours, as each costs a lot', async () => {
  await setClock('2027-03-01T12:00:00Z');
  const ayesha = await personWithProfile();
  const number = newNumber();
  await askForCode(ayesha, number);
  for (const minute of ['12:01', '12:02']) {
    await setClock(`2027-03-01T${minute}:00Z`);
    expect(await askForCode(ayesha, number, 'SMS')).toBeNull();
  }

  await setClock('2027-03-01T12:03:00Z');
  expect(await askForCode(ayesha, number, 'SMS')).toBe(
    'No more codes by SMS today. Get one on WhatsApp instead.',
  );
  expect(await askForCode(ayesha, number)).toBeNull();
});

test('a code that couldn’t be sent doesn’t count, and can go by SMS at once', async () => {
  await setClock('2027-03-01T12:00:00Z');
  const ayesha = await personWithProfile();
  const number = newNumber();
  for (let times = 0; times < 6; times += 1) await askForCodeThatFails(ayesha, number);
  expect(await enterCode(ayesha)).toBe('Get a code first.');

  // Its 10 minutes start when one is first sent.
  await setClock('2027-03-01T12:09:00Z');
  expect(await askForCode(ayesha, number, 'SMS')).toBeNull();
  await setClock('2027-03-01T12:18:59Z');
  expect(await enterCode(ayesha)).toBeNull();
});

test('a code still works after sending it again fails', async () => {
  await setClock('2027-03-01T12:00:00Z');
  const ayesha = await personWithProfile();
  const number = newNumber();
  await askForCode(ayesha, number);

  await setClock('2027-03-01T12:01:00Z');
  await askForCodeThatFails(ayesha, number);

  expect(await enterCode(ayesha)).toBeNull();
  expect(await myNumber(ayesha)).toBe(number);
});
