import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { useChanges } from '@/use-changes';
import { WithBlueCheck } from '@/components/blue-check';
import { Button } from '@/components/button';
import { FormScreen } from '@/components/form-screen';
import { LoadStatus } from '@/components/load-status';
import { Body, ErrorText, Note } from '@/components/text';
import { ReportButton } from '@/reports/report-button';
import { getBlockedPeople, unblockPerson } from '@/server/operations';
import { colors, fonts } from '@/theme';
import { useLoaded } from '@/use-loaded';

/** Whom the person has blocked, and a way to unblock each of them. */
export default function BlockedPeople() {
  const loaded = useLoaded(getBlockedPeople);
  const people = loaded.value;
  const changesTo = useChanges(loaded.reload);

  return (
    <FormScreen title="Blocked people">
      <LoadStatus loaded={loaded} />
      {people?.length === 0 && (
        <Note>You haven’t blocked anyone. You can block someone from their profile or Ask. In a chat,
          tap their name.</Note>
      )}
      {people && people.length > 0 && (
        <Note>
          You and they don’t see each other anywhere. Unblocking someone doesn’t give back a place
          in an Ask.
        </Note>
      )}
      {people?.map(({ person_id: id, first_name: firstName, is_verified: isVerified }) => {
        const { busy, error, onChange } = changesTo(id);
        return (
          <View key={id} style={styles.person}>
            <WithBlueCheck isVerified={isVerified}>
              <Body style={styles.name}>{firstName}</Body>
            </WithBlueCheck>
            {error && <ErrorText>{error}</ErrorText>}
            <Button
              label={`Unblock ${firstName}`}
              kind="outline"
              disabled={busy}
              onPress={() => onChange(unblockPerson)}
            />
            <ReportButton what="profile" id={id} firstName={firstName} />
          </View>
        );
      })}
      <Button label="Back" kind="outline" onPress={() => router.back()} />
    </FormScreen>
  );
}

const styles = StyleSheet.create({
  person: { backgroundColor: colors.card, borderRadius: 20, padding: 16, gap: 10 },
  name: { fontFamily: fonts.bodyBold },
});
