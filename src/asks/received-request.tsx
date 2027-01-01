import { StyleSheet, View } from 'react-native';
import { PersonRow } from '@/components/person-row';
import { Note } from '@/components/text';
import type { ReceivedRequest as Request } from '@/server/operations';
import { colors } from '@/theme';

/** Who wants to join one of the person's own Asks, and their message. */
export function ReceivedRequest({ request }: { request: Request }) {
  return (
    <View style={styles.request}>
      <PersonRow
        personId={request.requester_id}
        firstName={request.requester_first_name}
        age={request.requester_age}
        pictureId={request.requester_picture_id}>
        <Note>{request.message}</Note>
      </PersonRow>
    </View>
  );
}

const styles = StyleSheet.create({
  request: { borderTopWidth: 1, borderTopColor: colors.line, paddingTop: 14 },
});
