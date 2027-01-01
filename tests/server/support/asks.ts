import type { Database } from '@/server/database.types';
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

/** One Ask as it appears in someone's Feed, or undefined if it doesn't. */
export async function inFeed(person: Person, askId: string) {
  const { data } = await person.rpc('get_feed').throwOnError();
  return data.find((ask) => ask.ask_id === askId);
}
