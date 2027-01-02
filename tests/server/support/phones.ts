import { randomInt } from 'node:crypto';
import type { CodeChannel } from '@/server/operations';
import { functionsFor, messageIn } from './functions';
import { personWithProfile, testControls, type Person } from './people';

/** The code that a local server takes for every number. It sends nothing. */
const fixedCode = '123456';
export const wrongCode = '654321';

/** A Pakistani mobile number that no other test uses. */
export const newNumber = () => `+923${randomInt(1e9).toString().padStart(9, '0')}`;

/** Asks for a code the way the app does. Gives the refusal, or null if it's on its way. */
export async function askForCode(
  person: Pick<Person, 'functions'>,
  number: string,
  by: CodeChannel = 'WhatsApp',
) {
  const { error } = await functionsFor(person).invoke('my-phone', { body: { number, by } });
  return error ? messageIn(error) : null;
}

/**
 * Asks for a code that Twilio then refuses to send. Nothing is sent locally, so this tells the
 * server what the my-phone function would.
 */
export async function askForCodeThatFails(person: Person, number: string) {
  const refusal = await askForCode(person, number);
  if (refusal) throw new Error(refusal);
  await testControls().rpc('fail_phone_code', { person_id: person.id }).throwOnError();
}

/** Enters a code the way the app does. Gives the refusal, or null if the number is confirmed. */
export async function enterCode(person: Pick<Person, 'functions'>, code = fixedCode) {
  const { error } = await functionsFor(person).invoke('my-phone', { method: 'PUT', body: { code } });
  return error ? messageIn(error) : null;
}

/** The number someone has confirmed, as only they see it. */
export async function myNumber(person: Person) {
  const { data } = await person.rpc('get_my_profile').single().throwOnError();
  return data.phone_number;
}

/** Gets someone the blue check, and gives the number they confirmed. */
export async function confirmNumber(person: Person) {
  const number = newNumber();
  const refusal = (await askForCode(person, number)) ?? (await enterCode(person));
  if (refusal) throw new Error(refusal);
  return number;
}

/** A new person, signed in, who has a profile and the blue check. */
export async function verifiedPerson() {
  const person = await personWithProfile();
  await confirmNumber(person);
  return person;
}
