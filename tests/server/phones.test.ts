import { expect, test, vi } from 'vitest';
import { postAsk } from './support/asks';
import { askToJoin } from './support/join-requests';
import { keepPhone, newPhone, phoneOf, pushServiceSays, saidOn, toldOn } from './support/notifications';
import { signedInAgain, signedInPerson, signedOutPerson, type Person } from './support/people';
import { personWithPicture } from './support/pictures';
import { setClock } from './support/stand-ins';

vi.setConfig({ testTimeout: 60_000 });

const told = 'Bilal wants to join.';

/** Gives an Asker something to be told of: a Join Request from someone new called Bilal. */
async function somethingHappensTo(asker: Person) {
  await askToJoin(await personWithPicture({ first_name: 'Bilal' }), await postAsk(asker));
}

test('someone is told on every phone they’re signed in on', async () => {
  const ayesha = await personWithPicture();
  const first = await phoneOf(ayesha);
  const elsewhere = await signedInAgain(ayesha);
  const second = await phoneOf(elsewhere);
  await somethingHappensTo(ayesha);

  expect(await saidOn(first, ayesha)).toEqual([told]);
  expect(await saidOn(second, ayesha)).toEqual([told]);

  // Signing out on one leaves the other.
  await elsewhere.auth.signOut({ scope: 'local' });
  await somethingHappensTo(ayesha);
  expect(await saidOn(first, ayesha)).toEqual([told, told]);
  expect(await saidOn(second, ayesha)).toEqual([told]);
});

test('a phone signed out of after something happened gets nothing', async () => {
  const ayesha = await personWithPicture();
  const phone = await phoneOf(ayesha);
  await somethingHappensTo(ayesha);
  await ayesha.auth.signOut({ scope: 'local' });

  expect(await toldOn(phone, ayesha)).toEqual([]);
});

test('a phone gets only what’s for whoever signed in on it last', async () => {
  const ayesha = await personWithPicture();
  const sara = await personWithPicture();
  const phone = await phoneOf(ayesha);
  await keepPhone(sara, phone).throwOnError();
  await somethingHappensTo(ayesha);

  expect(await toldOn(phone, ayesha)).toEqual([]);
  await somethingHappensTo(sara);
  expect(await saidOn(phone, sara)).toEqual([told]);
});

test('a phone’s new address takes the place of its old one', async () => {
  const ayesha = await personWithPicture();
  const old = await phoneOf(ayesha);
  const phone = await phoneOf(ayesha);
  await somethingHappensTo(ayesha);

  expect(await saidOn(phone, ayesha)).toEqual([told]);
  expect(await saidOn(old, ayesha)).toEqual([]);
});

test('only someone signed in can keep a phone, and only with an address from Expo', async () => {
  const ayesha = await signedInPerson();

  expect((await keepPhone(signedOutPerson(), newPhone())).error?.message).toMatch(/permission denied/);
  for (const address of ['', 'https://example.com', 'ExponentPushToken[a b]']) {
    expect((await keepPhone(ayesha, address)).error?.message).toBe('This phone can’t get notifications.');
  }
});

test('nobody can read phones, or send what’s due', async () => {
  const ayesha = await personWithPicture();
  for (const table of ['phones', 'notifications', 'pushes']) {
    expect((await ayesha.from(table as 'profiles').select()).error).not.toBeNull();
  }
  const sent = await ayesha.rpc('stand_in_send_notifications', { person_ids: [ayesha.id] });
  expect(sent.error?.message).toMatch(/permission denied/);
});

const at = (time: string) => setClock(`2027-03-01T${time}:00Z`);

test('a phone that the push service no longer knows gets nothing more, until it’s kept again', async () => {
  for (const about of ['send', 'getReceipts'] as const) {
    await at('12:00');
    const ayesha = await personWithPicture();
    const phone = await phoneOf(ayesha);
    await pushServiceSays(phone, about, { error: 'DeviceNotRegistered' });
    await somethingHappensTo(ayesha);
    expect(await saidOn(phone, ayesha)).toEqual([told]);
    // A ticket says so at once, and a receipt from 15 minutes later.
    await saidOn(phone, ayesha);
    await at('12:15');
    await saidOn(phone, ayesha);
    await saidOn(phone, ayesha);

    await somethingHappensTo(ayesha);
    expect(await saidOn(phone, ayesha)).toEqual([told]);

    await keepPhone(ayesha, phone).throwOnError();
    await somethingHappensTo(ayesha);
    expect(await saidOn(phone, ayesha)).toEqual([told, told]);
  }
});

test('what a busy push service doesn’t take is sent again later, if it still should be', async () => {
  await at('12:00');
  const ayesha = await personWithPicture();
  const phone = await phoneOf(ayesha);
  await pushServiceSays(phone, 'send', { status: 503 });
  await somethingHappensTo(ayesha);
  await saidOn(phone, ayesha);
  expect(await saidOn(phone, ayesha)).toHaveLength(1);

  await at('12:01');
  expect(await saidOn(phone, ayesha)).toHaveLength(2);
  await saidOn(phone, ayesha);
  await pushServiceSays(phone, 'send', null);
  await at('12:03');
  expect(await saidOn(phone, ayesha)).toHaveLength(3);

  // It has been taken now.
  await saidOn(phone, ayesha);
  await at('13:00');
  await saidOn(phone, ayesha);
  expect(await saidOn(phone, ayesha)).toHaveLength(3);
});

test('a push service that stays busy is given up on, and doesn’t stop anyone', async () => {
  await at('12:00');
  const ayesha = await personWithPicture();
  const phone = await phoneOf(ayesha);
  await pushServiceSays(phone, 'send', { status: 500 });
  await somethingHappensTo(ayesha);
  for (const time of ['12:00', '12:10', '12:20', '12:30', '12:40', '12:50', '13:00']) {
    await at(time);
    await saidOn(phone, ayesha);
    await saidOn(phone, ayesha);
  }

  expect(await saidOn(phone, ayesha)).toHaveLength(5);
});

test('what the push service refuses isn’t sent again', async () => {
  await at('12:00');
  const ayesha = await personWithPicture();
  const phone = await phoneOf(ayesha);
  await pushServiceSays(phone, 'send', { status: 400 });
  await somethingHappensTo(ayesha);
  await saidOn(phone, ayesha);
  await saidOn(phone, ayesha);

  await at('13:00');
  expect(await saidOn(phone, ayesha)).toHaveLength(1);
});
