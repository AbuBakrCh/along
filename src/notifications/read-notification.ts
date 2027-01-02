import type { Href } from 'expo-router';

const askPage = (id: string): Href => ({ pathname: '/ask/[id]', params: { id } });
const myAsks = (part: 'Posted' | 'Joined') => (): Href => ({
  pathname: '/my-asks',
  params: { part },
});

/** The screen for each kind of notification. The kinds are `rules.notification_kind` on the server. */
const screens: Record<string, (askId: string) => Href> = {
  // Where Join Requests are answered.
  'Join Request': myAsks('Posted'),
  Accepted: askPage,
  'Ask changed': askPage,
  'Ask cancelled': askPage,
  'Ask removed': askPage,
  'Ask restored': askPage,
  'Blocked Buddy': askPage,
  'Ask starting': askPage,
  // Where it can be renewed.
  'Ask expiring': myAsks('Posted'),
  Message: (id) => ({ pathname: '/chat/[id]', params: { id } }),
  // They may not be able to open the Ask any more. It stays here, with what became of it.
  Declined: myAsks('Joined'),
  Removed: myAsks('Joined'),
};

/**
 * Where tapping a notification goes, given the data the server sent with it, or null for one that
 * was for someone else who used this phone, or that this version of the app doesn't know.
 */
export function screenFor(data: Record<string, unknown> | undefined, personId: string): Href | null {
  const { person_id, kind, ask_id } = data ?? {};
  if (person_id !== personId || typeof kind !== 'string' || typeof ask_id !== 'string') return null;
  return screens[kind]?.(ask_id) ?? null;
}

/** Whether it's about a message that the person can already see arrive. */
export const isForOpenChat = (
  data: Record<string, unknown> | undefined,
  openChat: string | undefined,
) => data?.kind === 'Message' && data.ask_id === openChat;
