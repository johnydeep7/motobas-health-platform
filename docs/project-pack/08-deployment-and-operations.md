# Deployment and operations

## How a change reaches production

```
branch ──▶ pull request ──▶ CI (sonar.yml + api-contract + CodeQL + Lighthouse + ZAP)
                                    │  all required checks
                                    ▼
                              merge to main
                                    ▼
                  Render auto-deploy of motobas-web (free plan, Frankfurt)
                    build:  npm ci --include=dev && npm run db:generate
                            && npm run build:api
                            && API_INTERNAL_URL=http://127.0.0.1:4000 npm run build:web
                    start:  node scripts/migrate-deploy.mjs && sh scripts/start-merged.sh
                                    ▼
                    health check /healthz turns 200  ──▶  instance joins the rotation
```

- `render.yaml` is the deployment; there is no other pipeline. The site and the API are built in one pass and
  run in one container (see `02-repository-and-stack.md`).
- **The migration runs in the start command, before either server accepts traffic.** Render's pre-deploy command
  is a paid feature, so on the free plan the only way to keep code and schema together is the start command.
  `scripts/migrate-deploy.mjs` exists because the connection string can arrive with paste artefacts (a leading
  newline or surrounding quotes) that `pg` tolerates and Prisma rejects with a message that names neither.
- **A failing migration aborts the deploy.** The new instance exits non-zero, Render keeps the previous instance
  serving, and the site stays up on the old build. This is the rule the owner set: do not retry the migration
  against production, do not hand-fix rows, roll the deploy back and say so.
- `/healthz` is answered by the site, which only answers 200 when the API behind it can reach the database, so
  the instance joins the rotation when both halves are up rather than when the API alone is.
- **Rollback** is Render's "roll back to this deploy" on the service, which returns to a previous image without a
  new build. Every migration so far is additive (new tables, new nullable columns, new indexes), so the previous
  build runs against the newer schema. A change that is not additive needs its own plan before it is deployed,
  because a rollback then needs a reverse migration.
- **Release identity.** `GET /api/v1/health` returns `release`, which is the commit actually serving (for
  example `motobas-api@0ade383`). That is how a deploy is proven, not assumed.

## Health and monitoring

| What | Where | What it proves |
|---|---|---|
| `GET /healthz` | the site | The site answers and the API behind it can reach the database. This is the Render health check and the uptime monitor's target. |
| `GET /api/v1/health` | the API | `SELECT 1` against the database, plus the release commit. 503 when the database is unreachable. |
| `GET /platform-admin/system/memory` | admin only | Process memory, for the 512 MB container. |
| UptimeRobot | free plan, every 5 minutes | Alerts by email on a non-200. The check itself also wakes a sleeping instance. |
| Sentry | both apps, off without a DSN | Errors, tagged with the release. |
| `.github/workflows/security-watch.yml` | scheduled | Reads `security_events` and fails the run when a spike crosses its threshold; a failed scheduled run emails the person who last touched the workflow. |
| Admin «الأتمتة» tab | `GET /platform-admin/automation/status` | Delivery channels, the notification queue, reminders due, the last run of each job. |
| Umami | hosted, cookieless | Visitor counts on public pages, no patient data. |

## Backups

- `.github/workflows/backup-db.yml` runs three times a day at 02:17, 09:17 and 16:17 UTC. GitHub's scheduler is
  best effort, so three slots give the day three chances; a run exits immediately when a backup for the current
  UTC day already exists. `workflow_dispatch` takes one on demand.
- Each run dumps the production database with `pg_dump --no-owner --no-privileges`, records `table|rows` for
  every table in `counts.tsv`, packs both, encrypts with GPG (AES-256, SHA-512 key derivation), decrypts once to
  prove the file opens, deletes the plaintext, and pushes the encrypted file to the **private** repository
  `johnydeep7/motobas-db-backups` with a write deploy key. The last 30 days are kept.
- This repository is public, so a dump may never be stored here: not as an artifact, not in a release, not in a
  commit, not in a log. The workflow fails if anyone adds an artifact upload to it.
- The passphrase lives in the owner's vault (`motobas-backup-passphrase`) and in the `BACKUP_GPG_PASSPHRASE`
  secret. To restore by hand: decrypt, untar, `psql` the dump into a fresh database, compare row counts with
  `counts.tsv`. `docs/BACKUPS.md` has the exact commands.
