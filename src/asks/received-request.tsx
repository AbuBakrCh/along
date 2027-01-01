import { StyleSheet, View } from 'react-native';
import type { ChangeProps } from '@/asks/use-changes';
import { Button } from '@/components/button';
import { PersonRow } from '@/components/person-row';
import { ErrorText, Note } from '@/components/text';
import { useWithPicture } from '@/profile/use-with-picture';
import {
  acceptJoinRequest,
  declineJoinRequest,
  type ReceivedRequest as Request,
} from '@/server/operations';
import { colors } from '@/theme';

type ReceivedRequestProps = ChangeProps & {
  request: Request;
  /** Whether its Ask can still be changed. */
  canAnswer: boolean;
  /** Whether its Ask has all the Buddies it needs. */
  isFull: boolean;
};

/** Who wants to join one of the person's own Asks, their message, and a way to answer it. */
export function ReceivedRequest({
  request,
  canAnswer,
  isFull,
  busy,
  error,
  onChange,
}: ReceivedRequestProps) {
  const withPicture = useWithPicture();
  return (
    <View style={styles.request}>
      <PersonRow
        personId={request.requester_id}
        firstName={request.requester_first_name}
        age={request.requester_age}
        pictureId={request.requester_picture_id}>
        <Note>{request.message}</Note>
      </PersonRow>
      {request.status === 'Accepted' && <Note>Accepted as a Buddy</Note>}
      {request.status === 'Declined' && <Note>Declined</Note>}
      {error && <ErrorText>{error}</ErrorText>}
      {request.status === 'Waiting' && canAnswer && (
        <View style={styles.answers}>
          <View style={styles.answer}>
            <Button
              label="Accept"
              disabled={busy || isFull}
              onPress={() => withPicture({ next: 'my-asks' }, () => onChange(acceptJoinRequest))}
            />
          </View>
          <View style={styles.answer}>
            <Button
              label="Decline"
              kind="outline"
              disabled={busy}
              onPress={() => onChange(declineJoinRequest)}
            />
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  request: { borderTopWidth: 1, borderTopColor: colors.line, paddingTop: 14, gap: 10 },
  answers: { flexDirection: 'row', gap: 10 },
  answer: { flex: 1 },
});
