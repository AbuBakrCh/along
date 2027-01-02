import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { blueCheckNeeded, describeTime, describeWhere } from '@/asks/describe-ask';
import { Kite } from '@/components/kite';
import { PersonPicture } from '@/components/person-picture';
import { Heading, Note } from '@/components/text';
import type { FeedAsk } from '@/server/operations';
import { colors, fonts } from '@/theme';

/** Today's Asks, at the top of the Feed. Tapping one opens its page. */
export function TodayGroup({ heading, asks }: { heading: string; asks: FeedAsk[] }) {
  return (
    <View style={styles.group}>
      <Heading style={styles.heading}>{heading}</Heading>
      {asks.map((ask, index) => (
        <Pressable
          key={ask.ask_id}
          role="button"
          onPress={() => router.push({ pathname: '/ask/[id]', params: { id: ask.ask_id } })}
          style={({ pressed }) => [styles.ask, index > 0 && styles.line, pressed && styles.pressed]}>
          <Kite category={ask.category} size={32} />
          <View style={styles.words}>
            <Text style={styles.title}>{ask.title}</Text>
            <Note>
              {describeTime(new Date(ask.starts_at))} · {describeWhere(ask)}
            </Note>
            {ask.verified_only && <Note>{blueCheckNeeded}</Note>}
          </View>
          <PersonPicture
            firstName={ask.asker_first_name}
            pictureId={ask.asker_picture_id}
            size={34}
          />
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  group: {
    backgroundColor: colors.card,
    borderWidth: 3,
    borderColor: colors.sun,
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 4,
  },
  heading: { fontSize: 20, lineHeight: 24 },
  ask: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  line: { borderTopWidth: 1, borderTopColor: colors.line },
  pressed: { opacity: 0.8 },
  words: { flex: 1 },
  title: { fontFamily: fonts.bodyBold, fontSize: 16, color: colors.ink },
});
