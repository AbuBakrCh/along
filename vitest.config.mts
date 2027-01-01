import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/server/**/*.test.ts'],
    globalSetup: './tests/server/support/local-server.ts',
    // The clock belongs to the whole server, so test files take turns.
    fileParallelism: false,
  },
});
