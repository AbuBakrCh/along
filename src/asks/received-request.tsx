import { StyleSheet, View } from 'react-native';
import type { ChangeProps } from '@/use-changes';
import { Button } from '@/components/button';
import { PersonRow } from '@/components/person-row';
import { ErrorText, Note } from '@/components/text';
import { confirm } from '@/confirm';
import { useWithPicture } from '@/profile/use-with-picture';
import {
  acceptJoinRequest,
  declineJoinRequest,
  removeBuddy,
  type ReceivedRequest as Request,
} from '@/server/operations';
import { colors } from '@/theme';

type ReceivedRequestProps = ChangeProps & {
  request: Request;
  /** Whether its Ask can still be changed. */
  canAnswer: boolean;
  /** Whether its Ask's Buddies can still be removed. */
  canRemove: boolean;
  /** Whether its Ask can take another Buddy now: it isn't full or hidden. */
  canAccept: boolean;
};

/** Who wants to join one of the person's own Asks, their message, and a way to answer it. */
export function ReceivedRequest({
  request,
  canAnswer,
  canRemove,
  canAccept,
  busy,
  error,
  onChange,
}: ReceivedRequestProps) {
  const withPicture = useWithPicture();
  const name = request.requester_first_name;

  const confirmRemove = () =>
    confirm(
      {
        title: `Remove ${name}?`,
        message: `${name} loses their place and the chat, and can’t send this Ask another Join Request.`,
        keepLabel: 'Keep',
        label: 'Remove',
      },
      () => onChange(removeBuddy),
    );

  return (
    <View style={styles.request}>
      <PersonRow
        personId={request.requester_id}
        firstName={name}
        age={request.requester_age}
        pictureId={request.requester_picture_id}
        isVerified={request.requester_is_verified}>
        <Note>{request.message}</Note>
      </PersonRow>
      {request.status === 'Accepted' && <Note>Accepted as a Buddy</Note>}
      {request.status === 'Declined' && <Note>Declined</Note>}
      {request.status === 'Left' && <Note>Left</Note>}
      {request.status === 'Removed' && <Note>Removed</Note>}
      {error && <ErrorText>{error}</ErrorText>}
      {request.status === 'Waiting' && canAnswer && (
        <View style={styles.answers}>
          <View style={styles.answer}>
            <Button
              label="Accept"
              disabled={busy || !canAccept}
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
      {request.status === 'Accepted' && canRemove && (
        <Button label="Remove" kind="outline" disabled={busy} onPress={confirmRemove} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  request: { borderTopWidth: 1, borderTopColor: colors.line, paddingTop: 14, gap: 10 },
  answers: { flexDirection: 'row', gap: 10 },
  answer: { flex: 1 },
});
