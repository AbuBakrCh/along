import { useEffect, useState } from 'react';
import { AskCard } from '@/asks/ask-card';
import { PostAskButton } from '@/asks/post-ask-button';
import { LoadStatus } from '@/components/load-status';
import { TabScreen } from '@/components/tab-screen';
import { Note } from '@/components/text';
import { getFeed } from '@/server/operations';
import { useLoaded } from '@/use-loaded';

export default function Feed() {
  const loaded = useLoaded(getFeed);
  const now = useMinute();
  // The server leaves out Asks that have started; this is for any that start while it's open.
  const asks = loaded.value?.filter(
    (ask) => ask.kind === 'Ongoing' || Date.parse(ask.starts_at) > now,
  );

  return (
    <TabScreen title="Who’s up for it?" onRefresh={loaded.reload} floating={<PostAskButton />}>
      <LoadStatus loaded={loaded} />
      {asks?.length === 0 && <Note>Nothing here yet.</Note>}
      {asks?.map((ask) => (
        <AskCard
          key={ask.ask_id}
          ask={ask}
          asker={{ firstName: ask.asker_first_name, pictureId: ask.asker_picture_id }}
        />
      ))}
    </TabScreen>
  );
}

/** The time, kept right to within a minute. */
function useMinute() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}
