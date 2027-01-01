import { server } from './client';

/**
 * Everything the app can ask the server to do, apart from signing in and out
 * (src/auth). Screens call these and never read or write tables; the server
 * enforces who may do what.
 */
export async function getMyAccount() {
  const { data } = await server.rpc('get_my_account').single().throwOnError();
  return data;
}
