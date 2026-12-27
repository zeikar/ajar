import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Relative, so that the built page runs from any address.
  base: './',
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
    // Some play through many minutes, and on a busy machine that takes a while.
    testTimeout: 60_000,
  },
});
