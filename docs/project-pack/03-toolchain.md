# Toolchain: every library and tool, and the commands for each app

Every version below is the one pinned in the repository on 2026-12-13, copied from the `package.json` files.
`^` and `~` are the ranges the repository declares; the lockfiles decide what is installed.

## Root workspace (`package.json`, version 0.57.0)

npm workspaces over `apps/api`, `apps/web` and `packages/*`. `apps/mobile` is deliberately outside them.

| Package | Version | Why it is here |
|---|---|---|
| `vitest` | `^5.1.2` | Test runner for the web app's unit and component tests. |
| `@vitest/coverage-v8` | `^5.1.2` | Coverage for those tests, written to `coverage/lcov.info` for SonarQube. |
| `c8` | `^12.0.0` | Coverage for the API's `node --test` integration suite, same LCOV output. |
| `embedded-postgres` | `19.0.0-beta.20` | A throwaway PostgreSQL that `scripts/test-db.sh` starts, so the API suite never needs a shared database. |

Node version: `>=22.12 <25` (declared in `engines`).

## API (`apps/api`, version 0.40.0)

| Package | Version | Why it is here |
|---|---|---|
| `@nestjs/common`, `@nestjs/core`, `@nestjs/platform-express` | `^11.0.11` | The HTTP framework: modules, controllers, guards, pipes, the validation pipeline. |
| `@prisma/client` | `^7.10.1` | Typed database client. |
| `@prisma/adapter-pg` | `7.10.1` | Prisma's driver adapter, so the client talks through `pg` and can use a plain connection string. |
| `prisma` (dev) | `^7.10.1` | Schema validation, client generation and `migrate deploy` on the deploy. |
| `pg` | `^8.16.0` | The PostgreSQL driver under the adapter. |
| `argon2` | `^0.45.2` | Password hashing for staff, owner and admin accounts. Never a plain or fast hash. |
| `class-validator`, `class-transformer` | `^0.15.1`, `^0.5.1` | Request body validation and typing; every DTO is a class with decorators. |
| `cookie-parser` | `^1.4.7` | Reads the session and CSRF cookies. |
| `dotenv` | `^16.4.7` | Loads `.env` in local development. |
| `ioredis` | `^6.1.1` | Optional shared rate-limit store. Not used in production, where the counters live in PostgreSQL. |
| `reflect-metadata` | `^0.2.2` | Required by Nest's dependency injection and decorators. |
| `rxjs` | `^7.8.2` | Required by Nest internals. |
| `web-push` | `^3.6.7` | Web Push (VAPID) for free patient reminders in the browser. |
| `@sentry/node` | `^11.27.0` | Error tracking, off unless `SENTRY_DSN` is set. |
| `@motobas/contracts` | `*` | The shared types package, built first. |
| `typescript` (dev) | `^5.8.2` | Compiler. |
| `@nestjs/cli`, `@nestjs/schematics` (dev) | `^11.0.5` | Build and code generation. |

## Web (`apps/web`, version 0.40.0)

| Package | Version | Why it is here |
|---|---|---|
| `next` | `^16.5.0` | App Router: server-rendered public pages for Google, client components for the interactive screens, and the `/api/v1` rewrite to the API. |
| `react`, `react-dom` | `^19.1.1` | UI runtime. |
| `qrcode` | `^1.5.4` | Draws the QR code the administrator scans to enrol an authenticator. |
| `@sentry/node`, `@sentry/browser` | `^11.27.0` | Server and browser error tracking, off without a DSN. |
| `vitest`, `jsdom`, `@testing-library/*` (dev) | `^5.1.2`, `^26.1.0`, `^10`/`^16`/`^6` | Component and route tests. |
| `typescript` (dev) | `^5.8.2` | Compiler. |

## Contracts (`packages/contracts`, version 0.3.1)

No runtime dependencies. It holds the request and response types shared with the web app, the Arabic label maps
and helpers, the speciality list, the Cairo date helpers and the Arabic folding function. `tsc` only.

## Mobile (`apps/mobile`, version 1.0.8, own lockfile)

