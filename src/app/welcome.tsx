import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { signIn } from '@/auth/sign-in';
import { Button } from '@/components/button';
import { Kite } from '@/components/kite';
import { Body, ErrorText, Heading, Note } from '@/components/text';
import { useMyProfile } from '@/profile/my-profile';
import { colors } from '@/theme';
import { useAction } from '@/use-action';

export default function Welcome() {
  const { access } = useMyProfile();
  const { busy: signingIn, error, run } = useAction();
  // Still busy after signing in, until the person's profile is looked up.
  const busy = signingIn || access === 'loading';

  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.sky}>
        <View style={[styles.kite, { left: '8%', top: '8%' }]}>
          <Kite category="Events & Screenings" size={110} />
        </View>
        <View style={[styles.kite, { left: '52%', top: '18%' }]}>
          <Kite category="Sports" size={150} />
        </View>
        <View style={[styles.kite, { left: '14%', top: '48%' }]}>
          <Kite category="Study" size={128} />
        </View>
        <View style={[styles.kite, { left: '64%', top: '64%' }]}>
          <Kite category="Trips" size={84} />
        </View>
      </View>
      <Heading style={styles.name}>Along</Heading>
      <Body style={styles.pitch}>
        Find someone to come along, whatever you’re doing in Lahore.
      </Body>
      {error && <ErrorText>{error}</ErrorText>}
      <Button
        label="Continue with Google"
        disabled={busy}
        onPress={() => run(() => signIn('Google'))}
      />
      <Button
        label="Continue with Apple"
        kind="outline"
        disabled={busy}
        onPress={() => run(() => signIn('Apple'))}
      />
      <Note style={styles.adults}>For adults 18 and over.</Note>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.sun, padding: 20, gap: 10 },
  sky: { flex: 1 },
  kite: { position: 'absolute' },
  name: { fontSize: 46, lineHeight: 53 },
  pitch: { fontSize: 19, lineHeight: 27, marginBottom: 14 },
  adults: { color: colors.ink, textAlign: 'center' },
});
