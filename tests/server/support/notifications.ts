import { randomUUID } from 'node:crypto';
import { testControls, type Person } from './people';
import { sentPushes } from './stand-ins';

/** A made-up address that Expo could give a phone. */
export const newPhone = () => `ExponentPushToken[${randomUUID()}]`;

export const keepPhone = (person: Pick<Person, 'rpc'>, phone_token: string) =>
  person.rpc('keep_my_phone', { phone_token });

/** Gives someone a phone that gets their notifications, and gives its address. */
export async function phoneOf(person: Person) {
  const phone = newPhone();
  await keepPhone(person, phone).throwOnError();
  return phone;
}

/** Sends whatever is due to some people, as a hosted server does every 10 seconds. */
export async function sendDue(...people: Pick<Person, 'id'>[]) {
  await testControls()
    .rpc('stand_in_send_notifications', { person_ids: people.map(({ id }) => id) })
    .throwOnError();
}

/** Every notification that has reached someone's phone once whatever is due is sent, oldest first. */
export async function toldOn(phone: string, person: Pick<Person, 'id'>) {
  await sendDue(person);
  return sentPushes(phone);
}

/** The same, but only what each says. */
export const saidOn = async (phone: string, person: Pick<Person, 'id'>) =>
  (await toldOn(phone, person)).map(({ body }) => body);

/** Makes the push service answer something other than that all is well, about one phone. */
export const pushServiceSays = (
  phone_token: string,
  about: 'send' | 'getReceipts',
  answer: { error?: string; status?: number } | null,
) =>
  testControls()
    .rpc('stand_in_push_service_says', {
      phone_token, about, error: answer?.error, status: answer?.status,
    })
    .throwOnError();
