# Linting and formatting

`npm run lint` checks the whole repository with ESLint; `npm run format:check` checks it with Prettier.
`npm run lint` runs in the "Lint and format" workflow on every pull request into `main` and every push to
`main`; `npm run format:check` joins it with the formatting pass, because a check on a tree that has not been
formatted yet would be red from its first run.

| Command | What it does |
|---|---|
| `npm run lint` | ESLint over every `.ts`, `.tsx`, `.js`, `.mjs` and `.cjs` file. |
| `npm run lint:fix` | The same, fixing what can be fixed without a judgement call. |
| `npm run lint:prune` | Rewrites `eslint-suppressions.json` after a fix. Run it when you have paid down violations. |
| `npm run format` | Prettier over the same files: the one command that reformats the tree. |
| `npm run format:check` | The same, without writing: what CI runs. |

## Before you push: format what you touched

A push that fails `format:check` costs a whole CI round for whitespace, and the fix is one command over the
files you changed, not the whole tree:

```bash
npx prettier --write <the files you edited>
```

`npx` reads the version pinned in `package.json`, so it is the same Prettier CI runs. `npm run format` still
does the whole tree, which is what to use when the tree itself is the thing being tidied.

## What is checked, and what is not

- **ESLint** runs `@eslint/js` recommended on plain JavaScript and `typescript-eslint` recommended on
  TypeScript. That set needs no type information, so it is fast and it cannot be wrong about a type it has not
  built. The type-aware rules (`no-unsafe-*`, `no-floating-promises` and the rest) are a separate decision
  with their own cost; they are not on today.
- **React hooks rules** apply to every `.ts`/`.tsx` file, so the Next.js app and the Expo app get the same
  treatment. A conditional hook is an error. A missing effect dependency is a warning: the fix changes
  behaviour, and a lint pass must not decide that on its own.
- **Prettier** formats TypeScript and JavaScript only. Documentation, CSS (including the design tokens), JSON
  and YAML keep their hand-written layout, so a format run never rewrites a doc or a token file.
- **Not covered:** Prisma's generated client (`apps/api/src/generated`) and the Maplibre worker built into
  `apps/web/public` are generated, and `.claude/skills` is vendored documentation.

## The baseline: why the tree is green on the day the linter arrives

The repository already had 118 violations across 73 files when ESLint was added: 88 unused variables and
imports, 25 `any`s, two useless assignments, two empty blocks, one useless escape. They are recorded in
`eslint-suppressions.json`, keyed by file and rule, not switched off in the config.

The effect: **new code is held to the rules**, and the old violations are a debt with a visible size. Nothing
in the config was silenced to reach green. When you fix one of them, run `npm run lint:prune` to drop it from
the baseline; the file is meant to shrink, never grow.

To see what is suppressed in one file, delete its entry and run `npm run lint`.

## Settings that are deliberate

- `printWidth: 140`. The code was written with long lines (import lists, ternaries); 140 reformats the tree
  with the smallest honest diff. It is one setting in `.prettierrc.json`, not a rule spread through the code.
- `@typescript-eslint/no-unused-vars` ignores names starting with `_`: that is how this codebase marks a
  parameter or variable it has to accept but does not use.
- `quality/e2e/load/*.js` are k6 scripts, so `__ENV`, `__VU` and `__ITER` are declared as globals rather than
  reported as undefined.
- `apps/mobile/metro.config.js` is CommonJS because Metro requires it, so `require()` is allowed there and
  nowhere else.

## If a rule disagrees with the code

Decide which one is wrong:

- **The rule is wrong for this repository** (a framework contract, a global the tool injects): add a narrow,
  commented exception in `eslint.config.mjs` for those files only.
- **The code is wrong**: fix it in a normal change with its own review, not inside a formatting pull request.
  A formatting change must never alter behaviour.
