import { useState } from 'react';
import { MyAskCard } from '@/asks/my-ask-card';
import { PostAskButton } from '@/asks/post-ask-button';
import { LoadStatus } from '@/components/load-status';
import { TabScreen } from '@/components/tab-screen';
import { Note } from '@/components/text';
import { getMyAsks } from '@/server/operations';
import { useAction } from '@/use-action';
import { useLoaded } from '@/use-loaded';

export default function MyAsks() {
  const loaded = useLoaded(getMyAsks);
  const asks = loaded.value;
  // One for all of them, so that closing one clears another's message that there are too many.
  const { busy, error, run } = useAction();
  const [changedId, setChangedId] = useState<string>();

  function change(askId: string, action: (askId: string) => Promise<void>) {
    setChangedId(askId);
    return run(async () => {
      try {
        await action(askId);
      } finally {
        // Even after a failure, as it may mean the Ask isn't as shown.
        await loaded.reload();
      }
    });
  }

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
        <MyAskCard
          key={ask.ask_id}
          ask={ask}
          busy={busy}
          error={changedId === ask.ask_id ? error : undefined}
          onChange={(action) => change(ask.ask_id, action)}
        />
      ))}
    </TabScreen>
  );
}
