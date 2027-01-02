import { router, useLocalSearchParams } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { BlockedBuddyWarning } from '@/asks/blocked-buddy-warning';
import { CategoryName } from '@/asks/category-name';
import {
  describeAges,
  describeSpots,
  describeWhen,
  describeWhere,
  hasEnded,
  isBuddy,
} from '@/asks/describe-ask';
import { JoinAsk } from '@/asks/join-ask';
import { useAskPage } from '@/asks/use-ask-page';
import { usePersonId } from '@/auth/session';
import { useChatChanges } from '@/chats/chat-changes';
import { Button } from '@/components/button';
import { FormScreen } from '@/components/form-screen';
import { LoadStatus } from '@/components/load-status';
import { PersonRow } from '@/components/person-row';
import { Body, Note } from '@/components/text';
import { BlockButton } from '@/profile/block-button';
import { ReportButton } from '@/reports/report-button';
import { colors, fonts } from '@/theme';

export default function AskPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const personId = usePersonId();
  const loaded = useAskPage(id);
  // Its chat changes whenever someone becomes a Buddy or no longer is one, which can bring a warning.
  useChatChanges(loaded.reload, id);
  const { value } = loaded;
  const ask = value?.ask;
  const ages = ask && describeAges(ask);
  const amBuddy = ask && isBuddy(ask.join_request_status, ask.status);

  return (
    <FormScreen title={ask?.title ?? 'Ask'}>
      <LoadStatus loaded={loaded} />
      {value && !ask && (
        <>
          <Note>This Ask isn’t available.</Note>
          {/* They may have seen it before. It's here whatever the reason, so it gives nothing away. */}
          <ReportButton what="ask" id={id} />
        </>
      )}
      {ask && (
        <>
          <CategoryName category={ask.category} />
          {ask.has_blocked_buddy && <BlockedBuddyWarning />}
          {ask.details !== '' && <Body>{ask.details}</Body>}
          <View style={styles.facts}>
            <Fact label="When" value={describeWhen(ask)} />
            <Fact label="Where" value={describeWhere(ask)} />
            <Fact label="Spots" value={describeSpots(ask)} />
            {ask.who_pays && <Fact label="Cost" value={ask.who_pays} />}
            {ages && <Fact label="Ages" value={ages} />}
            {ask.same_gender && <Fact label="Open to" value="Same gender only" />}
            {ask.verified_only && <Fact label="Blue check" value="Needed to join" />}
            {(value.meetingPoint || (amBuddy && !ask.online)) && (
              <Fact label="Meet at" value={value.meetingPoint ?? 'Not set yet'} />
            )}
          </View>
          <PersonRow
            personId={ask.asker_id}
            firstName={ask.asker_first_name}
            age={ask.asker_age}
            pictureId={ask.asker_picture_id}
            isVerified={ask.asker_is_verified}
          />
          {!ask.online && ask.asker_id !== personId && !amBuddy && !hasEnded(ask.status) && (
            <Note>The exact meeting point appears once you’re accepted.</Note>
          )}
          {ask.asker_id !== personId && <JoinAsk ask={ask} />}
          {ask.has_chat && (
            <Button
              label="Open chat"
              onPress={() => router.push({ pathname: '/chat/[id]', params: { id } })}
            />
          )}
          {ask.asker_id !== personId && (
            <>
              <ReportButton what="ask" id={id} firstName={ask.asker_first_name} />
              <BlockButton personId={ask.asker_id} firstName={ask.asker_first_name} />
            </>
          )}
        </>
      )}
      <Button label="Back" kind="outline" onPress={() => router.back()} />
    </FormScreen>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.fact}>
      <Body style={styles.factLabel}>{label}</Body>
      <Body style={styles.factValue}>{value}</Body>
    </View>
  );
}

const styles = StyleSheet.create({
  facts: { gap: 7 },
  fact: { flexDirection: 'row', gap: 16 },
  factLabel: { width: 84, color: colors.mute },
  factValue: { flex: 1, fontFamily: fonts.bodySemiBold },
});
