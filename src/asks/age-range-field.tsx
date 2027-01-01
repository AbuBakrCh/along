import { StyleSheet, View } from 'react-native';
import { TextField } from '@/components/fields';

type AgeRangeFieldProps = {
  youngest: string;
  oldest: string;
  onChangeYoungest: (value: string) => void;
  onChangeOldest: (value: string) => void;
};

/** The ages an Ask is for. Either can be left blank for no limit at that end. */
export function AgeRangeField(props: AgeRangeFieldProps) {
  return (
    <View style={styles.range}>
      <AgeField
        label="Youngest age"
        testID="youngest-age"
        value={props.youngest}
        onChangeText={props.onChangeYoungest}
      />
      <AgeField
        label="Oldest age"
        testID="oldest-age"
        value={props.oldest}
        onChangeText={props.onChangeOldest}
      />
    </View>
  );
}

type AgeFieldProps = {
  label: string;
  testID: string;
  value: string;
  onChangeText: (value: string) => void;
};

function AgeField(props: AgeFieldProps) {
  return (
    <View style={styles.age}>
      <TextField placeholder="Any" keyboardType="number-pad" maxLength={3} {...props} />
    </View>
  );
}

/**
 * Turns what someone typed into an age, or undefined if they left it blank. Anything
 * else is refused, as sending it would post the Ask without the limit they wanted.
 */
export function toAge(typed: string) {
  const text = typed.trim();
  if (text === '') return undefined;
  if (!/^\d+$/.test(text)) throw new Error('Enter ages as whole numbers.');
  return Number(text);
}

const styles = StyleSheet.create({
  range: { flexDirection: 'row', gap: 12 },
  age: { flex: 1 },
});
