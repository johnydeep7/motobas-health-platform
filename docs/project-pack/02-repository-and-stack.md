# Repository layout, stack, and how the pieces run

## The tree, one line per directory

```
motobas-health-platform/
├── apps/
│   ├── api/                     NestJS API, base path /api/v1. All business rules live here.
│   ├── web/                     Next.js site: landing, directory, place pages, booking, staff, admin.
│   └── mobile/                  Expo (React Native) app for patients and clinic staff. Outside the npm workspaces.
├── packages/
│   └── contracts/               TypeScript types and Arabic label helpers shared by the API and the web app.
├── prisma/
│   ├── schema.prisma            The data model, 57 models.
│   └── migrations/              37 SQL migrations, append-only, applied in order by the deploy.
├── api/                         OpenAPI documents: openapi-v1.yaml, platform-admin-openapi-v1.yaml, scheduling-openapi-v1.yaml.
├── architecture/                The design documents. architecture/data-model-v1.md is the authoritative table list.
├── docs/                        Engineering and operations documents, this pack among them, and docs/releases/.
├── product/                     Product requirements (PRD-v1.md).
├── planning/                    Backlog and open decisions, with an archive/ of superseded versions.
├── ux/                          UX and UI specification (UX-UI-Spec-v1.md).
├── prototype/                   A static HTML prototype of the early design. Not built, not deployed.
├── quality/                     The API contract collection (Bruno, quality/api-contract/) and the test matrices.
├── ops/                         Operational notes that do not belong to a single app.
├── infra/                       docker-compose for local PostgreSQL and Redis. Not used in production.
├── scripts/                     Build and start helpers: migrate-deploy.mjs, start-merged.sh, wait-for-url.mjs,
│                                test-db.sh, assert-test-db.mjs, create-platform-admin.mjs, import-directory.mjs.
├── .github/workflows/           13 workflows: CI, contract, Lighthouse, ZAP, backups, restore check, security watch,
│                                app and web UI flows, load runs, and the warm window (currently disabled).
├── .claude/skills/              Vendored Expo agent skills, documentation only, imported by nothing.
├── render.yaml                  The deployment for the merged service. Read it as the production configuration.
└── package.json                 npm workspaces: apps/api, apps/web, packages/*. Version 0.54.0.
```

`apps/mobile` is deliberately **not** an npm workspace and has its own lockfile, because Expo's dependency
resolution conflicts with the server workspaces. That is also why a few helpers exist twice, once in
`packages/contracts` for the web app and once in `apps/mobile/src` (`labels.ts`, `cairo.ts`, `facility.ts`,
`specialty.ts`). When you change one of those rules, change both copies.

## Which way dependencies run

```
packages/contracts  ──▶  apps/api      (types only, compiled before the API builds)
packages/contracts  ──▶  apps/web      (types and Arabic labels)
apps/web            ──HTTP──▶  apps/api    (browser and server-side rendering)
apps/mobile         ──HTTP──▶  apps/api    (its own copy of the shared helpers)
apps/api            ──▶  PostgreSQL (Prisma)
```

`packages/contracts` depends on nothing. `apps/api` and `apps/web` must not import from each other: the only
coupling is HTTP through `/api/v1`. The API never renders HTML, except one mock payment page used only outside
production.

## The stack

| Layer | What it is | Where |
|---|---|---|
| Web | Next.js 16 App Router, React 19, server-rendered public pages, client components for the interactive screens | `apps/web` |
| API | NestJS 11 on Express, TypeScript, one module per area, guards for auth | `apps/api` |
| Data | PostgreSQL 18 on Neon, Prisma 7 with the `pg` driver adapter | `prisma/` |
| Mobile | Expo SDK 58, React Native 0.88, no router library (tabs in `App.tsx`) | `apps/mobile` |
| Shared types | TypeScript package, built to `dist` before the API and web builds | `packages/contracts` |
| Error tracking | Sentry, free Developer plan, both apps, off when no DSN is set | `apps/*/src/common/sentry.ts`, `apps/web/instrumentation.ts` |
| Push | Expo Push for staff devices, Web Push (VAPID) for patient reminders | `apps/api/src/messaging`, `apps/api/src/patient-push` |

