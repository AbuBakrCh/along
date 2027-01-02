import { ScrollView, StyleSheet, Text } from 'react-native';
import { WithBlueCheck } from '@/components/blue-check';
import { OpensProfile } from '@/components/opens-profile';
import { PersonPicture } from '@/components/person-picture';
import { Note } from '@/components/text';
import type { ChatPerson } from '@/server/operations';
import { colors, fonts } from '@/theme';

/** Who else is in a chat. Each opens their profile. */
export function ChatPeople({ people }: { people: ChatPerson[] }) {
  if (people.length === 0) return <Note>Nobody else is in this chat now.</Note>;
  return (
    // So that one tap is enough while the keyboard is open.
    <ScrollView
      horizontal
      keyboardShouldPersistTaps="handled"
      showsHorizontalScrollIndicator={false}
      style={styles.scroll}
      contentContainerStyle={styles.people}>
      {people.map((person) => (
        <OpensProfile key={person.person_id} personId={person.person_id} style={styles.person}>
          <PersonPicture firstName={person.first_name} pictureId={person.picture_id} size={32} />
          <WithBlueCheck isVerified={person.is_verified}>
            <Text style={styles.name}>{person.first_name}</Text>
          </WithBlueCheck>
        </OpensProfile>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 0 },
  people: { gap: 16 },
  person: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 40 },
  name: { fontFamily: fonts.bodySemiBold, fontSize: 15, color: colors.ink },
});
