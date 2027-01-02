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
  return data.map(({ ttl: _, ...push }) => push);
}

/** How many seconds the newest push to a phone may wait for it to be switched on. */
export async function waitOfLastPush(phoneToken: string) {
  const { data } = await testControls()
    .rpc('stand_in_sent_pushes', { phone_token: phoneToken })
    .throwOnError();
  return data.at(-1)?.ttl;
}

/**
 * A made-up word to ban. It starts with "zalisto" and ends with letters of its own, as every test shares the
 * list. No letter comes twice in a row, as the check counts those.
 */
export function madeUpWord() {
  const ending = [...'mnpqrv'].map((letter) => 'bcdfghjk'[Math.floor(Math.random() * 8)] + letter);
  return `zalisto${ending.join('')}`;
}

/** Bans a word until the end of the current test, and gives it. Only ban made-up ones. */
export async function banWord(word = madeUpWord()) {
  onTestFinished(async () => {
    await testControls().rpc('stand_in_allow_word', { word }).throwOnError();
  });
  await testControls().rpc('stand_in_ban_word', { word }).throwOnError();
  return word;
}
