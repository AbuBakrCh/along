import { StyleSheet, View } from 'react-native';
import { AskCard } from '@/asks/ask-card';
import { BlockedBuddyWarning } from '@/asks/blocked-buddy-warning';
import { describeCancelled, describeSpots, isBuddy, joinRequestStatuses } from '@/asks/describe-ask';
import type { ChangeProps } from '@/use-changes';
import { Button } from '@/components/button';
import { Body, ErrorText, Note } from '@/components/text';
import { confirm } from '@/confirm';
import {
  leaveAsk,
  stopSharingLinksWithAsker,
  withdrawJoinRequest,
  type MyJoinRequest,
} from '@/server/operations';
import { colors } from '@/theme';

type MyRequestCardProps = ChangeProps & { request: MyJoinRequest };

/**
 * A Join Request the person sent: its Ask, what became of it, and ways to withdraw it, leave or
 * stop sharing their Social Links with its Asker.
 */
export function MyRequestCard({ request, busy, error, onChange }: MyRequestCardProps) {
  const amBuddy = isBuddy(request.status, request.ask_status);
  // Anyone who was still counting on it, rather than those already out of it.
  const wasCancelled =
    request.ask_status === 'Cancelled' && ['Waiting', 'Accepted'].includes(request.status);

  const confirmLeave = () =>
    confirm(
      {
        title: 'Leave this Ask?',
        message: 'You lose your place, the chat, the meeting point and everyone’s full-size pictures.',
        keepLabel: 'Stay',
        label: 'Leave Ask',
      },
      () => onChange(() => leaveAsk(request.ask_id)),
    );

  const details = (
    <>
      <Body>
        {wasCancelled
          ? describeCancelled(request.asker_first_name)
          : joinRequestStatuses[request.status]}
      </Body>
      {request.has_blocked_buddy && <BlockedBuddyWarning canLeaveHere />}
      <Note>You said: {request.message}</Note>
      {error && <ErrorText>{error}</ErrorText>}
      {request.is_sharing_links && (
        <Button
          // Its Asker's name is missing if the Ask isn't available to them any more.
          label={`Stop sharing my Social Links with ${request.asker_first_name ?? 'the Asker'} in this Ask`}
          kind="outline"
          disabled={busy}
          onPress={() => onChange(stopSharingLinksWithAsker)}
        />
      )}
      {request.status === 'Waiting' && (
        <Button
          label="Withdraw"
          kind="outline"
          disabled={busy}
          onPress={() => onChange(withdrawJoinRequest)}
        />
      )}
      {amBuddy && (
        <Button label="Leave" kind="outline" disabled={busy} onPress={confirmLeave} />
      )}
    </>
  );

  if (!request.ask_id) {
    return (
      <View style={styles.withoutAsk}>
        <Note>This Ask isn’t available to you any more.</Note>
        {details}
      </View>
    );
  }
  return (
    <AskCard
      ask={request}
      asker={{
        firstName: request.asker_first_name,
        pictureId: request.asker_picture_id,
        isVerified: request.asker_is_verified,
      }}
      spots={describeSpots({ status: request.ask_status, spots_left: request.spots_left })}>
      {details}
    </AskCard>
  );
}

const styles = StyleSheet.create({
  withoutAsk: { backgroundColor: colors.card, borderRadius: 20, padding: 16, gap: 10 },
});
