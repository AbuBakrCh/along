import { MyAskCard } from '@/asks/my-ask-card';
import { PostAskButton } from '@/asks/post-ask-button';
import { LoadStatus } from '@/components/load-status';
import { TabScreen } from '@/components/tab-screen';
import { Note } from '@/components/text';
import { getMyAsks } from '@/server/operations';
import { useLoaded } from '@/use-loaded';

export default function MyAsks() {
  const loaded = useLoaded(getMyAsks);
  const asks = loaded.value;

  return (
    <TabScreen title="My Asks" onRefresh={loaded.reload}>
      <LoadStatus loaded={loaded} />
      {asks?.length === 0 && (
        <>
          <Note>You haven’t posted an Ask yet.</Note>
          <PostAskButton />
        </>
      )}
      {asks?.map((ask) => (
        <MyAskCard key={ask.ask_id} ask={ask} onChanged={loaded.reload} />
      ))}
    </TabScreen>
  );
}
