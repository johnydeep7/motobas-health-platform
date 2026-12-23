// Lint rules for the whole repository, in one flat config (ESLint 10). `npm run lint` runs it; the
// "Lint and format" workflow runs that on every pull request into main and every push to main.
//
// The shape, and why it is this shape:
//
// - `js.configs.recommended` covers the plain JavaScript: the k6 load scripts under quality/e2e/load, the
//   ops and build scripts under scripts/, and this file.
// - `typescript-eslint`'s recommended set covers every .ts and .tsx file. It is deliberately the set that
//   needs no type information: the type-aware rules want a program per project, and on this tree they mostly
//   report `any` flowing through framework boundaries. Turning them on is a separate decision with its own
//   cost, not something to fold into the day a linter arrives.
// - `eslint-config-prettier` comes last so that ESLint never argues with Prettier about the same line.
//   Formatting is Prettier's job (see .prettierrc.json); ESLint's job is mistakes.
//
// Nothing here is silenced to make the tree pass. The violations the code already had when the linter
// arrived are recorded in eslint-suppressions.json: new code is held to the rules, the old violations are
// paid down file by file, and `npm run lint:prune` rewrites the baseline after a fix. What is switched off
// below is switched off for a stated reason, not to get to green.
import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import prettier from 'eslint-config-prettier';

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/.next/**',
      '**/coverage/**',
      // Prisma's generated client: thousands of lines nobody here writes or edits.
      'apps/api/src/generated/**',
      // Built at build time by apps/web/scripts/copy-maplibre-worker.mjs.
      'apps/web/public/**',
      // Vendored Expo agent skills: documentation, not our code.
      '.claude/**',
    ],
  },

  js.configs.recommended,
  ...tseslint.configs.recommended,

  {
    languageOptions: {
      globals: { ...globals.node },
    },
  },

  {
    // The load scripts are k6 scripts, not Node: k6 injects these three names into every scenario.
    files: ['quality/e2e/load/**/*.js'],
    languageOptions: {
      globals: { __ENV: 'readonly', __VU: 'readonly', __ITER: 'readonly' },
    },
  },

  {
    files: ['**/*.{ts,tsx}'],
    rules: {
      // A leading underscore is this codebase's way of saying "unused on purpose" (an interface the
      // class has to satisfy, a positional argument kept for the caller). Anything else unused is a
      // mistake and stays an error.
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrors: 'none', ignoreRestSiblings: true },
      ],
    },
  },

  {
    // React hooks rules apply to every component in the repository: the Next.js app and the Expo app both
    // have them, and a hook called conditionally is a bug in either.
    files: ['**/*.{ts,tsx}'],
    plugins: { 'react-hooks': reactHooks },
    rules: {
      // A conditional hook is a real bug that no test in this repo would catch, so it is an error.
      'react-hooks/rules-of-hooks': 'error',
      // A missing dependency is a judgement about behaviour: the fix is to add or remove an effect run,
      // which is exactly what a lint pass must not do on its own. Reported as a warning so it is visible
      // without blocking a merge on a change nobody has thought about yet.
      'react-hooks/exhaustive-deps': 'warn',
    },
  },

  {
    // Metro reads its config as CommonJS, so require() is the only import Metro accepts here.
    files: ['apps/mobile/metro.config.js'],
    languageOptions: { sourceType: 'commonjs' },
    rules: { '@typescript-eslint/no-require-imports': 'off' },
  },

  prettier,
);
