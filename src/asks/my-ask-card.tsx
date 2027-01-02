import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { AskCard } from '@/asks/ask-card';
import {
  describeChatOnceClosed,
  describeExpiry,
  describeSpots,
  hasEnded,
  hasStarted,
  isFull,
} from '@/asks/describe-ask';
import { ReceivedRequest } from '@/asks/received-request';
import type { ChangeProps } from '@/use-changes';
import { Button } from '@/components/button';
import { ErrorText, Note } from '@/components/text';
import { confirm } from '@/confirm';
import { useWithPicture } from '@/profile/use-with-picture';
import {
  cancelAsk,
  closeAsk,
  renewAsk,
  stopSharingLinksWithBuddies,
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
  const isHidden = ask.status === 'Hidden';
  const canChange = ask.status === 'Active' || ask.status === 'Expired' || isHidden;

  const hasOngoingChat = ask.kind === 'Ongoing' && ask.has_chat;
  const showsExpiry =
    (ask.kind === 'Ongoing' && canChange && !isHidden) || (hasOngoingChat && ask.status === 'Closed');

  const hasBuddies = requests.some((request) => request.status === 'Accepted');
  const canCancel = hasBuddies && !hasEnded(ask.status) && !hasStarted(ask);

  const confirmClose = () =>
    confirm(
      {
        title: 'Close this Ask?',
        message: [
          'It leaves the Feed for good. You can’t open it again.',
          ...(hasBuddies ? ['Your Buddies keep their places.'] : []),
          ...(hasOngoingChat ? [describeChatOnceClosed(ask)] : []),
        ].join(' '),
        keepLabel: 'Keep it',
        label: 'Close Ask',
      },
      () => onChange(closeAsk),
    );

  const confirmCancel = () =>
    confirm(
      {
        title: 'Cancel this Ask?',
        message: 'It ends for you and your Buddies, and the chat becomes read-only. You can’t undo this.',
        keepLabel: 'Keep it',
        label: 'Cancel Ask',
      },
      () => onChange(cancelAsk),
    );

  const changes = canChange && (
    <>
      {ask.kind === 'Ongoing' && !isHidden && (
        <Button
          label="Renew for 14 days"
          kind={ask.status === 'Expired' ? 'sun' : 'outline'}
          disabled={busy}
          onPress={() => withPicture({ next: 'my-asks' }, () => onChange(renewAsk))}
        />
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
              canRemove={!hasEnded(ask.status)}
              canAccept={!isFull(ask) && !isHidden}
              {...changesTo(request.join_request_id)}
            />
          ))}
          {error && <ErrorText>{error}</ErrorText>}
          {isHidden && (
            <Note>
              Nobody new can see or join this Ask until we’ve checked it.
              {hasBuddies && ' Your Buddies keep their places and the chat.'}
            </Note>
          )}
          {showsExpiry && <Note>{describeExpiry(ask)}</Note>}
          {changes}
          {ask.is_sharing_links && (
            <Button
              label="Stop sharing my Social Links with my Buddies in this Ask"
              kind="outline"
              disabled={busy}
              onPress={() => onChange(stopSharingLinksWithBuddies)}
            />
          )}
          {canCancel && (
            <Button label="Cancel Ask" kind="outline" disabled={busy} onPress={confirmCancel} />
          )}
        </>
      )}
    </AskCard>
  );
}

const styles = StyleSheet.create({
  pair: { flexDirection: 'row', gap: 10 },
  half: { flex: 1 },
});
