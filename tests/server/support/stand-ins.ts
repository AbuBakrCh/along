import { onTestFinished } from 'vitest';
import { testControls } from './people';

/** Stops the clock this test file goes by at a moment, until the end of the current test. */
export async function setClock(moment: string) {
  onTestFinished(restartClock);
  await testControls().rpc('stand_in_set_clock', { moment }).throwOnError();
}

/** Lets that clock run normally again. */
export async function restartClock() {
  await testControls().rpc('stand_in_set_clock').throwOnError();
}

/** Push notifications the server has sent to one phone, oldest first. */
export async function sentPushes(phoneToken: string) {
  const { data } = await testControls()
    .rpc('stand_in_sent_pushes', { phone_token: phoneToken })
    .throwOnError();
  return data;
}
