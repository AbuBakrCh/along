import { TabScreen } from '@/components/tab-screen';
import { Note } from '@/components/text';

export default function MyAsks() {
  return (
    <TabScreen title="My Asks">
      <Note>Asks you post or join will appear here.</Note>
    </TabScreen>
  );
}
