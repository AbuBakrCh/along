import type { Database } from '@/server/database.types';
import type { AskDetails, Gender } from '@/server/operations';
import { server } from './server';

// Everything the admin page can ask the server to do. Apart from saying whether they're an admin, the
// server refuses it all to anyone who isn't one, so the page doesn't have to be kept secret.

export async function amIAdmin() {
  const { data } = await server.rpc('am_i_admin').throwOnError();
  return data;
}

type Operations = Database['public']['Functions'];
type OpenReport = Operations['admin_get_open_reports']['Returns'][number];
type RemovedAsk = Operations['admin_get_removed_asks']['Returns'][number];
type Profile = Operations['get_profile']['Returns'][number];

/** What's kept of whoever a report is about (rules.describe_person). */
type ReportedPerson = Pick<
  Profile,
  'first_name' | 'age' | 'gender' | 'neighbourhood' | 'interests' | 'bio' | 'is_verified'
>;

type Nullable<Row> = { [Column in keyof Row]-?: NonNullable<Row[Column]> | null };

/** An Ask as admins get it (rules.describe_ask). */
export type DescribedAsk = { ask_id: string; asker_first_name: string } & Required<
  Pick<AskDetails, 'title' | 'category' | 'kind' | 'online' | 'buddies_needed' | 'details'>
> &
  Required<Pick<AskDetails, 'same_gender' | 'verified_only'>> &
  Nullable<
    Pick<AskDetails, 'starts_at' | 'neighbourhood' | 'who_pays' | 'youngest_age' | 'oldest_age'>
  >;

/** A chat message in a report (rules.messages_around). */
type ReportedMessage = {
  message_id: string;
  sender_first_name: string;
  text: string;
  sent_at: string;
};

/** The server's copies come without a type of their own. */
export type Report = Omit<OpenReport, 'author' | 'ask' | 'shared_asks' | 'edited_ask' | 'messages'> & {
  author: ReportedPerson;
  ask: DescribedAsk | null;
  /** The latest Asks that whoever reported a profile has been in with its owner. */
  shared_asks: DescribedAsk[] | null;
  edited_ask: DescribedAsk | null;
  messages: ReportedMessage[] | null;
};

/** The reports nobody has reviewed, oldest first. */
export async function getOpenReports() {
  const { data } = await server.rpc('admin_get_open_reports').throwOnError();
  return data as unknown as Report[];
}

/** Closes a report. If it was the last one of a hidden Ask, that shows again. */
export async function dismissReport(reportId: string, reason: string) {
  await server.rpc('admin_dismiss_report', { report_id: reportId, reason }).throwOnError();
}

/** Ends an Ask for everyone in it, and closes every report of it. */
export async function removeAsk(askId: string, reason: string) {
  await server.rpc('admin_remove_ask', { ask_id: askId, reason }).throwOnError();
}

/** Undoes the removing or hiding of an Ask, and closes every report of it. */
export async function restoreAsk(askId: string, reason: string) {
  await server.rpc('admin_restore_ask', { ask_id: askId, reason }).throwOnError();
}

/** The Asks that can be restored, latest removed first. */
export async function getRemovedAsks() {
  const { data } = await server.rpc('admin_get_removed_asks').throwOnError();
  return data as unknown as (Omit<RemovedAsk, 'ask'> & { ask: DescribedAsk })[];
}

/** Something an admin did, as it's recorded (rules.actions_about). */
export type AdminAction = {
  action: Database['public']['Enums']['admin_action'];
  done_at: string;
  /** Null only if it was done before admins had to say why. */
  reason: string | null;
  note: string | null;
  admin_id: string;
  admin_email: string | null;
  ask_id: string | null;
  changes: Partial<Record<'gender' | 'date_of_birth', { from: string; to: string }>> | null;
};

type PersonRow = Operations['admin_get_person']['Returns'][number];
export type FoundPerson = Nullable<
  Omit<PersonRow, 'person_id' | 'is_admin' | 'state' | 'actions'>
> &
  Pick<PersonRow, 'person_id' | 'is_admin' | 'state'> & { actions: AdminAction[] };

/** Anyone, by their id or whole email address, or null if there's nobody. */
export async function getPerson(idOrEmail: string) {
  const { data } = await server
    .rpc('admin_get_person', { id_or_email: idOrEmail })
    .maybeSingle()
    .throwOnError();
  return data as unknown as FoundPerson | null;
}

type RestrictedRow = Operations['admin_get_restricted_people']['Returns'][number];
export type RestrictedPerson = Nullable<Omit<RestrictedRow, 'person_id' | 'state'>> &
  Pick<RestrictedRow, 'person_id' | 'state'>;

/** Everyone suspended or banned now, latest first. */
export async function getRestrictedPeople() {
  const { data } = await server.rpc('admin_get_restricted_people').throwOnError();
  return data as RestrictedPerson[];
}

/** Why something is done to a person. Closes only the report it's for, if any. */
type Why = { reason: string; note: string; reportId?: string };

/** They're shown the reason, but not the note. */
export async function suspendPerson(
  personId: string,
  { days, reason, note, reportId }: Why & { days: number },
) {
  await server
    .rpc('admin_suspend_person', { person_id: personId, days, reason, note, report_id: reportId })
    .throwOnError();
}

/** They're shown the reason, but not the note. Also ends their places in other people's Asks, for good. */
export async function banPerson(personId: string, { reason, note, reportId }: Why) {
  await server
    .rpc('admin_ban_person', { person_id: personId, reason, note, report_id: reportId })
    .throwOnError();
}

/** Ends a suspension or ban. */
export async function liftRestriction(personId: string, reason: string) {
  await server.rpc('admin_lift_restriction', { person_id: personId, reason }).throwOnError();
}

/** Ends whatever they wouldn't have had with the right details, for good. Leave out what was right. */
export async function correctDetails(
  personId: string,
  { reportId, ...details }: Why & { date_of_birth?: string; gender?: Gender },
) {
  await server
    .rpc('admin_correct_details', { person_id: personId, ...details, report_id: reportId })
    .throwOnError();
}

/** The small copy of a picture in an open report. */
export async function getPicture(pictureId: string) {
  const { data, error } = await server.storage.from('pictures').download(`small/${pictureId}.jpg`);
  if (error) throw error;
  return data;
}
