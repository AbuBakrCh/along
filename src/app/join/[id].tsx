import { router, useLocalSearchParams, useNavigation } from 'expo-router';
import { useState } from 'react';
import { mustGetBlueCheck } from '@/asks/describe-ask';
import { Button } from '@/components/button';
import { Checkbox, TextField } from '@/components/fields';
import { FormScreen } from '@/components/form-screen';
import { LoadStatus } from '@/components/load-status';
import { Body, ErrorText, Note } from '@/components/text';
import { useNotifications } from '@/notifications/notifications';
import { useMyProfile } from '@/profile/my-profile';
import { hasSocialLinks } from '@/profile/social-links';
import { getAsk, sendJoinRequest } from '@/server/operations';
import { useAction } from '@/use-action';
import { useLoaded } from '@/use-loaded';

/**
 * Where someone writes and sends a Join Request. It needs a picture, and the blue check for a
 * Verified-only Ask, so ask for those first. They may still be missing here, if they removed the
 * picture on another phone or the Ask has just become Verified-only.
 */
export default function Join() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const navigation = useNavigation();
  const { offer } = useNotifications();
  const loaded = useLoaded(() => getAsk(id));
  const ask = loaded.value;
  const [message, setMessage] = useState('Hi! I’d love to come along.');
  const [sharesLinks, setSharesLinks] = useState(false);
  const { profile, reload: reloadProfile } = useMyProfile();
  const { busy, error, run } = useAction();

  async function send() {
    try {
      await sendJoinRequest(id, message, sharesLinks);
    } catch (cause) {
      // It may have been refused because they no longer have a picture, or the Ask has changed.
      await reloadProfile();
      await loaded.reload();
      throw cause;
    }
    // They may have gone back already, while it was sending.
    if (navigation.isFocused()) router.back();
    offer();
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
          {hasSocialLinks(profile) && (
            <Checkbox
              label={`Share my Social Links with ${ask.asker_first_name}`}
              checked={sharesLinks}
              onChange={setSharesLinks}
            />
          )}
          {!profile?.picture_id ? (
            <>
              <Body>You need a picture to send a Join Request.</Body>
              <Button label="Add a picture" kind="sun" onPress={() => router.push('/picture')} />
            </>
          ) : mustGetBlueCheck(ask, profile) ? (
            <>
              <Body>Only people with a blue check can join this Ask.</Body>
              <Button
                label="Get your blue check"
                kind="sun"
                onPress={() => router.push('/phone')}
              />
            </>
          ) : (
            <>
              {error && <ErrorText>{error}</ErrorText>}
              <Button
                label="Send Join Request"
                kind="sun"
                disabled={busy}
                onPress={() => run(send)}
              />
            </>
          )}
        </>
      )}
      <Button label="Cancel" kind="outline" disabled={busy} onPress={() => router.back()} />
    </FormScreen>
  );
}
