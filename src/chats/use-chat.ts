import { uuid } from 'expo';
import { useNavigation } from 'expo-router';
import { useRef, useState } from 'react';
import { useChatChanges } from '@/chats/chat-changes';
import { useOutgoing, type Outgoing } from '@/chats/outgoing';
import { useMyProfile } from '@/profile/my-profile';
import {
  getChat,
  getChatPart,
  getChatPeople,
  getMeetingPoint,
  markChatRead,
  sendMessage,
  type Chat,
  type ChatMessage,
  type ChatPerson,
} from '@/server/operations';
import { useAction } from '@/use-action';
import { useOnReturn } from '@/use-on-return';

type Messages = { messages: ChatMessage[]; hasMore: boolean };

type Loaded = Messages & {
  /** Null if the person isn't in it, or no longer is. */
  chat: Chat | null;
  people: ChatPerson[];
  meetingPoint: string | null;
};

/**
 * An Ask's chat, as far back as the person has loaded it, and their messages on the way. Looked up
 * again whenever it changes, and each time the screen or the app is returned to.
 */
export function useChat(askId: string) {
  const [value, setValue] = useState<Loaded>();
  const [outgoing, setOutgoing] = useOutgoing(askId);
  const navigation = useNavigation();
  const { reload: reloadProfile } = useMyProfile();
  const loading = useAction();
  const loadingEarlier = useAction();
  const wantedCount = useRef(0);
  const lastLoad = useRef(0);
  const readUpTo = useRef(0);

  /** Looks it all up, until it has at least as many messages as wanted. */
  async function load() {
    const thisLoad = ++lastLoad.current;
    try {
      const [chat, people, meetingPoint, messages] = await Promise.all([
        getChat(askId),
        getChatPeople(askId),
        getMeetingPoint(askId),
        getMessages(wantedCount.current),
      ]);
      // Something newer has been asked for since.
      if (thisLoad !== lastLoad.current) return;
      wantedCount.current = messages.messages.length;
      setValue({ chat, people, meetingPoint, ...messages });
      const arrived = new Set(messages.messages.map((message) => message.message_id));
      setOutgoing((all) => all.filter(({ id, state }) => state !== 'sent' && !arrived.has(id)));
      markRead(messages.messages[0]);
    } catch (cause) {
      if (thisLoad === lastLoad.current) throw cause;
    }
  }

  async function getMessages(count: number): Promise<Messages> {
    let loaded = await getChatPart(askId);
    while (loaded.hasMore && loaded.messages.length < count) {
      const next = await getChatPart(askId, loaded.messages.at(-1));
      loaded = { messages: [...loaded.messages, ...next.messages], hasMore: next.hasMore };
    }
    return loaded;
  }

  function markRead(newest?: ChatMessage) {
    if (!newest || newest.position <= readUpTo.current) return;
    // They may have gone back already, while it was being looked up.
    if (!navigation.isFocused()) return;
    markChatRead(askId, newest).then(
      () => (readUpTo.current = Math.max(readUpTo.current, newest.position)),
      // It stays unread in the Chats tab, and is tried again the next time the chat is looked up.
      () => {},
    );
  }

  const reload = () => loading.run(load);
  useOnReturn(reload);
  useChatChanges(reload, askId);

  const update = (id: string, change: Partial<Outgoing>) =>
    setOutgoing((all) => all.map((one) => (one.id === id ? { ...one, ...change } : one)));

  async function deliver(id: string, text: string) {
    try {
      await sendMessage(askId, id, text);
      update(id, { state: 'sent' });
    } catch (cause) {
      update(id, { state: 'failed', error: cause instanceof Error ? cause.message : undefined });
      // It may have been refused because they no longer have a picture.
      reloadProfile().catch(() => {});
    }
    // Even after a failure, as it may mean the chat isn't as shown.
    await reload();
  }

  return {
    value,
    error: loading.error,
    /** Newest first, like the loaded messages they come after. */
    outgoing: [...outgoing].reverse(),
    send(text: string) {
      const id = uuid.v4();
      setOutgoing((all) => [...all, { id, text, state: 'sending' }]);
      deliver(id, text);
    },
    retry({ id, text }: Outgoing) {
      update(id, { state: 'sending', error: undefined });
      deliver(id, text);
    },
    discard: ({ id }: Outgoing) => setOutgoing((all) => all.filter((one) => one.id !== id)),
    earlier: {
      busy: loadingEarlier.busy,
      error: loadingEarlier.error,
      load() {
        wantedCount.current += 1;
        return loadingEarlier.run(load);
      },
    },
    reload,
  };
}
