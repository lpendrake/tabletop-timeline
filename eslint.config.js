import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import tseslint from 'typescript-eslint';
import { defineConfig } from 'eslint/config';
import prettier from 'eslint-plugin-prettier/recommended';
import {
  i18nGuardConfigs,
  i18nextImportPattern,
  reactI18nextImportPattern,
} from './eslint/i18n-guard.js';

const grayMatterImportPattern = {
  group: ['gray-matter', 'gray-matter/**'],
  message:
    'Import parseMatter/stringifyMatter from src/shared/matter.ts — it allows only YAML/JSON front matter.',
};

// Flat config replaces a rule's options per matching object, so each object below lists every
// pattern that applies to its files.
function restrictedImports(...patterns) {
  return { '@typescript-eslint/no-restricted-imports': ['error', { patterns }] };
}

export default defineConfig(
  { ignores: ['dist', 'release', 'node_modules', 'e2e/scratch/**'] },
  {
    extends: [
      js.configs.recommended,
      ...tseslint.configs.recommended,
      reactHooks.configs.flat.recommended,
      prettier,
    ],
    files: ['**/*.{ts,tsx,cts}'],
    languageOptions: {
      ecmaVersion: 2022,
      globals: {
        ...globals.browser,
        ...globals.node,
      },
    },
    plugins: {
      'react-refresh': reactRefresh,
    },
    rules: {
      'react-hooks/exhaustive-deps': 'error',
      // React Compiler rules from the v7 preset that the existing components do not yet satisfy.
      'react-hooks/refs': 'off',
      'react-hooks/set-state-in-effect': 'off',
      'react-hooks/immutability': 'off',
      'react-hooks/preserve-manual-memoization': 'off',
      'react-hooks/globals': 'off',
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
    },
  },
  {
    files: ['**/*.{ts,tsx,cts}'],
    rules: restrictedImports(
      grayMatterImportPattern,
      i18nextImportPattern,
      reactI18nextImportPattern,
    ),
  },
  {
    files: ['src/shared/matter.ts'],
    rules: restrictedImports(i18nextImportPattern, reactI18nextImportPattern),
  },
  {
    files: ['src/shared/i18n/**/*.{ts,tsx}'],
    rules: restrictedImports(grayMatterImportPattern, reactI18nextImportPattern),
  },
  {
    files: ['src/renderer/i18n/**/*.{ts,tsx}'],
    rules: restrictedImports(grayMatterImportPattern, i18nextImportPattern),
  },
  ...i18nGuardConfigs,
  {
    files: ['src/renderer/shared/markdown-editor/**/*.{ts,tsx}', 'src/renderer/peek/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['**/relationships', '**/relationships/**'],
              message:
                'The markdown editor and peek are generic; hosts inject relationship behaviour via liveExtensions / getPreviewExtensions.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/renderer/relationships/domain/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['../editor', '../editor/**', '../../editor', '../../editor/**'],
              message: 'Pure domain code must not depend on the CodeMirror editor layer.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['e2e/**/*.ts'],
    rules: {
      // Playwright fixtures are destructured from the first parameter: `async ({}, testInfo) =>`.
      'no-empty-pattern': ['error', { allowObjectPatternsAsParameters: true }],
    },
  },
);
