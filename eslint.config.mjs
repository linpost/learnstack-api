import js from '@eslint/js';
import { defineConfig, globalIgnores } from 'eslint/config';
import unusedImport from 'eslint-plugin-unused-imports';
import globals from 'globals';
import ts from 'typescript-eslint';
import eslintConfigPrettier from 'eslint-config-prettier/flat';

const ignorePatterns = globalIgnores(['**/dist/', '**/coverage/']);

/** @type { import("eslint").Linter.Config } */
const nestStructureConfig = {
  files: ['apps/api/src/platform/**/*.ts'],
  rules: {
    'no-restricted-imports': [
      'error',
      {
        patterns: [
          {
            group: ['~/features/*', '**/features/*'],
            message: 'platform/ must not depend on features/.',
          },
        ],
      },
    ],
  },
};

/** @type { import("eslint").Linter.Config } */
const defaultConfigs = {
  files: ['**/*.ts', '**/*.tsx', '**/*.mjs'],
  languageOptions: {
    ecmaVersion: 'latest',
    sourceType: 'module',
    parser: ts.parser,
    globals: {
      ...globals.node,
    },
    parserOptions: {
      tsconfigRootDir: import.meta.dirname,
      sourceType: 'module',
      projectService: true,
    },
  },
  plugins: {
    'unused-imports': unusedImport,
  },
  rules: {
    'no-unused-vars': 'off',
    '@typescript-eslint/explicit-function-return-type': [
      'error',
      {
        allowExpressions: true,
        allowTypedFunctionExpressions: true,
        allowHigherOrderFunctions: true,
      },
    ],
    '@typescript-eslint/explicit-module-boundary-types': 'error',
    '@typescript-eslint/no-explicit-any': 'error',
    '@typescript-eslint/no-non-null-assertion': 'error',
    'no-useless-escape': 'off',
    'unused-imports/no-unused-imports': 'error',
    '@typescript-eslint/no-unused-vars': 'off',
    'unused-imports/no-unused-vars': [
      'error',
      {
        argsIgnorePattern: '^_',
        varsIgnorePattern: '^_',
        caughtErrorsIgnorePattern: '^_',
      },
    ],
    '@typescript-eslint/no-unnecessary-type-assertion': 'off',
    '@typescript-eslint/consistent-type-imports': [
      'error',
      { prefer: 'type-imports', fixStyle: 'inline-type-imports' },
    ],
    '@typescript-eslint/no-import-type-side-effects': 'error',
  },
};

/** @type { import("eslint").Linter.Config } */
const testsConfig = {
  files: ['**/*.spec.ts', '**/test/**/*.ts'],
  rules: {
    '@typescript-eslint/no-unsafe-assignment': 'off',
    '@typescript-eslint/no-unsafe-member-access': 'off',
    '@typescript-eslint/unbound-method': 'off',
  },
};

export default defineConfig(
  ignorePatterns,
  js.configs.recommended,
  ts.configs.recommendedTypeChecked,
  defaultConfigs,
  testsConfig,
  nestStructureConfig,
  eslintConfigPrettier,
);
