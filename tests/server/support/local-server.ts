import { execFileSync } from 'node:child_process';
import type { TestProject } from 'vitest/node';

declare module 'vitest' {
  export interface ProvidedContext {
    serverUrl: string;
    publishableKey: string;
    secretKey: string;
    /** Whether no other test file runs at the same time (vitest.config.mts). */
    runsAlone: boolean;
  }
}

/** Finds the running local server, so no keys need copying into test settings. */
export default function setup(project: TestProject) {
  let status: Record<string, string>;
  try {
    status = JSON.parse(
      execFileSync('npx', ['supabase', 'status', '--output', 'json'], {
        encoding: 'utf8',
      }),
    );
  } catch (cause) {
    throw new Error('Can’t reach the local server. Is it running? Start it with: npm run server', {
      cause,
    });
  }
  project.provide('serverUrl', status.API_URL);
  project.provide('publishableKey', status.PUBLISHABLE_KEY);
  project.provide('secretKey', status.SECRET_KEY);
}
