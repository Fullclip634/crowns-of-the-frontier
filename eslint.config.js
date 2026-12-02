import js from '@eslint/js';
import globals from 'globals';

// Deliberately narrow. This codebase is written in a dense single-line style, so
// formatting rules would produce tens of thousands of findings and bury the real
// ones. These rules only catch things that are wrong rather than things that look
// unusual: undefined identifiers, duplicated keys, unreachable code, assignments
// inside conditions. Stylistic consistency is not the goal here.
export default [
  {
    ignores: [
      'dist/**', 'node_modules/**', 'artifacts/**',
      '.tools/**', 'public/**', '**/*.min.js',
    ],
  },
  js.configs.recommended,
  {
    files: ['src/**/*.js', 'server/**/*.js', 'tests/**/*.js'],
    languageOptions: {
      // "latest" is required: five modules use import attributes
      // (`import manifest from './x.json' with {type:'json'}`), which espree
      // does not parse below ES2025.
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: {
        ...globals.browser,
        ...globals.node,
      },
    },
    rules: {
      // Correctness: these are bugs, not style.
      'no-undef': 'error',
      'no-dupe-keys': 'error',
      'no-dupe-class-members': 'error',
      'no-duplicate-case': 'error',
      'no-unreachable': 'error',
      'no-fallthrough': 'error',
      'no-cond-assign': 'error',
      'no-self-assign': 'error',
      'no-self-compare': 'error',
      'no-constant-binary-expression': 'error',
      'no-redeclare': 'error',
      'no-sparse-arrays': 'error',
      'no-unsafe-negation': 'error',
      'use-isnan': 'error',
      'valid-typeof': 'error',

      // Unused bindings are reported but do not fail the build: this codebase
      // keeps deliberately-unused parameters in callbacks and event handlers.
      'no-unused-vars': ['warn', {
        args: 'none',
        varsIgnorePattern: '^_',
        caughtErrors: 'none',
        ignoreRestSiblings: true,
      }],

      // Reported, not enforced. Both flag real sloppiness, but there are only a
      // dozen instances and none of them change behaviour. Keeping them as
      // errors would block the build on cosmetic debt and train people to
      // ignore a red lint.
      'no-useless-assignment': 'warn',
      'preserve-caught-error': 'warn',

      // Recommended rules that fight this codebase's style.
      'no-empty': ['error', { allowEmptyCatch: true }],
      'no-prototype-builtins': 'off',
      'no-useless-escape': 'off',
      'no-control-regex': 'off',
    },
  },
];
