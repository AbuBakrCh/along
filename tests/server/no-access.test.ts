import { expect, test, vi } from 'vitest';
import type { Database } from '@/server/database.types';
import { accessOf, ban, lift, noAccess, suspend } from './support/access';
import { askDetails, postAsk } from './support/asks';
import { accessChanged, aMoment, hearChanges, hears, messagesFor, say } from './support/chats';
import { askToJoin, becomeBuddy } from './support/join-requests';
import { newPhone } from './support/notifications';
import { personWithProfile, profileDetails, signedInPerson, type Person } from './support/people';
import { copyOf, myPictureId, personWithPicture } from './support/pictures';
import { admin } from './support/reports';
import { setClock } from './support/stand-ins';

// Most people here need a picture, and the first one the server makes is slow.
vi.setConfig({ testTimeout: 60_000 });

type Operations = Database['public']['Functions'];
/** Those nobody can use but the server's own functions and tests, whoever they are. */
type NotForPeople =
  | `stand_in_${string}`
  | 'confirm_phone_number'
  | 'fail_phone_code'
  | 'forget_deleted_pictures'
  | 'get_pictures_to_delete'
  | 'require_access'
  | 'set_picture'
  | 'start_phone_code'
  | 'start_picture'
  | 'try_phone_code';
/** Everything but the one operation that someone without access keeps. */
type ForPeople = Exclude<keyof Operations, NotForPeople | 'get_my_access'>;

/**
 * Something to try each operation with. Typechecking fails if one is missing, so that every new one
 * is tested here.
 */
const attempts = (ids: { ask: string; request: string; message: string; person: string }) => {
  const ask = { ask_id: ids.ask };
  const request = { join_request_id: ids.request };
  const person = { person_id: ids.person };
  const reason = 'Let me in';
  return {
    accept_join_request: request,
    admin_ban_person: { ...person, reason },
    admin_correct_details: { ...person, reason, gender: 'Man' },
    admin_dismiss_report: { report_id: ids.ask, reason },
    admin_get_open_reports: {},
    admin_get_person: { id_or_email: ids.person },
    admin_get_removed_asks: {},
    admin_get_restricted_people: {},
    admin_lift_restriction: { ...person, reason },
    admin_remove_ask: { ...ask, reason },
    admin_restore_ask: { ...ask, reason },
    admin_suspend_person: { ...person, days: 7, reason },
    am_i_admin: {},
    block_person: person,
    cancel_ask: ask,
    check_request: {},
    close_ask: ask,
    create_my_profile: profileDetails(),
    decline_join_request: request,
    dismiss_safety_tips: {},
    edit_ask: { ...ask, ...askDetails() },
    get_ask: ask,
    get_blocked_people: {},
    get_chat: ask,
    get_chat_messages: ask,
    get_chat_people: ask,
    get_feed: {},
    get_meeting_point: ask,
    get_my_account: {},
    get_my_asks: {},
    get_my_chats: {},
    get_my_join_requests: {},
    get_my_profile: {},
    get_neighbourhoods: {},
    get_profile: person,
    get_requests_to_my_asks: {},
    keep_my_phone: { phone_token: newPhone() },
    leave_ask: ask,
    mark_chat_read: { ...ask, up_to: 1 },
    post_ask: askDetails(),
    remove_buddy: request,
    renew_ask: ask,
    report_ask: { ...ask, reason: 'Something else' },
    report_message: { message_id: ids.message, reason: 'Something else' },
    report_profile: { ...person, reason: 'Something else' },
    send_join_request: { ...ask, message: 'Hi' },
    send_message: { ...ask, message_id: crypto.randomUUID(), text: 'Hi' },
    stop_sharing_links_with_asker: request,
    stop_sharing_links_with_buddies: ask,
    unblock_person: person,
    update_my_profile: { first_name: 'A', neighbourhood: 'Gulberg', interests: ['Study'], bio: '' },
    withdraw_join_request: request,
  } satisfies { [Name in ForPeople]: Operations[Name]['Args'] extends never ? object : Operations[Name]['Args'] };
};

/** Everything `attempts` has that gives this person something other than that they have no access. */
async function notRefused(person: Person, tries: ReturnType<typeof attempts>) {
  const answers = await Promise.all(
    Object.entries(tries).map(async ([operation, details]) => {
      const { data, error, status } = await person.rpc(operation as ForPeople, details as never);
      const refused = data === null && error?.message === noAccess && status === 403;
      return refused ? [] : [operation];
    }),
  );
  return answers.flat();
}

