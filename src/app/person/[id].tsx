import { router, useLocalSearchParams } from 'expo-router';
import { Button } from '@/components/button';
import { FormScreen } from '@/components/form-screen';
import { PersonPicture } from '@/components/person-picture';
import { Body, ErrorText, Note } from '@/components/text';
import { useMyProfile } from '@/profile/my-profile';
import { getProfile } from '@/server/operations';
import { useLoaded } from '@/use-loaded';

/** Someone's profile as other people see it. */
export default function Person() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { profile: mine } = useMyProfile();
  const { value: person, error } = useLoaded(() => getProfile(id));

  return (
    <FormScreen title={person ? `${person.first_name}, ${person.age}` : 'Profile'}>
      {error && <ErrorText>{error}</ErrorText>}
      {person === undefined && !error && <Note>Loading…</Note>}
      {person === null && <Note>This profile isn’t available.</Note>}
      {person && (
        <>
          <PersonPicture firstName={person.first_name} pictureId={person.picture_id} size={88} />
          <Note>{[person.gender, person.neighbourhood].join(', ')}</Note>
          {person.bio !== '' && <Body>{person.bio}</Body>}
          <Note>Into {person.interests.join(', ')}</Note>
          {!mine?.picture_id && (
            <Button
              label="Add your picture to see theirs"
              kind="outline"
              onPress={() => router.push('/picture')}
            />
          )}
        </>
      )}
      <Button label="Back" kind="outline" onPress={() => router.back()} />
    </FormScreen>
  );
}
