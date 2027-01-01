import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';
import { colors, fonts } from '@/theme';

/** A label above whatever it names. */
export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      {children}
    </View>
  );
}

export function TextField({ label, style, ...props }: TextInputProps & { label: string }) {
  return (
    <Field label={label}>
      <TextInput
        aria-label={label}
        placeholderTextColor={colors.mute}
        style={[fieldStyles.box, fieldStyles.text, props.multiline && styles.multiline, style]}
        {...props}
      />
    </Field>
  );
}

type ChipsProps<Option extends string> = {
  options: readonly Option[];
  chosen: readonly Option[];
  onPress: (option: Option) => void;
  /** Whether only one can be chosen at a time. */
  single?: boolean;
};

export function Chips<Option extends string>({
  options,
  chosen,
  onPress,
  single = false,
}: ChipsProps<Option>) {
  return (
    <View role={single ? 'radiogroup' : undefined} style={styles.chips}>
      {options.map((option) => {
        const isChosen = chosen.includes(option);
        return (
          <Pressable
            key={option}
            role={single ? 'radio' : 'checkbox'}
            aria-checked={isChosen}
            onPress={() => onPress(option)}
            style={[styles.chip, isChosen && styles.chosenChip]}>
            <Text style={[styles.chipText, isChosen && styles.chosenChipText]}>{option}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export const fieldStyles = StyleSheet.create({
  box: {
    borderWidth: 1.5,
    borderColor: colors.fieldLine,
    borderRadius: 12,
    backgroundColor: colors.card,
    padding: 12,
  },
  text: { fontFamily: fonts.body, fontSize: 16, color: colors.ink },
});

const styles = StyleSheet.create({
  field: { gap: 6 },
  label: { fontFamily: fonts.bodySemiBold, fontSize: 15, color: colors.ink },
  multiline: { minHeight: 90, textAlignVertical: 'top' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    borderWidth: 1.5,
    borderColor: colors.line,
    borderRadius: 99,
    backgroundColor: colors.card,
    paddingVertical: 10,
    paddingHorizontal: 14,
  },
  chosenChip: { backgroundColor: colors.ink, borderColor: colors.ink },
  chipText: { fontFamily: fonts.bodySemiBold, fontSize: 14, color: colors.ink },
  chosenChipText: { color: colors.card },
});
