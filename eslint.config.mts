import js from '@eslint/js'
import globals from 'globals'
import tseslint from 'typescript-eslint'
import { defineConfig } from 'eslint/config'

export default defineConfig([
  // Build output, generated files and throwaway code.
  { ignores: ['out/', 'release/', 'test-results/', 'playwright-report/', 'graphify-out/', '.claude/', 'prototypes/'] },
  { files: ['**/*.{js,mjs,cjs,ts,mts,cts,tsx}'], plugins: { js }, extends: ['js/recommended'], languageOptions: { globals: globals.browser } },
  tseslint.configs.recommended,
  // Code that runs on Node: the main process, the launcher scripts, the e2e tests and the tool configs.
  {
    files: ['src/main/**', 'src/preload/**', 'src/shared/**', 'scripts/**', 'e2e/**', '*.config.*', '.dependency-cruiser.cjs'],
    languageOptions: { globals: globals.node },
  },
  { files: ['**/*.cjs'], rules: { '@typescript-eslint/no-require-imports': 'off' } },
  {
    rules: {
      // A leading `_` marks a value dropped on purpose, e.g. `const { id: _id, ...rest } = entry`.
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_', destructuredArrayIgnorePattern: '^_' },
      ],
    },
  },
])
