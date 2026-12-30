# Deployment

Shipping needs a token that only the agent doing the work holds: see `docs/DEPLOY-ACCESS.md` for how to get one, how to
push with it, and what to do when it expires.

What runs in production, how a change reaches it, how to take it back, and the one dependency that can break the next
deploy if it is removed without care. This describes the service as it stands after the cutover on 13 December 2026.
`docs/SINGLE-SERVICE.md` has the reasoning and the measurements behind that change.

## What runs now

One Render web service, **`motobas-web`**, on the free plan in Frankfurt, deploying from `main`. It runs the site and
the API in one container:

```
:$PORT   next start   the site, and the only port Render exposes
:4000    the API       loopback only (API_HOST=127.0.0.1)
```

`scripts/start-merged.sh` starts the API, waits for `/api/v1/health`, then replaces itself with `next start` on
`$PORT`. The site reaches the API over loopback: through its `/api/v1` rewrite for browser traffic, and through
`API_INTERNAL_URL` for server-side rendering. One origin means the session cookie stays first-party, and the site's
middleware still signs the visitor's address with `INTERNAL_PROXY_SECRET` for the API to verify before it counts a rate
limit.

|              |                                                                                                                                |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------ |
| Service      | `motobas-web`, id `srv-dc68a915efls73ari1u0`, Free, Frankfurt                                                                  |
| URL          | https://motobas-web.onrender.com                                                                                               |
| Source       | `johnydeep7/motobas-health-platform`, branch `main`, auto-deploy on commit: **on**                                             |
| Build        | `npm ci --include=dev && npm run db:generate && npm run build:api && API_INTERNAL_URL=http://127.0.0.1:4000 npm run build:web` |
| Start        | `node scripts/migrate-deploy.mjs && sh scripts/start-merged.sh`                                                                |
| Health check | `/healthz`, answered by the site, and only when the API behind it reaches the database                                         |
| API health   | `/api/v1/health`, which also reports the release that is serving                                                               |

The `release` field is `<APP_VERSION or "motobas-api">@<first seven characters of the commit>`. The prefix still says
`motobas-api` because that is the fallback name in `apps/api/src/common/sentry.ts`; the commit after the `@` is the one
that matters. On 13 December 2026 the merged service answered `motobas-api@6a8f00e`, which is the merged service
running `6a8f00e`, not the old API. Browser error reports carry the other prefix, `motobas-web@<commit>`.

**The fix, and why it waits.** Set `APP_VERSION=motobas-web` in the Blueprint and the string reads
`motobas-web@<commit>`, which is what the site's own error reports already say. It is deliberately not done yet: a
Blueprint change costs two builds, the commit's deploy and the sync's redeploy, and the free plan's build allowance is
the binding constraint. Batch it into the first Blueprint change made after the allowance resets, rather than spending
a build pair on a label. Until then, read the commit after the `@` and ignore the prefix.

## The old API service, `motobas-api`

Suspended by the owner during the cutover and left in the workspace on purpose. It serves no traffic:
`https://motobas-api.onrender.com/api/v1/health` answers 503. Its auto-deploy is **off** and its last deploy is
`d8a7433`.

It is still load-bearing in two ways:

1. Nine of `motobas-web`'s runtime settings are resolved from it through `fromService` in `render.yaml`.
2. It is the rollback target.

Deleting it is not a tidy-up. It is the change that breaks the next deploy. The section "The nine settings that come
from the old API service" says what to do first.

## How a change reaches production

```
branch ──▶ pull request ──▶ CI (sonar.yml: four integration shards + web suite + scan;
                                     api-contract; CodeQL; Lighthouse; ZAP baseline; web journeys)
                                    │
                                    ▼
                              merge to main
                                    ▼
                  Render auto-deploy of motobas-web
                    build: npm ci --include=dev && npm run db:generate && npm run build:api
                           && API_INTERNAL_URL=http://127.0.0.1:4000 npm run build:web
                    start: node scripts/migrate-deploy.mjs && sh scripts/start-merged.sh
                                    ▼
                  /healthz answers 200  ──▶  the instance joins the rotation
```

A deploy that fails its build, its migration or its health check leaves the previous instance serving. Watch it happen
in Render → `motobas-web` → Deploys or Events; the deploy list shows the commit, the trigger (`Auto-Deploy` or
`Manual Deploy`) and the duration.

## Why the start command runs the migration

