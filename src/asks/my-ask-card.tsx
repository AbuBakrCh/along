import { router } from 'expo-router';
import { Alert, StyleSheet, View } from 'react-native';
import { AskCard } from '@/asks/ask-card';
import { describeExpiry, describeSpots, isFull } from '@/asks/describe-ask';
import { ReceivedRequest } from '@/asks/received-request';
import type { ChangeProps } from '@/asks/use-changes';
import { Button } from '@/components/button';
import { ErrorText, Note } from '@/components/text';
import { useWithPicture } from '@/profile/use-with-picture';
import {
  closeAsk,
  renewAsk,
  type MyAsk,
  type ReceivedRequest as Request,
} from '@/server/operations';

type MyAskCardProps = {
  ask: MyAsk;
  /** The Join Requests to it. */
  requests: Request[];
  /** What's needed to change the Ask, or a Join Request to it, by its id. */
  changesTo: (id: string) => ChangeProps;
};

/** One of the person's own Asks, with who wants to join and what they can still do to it. */
export function MyAskCard({ ask, requests, changesTo }: MyAskCardProps) {
  const { busy, error, onChange } = changesTo(ask.ask_id);
  const withPicture = useWithPicture();
  const canChange = ask.status === 'Active' || ask.status === 'Expired';

  const confirmClose = () =>
    Alert.alert('Close this Ask?', 'It leaves the Feed for good. You can’t open it again.', [
      { text: 'Keep it', style: 'cancel' },
      { text: 'Close Ask', style: 'destructive', onPress: () => onChange(closeAsk) },
    ]);

  const changes = canChange && (
    <>
      {error && <ErrorText>{error}</ErrorText>}
      {ask.kind === 'Ongoing' && (
        <>
          <Note>{describeExpiry(ask)}</Note>
          <Button
            label="Renew for 14 days"
            kind={ask.status === 'Expired' ? 'sun' : 'outline'}
            disabled={busy}
            onPress={() => withPicture({ next: 'my-asks' }, () => onChange(renewAsk))}
          />
        </>
      )}
      <View style={styles.pair}>
        <View style={styles.half}>
          <Button
            label="Edit"
            kind="outline"
            disabled={busy}
            onPress={() =>
              withPicture({ next: 'my-asks' }, () =>
                router.push({ pathname: '/edit-ask/[id]', params: { id: ask.ask_id } }),
              )
            }
          />
        </View>
        <View style={styles.half}>
          <Button label="Close" kind="outline" disabled={busy} onPress={confirmClose} />
        </View>
      </View>
    </>
  );

  return (
    <AskCard ask={ask} spots={describeSpots(ask)}>
      {(requests.length > 0 || canChange) && (
        <>
          {requests.map((request) => (
            <ReceivedRequest
              key={request.join_request_id}
              request={request}
              canAnswer={canChange}
              isFull={isFull(ask)}
              {...changesTo(request.join_request_id)}
            />
          ))}
          {changes}
        </>
      )}
    </AskCard>
  );
}

const styles = StyleSheet.create({
  pair: { flexDirection: 'row', gap: 10 },
  half: { flex: 1 },
});
