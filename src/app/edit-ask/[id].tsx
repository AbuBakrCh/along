import { router, useLocalSearchParams, useNavigation } from 'expo-router';
import { AskForm } from '@/asks/ask-form';
import { useAskPage } from '@/asks/use-ask-page';
import { usePersonId } from '@/auth/session';
import { Button } from '@/components/button';
import { FormScreen } from '@/components/form-screen';
import { LoadStatus } from '@/components/load-status';
import { Note } from '@/components/text';
import { editAsk } from '@/server/operations';

export default function EditAsk() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const navigation = useNavigation();
  const personId = usePersonId();
  const loaded = useAskPage(id);
  const { value } = loaded;
  const ask = value?.ask;

  if (ask && ask.asker_id === personId) {
    return (
      <AskForm
        heading="Edit your Ask"
        ask={ask}
        savedMeetingPoint={value.meetingPoint}
        saveLabel="Save"
        onSave={async (details) => {
          await editAsk(id, details);
          // They may have gone back already, while it was saving.
          if (navigation.isFocused()) router.back();
        }}
      />
    );
  }
  return (
    <FormScreen title="Edit your Ask">
      <LoadStatus loaded={loaded} />
      {value && <Note>This Ask isn’t available.</Note>}
      <Button label="Back" kind="outline" onPress={() => router.back()} />
    </FormScreen>
  );
}
