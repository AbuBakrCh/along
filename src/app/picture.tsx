import { router, useNavigation } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { Button } from '@/components/button';
import { FormScreen } from '@/components/form-screen';
import { PersonPicture } from '@/components/person-picture';
import { ErrorText, Note } from '@/components/text';
import { choosePicture } from '@/profile/choose-picture';
import { useMyProfile } from '@/profile/my-profile';
import { removeMyPicture, setMyPicture } from '@/server/operations';
import { useAction } from '@/use-action';

/** Where someone adds, changes or removes their own picture. */
export default function Picture() {
  const navigation = useNavigation();
  const { profile, reload } = useMyProfile();
  const { busy, error, run } = useAction();

  // Briefly the case while signing out.
  if (!profile) return null;

  async function add(from: 'camera' | 'phone') {
    const picture = await choosePicture(from);
    if (picture) await change(() => setMyPicture(picture));
  }

  async function change(action: () => Promise<void>) {
    try {
      await action();
    } finally {
      // Even after a failure: only the server's reply may have been lost.
      await reload();
    }
    // They may have gone back already, while it was saving.
    if (navigation.isFocused()) router.back();
  }

  return (
    <FormScreen title={profile.picture_id ? 'Your picture' : 'Add a picture'}>
      <View style={styles.picture}>
        <PersonPicture
          firstName={profile.first_name}
          pictureId={profile.picture_id}
          size={200}
          copy="full"
        />
      </View>
      <Note>
        People with a picture of their own see yours, small and in low quality. Until you add one,
        you see initials instead of theirs.
      </Note>
      {error && <ErrorText>{error}</ErrorText>}
      <Button label="Take a picture" disabled={busy} onPress={() => run(() => add('camera'))} />
      <Button label="Choose from phone" disabled={busy} onPress={() => run(() => add('phone'))} />
      {profile.picture_id && (
        <Button
          label="Remove picture"
          kind="outline"
          disabled={busy}
          onPress={() => run(() => change(removeMyPicture))}
        />
      )}
      <Button label="Cancel" kind="outline" disabled={busy} onPress={() => router.back()} />
    </FormScreen>
  );
}

const styles = StyleSheet.create({
  picture: { alignItems: 'center' },
});
