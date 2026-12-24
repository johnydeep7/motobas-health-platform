# Configuration: every environment variable by name

**Names only. No value of any variable appears in this repository, and none may be added.** The real values live in
the Render dashboard (marked `sync: false` in `render.yaml`), in the owner's Instinct vault, and in GitHub Actions
secrets. A value in a document, a commit, a log line or a test fixture is a leak.

Two facts to know before reading the table:

- In production there is **one service**, `motobas-web`, which runs both the site and the API in one container.
  So "the API" and "the web app" below are two processes in the same Render service, and one set of variables
  serves both.
- `NEXT_PUBLIC_*` values are baked into the web build. Changing one needs a deploy, not a restart.

## Database

| Name | Used by | What it is |
|---|---|---|
| `DATABASE_URL` | API, migrations | The PostgreSQL connection string (Neon, pooled). The only one the running API uses. |
| `DIRECT_DATABASE_URL` | migrations | Optional non-pooled Neon URL for `migrate deploy`. When unset, the migration derives the direct host from the pooled one by removing `-pooler`. |

## Runtime and network

| Name | Used by | What it is |
|---|---|---|
| `NODE_ENV` | both | `production` in production. It also switches the `Secure` cookie flag and refuses `MESSAGING_PROVIDER=console` and `PAYMENT_PROVIDER=mock`. |
| `PORT` | web | The one port Render exposes. `start-merged.sh` unsets it before starting the API so the API cannot bind it. |
| `API_PORT` | API | The API's port, 4000 by default, loopback only in the merged service. |
| `API_HOST` | API | Bind address. `127.0.0.1` in the merged service so the API is not reachable from outside the container. |
| `API_INTERNAL_URL` | web | Where the site reaches the API for server-side rendering, `http://127.0.0.1:4000` in production. |
| `WEB_ORIGIN` | API | The comma-separated list of origins allowed by CORS and by the CSRF `Origin` check. Must be explicit; `*` is refused when credentials are on. |
| `TRUST_PROXY` | API | Set to `1` behind one proxy so the client address used for rate limits is the real one. |
| `INTERNAL_PROXY_SECRET` | web and API | The shared secret the site uses to sign the visitor's address for the API. Without it the API falls back to the socket address, and one visitor's traffic would count against everyone behind the proxy. |
| `REDIS_URL` | API | Optional shared rate-limit store. Absent in production, where the counters live in PostgreSQL. |
| `RATE_LIMIT_STORE` | API | `memory` forces per-process counters, for a local run with no database. |
| `RATE_LIMIT_MULTIPLIER` | API | Multiplies every rate limit. Test environments only. |
| `TEST_PATIENT_PHONES` | API | Comma-separated phone numbers that count as «زيارات تجريبية». While the `VISIT_BIRTH_FACTS` / `VISIT_DIAGNOSIS_TAG` switches are closed, the server writes a birth date, a sex or a diagnosis tag on a test visit only. Empty by default, which means nothing is written at all. Testing hook, not a product setting: leave it empty in production. |
| `API_HEAP_MB`, `WEB_HEAP_MB`, `API_READY_TIMEOUT_MS` | `start-merged.sh` | Node heap caps for the two processes and how long the site waits for the API before starting. Defaults fit the 512 MB container. |

## Public URLs and build-time web values

| Name | Used by | What it is |
|---|---|---|
| `NEXT_PUBLIC_SITE_URL` | web build | The public address, used for canonical links, `robots.txt`, `sitemap.xml` and share previews. Empty falls back to `https://motobas-web.onrender.com`. |
| `SITE_URL` | web | The same value read server-side, for a deploy that only sets the server name. |
| `NEXT_PUBLIC_API_BASE_URL` | web | The API base the browser calls. In production the browser uses the same origin through the `/api/v1` rewrite. |
| `NEXT_PUBLIC_ANDROID_APK_URL` | web build | The APK download link the site offers. |
| `NEXT_PUBLIC_RELEASE`, `APP_VERSION`, `RENDER_GIT_COMMIT`, `GIT_COMMIT` | both | The release identity tagged on error reports and returned by the health endpoint. |
| `NEXT_RUNTIME` | web | Set by Next itself; do not set it. |

