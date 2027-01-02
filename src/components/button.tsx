import { Pressable, StyleSheet, Text } from 'react-native';
import { colors, fonts } from '@/theme';

type ButtonProps = {
  label: string;
  onPress: () => void;
  kind?: 'solid' | 'outline' | 'sun';
  disabled?: boolean;
};

export function Button({ label, onPress, kind = 'solid', disabled = false }: ButtonProps) {
  return (
    <Pressable
      role="button"
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        styles[kind],
        pressed && styles.pressed,
        disabled && styles.disabled,
      ]}>
      <Text style={[styles.label, kind !== 'solid' && styles.darkLabel]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { borderRadius: 14, borderWidth: 1.5, padding: 14, alignItems: 'center' },
  solid: { backgroundColor: colors.ink, borderColor: colors.ink },
  outline: { backgroundColor: colors.card, borderColor: colors.line },
  sun: { backgroundColor: colors.sun, borderColor: colors.sun },
  pressed: { opacity: 0.8 },
  disabled: { opacity: 0.55 },
  label: { fontFamily: fonts.bodyBold, fontSize: 16, color: colors.card, textAlign: 'center' },
  darkLabel: { color: colors.ink },
});
