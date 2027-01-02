import { isAuthRetryableFetchError } from '@supabase/supabase-js';
import { server } from '@/server/client';

export type SignInProvider = 'Google' | 'Apple';

/**
 * Stand-ins for Google and Apple: each signs in as a test person that exists
 * only on a local server (supabase/seed.sql). A hosted server has no such
 * people and has password sign-in turned off.
 */
const testPeople: Record<SignInProvider, { email: string; password: string }> = {
  Google: { email: 'sara@along.test', password: 'local-only' },
  Apple: { email: 'bilal@along.test', password: 'local-only' },
};

export async function signIn(provider: SignInProvider) {
  if (process.env.EXPO_PUBLIC_SIGN_IN_STAND_INS !== 'true') {
    throw new Error(`${provider} sign-in isn’t set up yet.`);
  }
  const { error } = await server.auth.signInWithPassword(testPeople[provider]);
  if (error) throw error;
}

/**
 * Signs out this phone only. Needs a connection: the server sends notifications to it for as long as
 * the sign-in lasts there, and signOut would forget the sign-in here even if it couldn't be ended there.
 */
export async function signOut() {
  const { data, error: failure } = await server.auth.getSession();
  const ended = data.session && (await server.auth.admin.signOut(data.session.access_token, 'local'));
  if ([failure, ended?.error].some(isAuthRetryableFetchError)) {
    throw new Error('Check your connection and try again.');
  }
  const { error } = await server.auth.signOut({ scope: 'local' });
  if (error) throw error;
}