- `.github/workflows/restore-verify.yml` proves a backup is restorable end to end: newest encrypted backup,
  decrypted, loaded into a throw-away PostgreSQL 18 container, every table's row count compared with
  `counts.tsv`. It is **manual only** (`workflow_dispatch`, no schedule). GitHub shows 3 runs: two failures on
  2026-12-11 at 20:21 and 20:22 UTC and a success at 20:24 UTC. So a restore has been proven once, by hand, on
  2026-12-11. Nothing proves that the backups taken since then restore, because the check is not scheduled. Run
  it monthly and after any schema change; it is the cheapest thing on this list to keep true.

## Keeping the free instance awake

Render's free plan gives the workspace 750 instance hours a month and suspends a service when they run out. One
awake service costs one hour per awake hour, so a merged service doubles the usable window compared with two.

`.github/workflows/warm-window.yml` is the mechanism: four times an hour it asks the Cairo clock what the state
should be, pauses or resumes the UptimeRobot monitors through their API so the monitors stop waking the service
outside the window, and switches on the minute at a boundary. **It is currently disabled**: GitHub reports the
workflow state as `disabled_manually` (checked 2026-12-13). With it off, nothing widens the awake window and the
service sleeps whenever nobody visits. Re-enabling it is the owner's decision, and it costs instance hours.

## Background runners

All of them live inside the API process, so they only run while the instance is awake. They are built to catch
up rather than to lose work.

| What | Cadence | Where | Notes |
|---|---|---|---|
| Booking expiry | every 5 minutes | `BookingExpiryJob` | Expires stale pending requests, cancels unpaid online bookings. `DISABLE_BOOKING_EXPIRY_JOB` turns it off. |
| Notification queue | every 30 seconds | `OutboxDispatcher` | Sends what the booking wrote into `notification_outbox`, with retries and backoff. `DISABLE_OUTBOX_DISPATCHER` turns it off. |
| Appointment reminder | 24 h before the visit | `OutboxDispatcher.enqueueReminders` | A booking made less than `REMINDER_MIN_AGE_HOURS` (default 3) ago is skipped. `REMINDER_HOURS` changes the window. |
| Patient browser reminder | its own interval | `apps/api/src/patient-push` | Web Push, an evening before and an hour before. `DISABLE_PATIENT_REMINDERS` turns it off. |
| New-booking push to staff | on booking | `OutboxDispatcher.pushToStaff` | Expo Push, free, reaches staff phones signed in to the app. |
| Daily digest | 10-minute cadence, first tick about 20 s after boot | `AutomationJobs` | Saves the day that ended. Idempotent per day, so a sleeping server catches up. `DISABLE_AUTOMATION_JOBS` turns it off. |
| Nightly backup | 02:17, 09:17, 16:17 UTC | `backup-db.yml` | On GitHub's runners, so it does not depend on the service being awake. |

Queue health is visible in the admin panel, and a row in `notification_outbox` with `last_error` set is a message
that has not been delivered. A failed message is retried with backoff up to 6 attempts.

## Things that have gone wrong before, and what was changed

- **A deploy shipped code without its migration (0.43.1).** That is why the migration is in the start command
  now.
- **A backup workflow wrote dumps into public artifacts** while the repository was public. It was disabled, the
  backups moved to the private encrypted repository, and the incident is written up in
  `docs/INCIDENT-2026-12-10-REPOSITORY-VISIBILITY.md`.
- **The API had no SIGTERM handler**, so a deploy could cut a request. It has one now.
- **The two-service layout cost two instance hours per awake hour**, which is why the services were merged.
  `docs/SINGLE-SERVICE.md` holds the measurements and the plan; `docs/DEPLOYMENT.md` describes the older
  two-service layout and is history.

## CI, and the one check that is red on main

On the last three commits of `main` (2026-12-13), the check runs were: the four integration shards, the Bruno
contract run, Lighthouse, the SonarQube Cloud scan job and CodeQL all green, and **`SonarCloud Code Analysis`
red** with "Security Rating on New Code (required ≥ A)". That check is the SonarCloud GitHub App's quality gate,
not the scan job, and it was already red on the docs-only commit before it, so it is a standing condition of
`main`, not a result of any single change. Do not report CI as fully green while it is red; say which check is
red and why.

The app UI flows (`app-e2e`, `web-flows`, the device matrix) run on emulators and are the flakiest part of CI;
on `ee75963` the app flow and the Arabic web flows both failed while everything else passed. Treat a red UI flow
as something to look at, not as proof that the code is broken, and do not merge on the assumption that it will
pass next time.
