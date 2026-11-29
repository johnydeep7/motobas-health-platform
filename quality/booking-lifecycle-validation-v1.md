# Booking lifecycle validation — v0.5.0

## Static checks performed

- Source review against the existing Prisma schema and booking mode/status enums.
- Confirm/cancel/reschedule operations use PostgreSQL transaction boundaries.
- Capacity allocation uses a conditional SQL update requiring OPEN status, future start time, and `booked_count < capacity`.
- Capacity release uses a conditional SQL update requiring `booked_count > 0`; a mismatch aborts the transaction.
- Booking state transitions use conditional `updateMany` predicates to prevent duplicate transitions under concurrent requests.
- Reschedule allocates the destination first, conditionally updates the booking against its old status/slot, then releases the old slot in the same transaction. Any thrown error rolls back the full transaction.
- Public management token uses 32 cryptographically random bytes; only SHA-256 digest is stored and comparison is constant-time.
- Public management response is deliberately restricted and does not return patient name, phone, branch internal IDs, or operational notes.
- OpenAPI YAML and test matrix added.

## Not executed / not proven

- PostgreSQL migration state and live schema compatibility.
- Prisma CLI validation and generated-client compatibility.
- Full TypeScript semantic compilation with installed workspace dependencies.
- NestJS boot and route-level integration tests.
- PostgreSQL concurrent booking/cancel/reschedule race tests.
- CSRF protection, rate limiting, MFA, and production security review.
- Actual notification delivery; outbox records only are created.
- End-to-end UI integration and patient token handoff.

## Known operational contract

- Patient management token is returned once in the original successful POST `/api/v1/bookings` response. It is not recoverable from the database and is not returned on idempotent replay.
- The client must persist the token securely for the patient and avoid URL query strings, analytics, logs, screenshots, and referrer exposure.
- Public management credentials expire seven days after booking creation.
- Rescheduling is allowed only while status is CONFIRMED. Checked-in and terminal bookings cannot be rescheduled.
- Provider mutation routes accept OWNER, MANAGER, DOCTOR, and RECEPTION roles; authorization is scoped to the requested organization and branch.
- Patient-facing manage-booking page/link handoff is not implemented; only the API endpoints and one-time token issuance are present.