## Sessions, secrets and bootstrap

| Name | Used by | What it is |
|---|---|---|
| `OTP_SECRET` | API | The HMAC key for phone-verification codes, and the fallback key for the booking challenge. Required in production. |
| `CHALLENGE_SECRET` | API | Optional separate key for the booking challenge. Falls back to `OTP_SECRET`. |
| `STAFF_INITIAL_PASSWORD` | API | The password the owner hands to a new clinic account when he does not type one. |
| `PLATFORM_ADMIN_EMAIL`, `PLATFORM_ADMIN_PASSWORD`, `PLATFORM_ADMIN_NAME` | `npm run admin:create` | Used once, to create the first platform administrator. Not read by the running API. |
| `SECURITY_EVENT_SALT` | API | Salt for the hashed addresses in `security_events`. Without it the code falls back to a constant salt, which makes those hashes brute-forceable over the IPv4 space. |
| `SECURITY_EVENTS` | API | `off` disables writing the security log. |
| `SECURITY_EVENT_FLUSH_MS` | API | How often buffered security events are written. |
| `INBOUND_HASH_SECRET` | API | Salt for hashing a form sender's address. Falls back to `OTP_SECRET`, then `INTERNAL_PROXY_SECRET`. |

## Phone verification and messaging

| Name | Used by | What it is |
|---|---|---|
| `OTP_REQUIRED` | API | Whether a booking needs a phone code. **Currently `false`.** Turning it on without a real provider makes every OTP request answer 503, and nobody can book. |
| `MESSAGING_PROVIDER` | API | `console` (development only, prints to the log), `webhook`, `telegram`, or `none`. Production sets `console`, but the console provider is refused in production, so the effective state is `none`: nothing is delivered and any attempt to send answers 503. That is why OTP is off. |
| `MESSAGING_WEBHOOK_URL`, `MESSAGING_WEBHOOK_SECRET` | API | Your own adapter to WhatsApp Cloud API or an SMS gateway. Receives `{to, text, channel, kind}`. |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_USERNAME` | API | The free Telegram bot path. |
| `TELEGRAM_WEBHOOK_SECRET` | API | The secret Telegram must present on `POST /telegram/webhook`. |
| `TELEGRAM_POLLING` | API | `true` for long polling instead of a webhook. One API instance only. |
| `TELEGRAM_API_BASE` | API | Overrides the Telegram API host, used to point at a stub in tests. |

## Push

| Name | Used by | What it is |
|---|---|---|
| `PUSH_PROVIDER` | API | `none` (default), `console` (dev), or `expo` for staff devices. |
| `EXPO_ACCESS_TOKEN` | API | Expo push credential, when the project requires one. |
| `EXPO_PUSH_URL` | API | Overrides the Expo push endpoint, for tests. |
| `WEB_PUSH_PUBLIC_KEY`, `WEB_PUSH_PRIVATE_KEY`, `WEB_PUSH_SUBJECT` | API | The VAPID key pair and contact for patient browser reminders. Without them the site does not offer the reminder button. |

## Background runners

| Name | Used by | What it is |
|---|---|---|
| `DISABLE_AUTOMATION_JOBS` | API | Turns off the daily digest job. `false` in production. |
| `DISABLE_PATIENT_REMINDERS` | API | Turns off the browser reminder job. `false` in production. |
| `DISABLE_OUTBOX_DISPATCHER` | API | Turns off the notification queue sender. |
| `DISABLE_BOOKING_EXPIRY_JOB` | API | Turns off booking expiry. |
| `OUTBOX_INTERVAL_MS`, `EXPIRY_INTERVAL_MS`, `AUTOMATION_INTERVAL_MS`, `AUTOMATION_BOOT_DELAY_MS`, `PATIENT_REMINDER_INTERVAL_MS`, `PATIENT_REMINDER_BOOT_DELAY_MS` | API | The cadence of each runner and how long it waits after boot. Defaults are in the code and are what production uses. |
| `REMINDER_HOURS`, `REMINDER_MIN_AGE_HOURS` | API | The appointment reminder window (default 24 h before) and the age below which a booking gets no reminder (default 3 h). |

## Booking and payment rules

| Name | Used by | What it is |
|---|---|---|
| `CHANGE_CUTOFF_HOURS` | API | How close to the visit a patient may still reschedule or cancel (default 2). |
| `BOOKINGS_PER_SERVICE_PER_HOUR` | API | The per-service hourly ceiling behind `BookingAbuseGuard` (default 30). |
| `PAYMENT_HOLD_MINUTES` | API | How long an unpaid online booking holds its slot (default 30). |
| `PAYMENT_PROVIDER` | API | `none` (default, and the production state), `mock` (local only, refused in production), or `paymob`. |
| `PAYMENT_CREDENTIALS_KEY` | API | 32-byte base64 key that encrypts a clinic's Paymob secret. Required when `PAYMENT_PROVIDER=paymob`. |
| `MOCK_PAYMENT_SECRET` | API | Local mock only. |
| `PUBLIC_API_BASE_URL` | API | The base the mock payment page uses to call back. |
| `TURNSTILE_SECRET_KEY`, `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | API, web build | Optional Cloudflare Turnstile on the booking form. Both empty means the widget is not rendered and the API skips the check; the silent challenge is what protects the form today. |
| `INBOUND_MAX_PER_SENDER_PER_HOUR` | API | How many form submissions one hashed sender may make in an hour before the rest are stored as spam. |

