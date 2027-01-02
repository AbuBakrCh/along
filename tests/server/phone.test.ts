import { expect, test } from 'vitest';
import { personWithProfile, signedInPerson, signedOutPerson } from './support/people';
import {
  askForCode,
  confirmNumber,
  enterCode,
  myNumber,
  newNumber,
  wrongCode,
} from './support/phones';
import { setClock } from './support/stand-ins';

test('someone who enters the code sent to their number has confirmed it', async () => {
  const ayesha = await personWithProfile();
  const number = newNumber();

  expect(await askForCode(ayesha, number)).toBeNull();
  expect(await myNumber(ayesha)).toBeNull();
  expect(await enterCode(ayesha)).toBeNull();

  expect(await myNumber(ayesha)).toBe(number);
});

test('a wrong or unfinished code confirms nothing, and the right one still works', async () => {
  const ayesha = await personWithProfile();
  const number = newNumber();
  await askForCode(ayesha, number);

  expect(await enterCode(ayesha, wrongCode)).toBe('That code isn’t right. Check it and try again.');
  expect(await enterCode(ayesha, '12345')).toBe('Enter all 6 digits.');
  expect(await myNumber(ayesha)).toBeNull();

  expect(await enterCode(ayesha, ' 123 456 ')).toBeNull();
  expect(await myNumber(ayesha)).toBe(number);
});

test.for([
  ['0300 1234567', '+923001234567'],
  ['0300-123-4567', '+923001234567'],
  ['3001234567', '+923001234567'],
  ['+92 300 1234567', '+923001234567'],
  ['+92 (0)300 1234567', '+923001234567'],
  ['00923001234567', '+923001234567'],
  ['923001234567', '+923001234567'],
])('a number typed as %s is understood', async ([typed, number]) => {
  const ayesha = await personWithProfile();

  expect(await askForCode(ayesha, typed)).toBeNull();
  expect(await enterCode(ayesha)).toBeNull();

  expect(await myNumber(ayesha)).toBe(number);
});

test.for(['', '0300 123456', '0300 12345678', '042 35761999', '+1 501 712 2661', '03OO 1234567'])(
  'nothing is sent to “%s”, which isn’t a Pakistani mobile number',
  async (typed) => {
    const ayesha = await personWithProfile();

    expect(await askForCode(ayesha, typed)).toBe(
      'Enter a Pakistani mobile number, such as 0300 1234567.',
    );
    expect(await enterCode(ayesha)).toBe('Get a code first.');
  },
);

test('someone without a profile can’t get a code', async () => {
  const ayesha = await signedInPerson();

  expect(await askForCode(ayesha, newNumber())).toBe('Create your profile first.');
  expect(await askForCode(signedOutPerson(), newNumber())).toBe('Sign in first.');
  expect(await enterCode(signedOutPerson())).toBe('Sign in first.');
});

test('a number belongs to only one account', async () => {
  const ayesha = await personWithProfile();
  const bilal = await personWithProfile();
  const number = await confirmNumber(ayesha);

  // Only someone who has the phone is told, so nobody can look up who is on Along.
  expect(await askForCode(bilal, number)).toBeNull();
  expect(await enterCode(bilal)).toBe('That number already belongs to another account.');
  expect(await enterCode(bilal)).toBe('Get a code first.');

  expect(await myNumber(bilal)).toBeNull();
  expect(await myNumber(ayesha)).toBe(number);
});

test('two people confirming a number at the same moment can’t both have it', async () => {
  const people = [await personWithProfile(), await personWithProfile()];
  const number = newNumber();
  for (const person of people) await askForCode(person, number);

  const refusals = await Promise.all(people.map((person) => enterCode(person)));

  expect(refusals.filter((refusal) => refusal === null)).toHaveLength(1);
  const numbers = await Promise.all(people.map(myNumber));
  expect(numbers.filter((theirs) => theirs === number)).toHaveLength(1);
});

test('someone who gives up a number leaves it free for another account', async () => {
  const ayesha = await personWithProfile();
  const bilal = await personWithProfile();
  await setClock('2027-03-01T12:00:00Z');
  const number = await confirmNumber(ayesha);

  await setClock('2027-03-01T12:01:00Z');
  await confirmNumber(ayesha);

  expect(await askForCode(bilal, number)).toBeNull();
  expect(await enterCode(bilal)).toBeNull();
  expect(await myNumber(bilal)).toBe(number);
});
