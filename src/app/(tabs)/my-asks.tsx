import { router, useLocalSearchParams } from 'expo-router';
import { MyAskCard } from '@/asks/my-ask-card';
import { MyRequestCard } from '@/asks/my-request-card';
import { PostAskButton } from '@/asks/post-ask-button';
import { useChanges } from '@/use-changes';
import { Chips } from '@/components/fields';
import { LoadStatus } from '@/components/load-status';
import { TabScreen } from '@/components/tab-screen';
import { Note } from '@/components/text';
import { getMyAsks, getMyJoinRequests, getRequestsToMyAsks } from '@/server/operations';
import { useLoaded } from '@/use-loaded';

const parts = ['Posted', 'Joined'] as const;

export default function MyAsks() {
  // Part of the address, so that a notification can open either.
  const { part = 'Posted' } = useLocalSearchParams<{ part?: (typeof parts)[number] }>();
  const loaded = useLoaded(async () => {
    const [posted, received, sent] = await Promise.all([
      getMyAsks(),
      getRequestsToMyAsks(),
      getMyJoinRequests(),
    ]);
    return { posted, received, sent };
  });
  const { value } = loaded;
  const changesTo = useChanges(loaded.reload);

  return (
    <TabScreen title="My Asks" onRefresh={loaded.reload}>
      <Chips single label="Which Asks" options={parts} chosen={[part]} onPress={(chosen) => router.setParams({ part: chosen })} />
      <LoadStatus loaded={loaded} />
      {part === 'Posted' && value?.posted.length === 0 && (
        <>
          <Note>You haven’t posted an Ask yet.</Note>
          <PostAskButton />
        </>
      )}
      {part === 'Posted' &&
        value?.posted.map((ask) => (
          <MyAskCard
            key={ask.ask_id}
            ask={ask}
            requests={value.received.filter((request) => request.ask_id === ask.ask_id)}
            changesTo={changesTo}
          />
        ))}
      {part === 'Joined' && value?.sent.length === 0 && (
        <Note>Asks you’ve asked to join will appear here.</Note>
      )}
      {part === 'Joined' &&
        value?.sent.map((request) => (
          <MyRequestCard
            key={request.join_request_id}
            request={request}
            {...changesTo(request.join_request_id)}
          />
        ))}
    </TabScreen>
  );
}
