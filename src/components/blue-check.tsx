import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { colors } from '@/theme';

type WithBlueCheckProps = {
  isVerified: boolean;
  size?: number;
  /** Their name. */
  children: ReactNode;
};

/** Someone's name, with the blue check beside it if they're Verified. */
export function WithBlueCheck({ isVerified, size = 17, children }: WithBlueCheckProps) {
  return (
    <View style={styles.row}>
      <View style={styles.name}>{children}</View>
      {isVerified && (
        <View role="img" aria-label="Phone number verified">
          <Svg width={size} height={size} viewBox="0 0 24 24">
            <Circle cx={12} cy={12} r={11} fill={colors.check} />
            <Path
              d="m7 12.5 3.3 3.3L17 9"
              stroke={colors.card}
              strokeWidth={2.6}
              fill="none"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </Svg>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 4, flexShrink: 1 },
  // Gives way to the check if the name is too long for both.
  name: { flexShrink: 1 },
});
