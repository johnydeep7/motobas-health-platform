# 0.7.0 - fixes after review

Verified by running against a real PostgreSQL (embedded, 17.x): migrations, API build, web build, 8 integration tests (all pass).

## Real bugs found and fixed
1. `nest build` / typecheck failed (BookingStatus type error in cancelInternal). Fixed.
2. `npm start` crashed on boot (`dotenv` default import, missing esModuleInterop). Fixed in tsconfig.
3. `prisma/booking-integrity.sql` failed on PostgreSQL (non-IMMUTABLE cast in the schedule_rules exclusion constraint). Rewritten with split_part.

## Review issues fixed
- Booking abuse: per-phone limits (max 5 active bookings, max 5 new per hour) enforced under an advisory lock, returns 429. Still no OTP/CAPTCHA (needs an SMS/WhatsApp provider).
- Manage token now valid until 7 days after the appointment; extended on confirm/reschedule.
- Lost token: staff endpoint `POST /bookings/organizations/:org/branches/:branch/:id/reissue-token` (OWNER/MANAGER/RECEPTION), old token stops working, audited.
- PENDING requests now get `expiresAt` (48h or preferred time) and a background job marks them EXPIRED (every 5 min; DISABLE_BOOKING_EXPIRY_JOB=true to turn off).
- `TRUST_PROXY` env for correct per-IP rate limiting behind a proxy; `x-powered-by` removed.
- docker-compose: Postgres and Redis bound to 127.0.0.1, Redis has a password (.env.example updated).
- Prisma migrations folder added (init + integrity). Use `npm run db:deploy`. Do not run booking-integrity.sql by hand anymore.
- Tests: `npm run build:api && DATABASE_URL=... npm run test:integration` (concurrency, idempotency, token expiry, limits, cancel, expiry job).
- Node engines pinned to >=20.11 <25.

## Still open
- OTP/CAPTCHA, WhatsApp/SMS sending (outbox is written but nothing sends it), doctor/reception/admin dashboards, backups/monitoring, Redis-backed rate limit (currently in memory), legal review (Law 151/2020), real clinic data.
- Auth, scheduling, organizations and platform-admin modules were reviewed by reading only, not covered by automated tests.
