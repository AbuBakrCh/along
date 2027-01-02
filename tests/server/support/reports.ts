import type { Database } from '@/server/database.types';
import { personWithProfile, signedInPerson, testControls, type Person } from './people';

type Reason = Database['public']['Enums']['report_reason'];
/** What someone says about what they report. */
type WhatIsWrong = { reason?: Reason; details?: string };

const withReason = ({ reason = 'Romantic advances', details }: WhatIsWrong) => ({ reason, details });

/** What reporting someone's profile gives back, whether or not it's refused. */
export const reportProfile = (
  person: Pick<Person, 'rpc'>,
  { id }: Pick<Person, 'id'>,
  about: WhatIsWrong = {},
) => person.rpc('report_profile', { person_id: id, ...withReason(about) });

export const reportAsk = (person: Pick<Person, 'rpc'>, askId: string, about: WhatIsWrong = {}) =>
  person.rpc('report_ask', { ask_id: askId, ...withReason(about) });

export const reportMessage = (
  person: Pick<Person, 'rpc'>,
  messageId: string,
  about: WhatIsWrong = {},
) => person.rpc('report_message', { message_id: messageId, ...withReason(about) });

/** Has new people report an Ask, one after another, and gives them. */
export async function reportedBy(count: number, askId: string) {
  const people = [];
  for (let number = 0; number < count; number++) {
    const person = await personWithProfile();
    await reportAsk(person, askId).throwOnError();
    people.push(person);
  }
  return people;
}

/** A new person, signed in, who is an admin. */
export async function admin() {
  const person = await signedInPerson();
  await testControls().rpc('stand_in_make_admin', { person_id: person.id }).throwOnError();
  return person;
}

/** The open reports about what one person did, as an admin gets them, in order. */
export async function openReportsAbout(admin: Person, author: Pick<Person, 'id'>) {
  const { data } = await admin.rpc('admin_get_open_reports').throwOnError();
  return data.filter((report) => report.author_id === author.id);
}

/** Closes a report. If it was the last one of a hidden Ask, that shows again. */
export const dismiss = (admin: Pick<Person, 'rpc'>, reportId: string, reason = 'Nothing wrong') =>
  admin.rpc('admin_dismiss_report', { report_id: reportId, reason });

/** Ends an Ask for everyone in it. */
export const removeAsk = (admin: Pick<Person, 'rpc'>, askId: string, reason = 'Against the rules') =>
  admin.rpc('admin_remove_ask', { ask_id: askId, reason });

/** Undoes that, or the hiding of an Ask that was reported. */
export const restoreAsk = (admin: Pick<Person, 'rpc'>, askId: string, reason = 'A mistake') =>
  admin.rpc('admin_restore_ask', { ask_id: askId, reason });
