# Operations

## First run
1. `docker compose -f infra/docker-compose.yml up -d`
2. copy `.env.example` to `.env`, set `OTP_SECRET`, choose `MESSAGING_PROVIDER`
3. `npm install && npm run db:generate && npm run db:deploy`
4. `npm run admin:create`, then `npm run build:api && npm run build:web`, start with `npm start --workspace @motobas/api` and `npm start --workspace @motobas/web`

## A database from nothing

`npm run db:deploy` builds the whole schema on an empty database and needs nothing else: no baseline, no `migrate
resolve`, no `db push`. That is the second way back when the daily dump is gone, so it has to work on its own.

The one release that used to stop it is fixed where it fails: `20261222115000_feature_switch_description_text` widens
`feature_switches.description_ar` to `TEXT` before `20261222120000_feature_switch_copy` writes the panel's Arabic copy
into it. It sits earlier in the directory on purpose — the copy release is applied on the live database, so its bytes
stay untouched and its checksum still matches — and it does nothing on a database that already ran
`20261225120000_feature_switch_description_text`, which carries the same widening later.

What a `VARCHAR(400)` allows depends on the encoding: 400 characters on a UTF-8 database, but 400 **bytes** on one
created with a C locale (`SQL_ASCII`), where the Arabic paragraph is about twice as long. The live database counts
characters — the copy release fitted there — and a cluster built with a C locale does not, which is where it stops at
"value too long for type character varying(400)". Build a new environment as UTF-8 (`initdb -E UTF8 --locale=C.UTF-8`)
and check it before loading anything: `psql -c 'show server_encoding'` has to answer `UTF8`.

`.github/workflows/migrations-from-empty.yml` builds both encodings from the migrations on every pull request that
touches `prisma/`, so the next release that overflows a column is caught there instead of on a restore.

`npx prisma migrate resolve` has one use: a database that already failed mid-migration, where `db:deploy` stops with
`P3009 migrate found failed migrations in the target database`. Mark the failed release rolled back and deploy again:

    npx prisma migrate resolve --rolled-back 20261222120000_feature_switch_copy
    npm run db:deploy

Never `--applied` on a release that did not run. It records the migration as done while its SQL never executed, so its
rows are missing and the next release that needs them fails instead — `--applied 20261222120000_feature_switch_copy`
moved this very failure to `20261222160000_patient_accounts`, which is what an earlier version of this page told you to
do. A restore of the daily dump needs none of this.

