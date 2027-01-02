import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { inject, onTestFinished } from 'vitest';
import type { Database } from '@/server/database.types';

type ProfileDetails = Database['public']['Functions']['create_my_profile']['Args'];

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
    // The test may have deleted it already.
    if (deleted.error && deleted.error.code !== 'user_not_found') throw deleted.error;
    await testControls().rpc('stand_in_forget_reports', { person_id: id }).throwOnError();
  });

  const client = signedOutPerson();
  const signedIn = await client.auth.signInWithPassword({ email, password });
  if (signedIn.error) throw signedIn.error;
  return Object.assign(client, { id, email });
}

/** Deletes someone's account, and with it their profile, as if they had left Along. */
export async function deleteAccount({ id }: { id: string }) {
  const { error } = await testControls().auth.admin.deleteUser(id);
  if (error) throw error;
}

export type Person = Awaited<ReturnType<typeof signedInPerson>>;

const usualDetails = {
  first_name: 'Ayesha',
  date_of_birth: '1999-06-15',
  gender: 'Woman',
  neighbourhood: 'Gulberg',
  interests: ['Study', 'Sports'],
} satisfies ProfileDetails;

/** What someone fills in to create a profile, with only the details that matter to a test. */
export function profileDetails(details: Partial<ProfileDetails> = {}): ProfileDetails {
  return { ...usualDetails, ...details };
}

/** A new person, signed in, who has created a profile. */
export async function personWithProfile(details: Partial<ProfileDetails> = {}) {
  const person = await signedInPerson();
  await person.rpc('create_my_profile', profileDetails(details)).throwOnError();
  return person;
}
