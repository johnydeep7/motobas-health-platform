# Working in this repository with an AI agent

Motobas (دليل مطوبس الطبي) is an Arabic-first health directory and clinic-booking platform for Mutubas,
Kafr El Sheikh. Read this before changing anything.

## Definition of done

The owner's rule for how a change on this project is finished. It applies to everyone who works here, human or agent,
and it is part of the work, not a report written afterwards.

- **Review the area, not the diff.** After any addition or change, read the whole area it touched and check that it
  still hangs together, not only the lines that moved.
- **Walk it as every kind of user.** Go through it as a patient, as clinic staff, as a facility owner and as the
  platform admin, and say what changed for each. "Nothing" is a valid answer, and worth saying.
- **Finish the settings.** Wherever the product exposes the thing you changed, complete it there too, and check the
  parts are wired to each other instead of assuming they are.
- **Say what it costs.** Hosting, instance hours, build minutes, quotas, any tool or service it touches, any new
  dependency or paid tier. If it costs nothing, say that plainly.
- **Close with your own view.** A ranked list of the improvements you would make next, including anything you think is
  better than what was asked for.
- **Say what is unproven.** What you could not verify, and what is left open, in the report itself rather than as a
  footnote.

## Admin control from the first day

The owner's rule, stated at 2:08 AM on 14 December: every new feature ships with full control in the admin panel on the
day it ships, and nobody touches code afterwards to change it. It sits beside the definition of done because it is part
of finishing the work, not a follow-up.

- **Add, edit, delete, reorder, switch on and off.** If the product shows it, the panel creates it, changes it, moves it,
  hides it and removes it. A list the owner cannot reorder is a list he will ask someone to reorder in code.
- **No second way in.** The panel is the way, not a debug screen beside a hard-coded default. A value only a deploy can
  change is not finished.
- **Anything with a schedule has a switch.** A start date, an end date and a pause, all editable after it goes live.
- **Paid or promoted stays labelled.** A placed block carries its «مميز» or «إعلان» mark, and the panel is where that
  label is turned on.
- **Same data on every surface.** The web home and the app read the same records, so a change in the panel reaches both
  without an app build.
- **Prove it as the admin.** Before calling the work done, create the thing from the panel, edit it, reorder it, hide it
  and delete it, and say in the report that you did.

## Layout

| Path | What it is |
|---|---|
| `apps/api` | NestJS + Prisma API. Base path `/api/v1`. Contract in `api/*.yaml`. |
| `apps/web` | Next.js site: landing, directory, booking, staff pages, admin panel. |
| `apps/mobile` | Expo (React Native) app for patients and clinic staff. **Outside** the npm workspaces, own lockfile. |
| `packages/contracts` | Types shared by the API and the web app. |
| `prisma/` | Schema and migrations. Migrations are append-only; never edit an applied one. |
| `docs/` | Engineering and operations docs. For the whole project in one place, start with `docs/PROJECT-PACK.md`; for the engineering habits, `ENGINEERING-PATTERNS.md` and `OPERATIONS.md`. |

## Expo and EAS work: read the skills first

`.claude/skills/` holds the official Expo agent skills, vendored from https://github.com/expo/skills
(see `.claude/skills/UPSTREAM.md` for the exact commit and how to update them).

- For any work on `apps/mobile`, an EAS build, an SDK upgrade or Expo Router navigation, open
  `.claude/skills/expo-overview/SKILL.md` first. It carries the routing rules and points at the specific
  skill for the task (`expo-upgrade`, `eas-workflows`, `eas-app-stores`, `expo-router`, and so on).
- Each skill is a folder with `SKILL.md` plus optional `references/`. Read the reference the task needs
  rather than the whole folder.
- Skills under `eas-*` describe paid Expo Application Services. Read the costs note at the top of the file
  and do not start a paid action without the owner's approval. The free plan is the default here.

These files are documentation. Nothing in `.claude/` is imported by the API, the web app or the mobile
bundle, so adding or updating a skill cannot change runtime behaviour.

## Rules that are not negotiable

- **Free tier only** unless the owner approves a cost in advance. The platform runs on Render, Neon and
  Expo free plans.
- **The live site is shared.** Do not run a migration, a data change or a load test against production
  without being asked to. Tests that need a database use `npm run test:db:up` (a throwaway local Postgres).
- **No secrets in the repo.** No tokens, database URLs, passwords or patient data in code, docs, commit
  messages or test fixtures. Real values live in the vault and in GitHub Actions secrets.
- **Patient data is sensitive.** Never put a real patient's name, phone or booking into a fixture, a
  screenshot, a log line or a support message.
- **Arabic is the product language.** User-facing text in the API messages, the web app and the app is
  Arabic. Engineering docs are English.

## Before you push

CI (`.github/workflows/sonar.yml`) runs on every push to `main` and every pull request:

```bash
npm ci --ignore-scripts
npm ci --prefix apps/mobile --ignore-scripts
npx prisma generate --schema prisma/schema.prisma
npx prisma migrate deploy --schema prisma/schema.prisma
npm run build:api
npm run test:integration:coverage      # API suite over HTTP, writes coverage/lcov.info
npm run test:coverage --workspace @motobas/web
```

Locally, the cheap checks that catch most breakage are `npm run typecheck`, `npm run test:unit`,
`npm run test:coverage --workspace @motobas/web`, and `npm run typecheck --prefix apps/mobile`.

`test:unit` and `test:integration` find their files by name: a unit test must end in `.unit.test.mjs`
and an integration test in `.integration.test.mjs`. A file named any other way runs in neither.

Work on a branch and open a pull request; do not push straight to `main`.

## Store submission

Before any Google Play or App Store upload, work through `docs/STORE-PRE-SUBMISSION-AR.md`. It says what
already passes, what would get the app rejected today, and the few things left to do.
