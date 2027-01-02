import eslint from '@eslint/js';
import tseslint from '@typescript-eslint/eslint-plugin';
import tsparser from '@typescript-eslint/parser';
import prettier from 'eslint-plugin-prettier';
import prettierConfig from 'eslint-config-prettier';

export default [
  eslint.configs.recommended,
  {
    files: ['src/**/*.ts'],
    languageOptions: {
      parser: tsparser,
      parserOptions: {
        ecmaVersion: 2022,
        sourceType: 'module',
        project: './tsconfig.json',
      },
      globals: {
        google: 'readonly',
        atob: 'readonly',
        btoa: 'readonly',
        Option: 'readonly',
        crypto: 'readonly',
        indexedDB: 'readonly',
        document: 'readonly',
        window: 'readonly',
        console: 'readonly',
        navigator: 'readonly',
        localStorage: 'readonly',
        sessionStorage: 'readonly',
        fetch: 'readonly',
        setTimeout: 'readonly',
        clearTimeout: 'readonly',
        setInterval: 'readonly',
        clearInterval: 'readonly',
        requestAnimationFrame: 'readonly',
        cancelAnimationFrame: 'readonly',
        confirm: 'readonly',
        alert: 'readonly',
        prompt: 'readonly',
      },
    },
    plugins: {
      '@typescript-eslint': tseslint,
      prettier: prettier,
    },
    rules: {
      ...tseslint.configs.recommended.rules,
      'prettier/prettier': 'error',
      '@typescript-eslint/explicit-function-return-type': 'off',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      'no-console': ['warn', { allow: ['warn', 'error'] }],
      // HTML goes through html`` and setSanitizedContent() (see lib/html.ts)
      '@typescript-eslint/restrict-template-expressions': 'error',
      'no-restricted-syntax': [
        'error',
        {
          selector:
            "AssignmentExpression > MemberExpression.left:matches([property.name=/^(innerHTML|outerHTML)$/], [property.value=/^(innerHTML|outerHTML)$/])",
          message: 'Use setSanitizedContent() with an html`` template.',
        },
        {
          selector: "CallExpression[callee.property.name=/^(insertAdjacentHTML|createContextualFragment|write|writeln)$/]",
          message: 'Use setSanitizedContent() with an html`` template.',
        },
        {
          selector: "TSAsExpression > TSTypeReference.typeAnnotation[typeName.name='SafeHtml']",
          message: 'Make SafeHtml with an html`` template.',
        },
      ],
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['**/html'],
              importNames: ['legacyPluginHtml'],
              message: 'Only lib/useCase.ts takes HTML strings from plugins.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/lib/useCase.ts'],
    rules: { 'no-restricted-imports': 'off' },
  },
  prettierConfig,
];
