import { StyleSheet } from 'react-native';
import { AskCard } from '@/asks/ask-card';
import { describeJoinRequestOrSpots } from '@/asks/describe-ask';
import { FeedFilterChips } from '@/asks/feed-filter-chips';
import { PostAskButton } from '@/asks/post-ask-button';
import { TodayGroup } from '@/asks/today-group';
import { useFeed } from '@/asks/use-feed';
import { Button } from '@/components/button';
import { LoadStatus } from '@/components/load-status';
import { TabScreen } from '@/components/tab-screen';
import { ErrorText, Heading, Note } from '@/components/text';

export default function Feed() {
  const feed = useFeed();
  const { value, filters, more } = feed;
  const today = value?.asks.filter((ask) => ask.group_heading) ?? [];
  const others = value?.asks.filter((ask) => !ask.group_heading) ?? [];
  const isEmpty = value?.asks.length === 0 && !value.hasMore;
  const isFiltered = Object.values(filters).some((filter) => filter !== undefined);

  return (
    <TabScreen
      title="Who’s up for it?"
      onRefresh={feed.reload}
      floating={isEmpty ? undefined : <PostAskButton />}>
      <FeedFilterChips value={filters} onChange={feed.filter} />
      <LoadStatus loaded={feed} />
      {isEmpty && (
        <>
          <Note>
            {isFiltered
              ? 'Nothing matches these filters. Clear them, or post an Ask and let people come to you.'
              : 'Nothing here yet. Post an Ask and let people come to you.'}
          </Note>
          {isFiltered && (
            <Button label="Clear filters" kind="outline" onPress={() => feed.filter({})} />
          )}
          <PostAskButton />
        </>
      )}
      {today.length > 0 && <TodayGroup heading={today[0].group_heading} asks={today} />}
      {today.length > 0 && others.length > 0 && (
        <Heading style={styles.others}>More for you</Heading>
      )}
      {others.map((ask) => (
        <AskCard
          key={ask.ask_id}
          ask={ask}
          asker={{
            firstName: ask.asker_first_name,
            pictureId: ask.asker_picture_id,
            isVerified: ask.asker_is_verified,
          }}
          spots={describeJoinRequestOrSpots(ask)}
        />
      ))}
      {more.error && <ErrorText>{more.error}</ErrorText>}
      {value?.hasMore && (
        <Button label="Show more" kind="outline" disabled={more.busy} onPress={more.load} />
      )}
    </TabScreen>
  );
}

const styles = StyleSheet.create({
  others: { fontSize: 20, lineHeight: 24, marginTop: 10 },
});
