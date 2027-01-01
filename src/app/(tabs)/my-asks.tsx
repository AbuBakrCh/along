import { AskCard } from '@/asks/ask-card';
import { PostAskButton } from '@/asks/post-ask-button';
import { TabScreen } from '@/components/tab-screen';
import { ErrorText, Note } from '@/components/text';
import { getMyAsks } from '@/server/operations';
import { useLoaded } from '@/use-loaded';

export default function MyAsks() {
  const { value: asks, error, reload } = useLoaded(getMyAsks);

  return (
    <TabScreen title="My Asks" onRefresh={reload}>
      {error && <ErrorText>{error}</ErrorText>}
      {!asks && !error && <Note>Loading…</Note>}
      {asks?.length === 0 && (
        <>
          <Note>You haven’t posted an Ask yet.</Note>
          <PostAskButton />
        </>
      )}
      {asks?.map((ask) => (
        <AskCard key={ask.ask_id} ask={ask} />
      ))}
    </TabScreen>
  );
}
