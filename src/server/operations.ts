import {
  type FunctionInvokeOptions,
  FunctionsHttpError,
  PostgrestError,
  type RealtimeSystemPayload,
} from '@supabase/supabase-js';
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

/** Why someone can't use Along, and until when, which is null for a ban. */
export type Restriction = { state: 'Suspended' | 'Banned'; reason: string; ends_at: string | null };

/** Null unless the person is suspended or banned. Then the server refuses everything but this. */
export async function getMyRestriction(): Promise<Restriction | null> {
  const { data } = await server.rpc('get_my_access').single().throwOnError();
  const { state, reason, ends_at } = data;
  return state === 'Allowed' ? null : { state, reason, ends_at };
}

/** Gender and date of birth can't be changed afterwards, except by an admin. */
export async function createMyProfile(details: Operations['create_my_profile']['Args']) {
  await server.rpc('create_my_profile', details).throwOnError();
}

export async function updateMyProfile(edits: Operations['update_my_profile']['Args']) {
  await server.rpc('update_my_profile', edits).throwOnError();
}

/**
 * Sends the person's notifications to this phone, given the address Expo gave it, until they sign
 * out on it. Keeping it again changes nothing.
 */
export async function keepMyPhone(phoneToken: string) {
  await server.rpc('keep_my_phone', { phone_token: phoneToken }).throwOnError();
}

/** Someone's profile as other people see it. Null if it isn't available to this person. */
export async function getProfile(personId: string) {
  const { data } = await server
    .rpc('get_profile', { person_id: personId })
    .maybeSingle()
    .throwOnError();
  return data;
}

/**
 * Hides the person and someone else from each other everywhere, without telling them. Any place
 * either has in the other's Asks ends.
 */
export async function blockPerson(personId: string) {
  await server.rpc('block_person', { person_id: personId }).throwOnError();
}

/** Doesn't give back a place that blocking ended. */
export async function unblockPerson(personId: string) {
  await server.rpc('unblock_person', { person_id: personId }).throwOnError();
}

/**
 * Whom the person has blocked, latest first. Leaves out anyone who had already blocked them, until
 * that's undone.
 */
export async function getBlockedPeople() {
  const { data } = await server.rpc('get_blocked_people').throwOnError();
  return data;
}

export type ReportReason = Database['public']['Enums']['report_reason'];

/**
 * Reports someone's profile to Along's admins. It says nothing if there's no such person, or they're
 * blocked, and nor do the two below.
 */
export async function reportProfile(personId: string, reason: ReportReason, details: string) {
  await server.rpc('report_profile', { person_id: personId, reason, details }).throwOnError();
}

/** Enough people reporting an Ask hides it until an admin has reviewed it. */
export async function reportAsk(askId: string, reason: ReportReason, details: string) {
  await server.rpc('report_ask', { ask_id: askId, reason, details }).throwOnError();
}

export async function reportMessage(messageId: string, reason: ReportReason, details: string) {
  await server.rpc('report_message', { message_id: messageId, reason, details }).throwOnError();
}

/** Adds or changes the person's picture, given as a JPEG. */
export async function setMyPicture(picture: ArrayBuffer) {
  await changeMyPicture({ body: picture });
}

export async function removeMyPicture() {
  await changeMyPicture({ method: 'DELETE' });
}

async function changeMyPicture(change: { body: ArrayBuffer } | { method: 'DELETE' }) {
  await callFunction('my-picture', change);
}

/** Calls one of the server's functions. Fails with its reason, which is meant for the person. */
async function callFunction(name: string, options: FunctionInvokeOptions) {
  const { error } = await server.functions.invoke(name, options);
  if (error instanceof FunctionsHttpError) {
    const { message } = await error.context.json().catch(() => ({}));
    throw new FunctionRefusal(
      message ?? 'Something went wrong. Try again.',
      error.context.status,
    );
  }
  if (error) throw error;
}

class FunctionRefusal extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export type CodeChannel = 'WhatsApp' | 'SMS';

/** Sends a code to a phone number, by SMS only if WhatsApp has been tried. */
export async function sendPhoneCode(number: string, by: CodeChannel) {
  await callFunction('my-phone', { body: { number, by } });
}

/** Whether a code couldn't be sent that way, so another might work. */
export const couldNotSend = (cause: unknown) =>
  cause instanceof FunctionRefusal && cause.status === 502;

