# Product Requirements Document (PRD) v1.0

## 1. Product vision
Build a simple, trusted local healthcare discovery and booking platform for Motobas city and all villages in Motobas district. Patients should find nearby medical services and book with minimal friction. Providers should manage availability and bookings with minimal operational burden.

## 2. Product principles
1. Patient-first simplicity: search and booking must work without mandatory account registration.
2. Provider-first operations: common reception tasks should take very few steps.
3. Trust over listing volume: do not label a provider, address, price, or slot as verified unless it has been checked.
4. Geographic completeness, phased operational activation: include the full district in the directory, but activate online booking only when each provider's workflow and availability are reliable.
5. Minimize sensitive data: collect only what is required to coordinate a booking.
6. Arabic-first and mobile-first, with a data model that supports additional languages later.

## 3. Users and roles
- Patient/visitor: searches, views provider profiles, creates and manages bookings using a booking reference and verified contact method.
- Doctor: manages own profile, schedules, time off, booking requests, and bookings.
- Reception staff: manages bookings for explicitly assigned providers/branches; cannot access unrelated providers.
- Organization/branch manager: manages organization profile, branches, staff membership, provider associations, and service catalog.
- Platform administrator: verifies listings, moderates content, manages taxonomy and support cases, and reviews audit records.

A person may hold multiple roles. Authentication identity is separate from provider, doctor, and organization records.

## 4. Provider types and booking modes
### Doctors and clinics
- Search by specialty, provider name, village/area, branch, and available date.
- Display verified address, price where confirmed, consultation duration, and booking mode.
- Support direct booking only where schedule availability is actively maintained.
- Otherwise accept a booking request that requires confirmation.

### Medical laboratories
- Search by lab and service/test category.
- Display services and prices only when supplied and verified by the lab.
- Support appointment requests for in-branch service and home sample collection only when offered by the lab.
- Do not interpret test results or provide medical advice in MVP.

### Radiology centers
- Search by examination type and location.
- Appointment request/confirmation is the default until equipment, duration, preparation, and slot capacity are configured and validated.
- Display preparation instructions only when provided and approved by the center.

## 5. Patient experience requirements
- Browse without creating an account.
- Search by service/specialty, provider, village, and location.
- View provider profile, branch location, contact details, service list, price (if verified), and booking availability.
- Submit a booking using minimum required data: patient name, mobile number, selected service/provider, slot or preferred time, and any operationally necessary note.
- Receive a booking reference and clear status.
- View, cancel, or request a change using a secure booking-management link or verified contact flow.
- See whether a booking is confirmed or awaiting provider approval; never imply confirmation for a pending request.

## 6. Provider portal requirements
- Separate login for each staff member.
- Doctor and authorized staff can view the relevant booking calendar.
- Create a booking manually for telephone/walk-in requests.
- Confirm, reject, reschedule, cancel, check in, complete, and mark no-show according to permissions.
- Configure recurring working hours, appointment duration, buffers, capacity, holidays, and time off.
- Manage provider profile, branch association, and service availability according to role.
- All important changes record actor, timestamp, previous value, new value, and reason where applicable.

## 7. Booking rules
- Booking states: `PENDING`, `CONFIRMED`, `CHECKED_IN`, `COMPLETED`, `CANCELLED`, `NO_SHOW`, `EXPIRED`, `REJECTED`.
- Direct booking is permitted only against a current, provider-maintained availability slot.
- Request-based booking remains `PENDING` until accepted by authorized provider staff.
- Slot reservation and confirmation must be atomic and protected against concurrent requests.
- Use idempotency keys for booking submissions to prevent duplicates after retries or network interruption.
- A confirmed slot cannot be assigned to another booking where capacity is one.
- Group capacity is supported only when explicitly configured for the service/slot.
- Schedule edits must not silently invalidate confirmed bookings; require a conflict review and explicit resolution.
- Pending requests have a configurable response deadline and clear expiry behavior.
- Cancellation/rescheduling policies are configurable per provider and disclosed before submission.

## 8. Notifications
- Support official WhatsApp Business Platform and an SMS provider that supports Egyptian destinations and Arabic content.
- Notification events: request received, booking confirmed, rejected, rescheduled, cancelled, reminder, and operational change.
- Store provider, template/version, recipient, event, attempt count, provider message ID, status, timestamps, and failure code.
- Use queue-based asynchronous delivery with bounded retries and idempotency.
- Distinguish queued, accepted by provider, delivered (when delivery receipt exists), and failed.
- WhatsApp is preferred when the patient has provided valid consent and the channel is available; SMS is fallback or used according to user preference and operational policy.
- Never send diagnoses, test results, or unnecessary sensitive health details in ordinary SMS/WhatsApp messages.

## 9. MVP scope
### Included
- Public Arabic-first responsive website.
- Search and provider directory covering the full district.
- Provider profiles and branches.
- Doctor/clinic booking with direct and request-based modes.
- Basic lab and radiology listings and request workflows.
- Patient booking without mandatory account.
- Provider portal for doctor and reception staff.
- Admin verification and listing management.
- SMS/WhatsApp integration after provider selection and consent review.
- Basic audit trail, operational reporting, analytics events, backups, and monitoring.

### Excluded from MVP
- Electronic medical records and longitudinal patient charts.
- Diagnosis, triage, or AI medical recommendations.
- Prescription management.
- Online payments and refunds.
- Telemedicine/video consultations.
- Insurance claims.
- Lab result storage or delivery.
- Pharmacy ordering.
- Native Android/iOS applications.

## 10. Non-functional requirements
- Mobile-first responsive layout and accessible Arabic RTL UI.
- Server-side validation and authorization for every protected operation.
- HTTPS in all environments outside local development.
- Secure password hashing; rate limiting; secure session/token lifecycle; CSRF protection where applicable.
- Tenant/organization scoping on every provider-side data query.
- Database constraints for booking integrity.
- Backups with tested restore procedures.
- Error monitoring and structured logs without sensitive payload leakage.
- Performance budgets to be defined and tested before launch.
- Privacy notices, consent records, retention/deletion rules, and legal review before production processing of health data.

## 11. Proposed acceptance targets (not yet achieved)
- At least 90% completion in moderated usability tests for the core booking task.
- Median successful booking completion under 90 seconds in usability testing.
- Zero double-bookings in concurrency tests for single-capacity slots.
- At least 99.5% successful booking API operations in controlled pre-launch tests, excluding user validation errors and external provider outages.
- Notification delivery measured separately by channel and provider; do not promise delivery where provider receipts are unavailable.

## 12. Launch strategy
- Geographic directory coverage: all Motobas city and villages from launch.
- Booking activation: only providers with verified profiles, operational owner, agreed booking workflow, and maintained availability.
- Start with a controlled cohort of doctors/clinics; onboard labs and radiology with service-specific request workflows; enable direct slot booking only after operational validation.
- Expand based on completed bookings, provider response time, cancellation/no-show rates, repeat usage, and acquisition cost.
