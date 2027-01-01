import { router, useLocalSearchParams } from 'expo-router';
import { StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button } from '@/components/button';
import { LoadStatus } from '@/components/load-status';
import { Note } from '@/components/text';
import { ZoomablePicture } from '@/components/zoomable-picture';
import { getProfile } from '@/server/operations';
import { colors } from '@/theme';
import { useLoaded } from '@/use-loaded';

/** The full-size picture of someone in the same Ask, given by the person's id. */
export default function FullPicture() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const loaded = useLoaded(() => getProfile(id));
  const person = loaded.value;

  return (
    <SafeAreaView style={styles.screen}>
      <LoadStatus loaded={loaded} />
      {person?.can_open_picture && (
        <ZoomablePicture
          key={person.picture_id}
          firstName={person.first_name}
          pictureId={person.picture_id}
        />
      )}
      {person !== undefined && !person?.can_open_picture && (
        <Note>This picture isn’t available.</Note>
      )}
      <Button label="Back" kind="outline" onPress={() => router.back()} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, gap: 16, padding: 20, backgroundColor: colors.background },
});
