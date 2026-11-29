# System Architecture v1.0

## 1. Architecture style
Use a modular monolith for the initial product. Keep domain modules separated behind explicit application services and API boundaries. Avoid microservices until scale, team structure, or independent deployment needs justify them.

## 2. Proposed stack
- Web: Next.js + TypeScript.
- Backend: NestJS + TypeScript.
- Database: PostgreSQL.
- ORM/migrations: Prisma (with reviewed SQL migrations for advanced constraints where needed).
- Background jobs: Redis + BullMQ.
- API: REST, versioned under `/api/v1`.
- UI: accessible Arabic RTL, mobile-first component system.
- Maps: provider abstraction; select Google Maps or OpenStreetMap after coverage, licensing, and cost evaluation.
- Messaging: adapters for official WhatsApp Business Platform and Egyptian SMS provider.

## 3. Domain modules
1. Identity & Access: users, authentication, roles, permissions, memberships.
2. Organizations & Branches: clinics, labs, radiology centers, branch addresses.
3. Provider Directory: doctors, specialties, profiles, verification, taxonomy.
4. Service Catalog: medical services, tests, radiology examinations, prices, preparation metadata.
5. Scheduling: recurring schedules, exceptions, time off, capacity, availability generation.
6. Booking: booking lifecycle, concurrency protection, idempotency, rescheduling, cancellation.
7. Notifications: templates, preferences, consent, queue, provider adapters, delivery logs.
8. Reviews: verified-visit reviews and moderation (may be deferred from first public release).
9. Administration: provider verification, content moderation, support, audit, reporting.

## 4. High-level request flow
Patient browser -> Next.js web app -> NestJS API -> domain service -> PostgreSQL.
Booking events -> transactional outbox -> BullMQ worker -> WhatsApp/SMS adapter -> provider webhook/status update -> notification log.

## 5. Booking integrity
- Use a database transaction for availability check and booking write.
- Enforce database-level uniqueness/exclusion rules for exclusive slots; application-only checks are insufficient.
- For generated time slots, persist slot inventory or use a transaction-safe reservation model.
- Use idempotency keys scoped to patient/contact and operation.
- Use row-level locking or serializable transaction strategy for contested capacity, selected and tested against expected workload.
- Store all timestamps in UTC; store provider timezone (Africa/Cairo) and render local time consistently. Egypt daylight-saving transitions must be covered by tests.
- Do not treat a message send as the booking transaction. Commit booking first, then enqueue notification through an outbox pattern.

## 6. Security and privacy
- Enforce organization/branch scoping in backend services, not just UI.
- Use least-privilege RBAC and explicit membership relationships.
- Separate public profile data from private patient booking data.
- Minimize health-related data collection in MVP.
- Encrypt data in transit; encrypt sensitive fields at rest where appropriate and supported by key management.
- Use secure password hashing (Argon2id or equivalent), rate limits, secure cookies, MFA for privileged administrators where feasible.
- Maintain immutable audit events for privileged and booking lifecycle changes.
- Define retention, deletion, breach response, processor contracts, and consent flows with Egyptian legal counsel before production launch.

## 7. Reliability and operations
- Background jobs must be retryable and idempotent.
- Notification failure must not roll back a committed booking.
- Monitor API errors, booking conflicts, queue lag, notification failure rates, and database health.
- Automated backups plus periodic restore drills.
- Separate local, staging, and production environments; secrets must not be committed to source control.
- Use CI checks: lint, typecheck, unit tests, integration tests, migration checks, dependency scanning.

## 8. Deployment approach
Begin with a managed PostgreSQL database, managed application runtime/container hosting, and managed Redis where practical. Keep infrastructure configuration reproducible. Select the final vendor after comparing Egypt latency, regional hosting, data-processing terms, support, and cost.

## 9. Explicit non-goals for MVP
No microservices, no native mobile apps, no medical records, no diagnosis/triage, no online payments, no video consultations, and no lab-result repository.
