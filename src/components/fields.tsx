import type { ReactNode } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
} from 'react-native';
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

type CheckboxProps = { label: string; checked: boolean; onChange: (checked: boolean) => void };

/** Something to agree to or leave. */
export function Checkbox({ label, checked, onChange }: CheckboxProps) {
  return (
    <Pressable
      role="checkbox"
      aria-checked={checked}
      onPress={() => onChange(!checked)}
      style={styles.checkbox}>
      <View style={[styles.box, checked && styles.checkedBox]}>
        {checked && <Text style={styles.tick}>✓</Text>}
      </View>
      <Text style={[fieldStyles.text, styles.checkboxLabel]}>{label}</Text>
    </Pressable>
  );
}

type ChipsProps<Option extends string> = {
  options: readonly Option[];
  chosen: readonly Option[];
  onPress: (option: Option) => void;
  /** Whether only one can be chosen at a time. */
  single?: boolean;
  /** Says what is being chosen, if there's no label above. */
  label?: string;
  /** Keeps them on one line that scrolls sideways, rather than wrapping. */
  oneLine?: boolean;
};

export function Chips<Option extends string>({
  options,
  chosen,
  onPress,
  single = false,
  label,
  oneLine = false,
}: ChipsProps<Option>) {
  const chips = (
    <View
      role={single ? 'radiogroup' : undefined}
      aria-label={label}
      style={[styles.chips, !oneLine && styles.wrapped]}>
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
  if (!oneLine) return chips;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false}>
      {chips}
    </ScrollView>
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
  checkbox: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  box: {
    width: 24,
    height: 24,
    borderWidth: 1.5,
    borderColor: colors.fieldLine,
    borderRadius: 6,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkedBox: { backgroundColor: colors.ink, borderColor: colors.ink },
  tick: { fontFamily: fonts.bodyBold, fontSize: 15, lineHeight: 20, color: colors.card },
  checkboxLabel: { flex: 1 },
  chips: { flexDirection: 'row', gap: 8 },
  wrapped: { flexWrap: 'wrap' },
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
