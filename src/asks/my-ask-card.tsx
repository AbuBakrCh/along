import { router } from 'expo-router';
import { Alert, StyleSheet, View } from 'react-native';
import { AskCard } from '@/asks/ask-card';
import { describeExpiry, describeSpots } from '@/asks/describe-ask';
import { Button } from '@/components/button';
import { ErrorText, Note } from '@/components/text';
import { useMyProfile } from '@/profile/my-profile';
import { closeAsk, renewAsk, type MyAsk } from '@/server/operations';
import { useAction } from '@/use-action';

type MyAskCardProps = { ask: MyAsk; onChanged: () => Promise<void> };

/** One of the person's own Asks, with what they can still do to it. */
export function MyAskCard({ ask, onChanged }: MyAskCardProps) {
  const { profile } = useMyProfile();
  const { busy, error, run } = useAction();
  const canChange = ask.status === 'Active' || ask.status === 'Expired';
  const expiry = describeExpiry(ask);

  const change = (action: (askId: string) => Promise<void>) =>
    run(async () => {
      await action(ask.ask_id);
      await onChanged();
    });

  /** Goes ahead, or to add a picture first if they have none. */
  function withPicture(goAhead: () => void) {
    if (profile?.picture_id) goAhead();
    else router.push({ pathname: '/picture', params: { next: 'my-asks' } });
  }

  const confirmClose = () =>
    Alert.alert('Close this Ask?', 'It leaves the Feed for good. You can’t open it again.', [
      { text: 'Keep it', style: 'cancel' },
      { text: 'Close Ask', style: 'destructive', onPress: () => change(closeAsk) },
    ]);

  return (
    <AskCard ask={ask} spots={describeSpots(ask)}>
      {canChange && (
        <>
          {expiry && <Note>{expiry}</Note>}
          {error && <ErrorText>{error}</ErrorText>}
          {ask.kind === 'Ongoing' && (
            <Button
              label="Renew for 14 days"
              kind={ask.status === 'Expired' ? 'sun' : 'outline'}
              disabled={busy}
              onPress={() => withPicture(() => change(renewAsk))}
            />
          )}
          <View style={styles.pair}>
            <View style={styles.half}>
              <Button
                label="Edit"
                kind="outline"
                disabled={busy}
                onPress={() =>
                  withPicture(() =>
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
      )}
    </AskCard>
  );
}

const styles = StyleSheet.create({
  pair: { flexDirection: 'row', gap: 10 },
  half: { flex: 1 },
});
