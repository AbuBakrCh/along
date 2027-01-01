import { StyleSheet, View } from 'react-native';
import { Button } from '@/components/button';
import { Body, ErrorText } from '@/components/text';
import { dismissSafetyTips } from '@/server/operations';
import { colors, fonts } from '@/theme';
import { useAction } from '@/use-action';

/** What to know before meeting someone for the first time, until the person has read it. */
export function SafetyTips({ onDismissed }: { onDismissed: () => Promise<void> }) {
  const { busy, error, run } = useAction();

  async function dismiss() {
    await dismissSafetyTips();
    await onDismissed();
  }

  return (
    <View style={styles.tips}>
      <Body style={styles.title}>First time meeting?</Body>
      <Body>Choose a public place, and tell a friend where you’ll be.</Body>
      <Body>Make your own way there and back, and leave whenever you want to.</Body>
      {error && <ErrorText>{error}</ErrorText>}
      <Button label="Got it" kind="outline" disabled={busy} onPress={() => run(dismiss)} />
    </View>
  );
}

const styles = StyleSheet.create({
  tips: { backgroundColor: colors.leafBackground, borderRadius: 16, padding: 14, gap: 8 },
  title: { fontFamily: fonts.bodyBold },
});
