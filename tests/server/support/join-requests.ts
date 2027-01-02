import type { Person } from './people';

/** What sending a Join Request gives back, whether or not it's refused. */
export const tryToJoin = (
  person: Pick<Person, 'rpc'>,
  askId: string,
  message = 'I’d love to come.',
  shares_links?: boolean,
) => person.rpc('send_join_request', { ask_id: askId, message, shares_links });

/** Sends a Join Request and gives its id. The person needs a picture. */
export async function askToJoin(
  person: Person,
  askId: string,
  message?: string,
  sharesLinks?: boolean,
) {
  const { data } = await tryToJoin(person, askId, message, sharesLinks).throwOnError();
  return data;
}

export const withdraw = (person: Pick<Person, 'rpc'>, joinRequestId: string) =>
  person.rpc('withdraw_join_request', { join_request_id: joinRequestId });

export const accept = (person: Pick<Person, 'rpc'>, joinRequestId: string) =>
  person.rpc('accept_join_request', { join_request_id: joinRequestId });

export const decline = (person: Pick<Person, 'rpc'>, joinRequestId: string) =>
  person.rpc('decline_join_request', { join_request_id: joinRequestId });

/** Gives up someone's own place as a Buddy. */
export const leave = (person: Pick<Person, 'rpc'>, askId: string) =>
  person.rpc('leave_ask', { ask_id: askId });

/** Takes away the place of whoever sent an accepted Join Request. */
export const remove = (person: Pick<Person, 'rpc'>, joinRequestId: string) =>
  person.rpc('remove_buddy', { join_request_id: joinRequestId });

/** Makes someone a Buddy in an Ask, and gives their Join Request's id. Both need a picture. */
export async function becomeBuddy(person: Person, askId: string, asker: Person) {
  const joinRequestId = await askToJoin(person, askId);
  await accept(asker, joinRequestId).throwOnError();
  return joinRequestId;
}

/** The Join Requests someone has sent, as they see them under My Asks. */
export async function sentBy(person: Person) {
  const { data } = await person.rpc('get_my_join_requests').throwOnError();
  return data;
}

/** The Join Requests to an Asker's Asks, as they see them under My Asks. */
export async function receivedBy(asker: Person) {
  const { data } = await asker.rpc('get_requests_to_my_asks').throwOnError();
  return data;
}
