import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { CategoryName } from '@/asks/category-name';
import { describeBuddies, describeWhen, describeWhere, type AskPlace } from '@/asks/describe-ask';
import { PersonPicture } from '@/components/person-picture';
import { Body, Note } from '@/components/text';
import type { AskSummary } from '@/server/operations';
import { colors, fonts } from '@/theme';

type AskCardProps = {
  ask: AskSummary & AskPlace;
  /** Left out under My Asks, where it's always the person themselves. */
  asker?: { firstName: string; pictureId: string | null };
};

/** An Ask in a list. Tapping it opens its page. */
export function AskCard({ ask, asker }: AskCardProps) {
  return (
    <Pressable
      role="button"
      onPress={() => router.push({ pathname: '/ask/[id]', params: { id: ask.ask_id } })}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}>
      <CategoryName category={ask.category} />
      <Text style={styles.title}>{ask.title}</Text>
      <Body>{describeWhen(ask)}</Body>
      <Note>{describeWhere(ask)}</Note>
      <View style={styles.bottom}>
        {asker && (
          <View style={styles.asker}>
            <PersonPicture firstName={asker.firstName} pictureId={asker.pictureId} size={32} />
            <Text style={styles.name} numberOfLines={1}>
              {asker.firstName}
            </Text>
          </View>
        )}
        <Note>{describeBuddies(ask)}</Note>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.card, borderRadius: 20, padding: 16 },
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
