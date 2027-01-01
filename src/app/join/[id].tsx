import { router, useLocalSearchParams, useNavigation } from 'expo-router';
import { useState } from 'react';
import { Button } from '@/components/button';
import { TextField } from '@/components/fields';
import { FormScreen } from '@/components/form-screen';
import { LoadStatus } from '@/components/load-status';
import { ErrorText, Note } from '@/components/text';
import { getAsk, sendJoinRequest } from '@/server/operations';
import { useAction } from '@/use-action';
import { useLoaded } from '@/use-loaded';

/** Where someone writes and sends a Join Request. It needs a picture, so ask for one first. */
export default function Join() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const navigation = useNavigation();
  const loaded = useLoaded(() => getAsk(id));
  const ask = loaded.value;
  const [message, setMessage] = useState('Hi! I’d love to come along.');
  const { busy, error, run } = useAction();

  async function send() {
    await sendJoinRequest(id, message);
    // They may have gone back already, while it was sending.
    if (navigation.isFocused()) router.back();
  }

  return (
    <FormScreen title={ask ? `Tell ${ask.asker_first_name} you’re in` : 'Join an Ask'}>
      <LoadStatus loaded={loaded} />
      {ask === null && <Note>This Ask isn’t available.</Note>}
      {ask && (
        <>
          <Note>{ask.title}</Note>
          <TextField
            label="Short message"
            testID="join-message"
            value={message}
            onChangeText={setMessage}
            maxLength={300}
            multiline
          />
          <Note>Only {ask.asker_first_name} sees your message.</Note>
          {error && <ErrorText>{error}</ErrorText>}
          <Button label="Send Join Request" kind="sun" disabled={busy} onPress={() => run(send)} />
        </>
      )}
      <Button label="Cancel" kind="outline" disabled={busy} onPress={() => router.back()} />
    </FormScreen>
  );
}
