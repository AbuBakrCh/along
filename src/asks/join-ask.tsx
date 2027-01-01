import { router } from 'expo-router';
import { isFull, joinRequestStatuses } from '@/asks/describe-ask';
import { Button } from '@/components/button';
import { Body } from '@/components/text';
import { useWithPicture } from '@/profile/use-with-picture';
import type { AskPage } from '@/server/operations';

/**
 * What became of the person's Join Request to someone else's Ask, or a way to send
 * one, by way of adding a picture if they have none.
 */
export function JoinAsk({ ask }: { ask: AskPage }) {
  const withPicture = useWithPicture();
  const asker = ask.asker_first_name;
  const canJoin = ask.status === 'Active' && !isFull(ask);

  switch (ask.join_request_status) {
    case 'Waiting':
      return (
        <Body>
          Join Request sent. {canJoin && `${asker} will accept or decline. `}
          You can withdraw it under My Asks.
        </Body>
      );
    case 'Accepted':
      return (
        <Body>
          {ask.status === 'Cancelled'
            ? `${asker} cancelled this Ask.`
            : `${joinRequestStatuses.Accepted}. You can leave under My Asks.`}
        </Body>
      );
    case 'Declined':
      return <Body>{asker} declined your Join Request.</Body>;
    case 'Removed':
      return <Body>{asker} removed you from this Ask.</Body>;
  }
  if (!canJoin) return null;
  return (
    <Button
      label="I’m in"
      kind="sun"
      onPress={() =>
        withPicture({ next: 'join', askId: ask.ask_id }, () =>
          router.push({ pathname: '/join/[id]', params: { id: ask.ask_id } }),
        )
      }
    />
  );
}
