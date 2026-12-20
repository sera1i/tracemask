import js from '@eslint/js'
import hooks from 'eslint-plugin-react-hooks'
import globals from 'globals'
import ts from 'typescript-eslint'

export default [
  { ignores: ['dist/**', 'dist-cli/**', 'coverage/**'] },
  js.configs.recommended,
  ...ts.configs.recommended,
  {
    files: ['src/web/**/*.tsx'],
    languageOptions: { globals: globals.browser },
    plugins: { 'react-hooks': hooks },
    rules: hooks.configs.recommended.rules,
  },
  {
    files: ['src/core/**/*.{js,ts,tsx,mts,cts}'],
    rules: {
      'no-restricted-imports': ['error', {
        patterns: [{
          regex: '^(?![.]/)|(?:^|/)[.][.](?:/|$)',
          message: 'Core may only import local modules within its own subtree.',
        }],
      }],
      'no-restricted-syntax': ['error', 'ImportExpression', 'TSImportType', 'TSImportEqualsDeclaration'],
    },
  },
]
