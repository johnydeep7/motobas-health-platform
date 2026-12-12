# Implementation Backlog v1.0

Priority labels: P0 = launch blocker, P1 = MVP, P2 = post-MVP.

## Epic A — Foundation and design
- P0: Confirm product requirements, terminology, and service-specific workflows.
- P0: Create Arabic RTL design system and mobile-first wireframes.
- P0: Define API contracts and logical/physical database schema.
- P0: Define privacy notice, consent purposes, retention, and legal review checklist.

## Epic B — Identity and access
- P0: Patient booking without mandatory account.
- P0: Provider/staff authentication.
- P0: Organization and branch membership with RBAC.
- P0: Secure password reset and session lifecycle.
- P1: Admin MFA and staff invitation workflow.

## Epic C — Directory
- P0: Organization, branch, doctor, specialty, and service records.
- P0: Village/area taxonomy for Motobas district.
- P0: Provider verification workflow.
- P1: Search/filter by service, specialty, village, and availability.
- P1: Map and directions integration.

## Epic D — Scheduling and booking
- P0: Recurring schedules, exceptions, and time off.
- P0: Direct booking for verified live availability.
- P0: Request-based booking with configurable response deadline.
- P0: Atomic slot allocation, database constraints, and idempotency.
- P0: Reception-created telephone bookings.
- P0: Booking state machine and immutable event history.
- P1: Cancellation/rescheduling policies and patient self-service flow.

## Epic E — Provider portal
- P0: Doctor calendar and booking list.
- P0: Reception workflow for create/confirm/reschedule/cancel/check-in.
- P0: Provider profile and schedule management.
- P1: Multiple branches and delegated staff management.

## Epic F — Laboratories and radiology
- P1: Laboratory service catalog and request workflow.
- P1: Home sample collection request when offered.
- P1: Radiology examination catalog and request workflow.
- P1: Preparation instructions supplied and approved by provider.
- P2: Direct capacity-based scheduling for labs/radiology after operational validation.

## Epic G — Notifications
- P0: Notification event model and outbox.
- P0: SMS provider adapter and delivery logging.
- P0: Official WhatsApp Business adapter, approved templates, and consent handling.
- P0: Retry, deduplication, fallback, and failure visibility.
- P1: Reminder scheduling and provider notification preferences.

## Epic H — Administration and operations
- P0: Provider verification and moderation dashboard.
- P0: Audit trail for sensitive actions.
- P0: Backups, monitoring, structured logs, and error tracking.
- P0: Terms, privacy, consent, and support processes.
- P1: Analytics dashboard for bookings and provider response performance.

## Release gates
1. No public listing without minimum verification status and last-reviewed date.
2. No direct booking until provider availability is maintained and tested.
3. No production messaging until consent, templates, provider contracts, and delivery callbacks are validated.
4. No launch with unresolved double-booking or tenant-isolation defects.
5. No collection of medical records/results in MVP.
