import { router, useLocalSearchParams } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { CategoryName } from '@/asks/category-name';
import { describeAges, describeBuddies, describeWhen, describeWhere } from '@/asks/describe-ask';
import { usePersonId } from '@/auth/session';
import { Button } from '@/components/button';
import { FormScreen } from '@/components/form-screen';
import { LoadStatus } from '@/components/load-status';
import { PersonPicture } from '@/components/person-picture';
import { Body, Note } from '@/components/text';
import { getAsk, getMeetingPoint } from '@/server/operations';
import { colors, fonts } from '@/theme';
import { useLoaded } from '@/use-loaded';

export default function AskPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const personId = usePersonId();
  const loaded = useLoaded(async () => {
    const [ask, meetingPoint] = await Promise.all([getAsk(id), getMeetingPoint(id)]);
    return { ask, meetingPoint };
  });
  const { value } = loaded;
  const ask = value?.ask;
  const ages = ask && describeAges(ask);

  return (
    <FormScreen title={ask?.title ?? 'Ask'}>
      <LoadStatus loaded={loaded} />
      {value && !ask && <Note>This Ask isn’t available.</Note>}
      {ask && (
        <>
          <CategoryName category={ask.category} />
          {ask.details !== '' && <Body>{ask.details}</Body>}
          <View style={styles.facts}>
            <Fact label="When" value={describeWhen(ask)} />
            <Fact label="Where" value={describeWhere(ask)} />
            <Fact label="Spots" value={describeBuddies(ask)} />
            {ask.who_pays && <Fact label="Cost" value={ask.who_pays} />}
            {ages && <Fact label="Ages" value={ages} />}
            {ask.same_gender && <Fact label="Open to" value="Same gender only" />}
            {value.meetingPoint && <Fact label="Meet at" value={value.meetingPoint} />}
          </View>
          <Pressable
            role="button"
            accessibilityHint="Opens their profile"
            onPress={() =>
              router.push({ pathname: '/person/[id]', params: { id: ask.asker_id } })
            }
            style={styles.asker}>
            <PersonPicture
              firstName={ask.asker_first_name}
              pictureId={ask.asker_picture_id}
              size={46}
            />
            <Text style={styles.name}>
              {ask.asker_first_name}, {ask.asker_age}
            </Text>
          </Pressable>
          {!ask.online && ask.asker_id !== personId && (
            <Note>The exact meeting point appears once you’re accepted.</Note>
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
  factLabel: { width: 64, color: colors.mute },
  factValue: { flex: 1, fontFamily: fonts.bodySemiBold },
  asker: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  name: { flex: 1, fontFamily: fonts.bodyBold, fontSize: 16, color: colors.ink },
});
