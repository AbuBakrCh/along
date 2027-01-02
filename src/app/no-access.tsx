import { describeDateAndTime } from '@/asks/describe-ask';
import { signOut } from '@/auth/sign-in';
import { Button } from '@/components/button';
import { FormScreen } from '@/components/form-screen';
import { Body, ErrorText, Note } from '@/components/text';
import { useMyProfile } from '@/profile/my-profile';
import { useAction } from '@/use-action';

/** All that someone suspended or banned sees. It goes by itself when that ends. */
export default function NoAccess() {
  const { restriction } = useMyProfile();
  const { busy, error, run } = useAction();

  // Briefly the case while signing out.
  if (!restriction) return null;

  const { state, reason, ends_at } = restriction;
  return (
    <FormScreen title={state === 'Banned' ? 'You’re banned from Along' : 'You’re suspended'}>
      <Body>
        {ends_at
          ? `You can’t use Along until ${describeDateAndTime(new Date(ends_at))}.`
          : 'You can’t use Along any more. This has no end date.'}
      </Body>
      <Note>Why</Note>
      <Body>{reason}</Body>
      {error && <ErrorText>{error}</ErrorText>}
      <Button label="Sign out" kind="outline" disabled={busy} onPress={() => run(signOut)} />
    </FormScreen>
  );
}
