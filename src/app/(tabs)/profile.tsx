import { useEffect, useState } from 'react';
import { signOut } from '@/auth/sign-in';
import { Button } from '@/components/button';
import { TabScreen } from '@/components/tab-screen';
import { ErrorText, Note } from '@/components/text';
import { getMyAccount } from '@/server/operations';
import { useAction } from '@/use-action';

export default function Profile() {
  const [email, setEmail] = useState<string>();
  const loading = useAction();
  const signingOut = useAction();
  const load = loading.run;

  useEffect(() => {
    load(async () => setEmail((await getMyAccount()).email));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the tab first opens
  }, []);

  const error = loading.error ?? signingOut.error;
  return (
    <TabScreen title="Profile">
      {email && <Note>Signed in as {email}</Note>}
      {error && <ErrorText>{error}</ErrorText>}
      <Button
        label="Sign out"
        kind="outline"
        disabled={signingOut.busy}
        onPress={() => signingOut.run(signOut)}
      />
    </TabScreen>
  );
}
