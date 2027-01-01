import { router } from 'expo-router';
import { Button } from '@/components/button';
import { Body } from '@/components/text';
import { useMyProfile } from '@/profile/my-profile';
import type { AskPage } from '@/server/operations';

/**
 * What became of the person's Join Request to someone else's Ask, or a way to send
 * one, by way of adding a picture if they have none.
 */
export function JoinAsk({ ask }: { ask: AskPage }) {
  const { profile } = useMyProfile();
  const asker = ask.asker_first_name;

  switch (ask.join_request_status) {
    case 'Waiting':
      return (
        <Body>
          Join Request sent. {ask.status === 'Active' && `${asker} will accept or decline. `}
          You can withdraw it under My Asks.
        </Body>
      );
    case 'Accepted':
      return <Body>You’re a Buddy.</Body>;
    case 'Declined':
      return <Body>{asker} declined your Join Request.</Body>;
  }
  if (ask.status !== 'Active') return null;
  return (
    <Button
      label="I’m in"
      kind="sun"
      onPress={() =>
        router.push(
          profile?.picture_id
            ? { pathname: '/join/[id]', params: { id: ask.ask_id } }
            : { pathname: '/picture', params: { next: 'join', askId: ask.ask_id } },
        )
      }
    />
  );
}
