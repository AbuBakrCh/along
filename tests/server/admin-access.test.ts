import { expect, test, vi } from 'vitest';
import type { Database } from '@/server/database.types';
import { postAsk, underMyAsks } from './support/asks';
import {
  deleteAccount,
  personWithProfile,
  signedInPerson,
  signedOutPerson,
  type Person,
} from './support/people';
import { copyOf, myPictureId, personWithPicture } from './support/pictures';
import { admin, openReportsAbout, reportAsk, reportProfile } from './support/reports';

// Some people here need a picture, and the first one the server makes is slow.
vi.setConfig({ testTimeout: 60_000 });

type Operations = Database['public']['Functions'];
type ForAdmins = Extract<keyof Operations, `admin_${string}`>;

const reason = 'I want to';

/**
 * Something to try each operation for admins with. Typechecking fails if one is missing, so that
 * every new one is tested here.
 */
const attempts = (reportId: string, askId: string, personId: string) =>
  ({
    admin_get_open_reports: undefined,
    admin_get_removed_asks: undefined,
    admin_dismiss_report: { report_id: reportId, reason },
    admin_remove_ask: { ask_id: askId, reason },
    admin_restore_ask: { ask_id: askId, reason },
    admin_get_person: { id_or_email: personId },
    admin_get_restricted_people: undefined,
    admin_suspend_person: { person_id: personId, days: 7, reason },
    admin_ban_person: { person_id: personId, reason },
    admin_correct_details: { person_id: personId, reason, gender: 'Man' },
    admin_lift_restriction: { person_id: personId, reason },
  }) satisfies Record<ForAdmins, object | undefined>;

/** Everyone who isn't an admin: signed out, without a profile, with one, and some given people. */
const everyoneElse = async (...people: Person[]) => [
  signedOutPerson(),
  await signedInPerson(),
  await personWithProfile(),
  ...people,
];

test('every operation for admins is refused to everyone else, including whom a report is about', async () => {
  const ayesha = await personWithPicture();
  const bilal = await personWithProfile();
  const askId = await postAsk(ayesha);
  const founder = await admin();
  await reportAsk(bilal, askId).throwOnError();
  const [report] = await openReportsAbout(founder, ayesha);

  for (const person of await everyoneElse(ayesha, bilal)) {
    for (const [operation, details] of Object.entries(attempts(report.report_id, askId, ayesha.id))) {
      const { data, error } = await person.rpc(operation as ForAdmins, details as never);
      expect(data, operation).toBeNull();
      expect(error?.message, operation).toMatch(/^Only an admin can do this\.$|permission denied/);
    }
  }

  expect(await openReportsAbout(founder, ayesha)).toEqual([report]);
  expect(await underMyAsks(ayesha, askId)).toMatchObject({ status: 'Active' });
});

test('someone can find out only whether they’re an admin themselves', async () => {
  const isAdmin = async (person: Pick<Person, 'rpc'>) =>
    (await person.rpc('am_i_admin').throwOnError()).data;

  expect(await isAdmin(await admin())).toBe(true);
  expect(await isAdmin(await personWithProfile())).toBe(false);
  expect((await signedOutPerson().rpc('am_i_admin')).error?.message).toMatch(/permission denied/);
});

test('nobody can go around the operations to read or change reports, or make themselves an admin', async () => {
  const ayesha = await personWithProfile();
  await reportProfile(await personWithProfile(), ayesha).throwOnError();
  const founder = await admin();

  for (const person of await everyoneElse(ayesha, founder)) {
    for (const [table, column] of [
      ['reports', 'author_id'],
      ['admins', 'person_id'],
      ['admin_actions', 'admin_id'],
      ['restrictions', 'person_id'],
    ] as const) {
      const rows = person.from(table);
      const row = { [column]: ayesha.id } as never;
      for (const attempt of [
        await rows.select(),
        await rows.insert(row),
        await rows.update(row).eq(column as never, ayesha.id),
        await rows.delete().eq(column as never, ayesha.id),
      ]) {
        expect(attempt.error?.message).toMatch(/permission denied/);
      }
    }
    const made = await person.rpc('stand_in_make_admin', { person_id: ayesha.id });
    expect(made.error?.message).toMatch(/permission denied/);
  }

  expect((await ayesha.rpc('am_i_admin')).data).toBe(false);
  expect(await openReportsAbout(founder, ayesha)).toHaveLength(1);
});

test('what someone can write about themselves in their account doesn’t make them an admin', async () => {
  const ayesha = await personWithProfile();

  await ayesha.auth.updateUser({ data: { admin: true, is_admin: true, role: 'admin' } });
  await ayesha.auth.refreshSession();

  expect((await ayesha.rpc('am_i_admin')).data).toBe(false);
  expect((await ayesha.rpc('admin_get_open_reports')).error?.message).toBe(
    'Only an admin can do this.',
  );
});

test('an admin gets no pictures but those in open reports, and can’t list or change any', async () => {
  const ayesha = await personWithPicture();
  const bilal = await personWithPicture();
  const founder = await admin();
  await reportProfile(bilal, ayesha).throwOnError();
  const file = `small/${await myPictureId(ayesha)}.jpg`;

  expect(await copyOf('small', await myPictureId(ayesha), founder)).not.toBeNull();
  expect(await copyOf('small', await myPictureId(bilal), founder)).toBeNull();
  const pictures = founder.storage.from('pictures');
  expect((await pictures.list('small')).data ?? []).toEqual([]);
  expect((await pictures.createSignedUrl(file, 60)).error).not.toBeNull();
  expect((await pictures.copy(file, 'small/copy.jpg')).error).not.toBeNull();
  await pictures.remove([file]);
  expect(await copyOf('small', await myPictureId(ayesha), ayesha)).not.toBeNull();
});

test('an admin whose account is deleted is no longer one', async () => {
  const founder = await admin();
  await deleteAccount(founder);

  // Their sign-in hasn't run out yet.
  expect((await founder.rpc('admin_get_open_reports')).error?.message).toBe(
    'Only an admin can do this.',
  );
});
