# Conventions a change must follow

These are the rules the repository actually enforces, in code, tests or CI. Where a rule is a judgement rather
than a check, it is marked.

## Testing

The suites are named by convention, and a file that does not follow it runs nowhere:

- **API unit tests:** `apps/api/test/*.unit.test.mjs`, run by `npm run test:unit` with `node --test`. 18 files.
- **API integration tests:** `apps/api/test/*.integration.test.mjs`, run by `npm run test:integration` over HTTP
  against a real database, one file at a time. 43 files.
- **Web tests:** `apps/web/test/**/*.test.*` with Vitest and jsdom. 62 files, in `unit/`, `components/` and
  `routes/`. `npm test --workspace @motobas/web`.
- **Mobile:** typecheck only. `npm run typecheck --prefix apps/mobile`.

The API suite never touches the live database. `npm run test:db:up` starts a throwaway PostgreSQL through
`embedded-postgres`, and `scripts/assert-test-db.mjs` refuses to run if the connection string looks like
production. Coverage goes to `coverage/lcov.info` with `c8` for the API and `@vitest/coverage-v8` for the web app,
and SonarQube reads both.

Beyond the unit suites:

| Check | Where | What it proves |
|---|---|---|
| Bruno API contract | `quality/api-contract/motobas/*.bru`, `.github/workflows/api-contract.yml` | Every request in the collection, against a throwaway API with fixtures. |
| Lighthouse CI | `.github/workflows/lighthouse.yml` | Performance, accessibility, best practices and SEO on the built site. |
| OWASP ZAP baseline | `.github/workflows/zap-baseline.yml` | Passive scan of the deployed site. |
| CodeQL | GitHub default setup | Security analysis of the JavaScript and TypeScript. |
| Maestro flows | `.github/workflows/app-e2e.yml`, `bell-e2e.yml`, `web-flows.yml`, `app-device-matrix.yml` | Real UI flows on emulators, including 21 device profiles. These are the flakiest checks; a red one is a signal to look, not proof of a broken change. |
| Load | `.github/workflows/load-smoke.yml`, `load-fanout.yml` | k6 smoke on a throwaway API, and the multi-runner capacity run. Never run against production without being asked. |

Before pushing, the cheap checks that catch most breakage are `npm run typecheck`, `npm run test:unit`,
`npm run test:coverage --workspace @motobas/web`, and `npm run typecheck --prefix apps/mobile`.

## Arabic copy

- **Arabic is the product language.** Every user-facing string in the API, the site and the app is Arabic.
  Engineering documents are English. A new English string on a screen is a defect.
- **Errors speak to the person.** An API refusal carries an Arabic `messageAr` beside the English `message`, and
  the clients show the Arabic one. A rate-limit refusal says how long to wait, in Arabic.
- **Digits and phones.** Input is normalised (`normalizeDigits`, `normalizePhone`) so Arabic-Indic digits and
  spacing do not change what is stored. Prices and times are formatted for `ar-EG` in Cairo time.
- **Search folds spelling.** `foldArabic` drops hamza forms, ta marbuta, ya/alef maqsura, diacritics and tatweel
  so «اسنان» finds «أسنان». It exists twice: `packages/contracts/src/arabic.ts` for the web app, and
  `apps/api/src/common/arabic.ts` for the API, which cannot import the contracts package without changing the
  build layout. The two must agree, because the server decides what a search matches and the client only hints
  at it: change one, change the other.
- **Brand.** The product name is «ميعاد» and the tagline lives in `apps/mobile/src/brand.ts` and the web
  wordmark. Do not introduce a second name.

## A paid position is labelled, and a figure is measured

- **A paid position is labelled «إعلان» or «مميز».** The featured placement is behind the `FEATURED_PLACEMENT`
  switch, and while it is on, a featured place carries the label. The home page's own footer line says it in the
  owner's words: paid positions are labelled, and ranking after them depends on how complete the data is and on
  booking activity, not on payment. That sentence is `homepage_settings.ranking_note_ar` and it is editable by
  the owner, not by a developer.
- **No figure is fabricated.** Every number on the home page is counted at load from the directory and the
  bookings. A monthly booking figure appears only when the owner has switched it on (`showBookings` in the stats
  section of «الرئيسية», off by default) and only above the minimum he sets (`minBookings`, 5); it is never shown as
  a zero. It starts off because the count includes the platform's own test bookings, so the owner turns it on from
  the panel when the bookings behind it are real, without a deploy. The trust line under the numbers says where they
  come from.
- **A price is a promise.** An offer shows a price line only when both prices exist; with one missing the card
  renders without the line rather than with a placeholder. Do not seed prices with invented numbers. This was an
  explicit condition from the owner when the home page was approved, and it is a rendering rule with a test.

## Migrations and data

- **Migrations are append-only.** Never edit an applied migration. Add a new one.
- **Prefer additive changes:** new tables, new nullable columns, new indexes. Every existing row must stay valid
  without a backfill, so a rollback to the previous build still works.
- **Defaults must be the current behaviour.** A new settings column reads as the value in code when it is null,
  and a missing settings row must render the page, not error. There is a test that deletes the settings row and
  asserts the page still comes back.
- **If a migration fails on deploy, do not retry it against production and do not hand-fix rows.** Roll the
  deploy back and say so.
- **No real patient data** in a fixture, a screenshot, a log line, a test, or a support message. Test data is
  purged after use.

## Secrets and the free tier

- **No secrets in the repository.** No tokens, database URLs, passwords or patient data in code, docs, commit
  messages or test fixtures. Values live in Render, the vault and GitHub Actions secrets. `09-configuration.md`
  lists names only.
- **Free tier only, unless the owner approves a cost first.** Render, Neon, Expo and GitHub Actions free plans.
  Before adding a tool or a dependency, check it against the free limits, the database size and the instance
  hours. The owner watches these himself and will ask.
- **The live site is shared.** Do not run a migration, a data change or a load test against production without
  being asked to. The test database exists for this.

## One push that cannot be made with the automation token

The GitHub token the automation uses is a personal access token **without the `workflow` scope**. A push that
creates or edits anything under `.github/workflows/` is rejected:

```
! [remote rejected] (refusing to allow a Personal Access Token to create or update workflow
  `.github/workflows/<file>` without `workflow` scope)
```

This was verified on 2026-12-13. So a change to a workflow file needs either the owner to push it, or a token
with that scope, and the pull request cannot be completed by the automation alone. Plan a workflow change as a
handover, not as an ordinary pull request, and do not spend a turn retrying the push.

## How a change is proposed

- Work on a branch, open a pull request, do not push to `main`.
- Keep the change to what it says it does. A pull request that touches one file and explains why is easier to
  accept than one that also reformats three others.
- Match the surrounding style. There is no linter and no formatter in the repository; do not add one, and do not
  rewrite files you are not changing.
- Write the pull request body as the reasoning: what was wrong, what changed, what was checked, what was not.
  The release notes in `docs/releases/` follow the same habit: what was verified and what was not.
