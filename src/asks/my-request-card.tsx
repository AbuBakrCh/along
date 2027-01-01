import { StyleSheet, View } from 'react-native';
import { AskCard } from '@/asks/ask-card';
import { describeSpots } from '@/asks/describe-ask';
import { Button } from '@/components/button';
import { Body, ErrorText, Note } from '@/components/text';
import { withdrawJoinRequest, type MyJoinRequest } from '@/server/operations';
import { colors } from '@/theme';

type MyRequestCardProps = {
  request: MyJoinRequest;
  busy: boolean;
  /** Why it couldn't be withdrawn. */
  error?: string;
  onChange: (action: (joinRequestId: string) => Promise<void>) => void;
};

/** A Join Request the person sent: its Ask, what became of it, and a way to withdraw it. */
export function MyRequestCard({ request, busy, error, onChange }: MyRequestCardProps) {
  const asker = request.asker_first_name;
  const statuses = {
    Waiting: asker ? `Waiting for ${asker}` : 'Waiting',
    Accepted: 'You’re a Buddy',
    Declined: 'Declined',
    Withdrawn: 'Withdrawn',
  } as const;
  const details = (
    <>
      <Body>{statuses[request.status]}</Body>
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
      asker={{ firstName: asker, pictureId: request.asker_picture_id }}
      spots={describeSpots({ status: request.ask_status, buddies_needed: request.buddies_needed })}>
      {details}
    </AskCard>
  );
}

const styles = StyleSheet.create({
  withoutAsk: { backgroundColor: colors.card, borderRadius: 20, padding: 16, gap: 10 },
});
