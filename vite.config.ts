import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Relative, so that the built page runs from any address.
  base: './',
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
  },
});
