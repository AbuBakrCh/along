import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { CategoryName } from '@/asks/category-name';
import {
  blueCheckNeeded,
  describeBuddies,
  describeWhen,
  describeWhere,
  type AskPlace,
} from '@/asks/describe-ask';
import { WithBlueCheck } from '@/components/blue-check';
import { PersonPicture } from '@/components/person-picture';
import { Body, Note } from '@/components/text';
import type { AskSummary } from '@/server/operations';
import { colors, fonts } from '@/theme';

type AskCardProps = {
  /** It only comes with whether it's a Verified-only Ask in the Feed. */
  ask: AskSummary & AskPlace & { verified_only?: boolean };
  /** Left out under My Asks, where it's always the person themselves. */
  asker?: { firstName: string; pictureId: string | null; isVerified: boolean };
  /** Said in place of how many more Buddies it needs. */
  spots?: string;
  /** Shown below, such as buttons. Tapping there doesn't open the Ask's page. */
  children?: ReactNode;
};

/** An Ask in a list. Tapping it opens its page. */
export function AskCard({ ask, asker, spots, children }: AskCardProps) {
  return (
    <View style={styles.card}>
      <Pressable
        role="button"
        onPress={() => router.push({ pathname: '/ask/[id]', params: { id: ask.ask_id } })}
        style={({ pressed }) => [styles.ask, pressed && styles.pressed]}>
        <CategoryName category={ask.category} />
        <Text style={styles.title}>{ask.title}</Text>
        <Body>{describeWhen(ask)}</Body>
        <Note>{describeWhere(ask)}</Note>
        {ask.verified_only && <Note>{blueCheckNeeded}</Note>}
        <View style={styles.bottom}>
          {asker && (
            <View style={styles.asker}>
              <PersonPicture firstName={asker.firstName} pictureId={asker.pictureId} size={32} />
              <WithBlueCheck isVerified={asker.isVerified}>
                <Text style={styles.name} numberOfLines={1}>
                  {asker.firstName}
                </Text>
              </WithBlueCheck>
            </View>
          )}
          <Note>{spots ?? describeBuddies(ask)}</Note>
        </View>
      </Pressable>
      {children && <View style={styles.below}>{children}</View>}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.card, borderRadius: 20 },
  ask: { padding: 16 },
  below: { gap: 10, paddingHorizontal: 16, paddingBottom: 16 },
  pressed: { opacity: 0.8 },
  title: {
    fontFamily: fonts.heading,
    fontSize: 20,
    lineHeight: 24,
    color: colors.ink,
    marginTop: 10,
    marginBottom: 6,
  },
  bottom: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginTop: 14,
  },
  asker: { flexDirection: 'row', alignItems: 'center', gap: 10, flexShrink: 1 },
  name: { fontFamily: fonts.bodyBold, fontSize: 16, color: colors.ink, flexShrink: 1 },
});