/** Gives the person the blue check if it's the code they were last sent. */
export async function confirmPhoneCode(code: string) {
  await callFunction('my-phone', { method: 'PUT', body: { code } });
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
export type AskStatus = Database['public']['Enums']['ask_status'];
export type AskPage = Operations['get_ask']['Returns'][number];
export type MyAsk = Operations['get_my_asks']['Returns'][number];
/** What any list shows of an Ask. */
export type AskSummary = Omit<
  MyAsk,
  'status' | 'expires_at' | 'has_chat' | 'is_sharing_links'
>;

/** What an Asker fills in. */
export type AskDetails = Operations['post_ask']['Args'];

/** Needs a picture. */
export async function postAsk(details: AskDetails) {
  await server.rpc('post_ask', details).throwOnError();
}

/** Needs a picture. Replaces everything the Asker filled in before, so send it all. */
export async function editAsk(askId: string, details: AskDetails) {
  await server.rpc('edit_ask', { ask_id: askId, ...details }).throwOnError();
}

/** Takes one of the person's Asks out of the Feed. It can't be opened again. */
export async function closeAsk(askId: string) {
  await server.rpc('close_ask', { ask_id: askId }).throwOnError();
}

/** Ends one of the person's Asks for its Buddies too. It can't be undone. */
export async function cancelAsk(askId: string) {
  await server.rpc('cancel_ask', { ask_id: askId }).throwOnError();
}

/** Needs a picture. Gives one of the person's Ongoing Asks another 14 days in the Feed. */
export async function renewAsk(askId: string) {
  await server.rpc('renew_ask', { ask_id: askId }).throwOnError();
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

/** The Asks the person posted, including those no longer in the Feed. */
export async function getMyAsks() {
  const { data } = await server.rpc('get_my_asks').throwOnError();
  return data;
}

/** Null if it isn't available to this person, such as when its limits leave them out. */
export async function getAsk(askId: string): Promise<AskPage | null> {
  const { data } = await server.rpc('get_ask', { ask_id: askId }).maybeSingle().throwOnError();
  return data;
}

export type JoinRequestStatus = Database['public']['Enums']['join_request_status'];
/**
 * A Join Request the person sent. Everything about its Ask is null if they can no longer
 * see it, even while its Asker still sees their Social Links.
 */
export type MyJoinRequest = Operations['get_my_join_requests']['Returns'][number];
/** A Join Request to one of the person's own Asks. */
export type ReceivedRequest = Operations['get_requests_to_my_asks']['Returns'][number];

/**
 * Needs a picture. Only the Asker sees the message, and the person's Social Links if
 * they share them.
 */
export async function sendJoinRequest(askId: string, message: string, sharesLinks: boolean) {
  await server
    .rpc('send_join_request', { ask_id: askId, message, shares_links: sharesLinks })
    .throwOnError();
}

/** Takes back one of the person's Join Requests that is still waiting. */
export async function withdrawJoinRequest(joinRequestId: string) {
  await server
    .rpc('withdraw_join_request', { join_request_id: joinRequestId })
    .throwOnError();
}

/** Needs a picture. Makes the person who sent a Join Request a Buddy. */
export async function acceptJoinRequest(joinRequestId: string) {
  await server.rpc('accept_join_request', { join_request_id: joinRequestId }).throwOnError();
}

/** Whoever sent it can't send that Ask another. */
export async function declineJoinRequest(joinRequestId: string) {
  await server.rpc('decline_join_request', { join_request_id: joinRequestId }).throwOnError();
}

/** Gives up the person's own place as a Buddy. They can send the Ask another Join Request. */
export async function leaveAsk(askId: string) {
  await server.rpc('leave_ask', { ask_id: askId }).throwOnError();
}

/** Takes away the place of whoever sent a Join Request. They can't send that Ask another. */
export async function removeBuddy(joinRequestId: string) {
  await server.rpc('remove_buddy', { join_request_id: joinRequestId }).throwOnError();
}

/**
 * Stops the Buddies of one of the person's Asks seeing their Social Links because of it. Links
 * shared with them anywhere else stay shared.
 */
export async function stopSharingLinksWithBuddies(askId: string) {
  await server.rpc('stop_sharing_links_with_buddies', { ask_id: askId }).throwOnError();
}

/**
 * Stops the Asker seeing the person's Social Links because of a Join Request. They can't be shared
 * in it again. Links shared with them anywhere else stay shared.
 */
export async function stopSharingLinksWithAsker(joinRequestId: string) {
  await server
    .rpc('stop_sharing_links_with_asker', { join_request_id: joinRequestId })
    .throwOnError();
}

/** The Join Requests the person sent, whatever became of them. */
export async function getMyJoinRequests() {
  const { data } = await server.rpc('get_my_join_requests').throwOnError();
  return data;
}

/** The Join Requests to the person's own Asks, apart from withdrawn ones. */
export async function getRequestsToMyAsks() {
  const { data } = await server.rpc('get_requests_to_my_asks').throwOnError();
  return data;
}

/** Null unless the Ask has one and the person is its Asker or a Buddy. */
export async function getMeetingPoint(askId: string): Promise<string | null> {
  const { data } = await server.rpc('get_meeting_point', { ask_id: askId }).throwOnError();
  return data;
}

export type Chat = Operations['get_chat']['Returns'][number];
export type ChatPerson = Operations['get_chat_people']['Returns'][number];
export type ChatMessage = Operations['get_chat_messages']['Returns'][number];
/** A chat in the Chats tab. Everything about its latest message is null if there is none. */
export type ChatSummary = Operations['get_my_chats']['Returns'][number];

/** The chats the person is in, most recently active first. */
export async function getMyChats() {
  const { data } = await server.rpc('get_my_chats').throwOnError();
  return data;
}

/** Null unless the Ask has a chat and the person is in it. */
export async function getChat(askId: string): Promise<Chat | null> {
  const { data } = await server.rpc('get_chat', { ask_id: askId }).maybeSingle().throwOnError();
  return data;
}

/** Everyone in a chat, including the person themselves. Its Asker comes first. */
export async function getChatPeople(askId: string) {
  const { data } = await server.rpc('get_chat_people', { ask_id: askId }).throwOnError();
  return data;
}

const chatPartSize = 50;

/** A chat's messages, newest first, a part at a time: the newest, or those before another. */
export async function getChatPart(askId: string, before?: ChatMessage) {
  const { data } = await server
    .rpc('get_chat_messages', {
      ask_id: askId,
      before: before?.position,
      page_size: chatPartSize,
    })
    .throwOnError();
  return { messages: data, hasMore: data.length === chatPartSize };
}

/** Records that the person has read a chat as far as a message. */
export async function markChatRead(askId: string, { position }: ChatMessage) {
  await server.rpc('mark_chat_read', { ask_id: askId, up_to: position }).throwOnError();
}

const sendTimeout = 20_000;

/**
 * Needs a picture. Sending a message again with the same id never repeats it. Fails with a
 * reason to show the person.
 */
export async function sendMessage(askId: string, messageId: string, text: string) {
  // Without a limit, a weak connection could leave it neither sent nor failed.
  const tooLong = new AbortController();
  const timer = setTimeout(() => tooLong.abort(), sendTimeout);
  try {
    await server
      .rpc('send_message', { ask_id: askId, message_id: messageId, text })
      .abortSignal(tooLong.signal)
      .throwOnError();
  } catch (cause) {
    // P0001 is the server refusing it, in words meant for the person.
    if (cause instanceof PostgrestError && cause.code === 'P0001') throw cause;
    throw new Error('Check your connection and try again.', { cause });
  } finally {
    clearTimeout(timer);
  }
}

/** Stops showing the person the safety tips, in every chat. */
export async function dismissSafetyTips() {
  await server.rpc('dismiss_safety_tips').throwOnError();
}

const reopenAfter = 5_000;

/**
 * Listens for changes to any of the person's chats, and to whether they may use Along, until the
 * function it gives is called. Says which Ask's chat changed, or nothing each time it's ready to
 * hear, as any could have changed before.
 */
export function listenForChanges(
  personId: string,
  onChatChange: (askId?: string) => void,
  onAccessChange: () => void,
) {
  let stop = () => {};
  let stopped = false;

  async function start() {
    // The channel is theirs alone, so the server has to know who they are first.
    await server.realtime.setAuth();
    if (stopped) return;
    // Being subscribed isn't enough to hear everything: if nobody was connected, the server only
    // then starts watching for changes, and never sends the ones it missed. So it says when it is.
    const channel = server.channel(`person:${personId}`, {
      config: { private: true, broadcast: { replication_ready: true } },
    });
    stop = () => void server.removeChannel(channel);
    channel
      .on('broadcast', { event: 'chat-changed' }, ({ payload }) => onChatChange(payload.ask_id))
      .on('broadcast', { event: 'access-changed' }, onAccessChange)
      .on('system', {}, ({ status }: RealtimeSystemPayload) => {
        if (status === 'ok') onChatChange();
        // It couldn't get ready in time. Closing the channel opens it again below.
        else server.removeChannel(channel);
      })
      .subscribe((status) => {
        // Lost connections are restored by themselves, but not a channel the server closes, as it
        // does if their sign-in runs out first.
        if (status === 'CLOSED' && !stopped) setTimeout(start, reopenAfter);
        // Perhaps refused, if they were suspended or banned while the connection was lost.
        if (status === 'CHANNEL_ERROR') onAccessChange();
      });
  }

  start();
  return () => {
    stopped = true;
    stop();
  };
}
