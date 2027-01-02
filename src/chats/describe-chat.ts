import { describeCancelled } from '@/asks/describe-ask';
import type { Chat, ChatSummary } from '@/server/operations';

/** Why nobody can write in a read-only chat. */
export function describeReadOnly(chat: Chat, amAsker: boolean) {
  if (chat.status === 'Cancelled') {
    return `${amAsker ? 'You cancelled this Ask' : describeCancelled(chat.asker_first_name)}, so its chat is read-only.`;
  }
  if (chat.kind === 'One-off') return 'This chat became read-only 7 days after the Ask started.';
  if (chat.status === 'Closed') {
    return 'This chat became read-only 14 days after the Ask was posted or last renewed.';
  }
  return amAsker
    ? 'This Ask has expired, so its chat is read-only. Renew it under My Asks to write here again.'
    : `This Ask has expired, so its chat is read-only until ${chat.asker_first_name} renews it.`;
}

/**
 * A chat's latest message, as the Chats tab shows it. The sender is apart if they have the blue
 * check, which goes between them and what they said.
 */
export function describeLatest(chat: ChatSummary, personId: string | null | undefined) {
  const { latest_text: text, latest_sender_first_name: sender } = chat;
  if (text === null) return { text: 'Say hello' };
  if (chat.latest_sender_id === personId) return { text: `You: ${text}` };
  if (chat.latest_sender_is_verified) return { verifiedSender: sender, text };
  return { text: `${sender}: ${text}` };
}