A deploy that adds a column would otherwise start against the old schema, which is how 0.43.1 reached production
without its migration. The migration runs before either server accepts traffic: if it fails, the deploy fails and the
previous instance keeps serving.

It goes through `scripts/migrate-deploy.mjs` rather than calling Prisma directly, because the connection string can
arrive from a dashboard paste with a leading newline or surrounding quotes: `pg` tolerates that and Prisma rejects it
with `P1013`. The script trims the value, refuses anything that is not a postgres URL, and switches to the direct
(non-pooler) host for the migration itself, because Prisma's advisory lock cannot be held on a pooled connection.

Render's pre-deploy command is a paid feature; on a free service the field makes the whole Blueprint sync fail, which
is why the migration lives in the start command instead.

## Secrets and settings

Nothing secret is in the repository. Three groups, and it matters which is which:

| Group                                       | Keys                                                                                                                                                                             | Where the value lives                |
| ------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------ |
| Fixed in the Blueprint                      | `NODE_ENV`, `TRUST_PROXY`, `DIRECTORY_SHOW_UNVERIFIED`, `OTP_REQUIRED`, `MESSAGING_PROVIDER`, `PUBLIC_DIRECTORY_ENABLED`, `DISABLE_AUTOMATION_JOBS`, `DISABLE_PATIENT_REMINDERS` | `render.yaml`, in the repository     |
| Set in the dashboard (`sync: false`)        | `NEXT_PUBLIC_SITE_URL`, `SENTRY_DSN`, `NEXT_PUBLIC_SENTRY_DSN`, `TURNSTILE_SECRET_KEY`, `NEXT_PUBLIC_TURNSTILE_SITE_KEY`                                                         | Render → `motobas-web` → Environment |
| Resolved from `motobas-api` (`fromService`) | the nine listed in the next section                                                                                                                                              | Render → `motobas-api` → Environment |

`API_INTERNAL_URL` is declared in `render.yaml` with the loopback address the site's rewrite and its server-side
rendering use, which is the same value the build command and `start-merged.sh` pass. `NEXT_PUBLIC_API_BASE_URL` was
set in the dashboard and is unused in the code (it appears only in `apps/web/.env.example`); it has been removed.

Two facts about Blueprint syncs that are easy to get wrong, both from Render's documentation:

- **A sync does not remove an environment variable the file does not declare.** It applies the keys the file defines,
  overwrites those, and leaves the rest alone, and on an existing service it ignores `sync: false` keys entirely. A
  variable added in the dashboard survives every sync, so removing one means deleting it in the dashboard by hand.
- **A sync does re-apply the other fields the file declares** (build command, start command, health check path, plan,
  region, name, runtime), and a field the file omits is reset rather than left alone. The one that matters here is
  `buildFilter`: it is not in `render.yaml`, and Render clears a service's build filters when the field is absent. The
  filters are empty today, so every push deploys and nothing changes. If filters are ever set in the dashboard, add
  `buildFilter` to `render.yaml` in the same change, or the next sync will quietly turn them off.

`OTP_SECRET` is generated by Render (`generateValue: true`) and today only signs phone-verification codes that are
switched off (`OTP_REQUIRED=false`, owner decision 2026-11-30, because production has `MESSAGING_PROVIDER=console` and
no real code channel exists yet). `SECURITY_EVENT_SALT` is not optional in production: without it the API falls back
to a constant salt and the hashed visitor addresses in `security_events` can be brute-forced over the IPv4 space.

## The nine settings that come from the old API service

`render.yaml` declares only `motobas-web`, and nine of its keys are `fromService` references to `motobas-api`:

| Key                      | What it is                                                                                                                                 |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `DATABASE_URL`           | The Neon PostgreSQL URL (pooled). The migration strips `-pooler` for its own connection.                                                   |
| `WEB_ORIGIN`             | The site's public origin. Drives the CSRF origin check, the absolute links the API builds, and the CORS allowlist for non-browser callers. |
| `OTP_SECRET`             | Signs phone-verification codes. Unused while `OTP_REQUIRED=false`, needed the moment it is turned back on.                                 |
| `INTERNAL_PROXY_SECRET`  | The site signs the visitor's address with it; the API verifies that signature before counting a rate limit.                                |
| `WEB_PUSH_PUBLIC_KEY`    | VAPID public key for the browser reminder button. Without it the site simply does not offer reminders.                                     |
| `WEB_PUSH_PRIVATE_KEY`   | The matching private key, which the API signs push messages with.                                                                          |
| `WEB_PUSH_SUBJECT`       | The VAPID contact (`mailto:` address) sent to the push service.                                                                            |
| `SECURITY_EVENT_SALT`    | Salt for the hashed addresses in `security_events`.                                                                                        |
| `STAFF_INITIAL_PASSWORD` | The initial password the admin panel gives a clinic or staff account it creates, when the admin does not type one.                         |

