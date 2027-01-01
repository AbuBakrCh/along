import { expect, test } from 'vitest';
import { signedInPerson, signedOutPerson } from './support/people';

test('each signed-in person gets their own account', async () => {
  const ayesha = await signedInPerson();
  const bilal = await signedInPerson();

  const ayeshasAccount = await ayesha.rpc('get_my_account').single();
  const bilalsAccount = await bilal.rpc('get_my_account').single();

  expect(ayeshasAccount.data).toMatchObject({ email: ayesha.email });
  expect(bilalsAccount.data).toMatchObject({ email: bilal.email });
});

test('someone who is signed out gets no account', async () => {
  const account = await signedOutPerson().rpc('get_my_account');

  expect(account.data).toBeNull();
  expect(account.error?.message).toMatch(/permission denied/);
});
