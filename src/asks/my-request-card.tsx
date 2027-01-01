import { StyleSheet, View } from 'react-native';
import { AskCard } from '@/asks/ask-card';
import { describeSpots, joinRequestStatuses } from '@/asks/describe-ask';
import type { ChangeProps } from '@/asks/use-changes';
import { Button } from '@/components/button';
import { Body, ErrorText, Note } from '@/components/text';
import { withdrawJoinRequest, type MyJoinRequest } from '@/server/operations';
import { colors } from '@/theme';

type MyRequestCardProps = ChangeProps & { request: MyJoinRequest };

/** A Join Request the person sent: its Ask, what became of it, and a way to withdraw it. */
export function MyRequestCard({ request, busy, error, onChange }: MyRequestCardProps) {
  const details = (
    <>
      <Body>{joinRequestStatuses[request.status]}</Body>
      <Note>You said: {request.message}</Note>
      {error && <ErrorText>{error}</ErrorText>}
      {request.status === 'Waiting' && (
        <Button
          label="Withdraw"
          kind="outline"
          disabled={busy}
          onPress={() => onChange(withdrawJoinRequest)}
        />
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
      asker={{ firstName: request.asker_first_name, pictureId: request.asker_picture_id }}
      spots={describeSpots({ status: request.ask_status, spots_left: request.spots_left })}>
      {details}
    </AskCard>
  );
}

const styles = StyleSheet.create({
  withoutAsk: { backgroundColor: colors.card, borderRadius: 20, padding: 16, gap: 10 },
});
