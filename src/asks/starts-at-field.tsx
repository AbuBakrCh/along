import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { describeMoment, inLahore } from '@/asks/describe-ask';
import { Field, fieldStyles } from '@/components/fields';
import { colors } from '@/theme';

type StartsAtFieldProps = { value?: Date; onChange: (value: Date) => void };

const oneHour = 60 * 60 * 1000;
const timeZoneName = inLahore.timeZone;

/** Chooses the date and time of a One-off Ask, in Lahore time, with the phone's own pickers. */
export function StartsAtField({ value, onChange }: StartsAtFieldProps) {
  function open() {
    const start = value ?? new Date(Math.ceil(Date.now() / oneHour + 1) * oneHour);
    // An iPhone's picker sits in the form, so it only needs something to show.
    if (Platform.OS === 'ios') onChange(start);
    else pickOnAndroid(start, onChange);
  }

  return (
    <Field label="Date and time">
      {Platform.OS === 'ios' && value ? (
        <View style={styles.picker}>
          <DateTimePicker
            mode="datetime"
            display="compact"
            themeVariant="light"
            value={value}
            minimumDate={new Date()}
            timeZoneName={timeZoneName}
            onValueChange={(_event, chosen) => onChange(chosen)}
          />
        </View>
      ) : (
        <Pressable role="button" onPress={open} style={fieldStyles.box}>
          <Text style={[fieldStyles.text, !value && styles.notChosen]}>
            {value ? describeMoment(value) : 'Choose a date and time'}
          </Text>
        </Pressable>
      )}
    </Field>
  );
}

/** Android has no picker for both at once, so asks for the date, then the time. */
function pickOnAndroid(start: Date, onChange: (value: Date) => void) {
  DateTimePickerAndroid.open({
    mode: 'date',
    value: start,
    minimumDate: new Date(),
    timeZoneName,
    onValueChange: (_event, day) =>
      DateTimePickerAndroid.open({
        mode: 'time',
        value: day,
        timeZoneName,
        onValueChange: (_timeEvent, chosen) => onChange(chosen),
      }),
  });
}

const styles = StyleSheet.create({
  notChosen: { color: colors.mute },
  picker: { alignItems: 'flex-start' },
});
