import { router, useLocalSearchParams, useNavigation } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { Button } from '@/components/button';
import { FormScreen } from '@/components/form-screen';
import { PersonPicture } from '@/components/person-picture';
import { Body, ErrorText, Note } from '@/components/text';
import { choosePicture } from '@/profile/choose-picture';
import { useMyProfile } from '@/profile/my-profile';
import type { AfterPicture } from '@/profile/use-with-picture';
import { removeMyPicture, setMyPicture } from '@/server/operations';
import { useAction } from '@/use-action';

/** What someone needs a picture for, by where they go `next`. */
const needs: Record<AfterPicture['next'], string> = {
  'post-ask': 'post an Ask',
  'my-asks': 'edit or renew an Ask, or to accept someone',
  join: 'send a Join Request',
  phone: 'send a Join Request',
};

/**
 * Where someone adds, changes or removes their own picture. Someone who needs one
 * to post an Ask or send a Join Request comes here first, then goes on to the form, or to
 * get the blue check if the Ask needs that too.
 * Someone who needs one for something under My Asks goes back there.
 */
export default function Picture() {
  const navigation = useNavigation();
  const { next, askId } = useLocalSearchParams<{ next?: AfterPicture['next']; askId?: string }>();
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
    if (!navigation.isFocused()) return;
    if (next === 'post-ask') router.replace('/post-ask');
    else if (next === 'join' && askId)
      router.replace({ pathname: '/join/[id]', params: { id: askId } });
    else if (next === 'phone' && askId)
      router.replace({ pathname: '/phone', params: { askId } });
    else router.back();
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
      {next && !profile.picture_id && (
        <Body>You need a picture to {needs[next]}, so people know who they’re meeting.</Body>
      )}
      <Note>
        People with a picture of their own see yours, small and in low quality. Only people in the
        same Ask as you can open it full size. Until you add one, you see initials instead of
        theirs.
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
