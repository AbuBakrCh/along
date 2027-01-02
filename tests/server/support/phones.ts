import { randomInt } from 'node:crypto';
import { messageIn } from './functions';
import { personWithProfile, type Person } from './people';

/** The code that a local server takes for every number. It sends nothing. */
export const fixedCode = '123456';
export const wrongCode = '654321';

/** A Pakistani mobile number that no other test uses. */
export const newNumber = () => `+923${randomInt(1e9).toString().padStart(9, '0')}`;

/** Asks for a code the way the app does. Gives the refusal, or null if it's on its way. */
export async function askForCode(
  person: Pick<Person, 'functions'>,
  number: string,
  by: 'WhatsApp' | 'SMS' = 'WhatsApp',
) {
  const { error } = await person.functions.invoke('my-phone', { body: { number, by } });
  return error ? messageIn(error) : null;
}

/** Enters a code the way the app does. Gives the refusal, or null if the number is confirmed. */
export async function enterCode(person: Pick<Person, 'functions'>, code = fixedCode) {
  const { error } = await person.functions.invoke('my-phone', { method: 'PUT', body: { code } });
  return error ? messageIn(error) : null;
}

/** The number someone has confirmed, as only they see it. */
export async function myNumber(person: Person) {
  const { data } = await person.rpc('get_my_profile').single().throwOnError();
  return data.phone_number;
}

/** Gets someone the blue check, and gives the number they confirmed. */
export async function confirmNumber(person: Person, number = newNumber()) {
  const refusal = (await askForCode(person, number)) ?? (await enterCode(person));
  if (refusal) throw new Error(refusal);
  return number;
}

/** A new person, signed in, who has a profile and the blue check. */
export async function verifiedPerson(details: Parameters<typeof personWithProfile>[0] = {}) {
  const person = await personWithProfile(details);
  await confirmNumber(person);
  return person;
}
