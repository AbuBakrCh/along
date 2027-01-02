import { inject } from 'vitest';
import type { Person } from './people';

/**
 * The server's functions, as someone using the app calls them. Only for test files that run alone.
 * Locally, a function that has used up its processor time stops, and drops whatever else it's
 * answering. Functions also go by the clock that those files share.
 */
export function functionsFor(person: Pick<Person, 'functions'>) {
  if (!inject('runsAlone')) {
    throw new Error('Files that call the server’s functions must be in `alone` in vitest.config.mts.');
  }
  return person.functions;
}

/** What the app shows when one of the server's functions refuses. */
export async function messageIn(error: { message: string; context?: unknown }): Promise<string> {
  if (!(error.context instanceof Response)) return error.message;
  return (await error.context.json()).message;
}