Exact versions are in `03-toolchain.md`.

## How it runs in production

There is **one** Render web service, `motobas-web`, on the free plan in Frankfurt. It serves the site and the
API from the same container:

```
                 Render free instance (512 MB, sleeps after 15 min idle)
  browser ──▶  :$PORT   next start        the site, the only public port
                            │  /api/v1/* rewrite, and server-side fetches via API_INTERNAL_URL
                            ▼
                        :4000    NestJS API, bound to 127.0.0.1 only
                            ▼
                     Neon PostgreSQL (external, free plan)
```

- `scripts/start-merged.sh` starts the API first, waits for `/api/v1/health`, then starts Next on the public
  port. The order is deliberate: measured on this code the API peaks near 310 MB while booting and settles
  near 225 MB, the site is 135 to 160 MB, and the container has 512 MB.
- `render.yaml` is the deployment. The start command is `node scripts/migrate-deploy.mjs && sh scripts/start-merged.sh`,
  so the migration runs before either server accepts traffic.
- The health check path is `/healthz`, which is answered by the site and only returns 200 when the API behind
  it can reach the database. A dead API therefore fails the health check and Render restarts the instance.
- The browser sees one origin, so the session cookie stays first-party and the site can sign the visitor's
  address for the API (see `07-auth-and-roles.md`).
- The old two-service layout is gone: `motobas-api.onrender.com` is suspended (checked 2026-12-13, it answers
  `503 Service Suspended`), and `render.yaml` keeps it only as the place the remaining secret values are read
  from during a Blueprint sync. `docs/DEPLOYMENT.md` and `docs/SINGLE-SERVICE.md` still describe the two-service
  world and the plan that preceded the cutover; they are history, not current state.

## What sleeps, and what does not

- **The service sleeps.** Render's free plan stops an idle instance after 15 minutes, and the next visitor pays
  a cold start of roughly a minute. The workspace gets 750 instance hours a month; one awake service costs one
  hour per awake hour, two services cost two.
- **The warm window is off.** `.github/workflows/warm-window.yml` exists and would keep the site awake on a
  Cairo-time schedule through the UptimeRobot API, but GitHub shows the workflow as `disabled_manually`
  (checked 2026-12-13). Nothing widens the awake window today, so the service sleeps whenever nobody visits.
- **GitHub Actions do not depend on the service being awake** for the parts that touch only the repository:
  the test suite runs against a throwaway PostgreSQL in the runner.
- **The background runners live inside the API**, so they only run while the instance is awake. They are
  written to catch up rather than to lose work: the digest is idempotent per day and reminders are computed
  from the bookings, not from a queue that must tick on time. See `08-deployment-and-operations.md`.
- **Neon** suspends its compute when idle and resumes on connection; the free plan gives 100 compute hours a
  month, which is the limit to watch during load testing.

## Local development

```bash
cp .env.example .env
cp apps/web/.env.example apps/web/.env.local
docker compose -f infra/docker-compose.yml up -d      # local PostgreSQL and Redis
npm install
npm run db:validate && npm run db:generate
npm run db:deploy                                     # apply the migrations
npm run dev:api                                       # API on :4000
npm run dev:web                                       # site on :3000
```

The first platform administrator is created once with `npm run admin:create`, which reads
`PLATFORM_ADMIN_EMAIL`, `PLATFORM_ADMIN_PASSWORD` and `PLATFORM_ADMIN_NAME` from the environment.

Tests use their own database, never the development or production one: `npm run test:db:up` starts a throwaway
PostgreSQL through `embedded-postgres`, and `scripts/assert-test-db.mjs` refuses to run the suite against
anything that looks live. Details in `10-conventions.md`.
