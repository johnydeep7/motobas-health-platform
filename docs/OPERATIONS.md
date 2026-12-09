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
- Rate limits: the counters live in PostgreSQL (`rate_limit_counters`, created on first use, one row per bucket) so every API instance and every restart counts into the same bucket. The free hosting tier has no Redis, so the platform database is what makes the limits hold. `REDIS_URL` overrides it when a Redis exists, and `RATE_LIMIT_STORE=memory` forces per-process counters for a local run. If the store is unreachable the API logs a warning and falls back to per-process counters; it never turns limits off. The per-phone and OTP limits live in their own tables and always work across instances. See "Rate limits and the visitor address" below.
- Push: `PUSH_PROVIDER=expo` sends "new booking" alerts to registered staff devices via the Expo push service (needs an EAS build with a project id). Default is `none`. Dead tokens are removed automatically.
- Refresh tokens are in `refresh_tokens`; delete rows past `expires_at` occasionally (harmless if you don't).
- Health data is sensitive under Egyptian Law 151/2020. Get legal review (consent text, privacy policy, licensing) before real patient data.

## Rate limits and the visitor address

Each limited endpoint is counted per `address:path`, and the address is the part worth getting right.

Both public hostnames sit behind two proxies that append one entry each to `X-Forwarded-For`: Cloudflare appends the address that connected to it (the visitor), and Render's load balancer appends the Cloudflare edge address it received the request from. So the visitor is the entry **two from the end** (`CLIENT_IP_HOPS`, default 2). The last entry is a Cloudflare edge address shared by every visitor behind that edge, and anything a visitor prepends is ignored. `apps/api/src/common/client-ip.ts` and `apps/web/middleware.ts` both read it that way; the web middleware then passes the visitor address to the API signed with `INTERNAL_PROXY_SECRET`.

If a deployment ever gains or loses a proxy, set `CLIENT_IP_HOPS` to the new count. Two checks catch a wrong count:

1. The API logs `rate limits are counting a Cloudflare edge address ... check CLIENT_IP_HOPS` when the address it lands on is inside Cloudflare's published ranges.
2. `SELECT key, count, reset_at FROM rate_limit_counters ORDER BY reset_at DESC LIMIT 5;` shows exactly which address a limit is keyed on. A Cloudflare range there (172.6x, 104.x, 162.158.x) means the count is wrong; a visitor address means it is right.

Limitations worth knowing: the window is fixed (a caller can send a burst at a window boundary), and every limited request costs one round trip to the database (a few milliseconds in the same region, and only for the endpoints in the policy table in `apps/api/src/main.ts`). Neither is visible to a patient, and neither weakens the limit.

## Bookings in the admin panel
`/admin/manage` → الحجوزات lists every booking on the platform across all clinics: one search box (reference, patient name or phone, service, doctor, clinic), and filters for status, clinic and a Cairo date range. Cancelling there is the clinic's own cancellation, so the slot goes back to available and any payment is settled the same way. Deleting needs a reason and the booking's reference typed, and is refused while the booking still holds a time (cancel first) or has a paid or refund-due payment; the audit entry keeps the reference, the patient, the clinic and the status it had. The public booking flow and the clinic panel are unchanged.

## Tests
`npm run build:api && DATABASE_URL=... npm run test:integration` (needs a PostgreSQL with migrations applied; a scratch DB, the tests insert data).
