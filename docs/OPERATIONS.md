# Operations

## First run
1. `docker compose -f infra/docker-compose.yml up -d`
2. copy `.env.example` to `.env`, set `OTP_SECRET`, choose `MESSAGING_PROVIDER`
3. `npm install && npm run db:generate && npm run db:deploy`
4. `npm run admin:create`, then `npm run build:api && npm run build:web`, start with `npm start --workspace @motobas/api` and `npm start --workspace @motobas/web`

## Production checklist
- Run behind HTTPS reverse proxy; set `NODE_ENV=production`, `TRUST_PROXY=1`, explicit `WEB_ORIGIN`.
- Production refuses `MESSAGING_PROVIDER=console`. Use `webhook` and point it at a small adapter for WhatsApp Cloud API or an SMS gateway (JSON: to, text, channel, kind). Without a provider OTP requests return 503 and no one can book.
- Never publish Postgres/Redis ports. Compose binds them to 127.0.0.1 only.
- Backups: `scripts/backup-db.sh` from cron, copy off-machine, test a restore monthly.
- Monitoring: poll `GET /api/v1/health` (checks the database) from an uptime service. Alert on non-200.
- Outbox: failed messages retry with backoff up to 6 attempts; inspect `notification_outbox` rows where `last_error IS NOT NULL`.
- Rate limits: set `REDIS_URL` and the IP limits are shared by all API instances (tested against a real Redis 6.2 with two instances). If Redis is unreachable the API logs a warning and falls back to per-process counters, it never turns limits off. Without `REDIS_URL` limits are per process. The per-phone and OTP limits live in the database and always work across instances.
- Push: `PUSH_PROVIDER=expo` sends "new booking" alerts to registered staff devices via the Expo push service (needs an EAS build with a project id). Default is `none`. Dead tokens are removed automatically.
- Refresh tokens are in `refresh_tokens`; delete rows past `expires_at` occasionally (harmless if you don't).
- Health data is sensitive under Egyptian Law 151/2020. Get legal review (consent text, privacy policy, licensing) before real patient data.

## Bookings in the admin panel
`/admin/manage` → الحجوزات lists every booking on the platform across all clinics: one search box (reference, patient name or phone, service, doctor, clinic), and filters for status, clinic and a Cairo date range. Cancelling there is the clinic's own cancellation, so the slot goes back to available and any payment is settled the same way. Deleting needs a reason and the booking's reference typed, and is refused while the booking still holds a time (cancel first) or has a paid or refund-due payment; the audit entry keeps the reference, the patient, the clinic and the status it had. The public booking flow and the clinic panel are unchanged.

## Tests
`npm run build:api && DATABASE_URL=... npm run test:integration` (needs a PostgreSQL with migrations applied; a scratch DB, the tests insert data).
