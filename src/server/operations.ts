import { server } from './client';
import type { Database } from './database.types';

/**
 * Everything the app can ask the server to do, apart from signing in and out
 * (src/auth). Screens call these and never read or write tables; the server
 * enforces who may do what.
 */
export async function getMyAccount() {
  const { data } = await server.rpc('get_my_account').single().throwOnError();
  return data;
}

export type Gender = Database['public']['Enums']['gender'];

type Operations = Database['public']['Functions'];
export type MyProfile = Operations['get_my_profile']['Returns'][number];

/** Null until the person has created a profile. */
export async function getMyProfile(): Promise<MyProfile | null> {
  const { data } = await server.rpc('get_my_profile').maybeSingle().throwOnError();
  return data;
}

/** Gender and date of birth can't be changed afterwards. */
export async function createMyProfile(details: Operations['create_my_profile']['Args']) {
  await server.rpc('create_my_profile', details).throwOnError();
}

export async function updateMyProfile(edits: Operations['update_my_profile']['Args']) {
  await server.rpc('update_my_profile', edits).throwOnError();
}

export async function getNeighbourhoods() {
  const { data } = await server.rpc('get_neighbourhoods').throwOnError();
  return data;
}
