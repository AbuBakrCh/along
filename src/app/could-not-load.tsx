import { signOut } from '@/auth/sign-in';
import { Button } from '@/components/button';
import { FormScreen } from '@/components/form-screen';
import { ErrorText, Note } from '@/components/text';
import { useMyProfile } from '@/profile/my-profile';
import { useAction } from '@/use-action';

/** Shown when it isn't known whether the signed-in person has a profile. */
export default function CouldNotLoad() {
  const { reload } = useMyProfile();
  const { busy, error, run } = useAction();

  return (
    <FormScreen title="Along couldn’t load">
      <Note>Check your connection, then try again.</Note>
      {error && <ErrorText>{error}</ErrorText>}
      <Button label="Try again" disabled={busy} onPress={() => run(reload)} />
      <Button label="Sign out" kind="outline" disabled={busy} onPress={() => run(signOut)} />
    </FormScreen>
  );
}