test('someone suspended or banned while signed in is refused every operation but one', async () => {
  const ayesha = await personWithPicture();
  const bilal = await personWithPicture();
  const founder = await admin();
  const ask = await postAsk(ayesha);
  await becomeBuddy(bilal, ask, ayesha);
  const message = await say(bilal, ask);
  const request = await askToJoin(ayesha, await postAsk(bilal));
  const tries = attempts({ ask, request, message, person: bilal.id });

  for (const restrict of [suspend, ban]) {
    await restrict(founder, ayesha).throwOnError();
    expect(await notRefused(ayesha, tries)).toEqual([]);
    // Nor does signing in again help.
    await ayesha.auth.refreshSession();
    expect(await notRefused(ayesha, tries)).toEqual([]);
    expect((await accessOf(ayesha)).state).not.toBe('Allowed');
  }

  // None of it did anything.
  await lift(founder, ayesha).throwOnError();
  expect(await messagesFor(ayesha, ask)).toMatchObject([{ message_id: message }]);
});

test('someone banned before they have a profile can’t create one', async () => {
  const ayesha = await signedInPerson();
  await ban(await admin(), ayesha).throwOnError();

  expect((await ayesha.rpc('create_my_profile', profileDetails())).error?.message).toBe(noAccess);
});

test('someone suspended or banned can’t go around the operations to the tables', async () => {
  const ayesha = await personWithProfile();
  await suspend(await admin(), ayesha).throwOnError();

  for (const table of ['asks', 'profiles', 'restrictions', 'admin_actions'] as const) {
    expect((await ayesha.from(table).select()).error?.message).toBe(noAccess);
  }
});

/**
 * Posts an Ask that will have started by 1 pm on 2 March 2027. A ban leaves only such an Ask of someone's
 * own as it was, so that what it stops can be told from what it ends.
 */
async function askABanLeaves(asker: Person) {
  await setClock('2027-03-01T12:00:00Z');
  return postAsk(asker, { kind: 'One-off', starts_at: '2027-03-02T12:00:00Z' });
}

test('someone suspended or banned gets no pictures, even their own', async () => {
  const ayesha = await personWithPicture();
  const bilal = await personWithPicture();
  const founder = await admin();
  const ayeshas = await myPictureId(ayesha);
  const bilals = await myPictureId(bilal);
  await becomeBuddy(bilal, await askABanLeaves(ayesha), ayesha);
  await setClock('2027-03-02T13:00:00Z');
  const gets = async () =>
    Promise.all([
      copyOf('small', bilals, ayesha),
      copyOf('full', bilals, ayesha),
      copyOf('small', ayeshas, ayesha),
    ]);
  expect(await gets()).not.toContain(null);

  for (const restrict of [suspend, ban]) {
    await restrict(founder, ayesha).throwOnError();
    expect(await gets()).toEqual([null, null, null]);
    const pictures = ayesha.storage.from('pictures');
    expect((await pictures.list('small')).data ?? []).toEqual([]);
    expect((await pictures.createSignedUrl(`small/${bilals}.jpg`, 60)).error).not.toBeNull();
  }

  await lift(founder, ayesha).throwOnError();
  expect(await gets()).not.toContain(null);
});

test('someone already listening is told only that their access changed, and hears no more', async () => {
  const ayesha = await personWithPicture();
  const bilal = await personWithPicture();
  const founder = await admin();
  const askId = await askABanLeaves(bilal);
  await becomeBuddy(ayesha, askId, bilal);
  await setClock('2027-03-02T13:00:00Z');
  const ayeshas = await hearChanges(ayesha, ayesha.id);
  const bilals = await hearChanges(bilal, bilal.id);

  for (const restrict of [suspend, ban]) {
    await restrict(founder, bilal).throwOnError();
    await hears(bilals, accessChanged);
    await say(ayesha, askId);
    await hears(ayeshas, askId);
    await aMoment();
    expect(bilals).toEqual([]);
  }

  await lift(founder, bilal).throwOnError();
  await hears(bilals, accessChanged);
  await say(ayesha, askId);
  await hears(bilals, askId);
  expect(ayeshas).not.toContain(accessChanged);
});

test('someone suspended or banned can’t start listening', async () => {
  const founder = await admin();

  for (const restrict of [suspend, ban]) {
    const ayesha = await personWithProfile();
    await restrict(founder, ayesha).throwOnError();
    expect(await hearChanges(ayesha, ayesha.id)).toBeNull();
  }
});
