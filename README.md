# Motobas Healthcare Platform

Project codename: `motobas-health-platform`. This is an implementation scaffold for a local healthcare directory and appointment-request platform serving Motobas city and villages in Motobas district, Kafr El-Sheikh, Egypt.

## Current implementation status

Current version: `0.40.0` (the release notes are in `docs/releases/`).

The clinic hears about a booking inside the product: a notification bell in the staff panel and in the app, fed by the
notification outbox, with no WhatsApp/SMS/Telegram channel required. The API and its shapes are documented in
`docs/NOTIFICATIONS.md`.

Version `0.4.0` adds the first application monorepo scaffold (execution and dependency validation are still pending):

- `apps/web`: Next.js Arabic RTL landing page and server-rendered directory search page.
- `apps/api`: NestJS API with public directory and daily slot availability, transactional booking scaffold, user sessions, organization management, separate platform-admin review, and schedule management.
- `packages/contracts`: shared public booking request/response TypeScript contracts.
- `prisma/schema.prisma`: PostgreSQL data model draft, including separate platform administrator accounts and sessions.
- `prisma/booking-integrity.sql`: PostgreSQL integrity constraints, atomic capacity-allocation pattern, schedule overlap checks, and doctor-wide overlapping-slot exclusion. Booking-to-slot uses a composite service-aware relation.
- `infra/docker-compose.yml`: local PostgreSQL 17 and Redis 7 services.
- `product/`, `architecture/`, `planning/`, `ux/`, `quality/`: product and engineering decisions.

The API implements two booking paths:

1. `DIRECT`: requires a future open slot. Capacity is allocated with a conditional PostgreSQL `UPDATE` in the same transaction as booking, event, and outbox creation.
2. `REQUEST`: creates a `PENDING` request without consuming a slot. It requires a preferred date/time and must be confirmed by the provider later.

Both paths use a phone + idempotency-key uniqueness rule. Repeated requests return the existing booking result. Only services attached to active branches under verified organizations are returned by the public directory and accepted for booking. Doctor-linked offerings are shown only when the doctor profile is verified.

## Local setup

Requirements: Node.js 20.11+, npm 10+, Docker Desktop or Docker Engine with Compose.

```bash
# From repository root
cp .env.example .env
cp apps/web/.env.example apps/web/.env.local

docker compose -f infra/docker-compose.yml up -d
npm install
npm run db:validate
npm run db:generate
```

After reviewing the schema, create the first local migration:

```bash
npm run prisma:migrate --workspace @motobas/api -- --name init
```

Start the API and web app in separate terminals:

```bash
npm run dev:api
npm run dev:web
```

Local URLs:
- Web: `http://localhost:3000`
- API health: `http://localhost:4000/api/v1/health`
- Directory: `http://localhost:4000/api/v1/directory/services`

## Booking API

`POST /api/v1/bookings`

Send the required `Idempotency-Key` header and the request body (the body key remains a fallback for clients unable to set headers):

```json
{
  "branchServiceId": "00000000-0000-4000-8000-000000000000",
  "mode": "REQUEST",
  "patientName": "اسم المريض",
  "patientPhone": "+201000000000",
  "idempotencyKey": "client-generated-random-key-0001",
  "preferredStartAt": "2026-12-01T10:00:00.000Z"
}
```

For `DIRECT`, replace `mode` with `DIRECT` and provide `slotId`; do not send `preferredStartAt` unless it is informational. The slot must be open, future-dated, belong to the selected service, and have remaining capacity. A successful direct booking is `CONFIRMED`; a request booking is `PENDING`.

The current scaffold does not expose a public booking-management token or notification delivery. A random token hash is stored as a placeholder but is not yet connected to a patient self-service flow. Do not present a pending request as confirmed.

## Important limitations — not production-ready

- Dependency installation did not complete in the build environment; no successful `npm install`, TypeScript build, Prisma CLI validation, client generation, or database migration is claimed.
- PostgreSQL/Redis containers have not been started or integration-tested here.
- Organization sessions and membership role checks are scaffolded. Platform administrators use a separate account table, cookie, session table, and guard. Admin account provisioning is manual via `npm run admin:create`; no default credentials are shipped. Rate limiting, MFA, CSRF token strategy, admin security integration tests, and full branch-level role administration remain unimplemented.
- No rate limiting, bot protection, CAPTCHA, abuse monitoring, or public endpoint penetration test yet.
- Schedule rules, date exceptions, slot generation, and public daily availability are scaffolded. Provider confirmation/cancellation, rescheduling, slot blocking UI, and booking-management token delivery remain unimplemented.
- No outbox worker, WhatsApp/SMS provider, consent enforcement at dispatch, or delivery callbacks yet.
- No production secrets, backups, monitoring, deployment, or legal review.
- Doctor profiles cannot yet claim user accounts; account invitation and acceptance must be implemented before doctor self-service. No real provider or patient records are included. The geographic taxonomy and provider directory must be populated from verified sources, not fabricated seed data.

Do not expose public booking until rate limiting, privacy controls, provider verification, booking lifecycle endpoints, notification consent, and concurrency integration tests pass.


## Organization management API

All management endpoints require the `motobas_session` cookie obtained from `POST /api/v1/auth/login`.

- `POST /api/v1/organizations`: create an organization. The creator becomes its OWNER; status remains `UNVERIFIED`.
- `GET /api/v1/organizations/:organizationId`: OWNER/MANAGER overview.
- `POST /api/v1/organizations/:organizationId/branches`: OWNER/MANAGER creates a branch using a real `villageId` from the database.
- `POST /api/v1/organizations/:organizationId/branches/:branchId/doctors`: OWNER/MANAGER creates an unverified doctor profile; optional specialty IDs must already exist.
- `POST /api/v1/organizations/:organizationId/branches/:branchId/services`: OWNER/MANAGER creates a service offering. It is deliberately inactive until platform verification and activation.

