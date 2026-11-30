import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['**/*.spec.ts'],
    globalSetup: ['./test/support/mongo.global-setup.ts'],
    setupFiles: ['./test/support/mongo.env-setup.ts'],
  },
});
