import { createClient } from '@supabase/supabase-js';
import type { Database } from '@/server/database.types';

const localServer = import.meta.env.DEV ? 'http://127.0.0.1:54321' : undefined;
const serverUrl = import.meta.env.EXPO_PUBLIC_SUPABASE_URL ?? localServer;
const publishableKey = import.meta.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
if (!serverUrl || !publishableKey) {
  throw new Error('Set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY.');
}

export const server = createClient<Database>(serverUrl, publishableKey);

/**
 * A stand-in for Google, as in the app (src/auth/sign-in.ts): it signs in as a test admin that exists
 * only on a local server.
 */
export async function signIn() {
  if (import.meta.env.EXPO_PUBLIC_SIGN_IN_STAND_INS !== 'true') {
    throw new Error('Google sign-in isn’t set up yet.');
  }
  const { error } = await server.auth.signInWithPassword({
    email: 'admin@along.test',
    password: 'local-only',
  });
  if (error) throw error;
}

export async function signOut() {
  const { error } = await server.auth.signOut({ scope: 'local' });
  if (error) throw error;
}
