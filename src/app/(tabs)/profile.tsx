import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { signOut } from '@/auth/sign-in';
import { Button } from '@/components/button';
import { TabScreen } from '@/components/tab-screen';
import { Body, ErrorText, Note } from '@/components/text';
import { useMyProfile } from '@/profile/my-profile';
import { getMyAccount } from '@/server/operations';
import { useAction } from '@/use-action';

export default function Profile() {
  const { profile } = useMyProfile();
  const [email, setEmail] = useState<string>();
  const loading = useAction();
  const signingOut = useAction();
  const load = loading.run;

  useEffect(() => {
    load(async () => setEmail((await getMyAccount()).email));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the tab first opens
  }, []);

  // Briefly the case while signing out.
  if (!profile) return null;

  const error = loading.error ?? signingOut.error;
  return (
    <TabScreen title={profile.first_name}>
      <Note>{[profile.age, profile.gender, profile.neighbourhood].join(', ')}</Note>
      {profile.bio !== '' && <Body>{profile.bio}</Body>}
      <Note>Into {profile.interests.join(', ')}</Note>
      <Button label="Edit profile" kind="outline" onPress={() => router.push('/edit-profile')} />
      {email && <Note>Signed in as {email}. Nobody else sees this.</Note>}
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
