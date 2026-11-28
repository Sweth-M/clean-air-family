/**
 * Lint rules, with no plugins or presets so nothing needs installing: `npm run lint` fetches a
 * pinned ESLint on demand. The rules cover the mistakes that matter most (undefined names,
 * unused code, shadowed variables, loose equality, unreachable code).
 */
const common = ['AbortController', 'URL', 'URLSearchParams', 'TextEncoder', 'TextDecoder', 'console', 'fetch', 'setTimeout', 'clearTimeout', 'structuredClone'];
const browser = [...common, 'document', 'window', 'FormData', 'Option', 'HTMLElement', 'HTMLFormElement', 'FormDataEntryValue'];
const node = [...common, 'process', 'Buffer'];
const asGlobals = (names) => Object.fromEntries(names.map((n) => [n, 'readonly']));

const rules = {
  'no-undef': 'error',
  'no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
  'no-shadow': 'error',
  'no-redeclare': 'error',
  'no-dupe-keys': 'error',
  'no-dupe-else-if': 'error',
  'no-unreachable': 'error',
  'no-fallthrough': 'error',
  'no-empty': ['error', { allowEmptyCatch: false }],
  'no-self-assign': 'error',
  'no-constant-condition': 'error',
  'no-var': 'error',
  'prefer-const': 'error',
  eqeqeq: 'error',
};

export default [
  { ignores: ['node_modules/**', 'docs/**'] },
  { files: ['js/**/*.js'], languageOptions: { ecmaVersion: 2023, sourceType: 'module', globals: asGlobals(browser) }, rules },
  {
    files: ['server.js', 'server/**/*.js', 'scripts/**/*.js', 'tests/**/*.js', 'eslint.config.js'],
    languageOptions: { ecmaVersion: 2023, sourceType: 'module', globals: asGlobals(node) },
    rules,
  },
];
