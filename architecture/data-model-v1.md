# Logical Data Model v1.0

This is a logical model, not the final physical schema. Field types, indexes, retention rules, and constraints must be validated during schema design.

## Identity and access
- `users`: authentication identity; phone/email, password hash or external identity, status, timestamps.
- `patient_profiles`: patient-facing profile linked optionally to a user; minimal personal data.
- `roles`, `permissions`, `role_permissions`: authorization catalog.
- `organization_memberships`: user-to-organization/branch membership, role, status, scope.
- `staff_profiles`: optional staff details.

## Organizations and locations
- `organizations`: legal/business provider entity and type (clinic, laboratory, radiology center, individual practice).
- `branches`: physical service locations belonging to an organization.
- `addresses`: structured address, village/district/governorate, coordinates, directions text.
- `villages`, `districts`, `governorates`: controlled geographic taxonomy.
- `organization_verifications`: verification state, evidence reference, reviewer, timestamps.

## Doctors and services
- `doctors`: professional identity/profile; separate from login user.
- `doctor_organization_links`: doctor-to-organization/branch association, role, active dates.
- `specialties`: controlled specialty taxonomy.
- `doctor_specialties`: many-to-many relation.
- `medical_services`: service catalog with service type and operational metadata.
- `branch_services`: services offered at a branch, duration/capacity/booking mode.
- `service_prices`: price history, currency, effective dates, verification source.

## Scheduling
- `schedules`: recurring working rules for a provider/service/branch and weekday/time range.
- `schedule_exceptions`: one-off changes and closures.
- `time_off`: provider/staff/branch unavailability.
- `availability_slots`: optional persisted slot inventory with capacity and remaining capacity; use only if selected scheduling design requires it.

## Bookings
- `bookings`: public reference, patient contact snapshot, provider/service/branch, start/end, status, source, booking mode, idempotency key.
- `booking_events`: append-only lifecycle and change history, actor, old/new values, reason, timestamp.
- `booking_assignments`: optional association to specific doctor/resource when service requires it.
- `booking_cancellation_reasons`: controlled cancellation reasons where useful.

## Notifications and consent
- `notification_preferences`: patient channel preferences.
- `consent_records`: purpose, channel, policy version, consent state, timestamp, source.
- `notification_templates`: approved template identifier and language/version.
- `notification_outbox`: events awaiting delivery.
- `notification_logs`: provider, destination, status, provider message ID, retries, timestamps, failure details.

## Quality and administration
- `reviews`: review linked to a completed/verified booking, moderation state.
- `audit_logs`: actor, action, entity, entity ID, timestamp, request metadata; avoid storing secrets or full sensitive payloads.
- `admin_cases`: verification/support/moderation cases.

## Key relationships
- One organization has many branches.
- One branch has one address and many offered services.
- One doctor may link to multiple organizations and branches.
- One organization has many staff memberships.
- One user may have multiple memberships and roles.
- One booking references one patient contact, one service, one branch, and optionally one doctor/resource.
- One booking has many immutable booking events and notification records.

## Integrity requirements
- Unique normalized phone constraints where applicable, with country code normalization.
- Unique public booking reference.
- Idempotency key uniqueness within a defined scope.
- Prevent overlapping exclusive bookings for the same provider/resource.
- Referential integrity for all provider/branch/service relationships.
- Index public search fields and booking lookup fields; review indexes with query plans.
