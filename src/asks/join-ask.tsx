import { router } from 'expo-router';
import {
  describeEnding,
  isFull,
  joinRequestStatuses,
  mustGetBlueCheck,
} from '@/asks/describe-ask';
import { Button } from '@/components/button';
import { Body } from '@/components/text';
import { useMyProfile } from '@/profile/my-profile';
import { formAfterPicture, useWithPicture } from '@/profile/use-with-picture';
import type { AskPage } from '@/server/operations';

/**
 * What became of the person's Join Request to someone else's Ask, or a way to send
 * one, by way of adding a picture and getting the blue check if they need to.
 */
export function JoinAsk({ ask }: { ask: AskPage }) {
  const withPicture = useWithPicture();
  const { profile } = useMyProfile();
  const asker = ask.asker_first_name;
  const canJoin = ask.status === 'Active' && !isFull(ask);
  const ending = describeEnding(ask.status, asker);
  const needsBlueCheck = mustGetBlueCheck(ask, profile);

  if (ending) return <Body>{ending}.</Body>;
  switch (ask.join_request_status) {
    case 'Waiting':
      return (
        <>
          <Body>
            Join Request sent. {canJoin && !needsBlueCheck && `${asker} will accept or decline. `}
            You can withdraw it under My Asks.
          </Body>
          {canJoin && needsBlueCheck && (
            <>
              <Body>{asker} now only accepts people with a blue check.</Body>
              <Button label="Get your blue check" onPress={() => router.push('/phone')} />
            </>
          )}
        </>
      );
    case 'Accepted':
      return <Body>{joinRequestStatuses.Accepted}. You can leave under My Asks.</Body>;
    case 'Declined':
      return <Body>{asker} declined your Join Request.</Body>;
    case 'Removed':
      return <Body>{asker} removed you from this Ask.</Body>;
  }
  if (!canJoin) return null;

  const after = { next: needsBlueCheck ? 'phone' : 'join', askId: ask.ask_id } as const;
  return (
    <Button
      label="I’m in"
      kind="sun"
      onPress={() => withPicture(after, () => router.push(formAfterPicture(after)))}
    />
  );
}
