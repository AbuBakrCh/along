import { router, useLocalSearchParams } from 'expo-router';
import { usePersonId } from '@/auth/session';
import { Button } from '@/components/button';
import { FormScreen } from '@/components/form-screen';
import { LoadStatus } from '@/components/load-status';
import { PersonPicture } from '@/components/person-picture';
import { Body, Note } from '@/components/text';
import { BlockButton } from '@/profile/block-button';
import { useMyProfile } from '@/profile/my-profile';
import { SocialLinks } from '@/profile/social-links';
import { ReportButton } from '@/reports/report-button';
import { getProfile } from '@/server/operations';
import { useLoaded } from '@/use-loaded';

/** Someone's profile as other people see it. */
export default function Person() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const personId = usePersonId();
  const { profile: mine } = useMyProfile();
  const loaded = useLoaded(() => getProfile(id));
  const person = loaded.value;

  return (
    <FormScreen
      title={person ? `${person.first_name}, ${person.age}` : 'Profile'}
      isVerified={person?.is_verified}>
      <LoadStatus loaded={loaded} />
      {person === null && (
        <>
          <Note>This profile isn’t available.</Note>
          {/* They may have seen it before. It's here whatever the reason, so it gives nothing away. */}
          <ReportButton what="profile" id={id} />
        </>
      )}
      {person && (
        <>
          <PersonPicture firstName={person.first_name} pictureId={person.picture_id} size={88} />
          <Note>{[person.gender, person.neighbourhood].join(', ')}</Note>
          {person.is_verified && <Note>Phone number verified</Note>}
          {person.bio !== '' && <Body>{person.bio}</Body>}
          <Note>Into {person.interests.join(', ')}</Note>
          <SocialLinks of={person} />
          {person.can_open_picture && (
            <Button
              label="View full picture"
              kind="outline"
              onPress={() => router.push({ pathname: '/full-picture/[id]', params: { id } })}
            />
          )}
          {person.picture_id && !person.can_open_picture && (
            <Note>You can open the full picture once you’re Buddies.</Note>
          )}
          {!mine?.picture_id && (
            <Button
              label="Add your picture to see theirs"
              kind="outline"
              onPress={() => router.push('/picture')}
            />
          )}
          {id !== personId && (
            <>
              <ReportButton what="profile" id={id} firstName={person.first_name} />
              <BlockButton personId={id} firstName={person.first_name} />
            </>
          )}
        </>
      )}
      <Button label="Back" kind="outline" onPress={() => router.back()} />
    </FormScreen>
  );
}
