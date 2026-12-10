import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['**/*.spec.ts'],
    globalSetup: ['./test/support/mongo.global-setup.ts'],
    setupFiles: ['./test/support/mongo.env-setup.ts'],
    outputFile: { blob: '.vitest-reports/unit.json' },
    // Each suite only collects; vitest.config.coverage.ts reports and checks thresholds on the merged result.
    coverage: { reporter: ['json'], reportsDirectory: 'coverage/partial' },
    env: {
      LOG_LEVEL: 'silent',
      JWT_SECRET: 'test-only-jwt-secret-not-for-production',
    },
  },
});
