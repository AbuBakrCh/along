import { router, useLocalSearchParams, useNavigation } from 'expo-router';
import { useState } from 'react';
import { Button } from '@/components/button';
import { TextField } from '@/components/fields';
import { FormScreen } from '@/components/form-screen';
import { Body, ErrorText, Note } from '@/components/text';
import { useMyProfile } from '@/profile/my-profile';
import {
  confirmPhoneCode,
  couldNotSend,
  sendPhoneCode,
  type CodeChannel,
} from '@/server/operations';
import { useAction } from '@/use-action';

/**
 * Where someone confirms their phone number to get the blue check, or changes it. Someone who
 * needs it to join an Ask comes here first, then goes on to their Join Request.
 */
export default function Phone() {
  const navigation = useNavigation();
  // The Verified-only Ask they want to join, if that's why they're here.
  const { askId } = useLocalSearchParams<{ askId?: string }>();
  const { profile, reload } = useMyProfile();
  const { busy, error, run } = useAction();
  const [number, setNumber] = useState('');
  const [code, setCode] = useState('');
  // How the latest code was sent. Undefined until there is one.
  const [sentBy, setSentBy] = useState<CodeChannel>();
  const [whatsAppFailed, setWhatsAppFailed] = useState(false);

  async function send(by: CodeChannel) {
    try {
      await sendPhoneCode(number, by);
    } catch (cause) {
      setWhatsAppFailed(by === 'WhatsApp' && couldNotSend(cause));
      throw cause;
    }
    setWhatsAppFailed(false);
    setCode('');
    setSentBy(by);
  }

  async function confirm() {
    try {
      await confirmPhoneCode(code);
    } finally {
      // Even after a failure: only the server's reply may have been lost.
      await reload();
    }
    // They may have gone back already, while it was checking.
    if (!navigation.isFocused()) return;
    if (askId) router.replace({ pathname: '/join/[id]', params: { id: askId } });
    else router.back();
  }

  if (!sentBy) {
    return (
      <FormScreen title={profile?.phone_number ? 'Change phone number' : 'Get your blue check'}>
        {askId && <Body>Only people with a blue check can join this Ask.</Body>}
        <Body>We’ll send a code to your WhatsApp. Nobody else sees your number.</Body>
        <Note>
          The blue check shows that you confirmed a phone number. It doesn’t prove who you are.
        </Note>
        {profile?.phone_number && (
          <Note>{profile.phone_number} stays yours until you confirm the new one.</Note>
        )}
        <TextField
          label="WhatsApp number"
          testID="phone-number"
          placeholder="0300 1234567"
          value={number}
          onChangeText={setNumber}
          keyboardType="phone-pad"
          autoComplete="tel"
        />
        {error && <ErrorText>{error}</ErrorText>}
        <Button label="Send code" disabled={busy} onPress={() => run(() => send('WhatsApp'))} />
        {whatsAppFailed && (
          <Button
            label="Send by SMS instead"
            kind="outline"
            disabled={busy}
            onPress={() => run(() => send('SMS'))}
          />
        )}
        <Button label="Cancel" kind="outline" disabled={busy} onPress={() => router.back()} />
      </FormScreen>
    );
  }

  return (
    <FormScreen title="Enter your code">
      <Body>
        Sent {sentBy === 'SMS' ? 'by SMS' : 'on WhatsApp'} to {number}. It works until 10 minutes
        after you first asked for it.
      </Body>
      <TextField
        label="6-digit code"
        testID="phone-code"
        value={code}
        onChangeText={setCode}
        keyboardType="number-pad"
        autoComplete="one-time-code"
      />
      {error && <ErrorText>{error}</ErrorText>}
      <Button label="Confirm" disabled={busy} onPress={() => run(confirm)} />
      <Note>Nothing after a minute? Get the code again, or by SMS if you can’t use WhatsApp.</Note>
      <Button
        label="Send again on WhatsApp"
        kind="outline"
        disabled={busy}
        onPress={() => run(() => send('WhatsApp'))}
      />
      <Button
        label="Send by SMS instead"
        kind="outline"
        disabled={busy}
        onPress={() => run(() => send('SMS'))}
      />
      <Button
        label="Change number"
        kind="outline"
        disabled={busy}
        onPress={() => setSentBy(undefined)}
      />
      <Button label="Cancel" kind="outline" disabled={busy} onPress={() => router.back()} />
    </FormScreen>
  );
}
