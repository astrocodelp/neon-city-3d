// Minimal lint for the game's own modules, tests and tools.
// Vendored three.js code and generated data are not linted.
import js from '@eslint/js';
import globals from 'globals';

export default [
  {
    ignores: [
      'node_modules/**',
      '.claude/**',
      'vendor/**',
      'utils/**',
      'js/three.module.js',
      'js/GLTFLoader.js',
      'js/meshopt_decoder.module.js',
      'js/PointerLockControls.js',
      'js/ped-paths.js',
      'browser-check/**',
      // Ad-hoc Playwright harnesses: most of their code runs inside page.evaluate().
      'tests/**/*.cjs',
      'tests/browser-check.mjs',
      'desktop/game/**',
      'release/**',
      'www/**',
      'android/**',
      'screenshots/**',
      'mobile-expo/**',
    ],
  },
  {
    files: ['desktop/**/*.cjs'],
    languageOptions: { ecmaVersion: 2023, sourceType: 'commonjs', globals: { ...globals.node } },
  },
  js.configs.recommended,
  {
    files: ['js/**/*.js'],
    languageOptions: { ecmaVersion: 2023, sourceType: 'module', globals: { ...globals.browser } },
  },
  {
    files: ['sw.js'],
    languageOptions: { ecmaVersion: 2023, sourceType: 'script', globals: { ...globals.serviceworker } },
  },
  {
    files: ['tests/**/*.mjs', 'tools/**/*.mjs', 'steam/**/*.mjs', '*.js'],
    languageOptions: { ecmaVersion: 2023, sourceType: 'module', globals: { ...globals.node } },
  },
  {
    files: ['server/**'],
    languageOptions: { ecmaVersion: 2023, sourceType: 'module', globals: { ...globals.node, WebSocketPair: 'readonly' } },
  },
  {
    rules: {
      'no-unused-vars': ['warn', { args: 'none', caughtErrors: 'none' }],
      'no-empty': ['error', { allowEmptyCatch: true }],
    },
  },
  {
    files: ['tests/**'],
    rules: { 'no-regex-spaces': 'off' },
  },
];