| Package | Version | Why it is here |
|---|---|---|
| `expo` | `~58.1.1` | The app runtime and build system. |
| `react-native` | `0.88.1` | Native UI. |
| `react`, `react-dom`, `react-native-web` | `19.3.1`, `19.3.1`, `^0.21.4` | Same components on a device and in a browser. |
| `expo-constants` | `~58.0.16` | Reads the build's configuration, including the API address. |
| `expo-localization` | `~58.0.5` | Arabic locale and text direction. |
| `expo-notifications` | `~58.1.11` | Staff push notifications. |
| `expo-secure-store` | `~58.0.3` | Stores the staff session token on the device. |
| `expo-status-bar` | `~58.0.5` | Status bar styling. |
| `react-native-safe-area-context` | `~5.11.1` | Real system insets, so the header and tab bar are not under the notch or the Android buttons. |
| `@expo/metro-runtime` | `~58.0.18` | Metro runtime for the web target. |
| `typescript` (dev) | `~6.0.3` | Compiler. `npm run typecheck --prefix apps/mobile` is the only check the app has. |

## Tools outside the repository

| Tool | Version or plan | What it does here |
|---|---|---|
| Render | free plan, Frankfurt | Hosts the single merged service. Deploys from `main`. |
| Neon | free plan | PostgreSQL 18, project `motobas`, branch `production`. |
| Expo Application Services (EAS) | free plan, 15 Android builds a month | Builds the APK. Project `motobas-health`. |
| GitHub Actions | free while the repository is public | CI, contract, backups, UI flows, load runs. |
| SonarQube Cloud | free for public projects | Static analysis and the quality gate. The only static gate; there is no ESLint config in the repository. |
| Bruno | CLI via `usebruno/cli` in the workflow | Runs the `.bru` collection in `quality/api-contract/` against a throwaway API. |
| Lighthouse CI | via `treosh/lighthouse-ci-action` | Performance, accessibility, best practices and SEO on the built site. |
| OWASP ZAP | baseline scan | Passive security scan of the deployed site. |
| CodeQL | GitHub default setup | Security analysis of the JavaScript and TypeScript code. |
| Dependabot | GitHub | Dependency update pull requests. |
| Maestro, through `maestro-runner` | Apache-2.0, one Go binary from npm | Runs the app and web UI flows on emulators, including a 21-device matrix. |
| k6 | via `grafana/setup-k6-action` | Load smoke and the multi-runner capacity run. |
| Sentry | free Developer plan | Error reports, tagged with the release commit. |
| UptimeRobot | free plan | Pings the health endpoint every 5 minutes and alerts by email. |
| Umami | free hosted | Cookieless visitor counts on public pages. |
| Docker Compose | local only | PostgreSQL and Redis for development. Not used in production. |

## Commands

### Root

```bash
npm install                       # all workspaces
npm run build:contracts           # packages/contracts must build before the API or the web app
npm run typecheck                 # contracts, then the API, then the web app
npm run test:unit                 # API unit tests, node --test
npm run test:db:up                # start the throwaway test PostgreSQL
npm run test:integration          # API integration suite over HTTP
npm run test:integration:coverage # the same with c8 coverage to coverage/lcov.info
npm run test:db:down
npm run dev:api                   # API in watch mode, :4000
npm run dev:web                   # site in dev mode, :3000
npm run build:api                 # contracts, then nest build
npm run build:web                 # next build
npm run db:validate               # prisma validate
npm run db:generate               # prisma generate
npm run db:deploy                 # prisma migrate deploy
npm run admin:create              # create the first platform administrator, once
npm run directory:import          # import the directory seed, see docs/DIRECTORY-SEED.md
```

### Web

```bash
npm run dev --workspace @motobas/web
npm run build --workspace @motobas/web
npm run start --workspace @motobas/web
npm run typecheck --workspace @motobas/web
npm test --workspace @motobas/web              # vitest run
npm run test:coverage --workspace @motobas/web # with LCOV, paths rewritten for Sonar
```

### API

```bash
npm run start:dev --workspace @motobas/api
npm run build --workspace @motobas/api
npm run start --workspace @motobas/api
npm run typecheck --workspace @motobas/api
```

### Mobile

```bash
npm install --prefix apps/mobile
npm run typecheck --prefix apps/mobile
npm run start --prefix apps/mobile       # Expo dev server
eas build --platform android --profile preview   # APK, needs the Expo account
```

### Lint

There is no linter to run. The repository has no ESLint or Biome configuration and no `lint` script. The
checks that replace it are `npm run typecheck`, the test suites, and SonarQube Cloud, which runs on every push
and pull request through `.github/workflows/sonar.yml`. Do not add a formatter that rewrites files the project
does not already format; match the surrounding style instead.
