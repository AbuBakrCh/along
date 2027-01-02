import { expect, test } from 'vitest';
import { signedInPerson, signedOutPerson } from './support/people';
import { restartClock, setClock } from './support/stand-ins';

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

test('nobody using the app can reach the stand-ins', async () => {
  for (const person of [signedOutPerson(), await signedInPerson()]) {
    const moved = await person.rpc('stand_in_set_clock', { moment: '2030-01-01T00:00:00Z' });
    const sent = await person.rpc('stand_in_send_notifications', { person_ids: [] });
    const read = await person.rpc('stand_in_sent_pushes', { phone_token: 'x' });

    expect(moved.error?.message).toMatch(/permission denied/);
    expect(sent.error?.message).toMatch(/permission denied/);
    expect(read.error?.message).toMatch(/permission denied/);
  }
});
