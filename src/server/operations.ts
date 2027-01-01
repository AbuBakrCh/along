import { FunctionsHttpError } from '@supabase/supabase-js';
import { publishableKey, server, serverUrl } from './client';
import type { Database } from './database.types';

/**
 * Everything the app can ask the server to do, apart from signing in and out
 * (src/auth). Screens call these and never read or write tables; the server
 * enforces who may do what.
 */
export async function getMyAccount() {
  const { data } = await server.rpc('get_my_account').single().throwOnError();
  return data;
}

export type Gender = Database['public']['Enums']['gender'];

type Operations = Database['public']['Functions'];
export type MyProfile = Operations['get_my_profile']['Returns'][number];

/** Null until the person has created a profile. */
export async function getMyProfile(): Promise<MyProfile | null> {
  const { data } = await server.rpc('get_my_profile').maybeSingle().throwOnError();
  return data;
}

/** Gender and date of birth can't be changed afterwards. */
export async function createMyProfile(details: Operations['create_my_profile']['Args']) {
  await server.rpc('create_my_profile', details).throwOnError();
}

export async function updateMyProfile(edits: Operations['update_my_profile']['Args']) {
  await server.rpc('update_my_profile', edits).throwOnError();
}

/** Someone's profile as other people see it. Null if it isn't available to this person. */
export async function getProfile(personId: string) {
  const { data } = await server
    .rpc('get_profile', { person_id: personId })
    .maybeSingle()
    .throwOnError();
  return data;
}

/** Adds or changes the person's picture, given as a JPEG. */
export async function setMyPicture(picture: ArrayBuffer) {
  await changeMyPicture({ body: picture });
}

export async function removeMyPicture() {
  await changeMyPicture({ method: 'DELETE' });
}

async function changeMyPicture(change: { body: ArrayBuffer } | { method: 'DELETE' }) {
  const { error } = await server.functions.invoke('my-picture', change);
  if (error instanceof FunctionsHttpError) {
    const { message } = await error.context.json().catch(() => ({}));
    throw new Error(message ?? 'Something went wrong. Try again.');
  }
  if (error) throw error;
}

export type PictureCopy = 'small' | 'full';

/** Where an image can load a picture from. The server checks it's for this person. */
export async function getPictureSource(pictureId: string, copy: PictureCopy) {
  const { data, error } = await server.auth.getSession();
  if (error) throw error;
  return {
    uri: `${serverUrl}/storage/v1/object/authenticated/pictures/${copy}/${pictureId}.jpg`,
    headers: { apikey: publishableKey, Authorization: `Bearer ${data.session?.access_token}` },
  };
}

export async function getNeighbourhoods() {
  const { data } = await server.rpc('get_neighbourhoods').throwOnError();
  return data;
}

export type AskKind = Database['public']['Enums']['ask_kind'];
export type WhoPays = Database['public']['Enums']['who_pays'];
/** What a list shows of an Ask. */
export type AskSummary = Operations['get_my_asks']['Returns'][number];

/** Needs a picture. */
export async function postAsk(details: Operations['post_ask']['Args']) {
  await server.rpc('post_ask', details).throwOnError();
}

export type FeedFilters = Pick<
  Operations['get_feed']['Args'],
  'only_category' | 'within_km' | 'dates'
>;
export type FeedAsk = Operations['get_feed']['Returns'][number];

const feedPartSize = 20;

/**
 * Other people's Asks that are still open to join, a part at a time: the first
 * part, or the one that follows an Ask.
 */
export async function getFeedPart(filters: FeedFilters, after?: FeedAsk) {
  const { data } = await server
    .rpc('get_feed', { ...filters, after: after?.feed_position, page_size: feedPartSize })
    .throwOnError();
  return { asks: data, hasMore: data.length === feedPartSize };
}

/** The Asks the person posted, including past ones. */
export async function getMyAsks() {
  const { data } = await server.rpc('get_my_asks').throwOnError();
  return data;
}

/** What an Ask's page shows. The generated types don't say its ages can be null. */
export type Ask = Omit<
  Operations['get_ask']['Returns'][number],
  'youngest_age' | 'oldest_age'
> & { youngest_age: number | null; oldest_age: number | null };

/** Null if it isn't available to this person, such as when its limits leave them out. */
export async function getAsk(askId: string): Promise<Ask | null> {
  const { data } = await server.rpc('get_ask', { ask_id: askId }).maybeSingle().throwOnError();
  return data;
}

/** Null unless the Ask has one and the person may know it. */
export async function getMeetingPoint(askId: string): Promise<string | null> {
  const { data } = await server.rpc('get_meeting_point', { ask_id: askId }).throwOnError();
  return data;
}
