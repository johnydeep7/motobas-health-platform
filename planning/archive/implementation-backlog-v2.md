# Implementation Backlog v2.0 — execution status

## Implemented as source scaffold
- [x] Monorepo workspace with web, API, and shared contracts packages.
- [x] Local PostgreSQL and Redis Compose definition.
- [x] NestJS application bootstrap, global validation, and versioned API prefix.
- [x] Database-backed health endpoint.
- [x] Public service directory query with active/verified filters.
- [x] Arabic RTL Next.js landing page and directory search page.
- [x] Direct booking capacity allocation using conditional SQL inside a transaction.
- [x] Request booking creation without capacity consumption.
- [x] Booking event and notification outbox row written atomically with booking.
- [x] Phone/idempotency-key uniqueness replay handling.

## P0 — next implementation sequence
1. Install dependencies in a network-enabled development environment; run Prisma validation/generation and TypeScript checks. Fix all compiler/schema errors before proceeding.
2. Generate and review the initial SQL migration; apply it to a disposable local PostgreSQL database.
3. Add integration tests proving two concurrent requests cannot exceed slot capacity and retries cannot create duplicate bookings.
4. Implement provider authentication, password/session lifecycle, organization membership guards, and tenant-isolation tests.
5. Implement provider schedule rules, exceptions, slot generation, and safe slot invalidation.
6. Implement provider/reception booking actions and an explicit state-transition service.
7. Add public endpoint rate limits, abuse controls, privacy-safe logging, and data retention rules.
8. Implement transactional outbox worker with consent-aware notification dispatch and delivery callbacks.
9. Implement patient booking-management token delivery and revocation.

## P1 — after P0
- Search by doctor name, specialty, village, service category, and availability.
- Provider profile and branch management UI.
- Provider verification workflow and admin moderation.
- Cancellation and rescheduling self-service.
- Reminder scheduling and operational analytics.

## Gate
No production deployment or public booking until schema/build checks, database integration tests, auth/RBAC, rate limits, privacy/legal review, backups, monitoring, and operational provider verification are complete.


## Revision 0.2.1 — integrity review

Completed:
- Corrected idempotency-key header handling and made the header required at the controller boundary.
- Aligned API note length with the database field.
- Added same-service composite slot relationship.
- Expanded database-level check-constraint proposals.

Next engineering gate:
1. Run `npm install` with registry access.
2. Run Prisma validate and generate.
3. Create the baseline migration from the reviewed schema.
4. Add the SQL checks from `prisma/booking-integrity.sql` as a subsequent migration.
5. Run PostgreSQL integration tests for concurrent slot allocation, replayed idempotency keys, and rollback on outbox/event failure.


## Revision 0.3.0 — staff identity foundation

Implemented:
- Argon2id password verification and generic login failures.
- Opaque server-side sessions with hashed token storage, 12-hour expiry, and revocation.
- HttpOnly/SameSite cookie handling and credentialed explicit-origin CORS.
- Authenticated identity endpoint and organization-role membership guard.
- No public staff registration endpoint.

Next:
1. Controlled owner invitation and account activation.
2. Password reset and optional MFA.
3. Login throttling and security audit events.
4. Organization/branch administration endpoints with tenant-scoped database access.
5. Auth integration tests and security review.


## Revision 0.3.2 — platform administration

Implemented scaffold:
- Separate platform administrator account/session models, login, logout, and guard.
- One-time manual administrator provisioning script with no shipped default credentials.
- Review queues and dashboard counts for organizations and doctors.
- Approve/reject transitions with mandatory reasons and ADMIN audit events.
- Branch activation gated by verified organization.
- Service activation gated by verified organization, active branch, and verified linked doctor.
- Separate OpenAPI contract for platform administration.

Next:
1. Add MFA and rate limiting to administrator login.
2. Implement explicit CSRF protection and security event alerts.
3. Add evidence/document upload with private storage and access audit.
4. Add unit and PostgreSQL integration tests for every role boundary and review transition.
5. Validate Prisma and generate/apply migrations on a Docker-enabled machine.


## Revision 0.4.0 — scheduling and availability

Implemented scaffold:
- Weekly recurring schedule rules with effective date windows.
- Date exceptions for closures or replacement working hours.
- Cairo timezone conversion for local schedule dates/times.
- Idempotent slot generation with a 60-day request limit and 5,000-row safety limit.
- Public daily availability endpoint and manager slot listing.
- Rule deactivation and date-exception updates close previously generated future unbooked slots.
- Doctor ID denormalized onto generated slots and PostgreSQL GiST exclusion constraint to prevent overlapping slots across the same doctor's services.
- Schedule rules reject overlaps in application checks and database exclusion constraint.

Next:
1. Add booking confirmation, cancellation, and rescheduling workflows for provider staff.
2. Add safe slot blocking/unblocking with booked-slot protections.
3. Build calendar UI for doctors and reception.
4. Add PostgreSQL tests for Cairo timezone boundaries, DST, doctor overlap, exception reconciliation, and concurrent bookings.
5. Apply reviewed SQL migration and validate Prisma Client in a Docker-enabled environment.