## What is published, and what is counted

| Name | Used by | What it is |
|---|---|---|
| `PUBLIC_DIRECTORY_ENABLED` | web | Whether `/directory` and its village pages are published. `true` in production. Read per request by the web server. |
| `DIRECTORY_SHOW_UNVERIFIED` | API | Whether places gathered from public sources are shown before they are confirmed, marked on the page. `true` in production. Rejected rows are never public either way. |

## Error tracking

| Name | Used by | What it is |
|---|---|---|
| `SENTRY_DSN` | API | The `motobas-api` project DSN. Empty means off: nothing is sent and nothing is loaded. |
| `NEXT_PUBLIC_SENTRY_DSN`, `SENTRY_DSN_WEB` | web build | The `motobas-web` DSN, browser and server side. |
| `SENTRY_ENVIRONMENT` | both | Names the environment on each report. Defaults to `NODE_ENV`. |

## Test-only

| Name | Used by | What it is |
|---|---|---|
| `TEST_DB_PORT` | `scripts/test-db.sh` | The port for the throwaway test PostgreSQL. |
| `ALLOW_LIVE_TEST_DB` | `scripts/assert-test-db.mjs` | The guard that refuses to run the suite against a database that looks live. Setting this is an explicit, deliberate override. |

## Where the values actually are

- **Render dashboard**, service `motobas-web`: everything `render.yaml` marks `sync: false`, plus the values it
  copies from the old `motobas-api` service (`DATABASE_URL`, `WEB_ORIGIN`, `OTP_SECRET`,
  `INTERNAL_PROXY_SECRET`, the VAPID keys, `SECURITY_EVENT_SALT`, `STAFF_INITIAL_PASSWORD`).
- **The owner's Instinct vault**: the GitHub token, the Neon and Render logins, the Sentry DSNs, the Web Push
  keys, `SECURITY_EVENT_SALT`, and `motobas-backup-passphrase`.
- **GitHub Actions secrets**: `DATABASE_URL` for the contract and backup runs, `BACKUP_GPG_PASSPHRASE`,
  `BACKUP_REPO_DEPLOY_KEY`, the SonarQube token, and the UptimeRobot key the warm window uses.

A contributor never needs any of them to work on the code: `.env.example` holds local placeholders, and the test
suite brings its own throwaway database.
