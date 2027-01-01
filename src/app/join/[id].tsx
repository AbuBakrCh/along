import { router, useLocalSearchParams, useNavigation } from 'expo-router';
import { useState } from 'react';
import { Button } from '@/components/button';
import { TextField } from '@/components/fields';
import { FormScreen } from '@/components/form-screen';
import { LoadStatus } from '@/components/load-status';
import { Body, ErrorText, Note } from '@/components/text';
import { useMyProfile } from '@/profile/my-profile';
import { getAsk, sendJoinRequest } from '@/server/operations';
import { useAction } from '@/use-action';
import { useLoaded } from '@/use-loaded';

/**
 * Where someone writes and sends a Join Request. It needs a picture, so ask for one
 * first. They may still have none here, if they removed it on another phone.
 */
export default function Join() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const navigation = useNavigation();
  const loaded = useLoaded(() => getAsk(id));
  const ask = loaded.value;
  const [message, setMessage] = useState('Hi! I’d love to come along.');
  const { profile, reload: reloadProfile } = useMyProfile();
  const { busy, error, run } = useAction();

  async function send() {
    try {
      await sendJoinRequest(id, message);
    } catch (cause) {
      // It may have been refused because they no longer have a picture.
      await reloadProfile();
      throw cause;
    }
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
          {profile?.picture_id ? (
            <>
              {error && <ErrorText>{error}</ErrorText>}
              <Button
                label="Send Join Request"
                kind="sun"
                disabled={busy}
                onPress={() => run(send)}
              />
            </>
          ) : (
            <>
              <Body>You need a picture to send a Join Request.</Body>
              <Button label="Add a picture" kind="sun" onPress={() => router.push('/picture')} />
            </>
          )}
        </>
      )}
      <Button label="Cancel" kind="outline" disabled={busy} onPress={() => router.back()} />
    </FormScreen>
  );
}
