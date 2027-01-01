import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { signOut } from '@/auth/sign-in';
import { Button } from '@/components/button';
import { Chips, Field, TextField } from '@/components/fields';
import { FormScreen } from '@/components/form-screen';
import { ErrorText, Note } from '@/components/text';
import { isAdult, toDate } from '@/profile/date-of-birth';
import { useMyProfile } from '@/profile/my-profile';
import { FirstNameField, InterestsField, NeighbourhoodField } from '@/profile/profile-fields';
import { createMyProfile, type Gender } from '@/server/operations';
import type { Category } from '@/theme';
import { useAction } from '@/use-action';

const genders: Gender[] = ['Woman', 'Man', 'Other'];

export default function CreateProfile() {
  const { reload } = useMyProfile();
  const { busy, error, run } = useAction();
  const [firstName, setFirstName] = useState('');
  const [day, setDay] = useState('');
  const [month, setMonth] = useState('');
  const [year, setYear] = useState('');
  const [gender, setGender] = useState<Gender>();
  const [neighbourhood, setNeighbourhood] = useState('');
  const [interests, setInterests] = useState<Category[]>([]);

  async function create() {
    if (!firstName.trim()) throw new Error('Enter your first name.');
    const dateOfBirth = toDate(day, month, year);
    if (!dateOfBirth) throw new Error('Enter your real date of birth.');
    if (!isAdult(dateOfBirth)) throw new Error('You need to be 18 or older to use Along.');
    if (!gender) throw new Error('Choose your gender.');
    if (!neighbourhood) throw new Error('Choose a neighbourhood from the list.');
    if (interests.length === 0) throw new Error('Choose at least one interest.');

    try {
      await createMyProfile({
        first_name: firstName,
        date_of_birth: dateOfBirth,
        gender,
        neighbourhood,
        interests,
      });
    } finally {
      // Even after a failure: if only the server's reply was lost, the profile
      // exists, and trying to create it again would be refused.
      await reload();
    }
  }

  return (
    <FormScreen title="Create your profile">
      <Note>You need a profile to see what’s on.</Note>
      <FirstNameField value={firstName} onChange={setFirstName} />
      <Field label="Date of birth">
        <View style={styles.date}>
          <DatePart label="Day" testID="birth-day" value={day} onChangeText={setDay} />
          <DatePart label="Month" testID="birth-month" value={month} onChangeText={setMonth} />
          <DatePart label="Year" testID="birth-year" value={year} onChangeText={setYear} />
        </View>
      </Field>
      <Field label="Gender">
        <Chips
          single
          options={genders}
          chosen={gender ? [gender] : []}
          onPress={setGender}
        />
      </Field>
      <Note>Date of birth and gender can’t be changed later.</Note>
      <NeighbourhoodField value={neighbourhood} onChange={setNeighbourhood} />
      <InterestsField value={interests} onChange={setInterests} />
      {error && <ErrorText>{error}</ErrorText>}
      <Button label="Create profile" disabled={busy} onPress={() => run(create)} />
      <Button label="Sign out" kind="outline" disabled={busy} onPress={() => run(signOut)} />
    </FormScreen>
  );
}

type DatePartProps = {
  label: 'Day' | 'Month' | 'Year';
  testID: string;
  value: string;
  onChangeText: (value: string) => void;
};

function DatePart({ label, ...props }: DatePartProps) {
  return (
    <View style={styles.datePart}>
      <TextField
        label={label}
        placeholder={{ Day: '14', Month: '5', Year: '2002' }[label]}
        keyboardType="number-pad"
        maxLength={label === 'Year' ? 4 : 2}
        {...props}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  date: { flexDirection: 'row', gap: 12 },
  datePart: { flex: 1 },
});
