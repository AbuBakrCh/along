import type { Database } from '@/server/database.types';
import type { AskDetails } from '@/server/operations';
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
export async function dismissReport(reportId: string) {
  await server.rpc('admin_dismiss_report', { report_id: reportId }).throwOnError();
}

/** Ends an Ask for everyone in it, and closes every report of it. */
export async function removeAsk(askId: string) {
  await server.rpc('admin_remove_ask', { ask_id: askId }).throwOnError();
}

/** Undoes the removing or hiding of an Ask, and closes every report of it. */
export async function restoreAsk(askId: string) {
  await server.rpc('admin_restore_ask', { ask_id: askId }).throwOnError();
}

/** The Asks that can be restored, latest removed first. */
export async function getRemovedAsks() {
  const { data } = await server.rpc('admin_get_removed_asks').throwOnError();
  return data as unknown as (Omit<RemovedAsk, 'ask'> & { ask: DescribedAsk })[];
}

/** The small copy of a picture in an open report. */
export async function getPicture(pictureId: string) {
  const { data, error } = await server.storage.from('pictures').download(`small/${pictureId}.jpg`);
  if (error) throw error;
  return data;
}
