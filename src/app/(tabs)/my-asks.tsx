import { useState } from 'react';
import { MyAskCard } from '@/asks/my-ask-card';
import { MyRequestCard } from '@/asks/my-request-card';
import { PostAskButton } from '@/asks/post-ask-button';
import { Chips } from '@/components/fields';
import { LoadStatus } from '@/components/load-status';
import { TabScreen } from '@/components/tab-screen';
import { Note } from '@/components/text';
import { getMyAsks, getMyJoinRequests, getRequestsToMyAsks } from '@/server/operations';
import { useAction } from '@/use-action';
import { useLoaded } from '@/use-loaded';

const parts = ['Posted', 'Joined'] as const;

export default function MyAsks() {
  const [part, setPart] = useState<(typeof parts)[number]>('Posted');
  const loaded = useLoaded(async () => {
    const [posted, received, sent] = await Promise.all([
      getMyAsks(),
      getRequestsToMyAsks(),
      getMyJoinRequests(),
    ]);
    return { posted, received, sent };
  });
  const { value } = loaded;
  // One for all of them, so that closing one clears another's message that there are too many.
  const { busy, error, run } = useAction();
  const [changedId, setChangedId] = useState<string>();

  /** Changes an Ask or a Join Request. */
  function change(id: string, action: (id: string) => Promise<void>) {
    setChangedId(id);
    return run(async () => {
      try {
        await action(id);
      } finally {
        // Even after a failure, as it may mean things aren't as shown.
        await loaded.reload();
      }
    });
  }

  /** What a card needs to change what it shows. */
  const changing = (id: string) => ({
    busy,
    error: changedId === id ? error : undefined,
    onChange: (action: (id: string) => Promise<void>) => change(id, action),
  });

  return (
    <TabScreen title="My Asks" onRefresh={loaded.reload}>
      <Chips single label="Which Asks" options={parts} chosen={[part]} onPress={setPart} />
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
            {...changing(ask.ask_id)}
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
            {...changing(request.join_request_id)}
          />
        ))}
    </TabScreen>
  );
}
