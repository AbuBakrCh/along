import { router, useNavigation } from 'expo-router';
import { useState } from 'react';
import { AgeRangeField, toAge } from '@/asks/age-range-field';
import { StartsAtField } from '@/asks/starts-at-field';
import { Button } from '@/components/button';
import { Chips, Field, TextField } from '@/components/fields';
import { FormScreen } from '@/components/form-screen';
import { ErrorText } from '@/components/text';
import { useMyProfile } from '@/profile/my-profile';
import { NeighbourhoodField } from '@/profile/profile-fields';
import { Constants } from '@/server/database.types';
import { postAsk, type AskKind, type WhoPays } from '@/server/operations';
import { categories, type Category } from '@/theme';
import { useAction } from '@/use-action';

const buddyNumbers = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10'] as const;
const places = ['In person', 'Online'] as const;
const genderLimits = ['Anyone', 'Same gender as me'] as const;

export default function PostAsk() {
  const navigation = useNavigation();
  const { profile } = useMyProfile();
  const { busy, error, run } = useAction();
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<Category>();
  const [kind, setKind] = useState<AskKind>('One-off');
  const [startsAt, setStartsAt] = useState<Date>();
  const [place, setPlace] = useState<(typeof places)[number]>('In person');
  const [neighbourhood, setNeighbourhood] = useState(profile?.neighbourhood ?? '');
  const [buddies, setBuddies] = useState<(typeof buddyNumbers)[number]>('1');
  const [meetingPoint, setMeetingPoint] = useState('');
  const [details, setDetails] = useState('');
  const [whoPays, setWhoPays] = useState<WhoPays>();
  const [youngest, setYoungest] = useState('');
  const [oldest, setOldest] = useState('');
  const [genderLimit, setGenderLimit] = useState<(typeof genderLimits)[number]>('Anyone');

  async function post() {
    // Only what the server can't be sent. It checks the rest.
    if (!category) throw new Error('Choose a Category.');
    await postAsk({
      title,
      category,
      kind,
      starts_at: startsAt?.toISOString(),
      online: place === 'Online',
      neighbourhood,
      buddies_needed: Number(buddies),
      meeting_point: meetingPoint,
      details,
      who_pays: whoPays,
      youngest_age: toAge(youngest),
      oldest_age: toAge(oldest),
      same_gender: genderLimit === 'Same gender as me',
    });
    // They may have gone back already, while it was posting.
    if (navigation.isFocused()) router.dismissTo('/my-asks');
  }

  return (
    <FormScreen title="Post an Ask">
      <TextField
        label="What do you want company for?"
        testID="ask-title"
        placeholder="Interstellar tonight"
        value={title}
        onChangeText={setTitle}
        maxLength={60}
      />
      <Field label="Category">
        <Chips
          single
          options={categories}
          chosen={category ? [category] : []}
          onPress={setCategory}
        />
      </Field>
      <Field label="Type">
        <Chips
          single
          options={Constants.public.Enums.ask_kind}
          chosen={[kind]}
          onPress={setKind}
        />
      </Field>
      {kind === 'One-off' && <StartsAtField value={startsAt} onChange={setStartsAt} />}
      <Field label="Where">
        <Chips single options={places} chosen={[place]} onPress={setPlace} />
      </Field>
      {place === 'In person' && (
        <>
          <NeighbourhoodField value={neighbourhood} onChange={setNeighbourhood} />
          <TextField
            label="Meeting point (only Buddies see it)"
            testID="meeting-point"
            placeholder="Optional"
            value={meetingPoint}
            onChangeText={setMeetingPoint}
            maxLength={200}
          />
        </>
      )}
      <Field label="Buddies needed">
        <Chips single options={buddyNumbers} chosen={[buddies]} onPress={setBuddies} />
      </Field>
      <TextField
        label="Details"
        testID="details"
        placeholder="Optional"
        value={details}
        onChangeText={setDetails}
        maxLength={1000}
        multiline
      />
      <Field label="Who pays? (optional)">
        <Chips
          single
          options={Constants.public.Enums.who_pays}
          chosen={whoPays ? [whoPays] : []}
          onPress={(pressed) => setWhoPays(pressed === whoPays ? undefined : pressed)}
        />
      </Field>
      <AgeRangeField
        youngest={youngest}
        oldest={oldest}
        onChangeYoungest={setYoungest}
        onChangeOldest={setOldest}
      />
      <Field label="Who can see it?">
        <Chips
          single
          options={genderLimits}
          chosen={[genderLimit]}
          onPress={setGenderLimit}
        />
      </Field>
      {error && <ErrorText>{error}</ErrorText>}
      <Button label="Post Ask" kind="sun" disabled={busy} onPress={() => run(post)} />
      <Button label="Cancel" kind="outline" disabled={busy} onPress={() => router.back()} />
    </FormScreen>
  );
}
