import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Relative, so that the built page runs from any address.
  base: './',
  // The licence of Three.js asks for its notice in every copy.
  build: { license: { fileName: 'licenses.md' } },
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
    // Some play through many minutes, and on a busy machine that takes a while.
    testTimeout: 60_000,
  },
});
