import { randomUUID } from 'node:crypto';
import { expect, test } from 'vitest';
import { signedInPerson, signedOutPerson, testControls } from './support/people';
import { restartClock, sentPushes, setClock, testPhone } from './support/stand-ins';

test('the server works to the moment a test sets', async () => {
  const ayesha = await signedInPerson();

  await setClock('2027-03-01T12:00:00Z');

  const account = await ayesha.rpc('get_my_account').single();
  expect(new Date(account.data!.server_time)).toEqual(new Date('2027-03-01T12:00:00Z'));
});

test('a stopped clock can be set running again', async () => {
  const ayesha = await signedInPerson();
  await setClock('2027-03-01T12:00:00Z');

  await restartClock();

  const account = await ayesha.rpc('get_my_account').single();

  const secondsOut = Math.abs(Date.now() - Date.parse(account.data!.server_time)) / 1000;
  expect(secondsOut).toBeLessThan(60);
});

test('a phone number is confirmed with a fixed code', async () => {
  const ayesha = await signedInPerson();

  const asked = await ayesha.auth.updateUser({ phone: testPhone.number });
  expect(asked.error).toBeNull();
  const wrong = await ayesha.auth.verifyOtp({
    phone: testPhone.number,
    token: '654321',
    type: 'phone_change',
  });
  expect(wrong.error).not.toBeNull();
  const right = await ayesha.auth.verifyOtp({
    phone: testPhone.number,
    token: testPhone.code,
    type: 'phone_change',
  });

  expect(right.error).toBeNull();
  expect(right.data.user?.phone_confirmed_at).toBeTruthy();
});

test('push notifications are recorded instead of sent', async () => {
  const phoneToken = `ExponentPushToken[${randomUUID()}]`;

  await testControls()
    .rpc('stand_in_send_push', {
      phone_token: phoneToken,
      title: 'Bilal wants to come along',
      body: 'Beginner tennis',
    })
    .throwOnError();

  expect(await sentPushes(phoneToken)).toEqual([
    { title: 'Bilal wants to come along', body: 'Beginner tennis', data: {} },
  ]);
});

test('nobody using the app can reach the stand-ins', async () => {
  for (const person of [signedOutPerson(), await signedInPerson()]) {
    const moved = await person.rpc('stand_in_set_clock', { moment: '2030-01-01T00:00:00Z' });
    const sent = await person.rpc('stand_in_send_push', { phone_token: 'x', title: '', body: '' });
    const read = await person.rpc('stand_in_sent_pushes', { phone_token: 'x' });

    expect(moved.error?.message).toMatch(/permission denied/);
    expect(sent.error?.message).toMatch(/permission denied/);
    expect(read.error?.message).toMatch(/permission denied/);
  }
});
