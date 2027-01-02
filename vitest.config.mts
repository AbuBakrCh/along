import { defineConfig } from 'vitest/config';

/**
 * Files that can't share the server with others, as they depend on something all of it shares. Any
 * other file gets a clock of its own, and sees other files' people and Asks come and go.
 */
const alone = [
  // Look through everything in the Feed.
  'tests/server/feed.test.ts',
  // Call the server's functions: see `functionsFor` in tests/server/support/functions.ts.
  'tests/server/block.test.ts',
  'tests/server/blue-check.test.ts',
  'tests/server/no-access-functions.test.ts',
  'tests/server/phone.test.ts',
  'tests/server/phone-limits.test.ts',
  'tests/server/picture.test.ts',
  'tests/server/report.test.ts',
  'tests/server/verified-only.test.ts',
];

export default defineConfig({
  test: {
    globalSetup: './tests/server/support/local-server.ts',
    // As many as GitHub's computers have processors. More gains little, and slows everything else.
    maxWorkers: 4,
    projects: [
      {
        extends: true,
        // What the app decides by itself. Needs no server, but shares the setup that looks for one.
        test: { name: 'app', include: ['tests/app/**/*.test.ts'], sequence: { groupOrder: 1 } },
      },
      {
        extends: true,
        test: {
          name: 'together',
          include: ['tests/server/**/*.test.ts'],
          exclude: alone,
          provide: { runsAlone: false },
          sequence: { groupOrder: 1 },
        },
      },
      {
        extends: true,
        test: {
          name: 'alone',
          include: alone,
          fileParallelism: false,
          provide: { runsAlone: true },
          sequence: { groupOrder: 2 },
        },
      },
    ],
  },
});
