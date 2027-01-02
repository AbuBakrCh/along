import { router, useNavigation } from 'expo-router';
import { useState } from 'react';
import { Button } from '@/components/button';
import { TextField } from '@/components/fields';
import { FormScreen } from '@/components/form-screen';
import { ErrorText, Note } from '@/components/text';
import { useMyProfile } from '@/profile/my-profile';
import { FirstNameField, InterestsField, NeighbourhoodField } from '@/profile/profile-fields';
import { updateMyProfile } from '@/server/operations';
import { useAction } from '@/use-action';

export default function EditProfile() {
  const navigation = useNavigation();
  const { profile, reload } = useMyProfile();
  const { busy, error, run } = useAction();
  const [firstName, setFirstName] = useState(profile?.first_name ?? '');
  const [neighbourhood, setNeighbourhood] = useState(profile?.neighbourhood ?? '');
  const [interests, setInterests] = useState(profile?.interests ?? []);
  const [bio, setBio] = useState(profile?.bio ?? '');
  const [facebook, setFacebook] = useState(profile?.facebook_link ?? '');
  const [instagram, setInstagram] = useState(profile?.instagram_link ?? '');

  async function save() {
    await updateMyProfile({
      first_name: firstName,
      neighbourhood,
      interests,
      bio,
      facebook_link: facebook,
      instagram_link: instagram,
    });
    await reload();
    // They may have gone back already, while it was saving.
    if (navigation.isFocused()) router.back();
  }

  return (
    <FormScreen title="Edit profile">
      <FirstNameField value={firstName} onChange={setFirstName} />
      <NeighbourhoodField value={neighbourhood} onChange={setNeighbourhood} />
      <InterestsField value={interests} onChange={setInterests} />
      <TextField
        label="Bio"
        testID="bio"
        placeholder="A line or two about you"
        value={bio}
        onChangeText={setBio}
        maxLength={300}
        multiline
      />
      <TextField
        label="Facebook link (optional)"
        testID="facebook-link"
        placeholder="facebook.com/yourname"
        value={facebook}
        onChangeText={setFacebook}
        inputMode="url"
        autoCapitalize="none"
        autoCorrect={false}
      />
      <TextField
        label="Instagram link (optional)"
        testID="instagram-link"
        placeholder="instagram.com/yourname"
        value={instagram}
        onChangeText={setInstagram}
        inputMode="url"
        autoCapitalize="none"
        autoCorrect={false}
      />
      <Note>You choose who sees your links each time you join or post an Ask.</Note>
      {error && <ErrorText>{error}</ErrorText>}
      <Button label="Save" disabled={busy} onPress={() => run(save)} />
      <Button label="Cancel" kind="outline" disabled={busy} onPress={() => router.back()} />
    </FormScreen>
  );
}
