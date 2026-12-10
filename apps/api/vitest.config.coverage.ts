import { defineConfig } from 'vitest/config';

const CRITICAL_LINES = { lines: 95 };

export default defineConfig({
  test: {
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: ['src/**/*.spec.ts', 'src/**/main.ts'],
      reporter: ['text-summary', 'html'],
      thresholds: {
        'src/platform/tenancy/**': CRITICAL_LINES,
        'src/features/auth/**': CRITICAL_LINES,
        'src/features/tutor/**': CRITICAL_LINES,
        'src/platform/llm/**': CRITICAL_LINES,
        'src/features/quizzes/**': CRITICAL_LINES,
      },
    },
  },
});
