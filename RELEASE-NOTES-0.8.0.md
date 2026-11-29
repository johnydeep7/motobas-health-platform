# 0.8.0 - phase 2

All of this was run against a real PostgreSQL: migrations apply, API and web build, 16 integration tests pass.

## Added
- Phone OTP before booking (`POST /bookings/otp/request`, `/bookings/otp/verify`; booking needs `verificationToken`). Code is hashed, expires in 10 min, 5 attempts, resend gap 60 s, 4 per 30 min per phone, token single use and consumed inside the booking transaction. `OTP_REQUIRED=false` turns it off for dev.
- Pluggable messaging provider (`console` dev only, `webhook` for a real WhatsApp/SMS adapter). Outbox dispatcher sends booking created/confirmed/rescheduled/cancelled/expired messages in Arabic, with retries and `SKIP LOCKED` so multiple instances never double-send.
- Staff API: `GET /bookings/organizations/:org/branches/:branch` (status/date filters; doctors only see their own services).
- Web: `/book` (slot picking, OTP, booking, one-time token shown) and `/staff` (login, list, cancel, new manage token). Search results link to `/book`.
- `scripts/backup-db.sh`, `docs/OPERATIONS.md`, `/health` already checks DB.
- Tests for login, CSRF/origin, branch role scoping, doctor scoping, token reissue, logout, outbox, OTP.

## Fixed
- Login looked up email case-sensitively after lower-casing the input (users with uppercase letters in their email could never log in).
- Login timing no longer reveals whether an account exists.

## Still open
- Doctor-facing UI and an admin UI (platform-admin API exists; only the API was reviewed), confirm/reschedule UI for staff (API exists).
- Redis-backed rate limiting (in-memory per instance for IP limits).
- No real WhatsApp/SMS account connected; the webhook adapter is yours to provide.
- New web pages built and type-checked but not opened in a browser (no visual check yet).
- Legal review, real clinic data, TLS/hosting setup.
