import { TabScreen } from '@/components/tab-screen';
import { Note } from '@/components/text';

export default function Chats() {
  return (
    <TabScreen title="Chats">
      <Note>A chat opens when an Asker accepts you, or when you accept someone.</Note>
    </TabScreen>
  );
}
