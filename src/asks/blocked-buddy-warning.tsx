import { StyleSheet, View } from 'react-native';
import { Body } from '@/components/text';
import { colors, fonts } from '@/theme';

/**
 * Warns a Buddy that they could meet someone they've blocked, so that they can decide whether to
 * leave. It doesn't say who, as they no longer see them anywhere. Says where to leave unless
 * that's right there.
 */
export function BlockedBuddyWarning({ canLeaveHere = false }: { canLeaveHere?: boolean }) {
  return (
    <View style={styles.warning}>
      <Body role="alert" style={styles.title}>
        Someone you’ve blocked is also in this Ask.
      </Body>
      {!canLeaveHere && <Body>You can leave under My Asks, in Joined.</Body>}
    </View>
  );
}

const styles = StyleSheet.create({
  warning: { gap: 4 },
  title: { fontFamily: fonts.bodySemiBold, color: colors.red },
});
