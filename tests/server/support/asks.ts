import type { Database } from '@/server/database.types';
import type { FeedFilters } from '@/server/operations';
import type { Person } from './people';

type AskDetails = Database['public']['Functions']['post_ask']['Args'];
const usualDetails = {
  title: 'Beginner tennis',
  category: 'Sports',
  kind: 'Ongoing',
  online: false,
  neighbourhood: 'Model Town',
} satisfies AskDetails;

/** What an Asker fills in, with only the details that matter to a test. */
export function askDetails(details: Partial<AskDetails> = {}): AskDetails {
  return { ...usualDetails, ...details };
}

/** Posts an Ask and gives its id. The Asker needs a picture. */
export async function postAsk(asker: Person, details: Partial<AskDetails> = {}) {
  const { data } = await asker.rpc('post_ask', askDetails(details)).throwOnError();
  return data;
}

/** Saves an Ask's form again, with everything as usual except what matters to a test. */
export async function editAsk(asker: Person, askId: string, details: Partial<AskDetails> = {}) {
  await asker.rpc('edit_ask', { ask_id: askId, ...askDetails(details) }).throwOnError();
}

export const cancelAsk = (person: Pick<Person, 'rpc'>, askId: string) =>
  person.rpc('cancel_ask', { ask_id: askId });

/** What someone is told about one of their own Asks under My Asks. */
export async function underMyAsks(asker: Person, askId: string) {
  const { data } = await asker.rpc('get_my_asks').throwOnError();
  return data.find((ask) => ask.ask_id === askId);
}

/** An Ask's meeting point, or null if it has none or this person may not have it. */
export const meetingPointFor = async (person: Person, askId: string) =>
  (await person.rpc('get_meeting_point', { ask_id: askId }).throwOnError()).data;

/** One Ask as it appears in someone's Feed, or undefined if it doesn't. */
export async function inFeed(person: Person, askId: string) {
  return (await wholeFeed(person)).find((ask) => ask.ask_id === askId);
}

/** Everything in someone's Feed that gets through their filters, in order. */
export async function wholeFeed(person: Person, filters: FeedFilters = {}) {
  const asks = [];
  for await (const part of feedInParts(person, 50, filters)) asks.push(...part);
  return asks;
}

/** Someone's Feed a part at a time, as the app loads it. */
export async function* feedInParts(person: Person, page_size: number, filters: FeedFilters = {}) {
  let after: string | undefined;
  while (true) {
    const { data } = await person
      .rpc('get_feed', { ...filters, page_size, after })
      .throwOnError();
    yield data;
    if (data.length < page_size) return;
    after = data.at(-1)?.feed_position;
  }
}
