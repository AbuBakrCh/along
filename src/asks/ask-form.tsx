import { router } from 'expo-router';
import { useState } from 'react';
import { AgeRangeField, toAge } from '@/asks/age-range-field';
import { StartsAtField } from '@/asks/starts-at-field';
import { Button } from '@/components/button';
import { Checkbox, Chips, Field, TextField } from '@/components/fields';
import { FormScreen } from '@/components/form-screen';
import { ErrorText } from '@/components/text';
import { useMyProfile } from '@/profile/my-profile';
import { NeighbourhoodField } from '@/profile/profile-fields';
import { hasSocialLinks } from '@/profile/social-links';
import { Constants } from '@/server/database.types';
import type { AskDetails, AskKind, AskPage, WhoPays } from '@/server/operations';
import { categories, type Category } from '@/theme';
import { useAction } from '@/use-action';

const buddyNumbers = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10'];
const places = ['In person', 'Online'] as const;
const genderLimits = ['Anyone', 'Same gender as me'] as const;
const joinLimits = ['Anyone who sees it', 'Only people with a blue check'] as const;

type AskFormProps = {
  heading: string;
  /** The Ask being edited. Left out for a new one. */
  ask?: AskPage;
  savedMeetingPoint?: string | null;
  saveLabel: string;
  onSave: (details: AskDetails) => Promise<void>;
};

/** Everything an Asker fills in about an Ask, whether it's new or being edited. */
export function AskForm({ heading, ask, savedMeetingPoint, saveLabel, onSave }: AskFormProps) {
  const { profile } = useMyProfile();
  const { busy, error, run } = useAction();
  const [title, setTitle] = useState(ask?.title ?? '');
  const [category, setCategory] = useState<Category | undefined>(ask?.category);
  const [kind, setKind] = useState<AskKind>(ask?.kind ?? 'One-off');
  const [startsAt, setStartsAt] = useState(ask?.starts_at ? new Date(ask.starts_at) : undefined);
  const [place, setPlace] = useState<(typeof places)[number]>(
    ask?.online ? 'Online' : 'In person',
  );
  const [neighbourhood, setNeighbourhood] = useState(
    ask?.neighbourhood ?? profile?.neighbourhood ?? '',
  );
  const [buddies, setBuddies] = useState(String(ask?.buddies_needed ?? 1));
  const [meetingPoint, setMeetingPoint] = useState(savedMeetingPoint ?? '');
  const [details, setDetails] = useState(ask?.details ?? '');
  const [whoPays, setWhoPays] = useState<WhoPays | undefined>(ask?.who_pays ?? undefined);
  const [ages, setAges] = useState({
    youngest: String(ask?.youngest_age ?? ''),
    oldest: String(ask?.oldest_age ?? ''),
  });
  const [genderLimit, setGenderLimit] = useState<(typeof genderLimits)[number]>(
    ask?.same_gender ? 'Same gender as me' : 'Anyone',
  );
  const [joinLimit, setJoinLimit] = useState<(typeof joinLimits)[number]>(
    ask?.verified_only ? 'Only people with a blue check' : 'Anyone who sees it',
  );
  const [sharesLinks, setSharesLinks] = useState(ask?.shares_links ?? false);

  async function save() {
    // Only what the server can't be sent. It checks the rest.
    if (!category) throw new Error('Choose a Category.');
    await onSave({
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
      youngest_age: toAge(ages.youngest),
      oldest_age: toAge(ages.oldest),
      same_gender: genderLimit === 'Same gender as me',
      verified_only: joinLimit === 'Only people with a blue check',
      shares_links: sharesLinks,
    });
  }

  return (
    <FormScreen title={heading}>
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
      <AgeRangeField value={ages} onChange={setAges} />
      <Field label="Who can see it?">
        <Chips
          single
          options={genderLimits}
          chosen={[genderLimit]}
          onPress={setGenderLimit}
        />
      </Field>
      <Field label="Who can join?">
        <Chips single options={joinLimits} chosen={[joinLimit]} onPress={setJoinLimit} />
      </Field>
      {hasSocialLinks(profile) && (
        <Checkbox
          label="Share my Social Links with my Buddies in this Ask"
          checked={sharesLinks}
          onChange={setSharesLinks}
        />
      )}
      {error && <ErrorText>{error}</ErrorText>}
      <Button label={saveLabel} kind="sun" disabled={busy} onPress={() => run(save)} />
      <Button label="Cancel" kind="outline" disabled={busy} onPress={() => router.back()} />
    </FormScreen>
  );
}
