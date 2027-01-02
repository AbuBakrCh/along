import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { signOut } from '@/auth/sign-in';
import { Button } from '@/components/button';
import { PersonPicture } from '@/components/person-picture';
import { TabScreen } from '@/components/tab-screen';
import { Body, ErrorText, Note } from '@/components/text';
import { useNotifications } from '@/notifications/notifications';
import { isVerified } from '@/profile/is-verified';
import { useMyProfile } from '@/profile/my-profile';
import { hasSocialLinks, SocialLinks } from '@/profile/social-links';
import { getMyAccount } from '@/server/operations';
import { useAction } from '@/use-action';

export default function Profile() {
  const { profile } = useMyProfile();
  const [email, setEmail] = useState<string>();
  const loading = useAction();
  const signingOut = useAction();
  const turningOn = useAction();
  const { canTurnOn, turnOn } = useNotifications();
  const load = loading.run;

  useEffect(() => {
    load(async () => setEmail((await getMyAccount()).email));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the tab first opens
  }, []);

  // Briefly the case while signing out.
  if (!profile) return null;

  const verified = isVerified(profile);
  const error = signingOut.error ?? turningOn.error ?? loading.error;
  return (
    <TabScreen title={profile.first_name} isVerified={verified}>
      <PersonPicture
        firstName={profile.first_name}
        pictureId={profile.picture_id}
        size={88}
      />
      <Button
        label={profile.picture_id ? 'Change picture' : 'Add a picture'}
        kind={profile.picture_id ? 'outline' : 'solid'}
        onPress={() => router.push('/picture')}
      />
      {!verified && (
        <>
          <Button
            label="Get your blue check"
            kind="outline"
            onPress={() => router.push('/phone')}
          />
          <Note>
            Confirm your phone number on WhatsApp. It’s optional, and nobody else sees your number.
          </Note>
        </>
      )}
      <Note>{[profile.age, profile.gender, profile.neighbourhood].join(', ')}</Note>
      {verified && <Note>Phone number verified</Note>}
      {profile.bio !== '' && <Body>{profile.bio}</Body>}
      <Note>Into {profile.interests.join(', ')}</Note>
      {hasSocialLinks(profile) && (
        <>
          <SocialLinks of={profile} />
          <Note>Only people you choose to share your links with see them.</Note>
        </>
      )}
      <Button label="Edit profile" kind="outline" onPress={() => router.push('/edit-profile')} />
      {verified && (
        <>
          <Note>Your number is {profile.phone_number}. Nobody else sees this.</Note>
          <Button
            label="Change phone number"
            kind="outline"
            onPress={() => router.push('/phone')}
          />
        </>
      )}
      <Button
        label="Blocked people"
        kind="outline"
        onPress={() => router.push('/blocked-people')}
      />
      {canTurnOn && (
        <>
          <Button
            label="Turn on notifications"
            kind="outline"
            disabled={turningOn.busy}
            onPress={() => turningOn.run(turnOn)}
          />
          <Note>Hear when someone wants to join, accepts you, or writes in a chat.</Note>
        </>
      )}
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
