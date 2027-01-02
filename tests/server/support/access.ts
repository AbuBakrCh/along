import { signedInPerson, testControls, type Person } from './people';

type Someone = Pick<Person, 'id'>;

/** What a suspended or banned person is refused with, whatever they try. */
export const noAccess = 'You can’t use Along at the moment.';

/** Suspends someone for some days. They see the reason, but not the note. */
export const suspend = (
  admin: Pick<Person, 'rpc'>,
  { id }: Someone,
  { days = 7, reason = 'Rude messages', note, reportId }: {
    days?: number; reason?: string; note?: string; reportId?: string;
  } = {},
) => admin.rpc('admin_suspend_person', { person_id: id, days, reason, note, report_id: reportId });

/** Bans someone. They see the reason, but not the note. */
export const ban = (
  admin: Pick<Person, 'rpc'>,
  { id }: Someone,
  { reason = 'Threats', note, reportId }: {
    reason?: string; note?: string; reportId?: string;
  } = {},
) => admin.rpc('admin_ban_person', { person_id: id, reason, note, report_id: reportId });

/** Ends someone's suspension or ban. */
export const lift = (admin: Pick<Person, 'rpc'>, { id }: Someone, reason = 'They apologised') =>
  admin.rpc('admin_lift_restriction', { person_id: id, reason });

/** Whether someone may use Along, as they're told themselves. */
export const accessOf = async (person: Person) =>
  (await person.rpc('get_my_access').single().throwOnError()).data;

/** Someone as an admin gets them. */
export const lookUp = async (admin: Person, { id }: Someone) =>
  (await admin.rpc('admin_get_person', { id_or_email: id }).single().throwOnError()).data;

/** What admins have done about someone, latest first. */
export async function actionsAbout(admin: Person, person: Someone) {
  const { actions } = await lookUp(admin, person);
  return actions as {
    action: string; done_at: string; reason: string; note: string | null;
    admin_id: string; admin_email: string | null; ask_id: string | null;
    changes: Record<string, { from: string; to: string }> | null;
  }[];
}

/** A Google or Apple account that no other test uses. */
export const newAccount = (provider: 'google' | 'apple' = 'google') => ({
  provider,
  provider_id: crypto.randomUUID(),
});

/** Gives someone a Google or Apple account, as if they had signed in with it. */
export const connect = (person: Someone, account: ReturnType<typeof newAccount>) =>
  testControls().rpc('stand_in_connect', { person_id: person.id, ...account }).throwOnError();

/** A new person, signed in with a Google or Apple account that may have been used before. */
export async function signedInWith(account: ReturnType<typeof newAccount>) {
  const person = await signedInPerson();
  await connect(person, account);
  return person;
}

type Details = { date_of_birth?: string; gender?: 'Woman' | 'Man' | 'Other' };

/** Puts right someone's date of birth, gender or both. */
export const correct = (
  admin: Pick<Person, 'rpc'>,
  { id }: Someone,
  details: Details,
  { reason = 'Typed it wrongly', reportId }: { reason?: string; reportId?: string } = {},
) =>
  admin.rpc('admin_correct_details', { person_id: id, reason, report_id: reportId, ...details });
