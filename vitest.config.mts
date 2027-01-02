import { defineConfig } from 'vitest/config';

/**
 * Files that can't share the server with others, as they depend on something all of it shares. Any
 * other file gets a clock of its own, and sees other files' people and Asks come and go.
 */
const alone = [
  // Look through everything in the Feed.
  'tests/server/feed.test.ts',
  // Move the clock for the my-phone function, which only goes by the server's shared one.
  'tests/server/phone.test.ts',
  'tests/server/phone-limits.test.ts',
  // Check that files are gone after a change of picture, which may find someone else's change only
  // halfway through deleting them.
  'tests/server/picture.test.ts',
  'tests/server/report.test.ts',
];

export default defineConfig({
  test: {
    globalSetup: './tests/server/support/local-server.ts',
    // As many as GitHub's computers have processors. More gains little, and slows everything else.
    maxWorkers: 4,
    projects: [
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
