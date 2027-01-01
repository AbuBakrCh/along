import { onTestFinished } from 'vitest';
import { testControls } from './people';

/** Stops the server's clock at a moment, until the end of the current test. */
export async function setClock(moment: string) {
  onTestFinished(async () => {
    await testControls().rpc('stand_in_set_clock').throwOnError();
  });
  await testControls().rpc('stand_in_set_clock', { moment }).throwOnError();
}

/** Push notifications the server has sent to one phone, oldest first. */
export async function sentPushes(phoneToken: string) {
  const { data } = await testControls()
    .rpc('stand_in_sent_pushes', { phone_token: phoneToken })
    .throwOnError();
  return data;
}

/** A number that always gets the code 123456 (supabase/config.jsonc). */
export const testPhone = { number: '+923000000001', code: '123456' };
