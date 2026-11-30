import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['**/*.e2e-spec.ts'],
    env: {
      LOG_LEVEL: 'silent',
      JWT_SECRET: 'test-only-jwt-secret-not-for-production',
    },
    globalSetup: ['./test/support/mongo.global-setup.ts'],
    setupFiles: ['./test/support/mongo.env-setup.ts'],
  },
});
