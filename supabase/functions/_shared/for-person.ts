import { createClient } from '@supabase/supabase-js';

// What every function that acts for the signed-in person shares.

/** Something the person can put right. The app shows them the message as it is. */
export class Refusal extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

/** Has full access, so only ever touch what belongs to the signed-in person with it. */
export const server = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  { auth: { persistSession: false, autoRefreshToken: false } },
);

/** Answers requests from people who are signed in and not suspended or banned, given each one's id. */
export function serveForPerson(answer: (request: Request, personId: string) => Promise<void>) {
  Deno.serve(async (request) => {
    try {
      const personId = await signedInPerson(request);
      // These functions have full access, so nothing else would stop someone who has lost theirs.
      await runInDatabase('require_access', { person_id: personId });
      await answer(request, personId);
      return Response.json({});
    } catch (error) {
      if (error instanceof Refusal) {
        return Response.json({ message: error.message }, { status: error.status });
      }
      console.error(error);
      return Response.json({ message: 'Something went wrong. Try again.' }, { status: 500 });
    }
  });
}

async function signedInPerson(request: Request) {
  const token = request.headers.get('Authorization')?.replace(/^Bearer /, '');
  const { data } = await server.auth.getUser(token ?? '');
  if (!data.user) throw new Refusal(401, 'Sign in first.');
  return data.user.id;
}

/** Runs one of the database's operations, passing on why it refuses. */
export async function runInDatabase(operation: string, details: Record<string, unknown>) {
  const { data, error } = await server.rpc(operation, details);
  // Messages the database wrote for the person. The second is for someone suspended or banned.
  if (error?.code === 'P0001') throw new Refusal(400, error.message);
  if (error?.code === 'PT403') throw new Refusal(403, error.message);
  if (error) throw error;
  return data;
}
