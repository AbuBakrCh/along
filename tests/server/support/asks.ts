import type { Database } from '@/server/database.types';
import type { Person } from './people';

type AskDetails = Database['public']['Functions']['post_ask']['Args'];
export type FeedFilters = Pick<
  Database['public']['Functions']['get_feed']['Args'],
  'only_category' | 'within_km' | 'dates'
>;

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

/** Someone's Feed a part at a time, as the app loads it while they scroll. */
export async function* feedInParts(person: Person, page_size: number, filters: FeedFilters = {}) {
  let after: string | undefined;
  while (true) {
    const { data } = await person
      .rpc('get_feed', { ...filters, page_size, after })
      .throwOnError();
    yield data;
    if (data.length < page_size) return;
    after = data.at(-1)?.place;
  }
}
