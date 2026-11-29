# Release notes — v0.5.0

## Implemented

- Provider/reception confirmation of PENDING REQUEST bookings with atomic slot allocation.
- Staff cancellation with conditional status transition and one-time capacity release.
- Rescheduling of CONFIRMED bookings with destination allocation and old-slot release in one database transaction.
- Cancellation is limited to PENDING and CONFIRMED; CHECKED_IN and terminal bookings are protected. Rescheduling is limited to CONFIRMED.
- Scoped organization/branch authorization for provider lifecycle endpoints.
- BookingEvent and AuditLog records for each successful lifecycle transition.
- Transactional outbox records for confirmation, cancellation, and rescheduling; no messaging provider is invoked.
- Patient management lookup and cancellation using a 256-bit random token; SHA-256 hash only is stored, expiry is seven days, and response omits patient PII.
- One-time token is returned only in the original booking creation response. Idempotent replays do not reveal the token.
- OpenAPI lifecycle contract and PostgreSQL concurrency test matrix.

## Important security and release limitations

- CSRF protection is not implemented for cookie-authenticated provider mutation routes. Do not expose these routes to production browser traffic until CSRF tokens/origin validation are implemented and tested.
- Rate limiting is not implemented for public management-token lookup/cancellation or provider login/mutations.
- Management token is delivered to the client only in the initial HTTPS API response. No WhatsApp/SMS/email delivery provider is configured. Client-side secure handling and non-logging are required.
- No actual PostgreSQL concurrency tests were run in this build environment.
- No Prisma validation/client generation, full semantic TypeScript check, API runtime test, or frontend integration test was run.
- This release is a development increment, not production approval.
- Patient-facing manage-booking page/link handoff is not included yet. The backend exposes token-authenticated lookup/cancellation; frontend must securely consume the one-time token and submit it in POST bodies, never URL query strings.
