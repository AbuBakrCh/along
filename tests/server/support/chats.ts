import type { RealtimeSystemPayload } from '@supabase/supabase-js';
import { onTestFinished, vi } from 'vitest';
import type { Person } from './people';

/** What sending a chat message gives back, whether or not it's refused. */
export const trySend = (
  person: Pick<Person, 'rpc'>,
  askId: string,
  text = 'See you there.',
  messageId: string = crypto.randomUUID(),
) => person.rpc('send_message', { ask_id: askId, message_id: messageId, text });

/** Sends a chat message and gives its id. The person needs a picture. */
export async function say(person: Person, askId: string, text?: string) {
  const messageId = crypto.randomUUID();
  await trySend(person, askId, text, messageId).throwOnError();
  return messageId;
}

/** What someone is told about an Ask's chat, or null if it isn't for them. */
export const chatFor = async (person: Person, askId: string) =>
  (await person.rpc('get_chat', { ask_id: askId }).maybeSingle().throwOnError()).data;

/** What someone can read in an Ask's chat, newest first. */
export async function messagesFor(person: Person, askId: string) {
  const { data } = await person.rpc('get_chat_messages', { ask_id: askId }).throwOnError();
  return data;
}

/** What `messagesFor` gives, but only what was said. */
export const textsFor = async (person: Person, askId: string) =>
  (await messagesFor(person, askId)).map(({ text }) => text);

/** Everyone in an Ask's chat, as someone in it sees them. */
export async function peopleIn(person: Person, askId: string) {
  const { data } = await person.rpc('get_chat_people', { ask_id: askId }).throwOnError();
  return data;
}

/** Marks everything someone can read in a chat now as read. */
export async function readChat(person: Person, askId: string) {
  const [newest] = await messagesFor(person, askId);
  await person
    .rpc('mark_chat_read', { ask_id: askId, up_to: newest.position })
    .throwOnError();
}

/** The chats someone has, as the Chats tab lists them. */
export async function chatsOf(person: Person) {
  const { data } = await person.rpc('get_my_chats').throwOnError();
  return data;
}

export const accessChanged = 'access changed';

type Listener = Pick<Person, 'channel' | 'realtime'>;

/**
 * Starts listening for changes to one person's chats, as the app does while it's open. Gives the
 * ids of the Asks whose chats have changed since, or null if the server won't let them listen.
 * `accessChanged` is among them each time they've been told that whether they may use Along has.
 */
export async function hearChanges(listener: Listener, personId: string, isPrivate = true) {
  const heard: string[] = [];
  await listener.realtime.setAuth();
  // Changes made between subscribing and the server saying it's ready are never heard.
  const channel = listener.channel(`person:${personId}`, {
    config: { private: isPrivate, broadcast: { replication_ready: true } },
  });
  onTestFinished(async () => void (await channel.unsubscribe()));
  const allowed = await new Promise<boolean>((resolve, reject) => {
    channel
      .on('broadcast', { event: 'chat-changed' }, ({ payload }) => heard.push(payload.ask_id))
      .on('broadcast', { event: 'access-changed' }, () => heard.push(accessChanged))
      .on('system', {}, ({ status, message }: RealtimeSystemPayload) => {
        if (status === 'ok') resolve(true);
        else reject(new Error(message));
      })
      .subscribe((status) => {
        if (status === 'CHANNEL_ERROR') resolve(false);
      });
  });
  return allowed ? heard : null;
}

/** Waits until someone has heard that a chat or their access changed, then forgets that they have. */
export async function hears(heard: string[] | null, change: string) {
  await vi.waitUntil(() => heard!.includes(change), { timeout: 10_000 });
  heard!.length = 0;
}

/** Long enough for any change so far to have been heard. */
export const aMoment = () => new Promise((resolve) => setTimeout(resolve, 1000));