**Why they still resolve today.** A Blueprint `fromService` reference is read from the service in the same workspace,
and a suspended service still exists: its settings are still stored and still readable. So the values were resolved
when the merged service was created, and a deploy that does not need a Blueprint sync keeps using them. The site is
healthy on them right now.

**What breaks if `motobas-api` is deleted first.** The next Blueprint sync cannot resolve those nine keys. Assume the
worst rather than the best: the sync fails, no Blueprint-driven change to `motobas-web` can be applied until the
references are replaced, a deploy that needs that sync cannot start, and the rollback target is gone in the same
moment. Nothing recovers the values from the repository, because they were never in it. Deleting the service is the
one action in this document that can turn a working site into an outage with no undo.

**How to remove the dependency, in order.** The rule is that a value must exist somewhere before its reference is
removed. An environment group gives that for free, because the group holds the values independently of both services.

1. Pick a quiet moment. Nothing here needs downtime, but the site will restart when the change lands.
2. Render → Environment Groups → **New Environment Group**, name it `motobas-web-settings`. Add all nine keys with
   values copied from `motobas-api` → Environment (the eye icon shows a value, the copy button takes it). Copy them
   exactly; do not regenerate anything. A new `OTP_SECRET` invalidates outstanding codes, a new
   `INTERNAL_PROXY_SECRET` breaks in-flight requests, and a wrong `DATABASE_URL` takes the site down.
3. Link the group to `motobas-web` (Environment → Linked Environment Groups). The service now has the same values
   twice, which is harmless: an explicit variable wins over a group variable.
4. In one pull request, replace the nine `fromService` entries in `render.yaml` with a single
   `- fromGroup: motobas-web-settings`, and merge it. The sync that follows keeps the group and drops the references.
5. Verify on the merged service, in this order: `/healthz` answers 200; `/api/v1/health` answers `ok` with
   `database: reachable`; a public directory read returns places; a staff login works (that exercises
   `INTERNAL_PROXY_SECRET` and `WEB_ORIGIN`); the reminder button appears on a booking page (that exercises the VAPID
   keys); Render → `motobas-web` → Events shows the new instance healthy.
6. Only now may `motobas-api` be deleted. Before deleting, confirm nothing else references it: `grep -rn motobas-api`
   over the repository, and Render → the workspace's services list.

If step 4's sync fails, the service keeps its current configuration: remove the `fromGroup` line, sync again, and the
references come back. Nothing is lost as long as `motobas-api` still exists.

## Rolling back

Two different things, and they are not interchangeable:

**Roll back the service** (fastest, for a bad deploy). Render → `motobas-web` → Deploys → the deploy before the
problem → Rollback. Render redeploys that build. Rolling back past the cutover commit `ce2b3b96` restores the
two-service build, which is only correct together with a resumed `motobas-api`, so use the full path below when the
problem is the merged layout itself.

**Roll back to two services** (for a problem the merge introduced):

1. Stop the merged job runners first, so two processes never send at once: on `motobas-web`, set
   `DISABLE_AUTOMATION_JOBS=true` and `DISABLE_PATIENT_REMINDERS=true` and let the service restart.
2. Resume `motobas-api` (Render → the service → Resume service). It has neither flag set, so its runners start with it.
   Verify `https://motobas-api.onrender.com/api/v1/health` answers `ok` with the database reachable.
