import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button } from '@/components/button';
import { Chips, Field, fieldStyles, TextField } from '@/components/fields';
import { ErrorText, Note } from '@/components/text';
import { getNeighbourhoods } from '@/server/operations';
import { categories, colors, type Category } from '@/theme';
import { useAction } from '@/use-action';

// The fields shared by creating a profile and editing it. Posting an Ask uses the
// neighbourhood one too.

type FieldProps<Value> = { value: Value; onChange: (value: Value) => void };

export function FirstNameField({ value, onChange }: FieldProps<string>) {
  return (
    <TextField
      label="First name"
      testID="first-name"
      value={value}
      onChangeText={onChange}
      maxLength={50}
      autoComplete="given-name"
      autoCapitalize="words"
    />
  );
}

export function InterestsField({ value, onChange }: FieldProps<Category[]>) {
  return (
    <Field label="What are you into?">
      <Chips
        options={categories}
        chosen={value}
        onPress={(pressed) =>
          onChange(
            value.includes(pressed) ? value.filter((c) => c !== pressed) : [...value, pressed],
          )
        }
      />
    </Field>
  );
}

type SocialLinkFieldProps = FieldProps<string> & { site: 'Facebook' | 'Instagram' };

export function SocialLinkField({ site, value, onChange }: SocialLinkFieldProps) {
  const name = site.toLowerCase();
  return (
    <TextField
      label={`${site} link (optional)`}
      testID={`${name}-link`}
      placeholder={`${name}.com/yourname`}
      value={value}
      onChangeText={onChange}
      inputMode="url"
      autoCapitalize="none"
      autoCorrect={false}
    />
  );
}

/** Opens the fixed list of neighbourhoods. An empty value means none is chosen yet. */
export function NeighbourhoodField({ value, onChange }: FieldProps<string>) {
  const { bottom } = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  const [names, setNames] = useState<string[]>();
  const loading = useAction();

  function show() {
    setOpen(true);
    if (!names) loading.run(async () => setNames((await getNeighbourhoods()).map((n) => n.name)));
  }

  return (
    <Field label="Neighbourhood">
      <Pressable
        role="button"
        accessibilityHint="Opens the list of neighbourhoods"
        onPress={show}
        style={fieldStyles.box}>
        <Text style={[fieldStyles.text, !value && styles.notChosen]}>
          {value || 'Choose a neighbourhood'}
        </Text>
      </Pressable>
      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <View style={styles.shade}>
          <View style={[styles.sheet, { paddingBottom: bottom + 16 }]}>
            <ScrollView>
              {loading.busy && <Note>Loading…</Note>}
              {loading.error && <ErrorText>{loading.error}</ErrorText>}
              {names?.map((name) => (
                <Pressable
                  key={name}
                  role="button"
                  aria-selected={name === value}
                  onPress={() => {
                    onChange(name);
                    setOpen(false);
                  }}
                  style={[styles.option, name === value && styles.chosenOption]}>
                  <Text style={fieldStyles.text}>{name}</Text>
                </Pressable>
              ))}
            </ScrollView>
            <Button label="Cancel" kind="outline" onPress={() => setOpen(false)} />
          </View>
        </View>
      </Modal>
    </Field>
  );
}

const styles = StyleSheet.create({
  notChosen: { color: colors.mute },
  shade: { flex: 1, justifyContent: 'flex-end', backgroundColor: colors.shade },
  sheet: {
    maxHeight: '80%',
    gap: 12,
    padding: 16,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    backgroundColor: colors.card,
  },
  option: { padding: 14, borderRadius: 12 },
  chosenOption: { backgroundColor: colors.background },
});
