import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { PersonPicture } from '@/components/person-picture';
import { Note } from '@/components/text';
import type { ReceivedRequest as Request } from '@/server/operations';
import { colors, fonts } from '@/theme';

/** Who wants to join one of the person's own Asks, and their message. Opens their profile. */
export function ReceivedRequest({ request }: { request: Request }) {
  return (
    <Pressable
      role="button"
      accessibilityHint="Opens their profile"
      onPress={() =>
        router.push({ pathname: '/person/[id]', params: { id: request.requester_id } })
      }
      style={styles.request}>
      <PersonPicture
        firstName={request.requester_first_name}
        pictureId={request.requester_picture_id}
        size={44}
      />
      <View style={styles.words}>
        <Text style={styles.name}>
          {request.requester_first_name}, {request.requester_age}
        </Text>
        <Note>{request.message}</Note>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  request: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderTopWidth: 1,
    borderTopColor: colors.line,
    paddingTop: 14,
  },
  words: { flex: 1 },
  name: { fontFamily: fonts.bodyBold, fontSize: 16, color: colors.ink },
});