3. Roll `motobas-web` back to the deploy immediately before the cutover commit `ce2b3b96` ("Single Render service
   without the old API forwarder (#84)"). That build is the
   two-service site, whose `/api/v1` rewrite must point at the public API. Check it: open
   `https://motobas-web.onrender.com/api/v1/health`; if it answers 502 or 404, the build carries the loopback address.
   In that case set `API_INTERNAL_URL` on `motobas-web` to `https://motobas-api.onrender.com` and redeploy the same
   commit, because the rewrite target is baked in at build time (`apps/web/next.config.ts`).
4. Verify the site: home, `/directory`, an API directory read, a staff login, and a booking.
5. Restore the previous monitoring: the UptimeRobot monitor for `motobas-api.onrender.com` is paused today, so resume
   it, and keep the `motobas-web` monitor on `/healthz`.
6. A 1.0.8-or-later app build points at `motobas-web` and keeps working through the restored rewrite. A 1.0.6-or-earlier
   build points at `motobas-api` and works again only because that host is serving the API again.

If the intent is to stay on two services, revert the merge commit on `main` and let the Blueprint sync, rather than
treating a service rollback as a Blueprint rollback: `render.yaml` would otherwise describe the merged service while
the workspace runs two.

## First administrator

There is no signup for the platform owner. Create the first account once, from a Render shell on `motobas-web`
(Render → `motobas-web` → Shell):

```
PLATFORM_ADMIN_EMAIL=you@example.com PLATFORM_ADMIN_PASSWORD='a long passphrase' PLATFORM_ADMIN_NAME='Your name' \
  node scripts/create-platform-admin.mjs
```

Then sign in at `/admin`, verify organizations and doctors, and staff use `/staff` or the mobile app.

## The free plan: instance hours, the monitor, and the awake window

The workspace gets **750 free instance hours per calendar month**, and a running free web service spends one hour per
hour. A spun-down service spends none. If the allowance runs out, Render suspends every free web service in the
workspace until the first of the next month; the hours do not roll over.

The merge halved the burn: the same awake hour used to be billed twice, once for the site and once for the API. One
service awake around the clock costs about 744 hours in a 31-day month, which fits in 750 only on paper, because a
deploy, a restart or a month with more awake hours than expected eats the margin.

What keeps the service awake today is the uptime monitor, not a schedule:

- UptimeRobot monitor `motobas-web.onrender.com/` is **active**, checking every 5 minutes, which means the service
  never spins down.
- UptimeRobot monitor `motobas-api.onrender.com` is **paused** (it was paused when the API was suspended).
- The GitHub workflow `Warm window` (`.github/workflows/warm-window.yml`), which paused the monitors from 20:00 to
  09:00 Cairo to force the service to sleep overnight, is **disabled** (`disabled_manually`).

Where the month stands, on 13 December 2026: **378.28 of 750 hours used**, which leaves 371.72 hours for the 18 days
left in December. At 24 hours a day that period needs 432, so the allowance runs out around 29 December and the site
stays suspended until 1 January unless the awake hours come down. Check the figure at Render → Billing → Free Instance
Hours; it is workspace-wide.

The levers, in order of least harm:

1. Re-enable `Warm window`, or pause the `motobas-web` monitor by hand overnight, so the service sleeps outside the
   hours anyone uses it. That is what the workflow exists for; its two monitor IDs are in the file.
2. Accept the cold start and leave the monitor paused entirely, so the service only wakes when someone visits.
3. Upgrade the instance to a paid plan, which ends the hours question and the cold start together.

A cold start on the free plan is the API's boot plus the site's: the API alone measured 36.6 s on 13 December, so the
merged figure is about 40 s by arithmetic. The merged cold start has not been timed. The mobile client allows 95
seconds.

There is no Redis on the free plan. Rate limits are rows in the Postgres database
(`apps/api/src/common/rate-limit.ts`), which is also why the integration suite is order-sensitive about them.

### Build minutes, and what does not cost a build

Build pipeline minutes are a separate allowance from instance hours: **500 a month** on the free plan. Every deploy
builds the whole monorepo (npm ci for both workspaces, Prisma generate, the API build, the site build) and takes about
three minutes, so the allowance is worth roughly 160 deploys a month. It ran out once: 407 of 500 were spent by 13
December.

`render.yaml` therefore sets `buildFilter.ignoredPaths` so that a commit touching only documentation does not build:
`docs/`, `architecture/`, `planning/`, `product/`, `ux/`, `prototype/`, and top-level markdown. A commit that changes
anything else still builds.

A commit that changes `render.yaml` builds twice, once from the Blueprint sync and once from auto-deploy on commit.
That is deliberate: the alternative is turning one of them off, and either Blueprint auto-sync off (the configuration
drifts silently until someone syncs by hand) or auto-deploy off (ordinary commits stop deploying) is worse than the
duplicate on the two or three commits a month that touch the file.

To confirm the filter is in force: Render → `motobas-web` → Settings → Build Filters, where Ignored Paths should list
exactly those seven patterns. An empty list means `buildFilter` went missing from `render.yaml`, because a sync clears
a service's filters when the field is absent.

## Backups, logs, monitoring

- Database backups: `docs/BACKUPS.md`. They are encrypted, kept in private storage on Neon, and a restore is proven by
  `.github/workflows/restore-verify.yml`, which runs by hand only.
- Logs: Render → `motobas-web` → Logs. Application errors also land in the `security_events` and audit tables, and, if
  `SENTRY_DSN` is set, in Sentry tagged with the release.
- Uptime: poll `GET /healthz`; it answers only when the site and the API behind it can reach the database.
  `GET /api/v1/health` stays available for a probe that wants the API alone.
- The security watch (`.github/workflows/security-watch.yml`) runs hourly and reads `security_events` straight from the
  database, so it still works while the free service is asleep. A crossed threshold fails the run, and the failure is
  the notification.

## The scheduled jobs, and who owns them

The API process runs four loops. They belong to `motobas-web` now, because the old API is suspended and cannot run
anything:

| Job                       | Cadence                                  | Code                                                 | Off switch                   |
| ------------------------- | ---------------------------------------- | ---------------------------------------------------- | ---------------------------- |
| Outbox dispatcher         | 30 s                                     | `apps/api/src/messaging/outbox.dispatcher.ts`        | `DISABLE_OUTBOX_DISPATCHER`  |
| Booking expiry            | 5 min                                    | `apps/api/src/booking/booking-expiry.job.ts`         | `DISABLE_BOOKING_EXPIRY_JOB` |
| Daily digest              | 10 min, first pass about 20 s after boot | `apps/api/src/automation/automation.jobs.ts`         | `DISABLE_AUTOMATION_JOBS`    |
| Patient browser reminders | 10 min, first pass about 45 s after boot | `apps/api/src/patient-push/patient-reminder.jobs.ts` | `DISABLE_PATIENT_REMINDERS`  |

Both `DISABLE_AUTOMATION_JOBS` and `DISABLE_PATIENT_REMINDERS` are `"false"` in `render.yaml`, so the merged service
owns them. They were `"true"` during the overlap with the old API, and they were turned back on only after it was
suspended, because the reverse order leaves a window where both processes send. If you ever run two services again,
turn these on first. `docs/AUTOMATIONS.md` has the behaviour of each job.

A sleeping free service does not run them: the digest is idempotent per Cairo day and catches up on the next wake, and
a reminder whose appointment is less than 30 minutes away when the service wakes is skipped rather than sent late.

## Mobile app against production

Build with `EXPO_PUBLIC_API_BASE_URL=https://motobas-web.onrender.com/api/v1`. Both release profiles in
`apps/mobile/eas.json` already carry that value.

App builds 1.0.6 and earlier have `https://motobas-api.onrender.com/api/v1` compiled in. That host is suspended, so
those builds cannot load data, book or sign in. Build 1.0.8 (Android version code 10) is the first one pointed at the
merged host.

For push notifications, create an EAS project, put its id in `apps/mobile/app.json` under `expo.extra.eas.projectId`,
and set `PUSH_PROVIDER=expo`.

### Android signing

The Android app has one signing key, and Expo holds it. The EAS project keeps it as the default Android build
credential for `com.motobas.health`: a JKS keystore that Expo generated and never left their servers, so no keystore
file and no password sits in this repository, in `eas.json`, or in anyone's message. Both release profiles in
`apps/mobile/eas.json` build with it, `preview` (the profile every APK handed to a person is built with) and
`production`, because it is the project's only Android credential. `eas credentials --platform android` prints the
keystore and its fingerprints; `eas credentials:configure-build --platform android --profile preview` names the
configuration a build of that profile will use.

The certificate is the one 1.0.6 was signed with, which makes it the identity to check any APK against:

```
SHA-256  3D:17:8F:19:5E:87:9D:E6:3E:2A:8F:3F:CE:43:C7:9B:0F:5C:A8:62:52:0D:7A:EB:01:17:76:8F:79:E6:8B:CC
SHA-1    D0:65:4E:E3:D8:DB:A5:55:FC:D2:FA:7F:C9:0E:BE:63:45:5D:3F:63
```

Every future build must be signed with that key, and the way to guarantee it is to build on EAS with a profile from
`apps/mobile/eas.json` as it stands: `credentialsSource` stays unset, so EAS uses the credentials it holds. Uploading a
keystore of our own, or pointing a profile at `local` credentials, replaces the identity of the app and cannot be done
without deciding to break upgrades for everyone who has it installed.

A build signed with a different key cannot replace an installed copy: Android refuses the upgrade, and the phone's only
way forward is to uninstall the app first. That is why the APK `app-e2e` builds is never handed to anyone. It is a
release build signed with the Expo template's debug keystore, which starts `fac61745`, and it exists to feed an
emulator. An app signed with a public debug key must not reach a person at all: anyone can sign a build with that key
and pass it off as ours. Builds 1.0.8 and 1.0.9 were made that way, from CI rather than from EAS, and so was the first
1.0.10, which is what the download link served until 16 December 2026.

On that day the link was pointed at an EAS build instead: build `3272fa93`, version 1.0.10 and version code 12, signed
with the key above, carrying both ARM ABIs and the doctor's screen. It is the `app.apk` asset on the `apk-1.0.10`
release, so `releases/latest/download/app.apk`, which the site's footer and install prompt use, serves it.

Anyone holding 1.0.6 can install this build as an ordinary in-place upgrade: both use the same signing key, and this build's version code (12) is higher than 1.0.6's (8). Anyone holding a debug-signed build (1.0.8, 1.0.9, or the first 1.0.10 published before 16 December) must uninstall once before installing this build, because Android refuses an update signed with a different key. Uninstalling can discard local app data, so it is only needed for those debug-signed builds. From this build on, upgrades are ordinary installs. The app is not public yet, which makes this a one-time cost now rather than a problem to inherit at launch.

### The APK the UI tests install

`app-e2e` builds its own APK from the commit under test, because the flows target testIDs a shipped release predates.
Three things keep that APK honest, and all three exist because of 13 December 2026, when a stale APK pointed at the
suspended host and every run reported "the flows failed" for two days:

- **The build cache key includes the workflow file.** The address is set in `.github/workflows/app-e2e.yml`, so hashing
  only `apps/mobile/**` meant a change to the address did not invalidate the cached APK. It now hashes both.
- **The address is checked twice.** `apps/mobile/scripts/check-api-url.mjs` runs as a postinstall hook (so `npm ci` in
  the build enforces it), and it compares the address the build was given against the one `apps/mobile/eas.json`
  declares - two copies of one fact, and the build stops when they disagree. After the build, a step unzips
  `assets/index.android.bundle` out of the APK and fails if it does not carry the declared address.
- **The smoke flow says so in words.** `01-home` asserts the home screen is not showing «مقدرناش نحمّل النتائج.»,
  which is what the app displays when it cannot reach the API. That check works even on a cached APK.

`e2e-gate` turns a red suite into a blocked merge: it fails a pull request while the newest `app-e2e` run on main is
red, and it lets a pull request through when it touches `quality/e2e/**` or `.github/workflows/**`, because that is the
pull request that repairs the suite. The exception is deliberate and explained in the workflow itself.

## Messaging

`MESSAGING_PROVIDER=webhook` posts `{to,text,channel,kind}` to `MESSAGING_WEBHOOK_URL` with
`Authorization: Bearer MESSAGING_WEBHOOK_SECRET`. Write a small adapter that calls your WhatsApp Cloud API (a Meta
business account and approved templates are needed for OTP) or an Egyptian SMS gateway. No account is connected in
this project today, which is why phone verification is off. `docs/AUTOMATIONS.md` and `docs/TELEGRAM.md` cover the
rest.

## The public directory

`/directory` is off unless `PUBLIC_DIRECTORY_ENABLED=true`; the page, the nav link and the empty states follow that
value per request. Places gathered from public sources appear marked «لسه بيتأكد» unless `DIRECTORY_SHOW_UNVERIFIED=false`.
`NEXT_PUBLIC_SITE_URL` is a build-time value for the absolute URLs in `sitemap.xml`, so changing it means rebuilding
the service, not restarting it.

## History: the Docker deployment

`infra/archive/` holds an earlier deployment: two Dockerfiles, a compose file and a Caddy configuration for a VPS with
automatic TLS. It was never built or run, and nothing uses it. If an older copy of this document told you to run
`docker compose -f infra/docker-compose.prod.yml up`, that was never the deployment. See `infra/archive/README.md`.

`infra/docker-compose.yml` is a different thing and still current: the local PostgreSQL that `README.md` and
`docs/OPERATIONS.md` use for development and for the test suite.