New organizations, doctor profiles, and service offerings are not automatically published. There is no endpoint in this module that grants verification. Doctor-account linking is intentionally deferred to an invitation/claim flow to prevent managers from attaching arbitrary accounts.


## Platform administrator bootstrap

After installing dependencies, validating/generating Prisma Client, and applying migrations, set these values in the root `.env` file:

- `PLATFORM_ADMIN_EMAIL`
- `PLATFORM_ADMIN_PASSWORD` (minimum 16 characters)
- `PLATFORM_ADMIN_NAME`

Create the first administrator once:

```bash
npm run admin:create
```

The script refuses to overwrite an existing administrator and never prints the password. The admin login endpoint is `POST /api/v1/platform-admin/login`. The separate HttpOnly cookie is `motobas_admin_session`; do not share admin credentials with clinic accounts.

Platform admin endpoints:
- `GET /api/v1/platform-admin/dashboard`
- `GET /api/v1/platform-admin/review-queues`
- `POST /api/v1/platform-admin/organizations/:organizationId/review`
- `POST /api/v1/platform-admin/doctors/:doctorId/review`
- `POST /api/v1/platform-admin/organizations/:organizationId/branches/:branchId/activation`
- `POST /api/v1/platform-admin/organizations/:organizationId/branches/:branchId/services/:serviceId/activation`

Every review/activation requires a reason and writes an ADMIN audit event. Organization approval is separate from organization membership. Activating a branch requires a verified organization. Activating a service requires a verified organization, active branch, and verified linked doctor (when one is linked). The review queue currently displays a credential reference string only; secure document upload and evidence review are not implemented.

The platform admin scaffold is not production ready: MFA, login rate limiting, security event alerting, explicit CSRF protection, and automated authorization tests must be completed before deployment.


## Scheduling and availability

All schedule rule times are interpreted in `Africa/Cairo`. `weekday` uses JavaScript convention: `0` Sunday through `6` Saturday. Rules have effective date ranges; date exceptions either close the service for a date or replace that date's working window. Overnight shifts must be split into separate daily rules.

Manager endpoints (authenticated organization OWNER/MANAGER):
- `GET/POST /api/v1/organizations/:organizationId/branches/:branchId/services/:serviceId/schedule/rules`
- `DELETE /api/v1/organizations/:organizationId/branches/:branchId/services/:serviceId/schedule/rules/:ruleId`
- `POST /api/v1/organizations/:organizationId/branches/:branchId/services/:serviceId/schedule/exceptions`
- `POST /api/v1/organizations/:organizationId/branches/:branchId/services/:serviceId/schedule/slots/generate`
- `GET /api/v1/organizations/:organizationId/branches/:branchId/services/:serviceId/schedule/slots?from=YYYY-MM-DD&to=YYYY-MM-DD`

Public daily availability:
- `GET /api/v1/directory/services/:serviceId/slots?date=YYYY-MM-DD`

Slot generation is limited to 60 days per request and 5,000 attempted slots. Existing slot keys are idempotent; regeneration does not duplicate them. Changing a date exception closes previous unbooked slots for that date and regenerates replacement slots. Deactivating a rule closes its future unbooked slots; slots with bookings are closed to further booking but retain doctor identity.

Doctor identity is copied to availability slots. The PostgreSQL exclusion constraint `availability_slots_no_doctor_overlap` prevents overlapping slot intervals for the same doctor across separate service offerings. This constraint is included in `prisma/booking-integrity.sql` and must be applied after the baseline migration. It requires PostgreSQL `btree_gist` extension permission. If a doctor already has a conflicting slot, generation fails with a conflict instead of silently double-booking their time.

The generator creates appointment duration intervals and applies the configured buffer as the gap before the next slot. For example, a 20-minute appointment with a 10-minute buffer starts the next slot 30 minutes later. Group capacity remains represented by one slot row with `capacity` and `bookedCount`.

Timezone conversion and DST behavior still require integration tests against the target PostgreSQL deployment. Do not treat generated slots as a guarantee until the migration and exclusion constraint have been applied successfully.


## v0.5.0 — Booking lifecycle

This release adds provider confirmation, cancellation, rescheduling, and patient self-service lookup/cancellation through a high-entropy management token. The token is hashed in PostgreSQL and returned only in the initial successful booking response; an idempotent replay does not reveal it again. The client must deliver/store it securely and must not place it in analytics, logs, URLs, or referrer-bearing pages.

Lifecycle operations use conditional booking updates and slot counter updates inside PostgreSQL transactions. A failed reschedule rolls back both the destination allocation and the booking update. Provider endpoints require an authenticated session and an active OWNER, MANAGER, DOCTOR, or RECEPTION membership scoped to the organization/branch.

No WhatsApp/SMS provider is configured. Lifecycle events are written to the transactional outbox only; no external messages are sent. Cookie-authenticated provider endpoints still require a production CSRF control and rate limiting before exposure.

The patient management API is available, but a patient-facing manage-booking page/link handoff is not included in this release. The frontend must consume the one-time token from the original booking response and present a protected page that submits the reference/token in POST bodies (never query strings). Until that frontend work is complete, describe this as API-level self-service support, not a complete patient-facing link feature.

Stale-run guard proof note, 2026-12-15T01:32:15Z.

Guard note: ancestry proof run, 2026-12-15T01:41:22Z.
