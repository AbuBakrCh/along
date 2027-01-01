import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { inject, onTestFinished } from 'vitest';
import type { Database } from '@/server/database.types';

const withoutSavedSession = { auth: { persistSession: false, autoRefreshToken: false } };

/** Someone using Along with exactly the access the app has before signing in. */
export function signedOutPerson() {
  return createClient<Database>(inject('serverUrl'), inject('publishableKey'), withoutSavedSession);
}

/**
 * Controls the test itself, never a person: creates accounts and drives the
 * stand-ins. Don't use it to check results; check what a person can see.
 */
export function testControls() {
  return createClient<Database>(inject('serverUrl'), inject('secretKey'), withoutSavedSession);
}

/** A new person, signed in with exactly the access the app has. Gone after the test. */
export async function signedInPerson() {
  const email = `${randomUUID()}@along.test`;
  const password = randomUUID();
  const created = await testControls().auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (created.error) throw created.error;
  const { id } = created.data.user;
  onTestFinished(async () => {
    const deleted = await testControls().auth.admin.deleteUser(id);
    if (deleted.error) throw deleted.error;
  });

  const client = signedOutPerson();
  const signedIn = await client.auth.signInWithPassword({ email, password });
  if (signedIn.error) throw signedIn.error;
  return Object.assign(client, { email });
}
