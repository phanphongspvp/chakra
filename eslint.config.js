import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default [
  { ignores: ['**/dist/**', '**/node_modules/**', '**/coverage/**', 'artifacts/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.{js,ts,tsx}'],
    languageOptions: { globals: globals.node },
  },
  {
    // Service worker chạy trong worker toàn cục, không có `window`/`document`.
    files: ['apps/web/public/sw.js'],
    languageOptions: { globals: globals.serviceworker },
  },
  {
    files: ['apps/web/src/**/*.{ts,tsx}'],
    languageOptions: { globals: globals.browser },
    rules: {
      'no-restricted-imports': ['error', {
        patterns: ['@companion/api', '@companion/api/*', '**/apps/api/**', '**/api/src/**', 'node:*'],
      }],
    },
  },
  {
    files: ['apps/api/**/*.ts'],
    rules: {
      'no-restricted-imports': ['error', {
        patterns: ['@companion/web', '@companion/web/*', '**/apps/web/**', '**/web/src/**'],
      }],
    },
  },
  {
    files: ['packages/shared/src/**/*.ts'],
    languageOptions: { globals: {} },
    rules: {
      'no-restricted-imports': ['error', {
        patterns: ['@companion/api*', '@companion/web*', '**/apps/**', 'node:*'],
      }],
    },
  },
  {
    // Giới hạn độ dài file và độ phức tạp cho mã nguồn (CHAKRA-46).
    // Bỏ qua file kiểm thử và thư mục hỗ trợ kiểm thử để không ép tách test.
    files: ['apps/*/src/**/*.{ts,tsx}', 'packages/*/src/**/*.{ts,tsx}'],
    ignores: ['**/*.test.ts', '**/*.test.tsx', '**/src/test/**'],
    rules: {
      complexity: ['error', 15],
      'max-lines': ['error', { max: 500, skipBlankLines: true, skipComments: true }],
    },
  },
];