## Production checklist
- Run behind HTTPS reverse proxy; set `NODE_ENV=production`, `TRUST_PROXY=1`, explicit `WEB_ORIGIN`.
- Production refuses `MESSAGING_PROVIDER=console`. Use `webhook` and point it at a small adapter for WhatsApp Cloud API or an SMS gateway (JSON: to, text, channel, kind). Without a provider OTP requests return 503 and no one can book.
- Never publish Postgres/Redis ports. Compose binds them to 127.0.0.1 only.
- Backups: nightly encrypted dump pushed to the private `motobas-db-backups` repository, 30 days kept, from `.github/workflows/backup-db.yml`; a restore is proven by `.github/workflows/restore-verify.yml`, which runs every Monday at 03:30 UTC and compares the restored database with the row counts inside the backup file. The verified runs are listed in `docs/BACKUPS.md`. `scripts/backup-db.sh` is only for a self-hosted database.
- Monitoring: poll `GET /healthz` from an uptime service; it answers only when the site and the API behind it can reach the database. `GET /api/v1/health` (checks the database) stays available for a probe that wants the API alone. Alert on non-200. Both are served by one Render service since the merge in `docs/SINGLE-SERVICE.md`.
- Outbox: failed messages retry with backoff up to 6 attempts; inspect `notification_outbox` rows where `last_error IS NOT NULL`.
- Rate limits: the counters live in PostgreSQL (`rate_limit_counters`, created on first use, one row per bucket) so every API instance and every restart counts into the same bucket. The free hosting tier has no Redis, so the platform database is what makes the limits hold. `REDIS_URL` overrides it when a Redis exists, and `RATE_LIMIT_STORE=memory` forces per-process counters for a local run. If the store is unreachable the API logs a warning and falls back to per-process counters; it never turns limits off. The per-phone and OTP limits live in their own tables and always work across instances. See "Rate limits and the visitor address" below.
- Push: `PUSH_PROVIDER=expo` sends "new booking" alerts to registered staff devices via the Expo push service (needs an EAS build with a project id). Default is `none`. Dead tokens are removed automatically.
- Refresh tokens are in `refresh_tokens`; delete rows past `expires_at` occasionally (harmless if you don't).
- Health data is sensitive under Egyptian Law 151/2020. Get legal review (consent text, privacy policy, licensing) before real patient data.

## Rate limits and the visitor address

Each limited endpoint is counted per `address:path`, and the address is the part worth getting right.

The public hostnames sit behind proxies that append an entry each to `X-Forwarded-For`. Cloudflare appends the address
that connected to it (the visitor), and Render's fronting appends Cloudflare addresses after that; the live deployment
showed two different Cloudflare addresses per request, so the chain is longer and less stable than "one proxy, one
entry" and counting hops from the end is the wrong rule. The visitor is therefore the **rightmost entry that is
neither a Cloudflare edge address nor a private one**: scanning from the right means anything a caller prepends sits to
the left of the entry the proxies wrote for it and can never be chosen. A chain with no public address at all (a caller
inside the platform's network, the web server, the test suite) is counted by the rightmost entry that is not an edge
address, which is still one a proxy wrote; `req.ip` stands in only when every entry is an edge address.
`apps/api/src/common/client-ip.ts` and
`apps/web/middleware.ts` both apply it; the web middleware then passes the address to the API signed with
`INTERNAL_PROXY_SECRET`.

To confirm it against a deployment:

1. `SELECT key, count, reset_at FROM rate_limit_counters ORDER BY reset_at DESC LIMIT 5;` shows exactly which address a
   limit is keyed on. A visitor address is right; a Cloudflare range (172.6x, 104.x, 162.158.x) means the rule is
   picking an edge.
2. The API logs `rate limits are counting a Cloudflare edge address ...` when it has to fall back to one.

Limitations worth knowing: the window is fixed (a caller can send a burst at a window boundary), and every limited
request costs one round trip to the database (a few milliseconds in the same region, and only for the endpoints in the
policy table in `apps/api/src/main.ts`). Neither is visible to a patient, and neither weakens the limit.

## Security events, the watch, and the administrator's second factor

Three failed logins and a wall of refused requests are the first sign of someone working on the platform, and until
now the only thing that noticed was the rate limiter itself, in memory. Two things changed.

**Every refusal is now counted.** A failed clinic login, a locked account, a refused administrator login, a wrong
second-factor code and every request the limiter answers with 429 are written to `security_events`, one row per
(kind, route, address hash, minute) with a count. The writes are buffered for ten seconds and folded, so an attack
cannot turn itself into a write flood; the address is stored as a salted hash, never in the clear, and no patient data
is involved. `SECURITY_EVENTS=off` turns the log off entirely, `SECURITY_EVENT_SALT` changes the hash.

**The thresholds are in one file.** `ops/security-watch.json` holds the window and the per-kind limit, and it is read
by two things: the API, which shows the counts and the alert state in the admin panel (تبويب «الأمان والتنبيهات») and
the daily digest, and `.github/workflows/security-watch.yml`, which runs hourly, counts the same rows straight from
the database and **fails the run** when a number is crossed. The failed run is the notification: GitHub emails the
person who last touched that workflow, and the numbers are printed in the run summary. It reads the database directly
on purpose, because the free API host sleeps and a sleeping server cannot report that it is under attack.

That is also why the schedule is hourly rather than every five minutes: Actions bills a run as at least a full minute,
so a half-hourly check would cost 1,440 minutes a month on a private repository. An alert can be up to an hour old in
email; the panel is current the moment it is opened.

To check it by hand:

1. `SELECT kind, SUM(count), MAX(bucket_start) FROM security_events WHERE bucket_start > now() - interval '24 hours' GROUP BY 1;`
2. Actions → Security watch → Run workflow. A clean run prints the 24-hour table and `no threshold crossed`.
3. To see a failing run without waiting for a real attack, insert a row over the threshold
   (`INSERT INTO security_events (kind, route, count, bucket_start) VALUES ('ADMIN_LOGIN_FAILED', '/api/v1/platform-admin/login', 99, now());`),
   run the workflow, then delete it.

**The second factor** is a TOTP code from any authenticator app (Google Authenticator, Authy, 1Password, the phone's
own keychain) on the platform administrator account, the one that opens every clinic's data. It is off until the owner
turns it on, and turning it on is a single visit to الأمان والتنبيهات → ابدأ التفعيل: the page shows a QR code, the
owner scans it, types the six-digit code, and gets ten recovery codes shown once. Nothing is enforced before that code
is accepted, so a half-finished enrolment cannot lock anybody out, and signing in with the password alone keeps working
until it is finished.

What the code changes once it is on:

- The password step now returns a ten-minute challenge instead of a session; the session is issued when the code (or a
  recovery code) is accepted. Five wrong codes kill the challenge and the sign-in starts again.
- A code is single use. The counter it matched is stored on the account (`platform_admins.totp_last_counter`), and only
  a later counter is accepted, so a code read over a shoulder is worthless once used.
- Recovery codes are single use, stored hashed, and can be reissued from the same tab by typing a current code. Reissuing
  kills the old list.
- Turning the factor off, or reissuing recovery codes, needs a working code: a stolen session alone cannot remove it.

**If the phone and the recovery codes are both lost**, the owner asks for it to be cleared and an operator with database
access runs, after confirming it is really the owner:

```sql
UPDATE platform_admins SET totp_secret = NULL, totp_enabled_at = NULL, totp_last_counter = NULL WHERE email = '...';
DELETE FROM platform_admin_recovery_codes WHERE admin_id = (SELECT id FROM platform_admins WHERE email = '...');
```

Every one of these actions is in the audit log (`ADMIN_TOTP_ENABLED`, `ADMIN_TOTP_DISABLED`, `ADMIN_RECOVERY_CODE_USED`,
`ADMIN_RECOVERY_CODES_REGENERATED`, `ADMIN_TOTP_ENROLMENT_STARTED`).

## Deletion requests (patients and staff)

Two paths, both self-service, both in the app. This section is what an operator needs when someone writes in instead.

**A patient** has no account. The app erases their details from each booking saved on their phone with
`POST /bookings/manage/erase`, using the management token they already hold. What is kept and what goes:

| Kept | Removed |
|---|---|
| The booking: reference, service, clinic, time, status, slot | The name (`patientNameSnapshot` becomes «محذوف») and the phone (a per-booking placeholder `X…`) |
| The booking events and the audit trail | The patient profile row, once no booking points at it |
| The clinic's bell item, so the day's list still adds up | The name inside the bell item's data, the masked destination in `notification_logs` |

Also removed in the same transaction: queued messages for that booking (`notification_outbox` where `processed_at IS
NULL`), `phone_verifications` and `consent_records` rows for that number. A queued reminder therefore never goes out, and
the placeholder can never be messaged: `outbox.dispatcher.ts` only sends to a string that looks like a phone number.

If a patient asks by phone or WhatsApp and their management token has expired, staff can reissue one
(`POST .../reissue-token` in the panel) and send it to them, or delete the booking through the admin panel with a reason,
which also writes the audit row.

**A staff member** deletes their own account in the app: `DELETE /auth/account`. It is refused, with an Arabic
explanation the app shows, when they are the only active owner of a clinic, and especially when that clinic has bookings
still to come. The fix is always the same: add a second owner (the admin panel's members screen), then the person can
delete the account themselves. Do not delete the last owner from the admin panel to work around it; the clinic would be
left with nobody who can manage it.

**What outlives an account**: one `audit_logs` row with `action = 'USER_ACCOUNT_DELETED'` and the user id in
`entity_id`, no name, email or phone. It exists so the clinic can see why an account disappeared. Everything else that
identified the person is deleted, not deactivated.

## Data retention (bookings, messages, accounts)

The published privacy policy states three periods, in the reader's own words, and `RetentionJobs`
(`apps/api/src/retention/`) is the job behind all three. Every period lives in one place, `retention.policy.ts`, beside
the sentence it comes from; a second copy of "24" or "90" in a query is how the promise drifts away from the page:

| §11 line | Period | Rule |
| --- | --- | --- |
| `privacy.b13.l1`, `privacy.b13.l1b` | 24 months from the appointment | the booking, its visit note, its form, its attachments |
| `privacy.b13.l3` | 90 days from deactivation | a staff account whose access ended |
| `privacy.b13.l4` | 12 months from the last reply | contact and partner messages, «طلبات الاستلام» |

The text of each is in `packages/contracts/src/texts.ts` and the owner can edit it in «النصوص»; the periods below are
the ones the published text states as of version ٢٫٢, and changing one without changing the other is a bug.

**The age.** The appointment is the confirmed time, else the time the patient asked for, else the moment the request was
made. The period is 24 calendar months in UTC, clamped to the last day of a shorter month, so 29 February never rolls
the boundary into March. A booking whose appointment is exactly at the boundary is still inside the period; only
strictly older is deleted.

**What goes with a booking.** Its visit note and visit form, its attachment rows and their consents, the booking consent,
the booking events, the WhatsApp code, the follow-up reminder, the slot holds, the staff notifications and the push
subscriptions. Every one of those is a cascade in `prisma/schema.prisma`, so the delete is a single statement per booking
and the tables cannot drift apart.

**What the job never touches, whatever the switch says:**

- a booking with a payment of any status, a dental case or a physiotherapy plan. Money outlives the booking, and a case
  that still carries a price and a cost is the clinic's book of work. Payments are filtered in the query; the two case
  tables name a booking with a plain column and no foreign key, so the job reads that list first and excludes it.
- a booking younger than the period.
- a booking whose stored files the bucket refused to delete. Its row waits for the next pass instead of leaving bytes in
  the private bucket with nothing pointing at them. `visit_attachments.orphaned_at` is where the existing per-file path
  records the same failure.
- a patient profile. The profile is the patient's own file and the policy says «الملف الطبي بيفضل لحد ما تمسحه إنت». The
  dry run counts the profiles that would be left with no booking, so the gap is visible in the numbers instead of being
  discovered later.

## The other two periods

**Messages and claim requests (`privacy.b13.l4`).** «رسائل التواصل والشراكة وطلبات الاستلام: ١٢ شهر من آخر رد عليها،
وبعدها بتتمسح.» A contact or partner message is aged from its `answered_at` — the moment he marked it ANSWERED in the
inbox, and a second answer moves it, which is exactly «آخر رد» — and a «طلب استلام» from its `decided_at`, the moment it
was approved or rejected. Twelve calendar months, in UTC, the same clamped arithmetic as the booking period; a row
exactly at the boundary is still inside, only strictly older is deleted.

**الرسالة اللي محدش رد عليها بتتحسب من تاريخ وصولها، وده أشد من النص المنشور مش أخف.** The sentence is a ceiling on how
long a message is held, not a promise to hold it for ever: a message with no reply is aged from `created_at`, and so is
a claim request nobody decided. That reading was the owner's decision on 30 December 2026, and it is deliberately the
stricter side of the published words. The counts still carry those rows apart from the rest — `unanswered` and
`undecidedClaims` — so the volume of mail nobody ever answered is visible on every pass.

**Accounts (`privacy.b13.l3`).** «حساب العيادة أو الموظف: طول ما الحساب شغال، وبيتشال بعد ٩٠ يوم من إيقافه.» Access ends in
one of two ways, and the platform records the instant of each:

- **a clinic revokes the membership**: `organization_memberships.revoked_at`, cleared if the membership is restored;
- **the platform suspends the facility**: `organizations.suspended_at`, stamped by the admin panel on the suspension
  itself. A suspension closes the door for everybody working there, so their accounts are closed by the same rule.

An account is past the period when it has at least one membership, every one of them ended before the cutoff, and the
newest end is older than 90 days — an account that lost one clinic long ago but was working at another last week is not
idle for the period. Ninety days is 90 × 24 h in UTC, and a row exactly at the boundary is still inside.

**What goes is the login, and only the login.** The account, its sessions, its refresh tokens, its device tokens and its
memberships. **The facility is not touched**: its row, its page, its directory listing, its branches and every booking,
visit note and attachment stay exactly as the suspension left them, so nothing a clinic recorded is removed by this
rule and §11's 24-month sentence stays the only thing that deletes a booking. A doctor profile keeps its page with no
login behind it, and a booking consent that names the person who took it keeps its row with `attested_by_user_id` set to
null. The one row written is an `audit_logs` entry, `USER_ACCOUNT_DELETED` with `deletedBy: 'RETENTION_90_DAYS'`,
carrying no name, email or phone — the same shape the staff member's own self-service deletion writes.

**Two kinds of account are counted and never deleted:**

- **an account that is also a patient's own account**, because in the schema the staff login and the patient account are
  one row: deleting it would take the patient's access to their file with it, and §11 keeps the file «لحد ما تمسحه إنت».
  Reported as `held-patient` on the heartbeat, and **these need a person to look at them**: a patient who was once staff
  keeps a login the policy would otherwise close, and the number is the list.
- **an owner account whose facility is suspended but carries no `suspended_at`**, so the ninety days have no instant to
  count from. Reported as `held-owner`. The column is stamped on every suspension from the migration that added it, so
  this should stay at zero; it exists so a row that slips through is counted instead of being deleted early.

**Deletion is off until the owner opens it.** `RETENTION_DELETE_ENABLED` has to be the exact string `true`; unset, empty,
`1`, `yes` and `TRUE` all leave the job counting only. With it closed every pass is a dry run: it counts and logs, and
writes nothing at all.

**Batches.** `RETENTION_BATCH_SIZE` (default 200) rows per batch and `RETENTION_MAX_BATCHES` (default 20) batches per
pass, for each of the three rules. A large backlog ends over a few passes rather than holding locks on the clinic's
tables for one long delete.

**Cadence.** Every `RETENTION_INTERVAL_MS` (default 6 hours), with a first pass `RETENTION_BOOT_DELAY_MS` (default 5
minutes) after the process starts, because the free server sleeps when nobody visits it and a run fixed at 03:00 would
be missed. `DISABLE_RETENTION_JOB=true` switches it off entirely.

**Where the numbers are.** Three log lines per pass (`retention pass trigger=… mode=…`, one for each rule), and the
pass is a beat named `data-retention` in the admin panel's «حالة الأتمتة» list. The beat's own line carries all three
counts and the oldest date (`dry-run: N bookings, N notes, N files, N messages, N claims, N accounts, oldest
YYYY-MM-DD`), so the number is readable from the panel without opening a log, and a stopped job shows as a stale beat
rather than as silence. One rule failing does not stop the other two; the beat then carries `failed N` and the log says
which rule and why. The panel shows this job and never switches it: opening the delete side stays a deploy.

To open the delete side, after the dry-run numbers have been read and approved, set on the API service:

    RETENTION_DELETE_ENABLED=true

Then read the first delete pass in the log: it prints counted, deleted, failed, kept-for-money and profiles-left. Remove
the variable to go back to counting only; the next pass is a dry run again.

To see the same boundary by hand from a database console:

    -- the boundary the job uses: 24 months before now, money bookings excluded
    SELECT count(*) FROM bookings b
    WHERE COALESCE(b.confirmed_start_at, b.preferred_start_at, b.created_at) < (now() AT TIME ZONE 'UTC') - interval '24 months'
      AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.booking_id = b.id)
      AND NOT EXISTS (SELECT 1 FROM dental_cases d WHERE d.booking_id = b.id)
      AND NOT EXISTS (SELECT 1 FROM physio_plans p WHERE p.booking_id = b.id);

    -- messages and claim requests: 12 months from the last reply, or from arrival when nobody replied
    SELECT count(*) FROM inbound_messages
    WHERE answered_at < (now() AT TIME ZONE 'UTC') - interval '12 months'
       OR (answered_at IS NULL AND created_at < (now() AT TIME ZONE 'UTC') - interval '12 months');
    SELECT count(*) FROM inbound_messages WHERE answered_at IS NULL;
    SELECT count(*) FROM directory_claims
    WHERE decided_at < (now() AT TIME ZONE 'UTC') - interval '12 months'
       OR (decided_at IS NULL AND created_at < (now() AT TIME ZONE 'UTC') - interval '12 months');

    -- accounts: 90 days from the newest end of access, never a patient account
    SELECT count(*) FROM users u
    WHERE EXISTS (SELECT 1 FROM organization_memberships m WHERE m.user_id = u.id)
      AND NOT EXISTS (SELECT 1 FROM organization_memberships m JOIN organizations o ON o.id = m.organization_id
                      WHERE m.user_id = u.id
                        AND NOT ((m.status = 'REVOKED' AND m.revoked_at < (now() AT TIME ZONE 'UTC') - interval '90 days')
                              OR (o.verification_status = 'SUSPENDED'
                                  AND o.suspended_at IS NOT NULL
                                  AND o.suspended_at < (now() AT TIME ZONE 'UTC') - interval '90 days')))
      AND NOT EXISTS (SELECT 1 FROM patient_accounts p WHERE p.user_id = u.id);

## Bookings in the admin panel
`/admin/manage` → الحجوزات lists every booking on the platform across all clinics: one search box (reference, patient name or phone, service, doctor, clinic), and filters for status, clinic and a Cairo date range. Cancelling there is the clinic's own cancellation, so the slot goes back to available and any payment is settled the same way. Deleting needs a reason and the booking's reference typed, and is refused while the booking still holds a time (cancel first) or has a paid or refund-due payment; the audit entry keeps the reference, the patient, the clinic and the status it had. The public booking flow and the clinic panel are unchanged.

## Tests
`npm run build:api && DATABASE_URL=... npm run test:integration` (needs a PostgreSQL with migrations applied; a scratch DB, the tests insert data).
