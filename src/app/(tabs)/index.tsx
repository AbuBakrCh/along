import { AskCard } from '@/asks/ask-card';
import { PostAskButton } from '@/asks/post-ask-button';
import { TabScreen } from '@/components/tab-screen';
import { ErrorText, Note } from '@/components/text';
import { getFeed } from '@/server/operations';
import { useLoaded } from '@/use-loaded';

export default function Feed() {
  const { value: asks, error, reload } = useLoaded(getFeed);

  return (
    <TabScreen title="Who’s up for it?" onRefresh={reload} floating={<PostAskButton />}>
      {error && <ErrorText>{error}</ErrorText>}
      {!asks && !error && <Note>Loading…</Note>}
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
