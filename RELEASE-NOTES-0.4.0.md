# Release 0.4.0 — scheduling foundation

## Included
- Weekly working-hours rules with effective dates.
- Date-specific closures and replacement working windows.
- Africa/Cairo wall-clock to UTC conversion.
- Idempotent availability slot generation.
- Public daily availability and private manager calendar endpoints.
- Rule deactivation and exception reconciliation.
- PostgreSQL doctor-wide slot overlap exclusion across services.
- Database exclusion against overlapping active weekly rules.
- Separate scheduling OpenAPI contract.

## Important limitations
- Prisma CLI validation, migration, PostgreSQL runtime, full typecheck, and integration tests were not run in this environment.
- The doctor overlap guarantee depends on applying `prisma/booking-integrity.sql`.
- Provider confirmation/cancellation/rescheduling and calendar UI remain next-stage work.
- This release is not production-ready.
