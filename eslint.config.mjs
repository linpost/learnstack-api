import js from '@eslint/js';
import { defineConfig, globalIgnores } from 'eslint/config';
import eslintPluginPrettierRecommended from 'eslint-plugin-prettier/recommended';
import unusedImport from 'eslint-plugin-unused-imports';
import globals from 'globals';
import ts from 'typescript-eslint';

const ignorePatterns = globalIgnores(['**/dist/', '**/coverage/']);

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
    'unused-imports/no-unused-vars': [
      'error',
      {
        argsIgnorePattern: '^_',
        varsIgnorePattern: '^_',
        caughtErrorsIgnorePattern: '^_',
      },
    ],
    '@typescript-eslint/no-unnecessary-type-assertion': 'off',
    'prettier/prettier': 'error',
  },
};

/** @type { import("eslint").Linter.Config } */
const testsConfig = {
  files: ['**/*.spec.ts', '**/test/**/*.ts'],
  languageOptions: { globals: globals.jest },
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
  eslintPluginPrettierRecommended,
  defaultConfigs,
  testsConfig,
);
