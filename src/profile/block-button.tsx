import { router } from 'expo-router';
import { Button } from '@/components/button';
import { ErrorText } from '@/components/text';
import { confirm } from '@/confirm';
import { blockPerson } from '@/server/operations';
import { useAction } from '@/use-action';

type BlockButtonProps = { personId: string; firstName: string };

/** Blocks someone, after confirming it, then leaves the screen, as what it shows is theirs. */
export function BlockButton({ personId, firstName }: BlockButtonProps) {
  const { busy, error, run } = useAction();

  async function block() {
    await blockPerson(personId);
    router.back();
  }

  const confirmBlock = () =>
    confirm(
      {
        title: `Block ${firstName}?`,
        message: [
          'You won’t see each other anywhere in Along, and they aren’t told.',
          'If one of you is a Buddy in the other’s Ask, that ends.',
          'If you’re both Buddies in someone else’s Ask, you both stay in it, but don’t see each other’s messages.',
          'You can unblock them under Profile.',
        ].join(' '),
        keepLabel: 'Don’t block',
        label: 'Block',
      },
      () => run(block),
    );

  return (
    <>
      {error && <ErrorText>{error}</ErrorText>}
      <Button label={`Block ${firstName}`} kind="outline" disabled={busy} onPress={confirmBlock} />
    </>
  );
}
