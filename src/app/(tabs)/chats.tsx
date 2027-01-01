import { useChatChanges } from '@/chats/chat-changes';
import { ChatRow } from '@/chats/chat-row';
import { LoadStatus } from '@/components/load-status';
import { TabScreen } from '@/components/tab-screen';
import { Note } from '@/components/text';
import { getMyChats } from '@/server/operations';
import { useLoaded } from '@/use-loaded';

export default function Chats() {
  const loaded = useLoaded(getMyChats);
  const { value, reload } = loaded;
  useChatChanges(reload);

  return (
    <TabScreen title="Chats" onRefresh={reload}>
      <LoadStatus loaded={loaded} />
      {value?.length === 0 && (
        <Note>A chat opens when an Asker accepts you, or when you accept someone.</Note>
      )}
      {value?.map((chat) => (
        <ChatRow key={chat.ask_id} chat={chat} />
      ))}
    </TabScreen>
  );
}
