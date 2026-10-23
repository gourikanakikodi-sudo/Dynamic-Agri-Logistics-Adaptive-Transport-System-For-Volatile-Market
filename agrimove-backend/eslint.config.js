'use strict';

const js = require('@eslint/js');

module.exports = [
  js.configs.recommended,
  {
    files: ['src/**/*.js', 'tests/**/*.js'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType:  'commonjs',
      globals: {
        // Node.js globals
        require:    'readonly',
        module:     'readonly',
        exports:    'readonly',
        process:    'readonly',
        __dirname:  'readonly',
        __filename: 'readonly',
        Buffer:     'readonly',
        setTimeout: 'readonly',
        clearTimeout: 'readonly',
        setInterval: 'readonly',
        clearInterval: 'readonly',
        console:         'readonly',
        fetch:           'readonly',
        Headers:         'readonly',
        Request:         'readonly',
        Response:        'readonly',
        URL:             'readonly',
        URLSearchParams: 'readonly',
        // Jest globals
        describe:   'readonly',
        it:         'readonly',
        expect:     'readonly',
        beforeAll:  'readonly',
        afterAll:   'readonly',
        beforeEach: 'readonly',
        afterEach:  'readonly',
        jest:       'readonly',
        fail:       'readonly',
      },
    },
    rules: {
      'no-unused-vars':   ['warn', { argsIgnorePattern: '^_' }],
      'no-console':       'warn',
      'prefer-const':     'error',
      'no-var':           'error',
      'eqeqeq':           ['error', 'always'],
      'curly':            ['error', 'all'],
      'no-throw-literal': 'error',
    },
  },
  {
    // Ignore build outputs and generated files
    ignores: ['node_modules/**', 'coverage/**', 'dist/**'],
  },
];
