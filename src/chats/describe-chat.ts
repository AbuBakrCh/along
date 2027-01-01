import { describeCancelled } from '@/asks/describe-ask';
import type { Chat, ChatSummary } from '@/server/operations';

/** Why nobody can write in a read-only chat. */
export function describeReadOnly(chat: Chat, amAsker: boolean) {
  if (chat.status === 'Cancelled') {
    return `${amAsker ? 'You cancelled this Ask' : describeCancelled(chat.asker_first_name)}, so its chat is read-only.`;
  }
  if (chat.kind === 'One-off') return 'This chat became read-only 7 days after the Ask started.';
  if (chat.status === 'Closed') return 'This Ask is closed, so its chat is read-only.';
  return amAsker
    ? 'This Ask has expired, so its chat is read-only. Renew it under My Asks to write here again.'
    : `This Ask has expired, so its chat is read-only until ${chat.asker_first_name} renews it.`;
}

/** A chat's latest message, as the Chats tab shows it. */
export function describeLatest(chat: ChatSummary, personId: string | null | undefined) {
  if (chat.latest_text === null) return 'Say hello';
  const sender = chat.latest_sender_id === personId ? 'You' : chat.latest_sender_first_name;
  return `${sender}: ${chat.latest_text}`;
}
