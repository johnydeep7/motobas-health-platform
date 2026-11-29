# Decisions and Open Items

## Decisions captured from the product owner
1. Launch geography: Motobas city and all villages in Motobas district, Kafr El-Sheikh.
2. Provider scope: doctors, clinics, medical laboratories, radiology centers.
3. Product approach: responsive, mobile-first web platform; native apps later.
4. Patient booking: no mandatory registration.
5. Booking mode: direct when availability is verified; manual request when confirmation is required.
6. Booking operations: doctor and authorized reception staff can manage bookings.
7. Communications: SMS and WhatsApp.
8. Product principle: ease for patients and providers is a primary design constraint.
9. Technical direction: Next.js, NestJS, PostgreSQL, Prisma, Redis/BullMQ; modular monolith.
10. UX direction: Arabic-first RTL, patient booking with minimum fields, provider daily-operations screen, progressive disclosure.
11. Booking transaction: direct bookings allocate capacity atomically; pending requests do not consume capacity until accepted.
12. Authentication: separate user accounts for provider/staff; patient account is optional; booking management requires a secure verified access flow.

## Proposed defaults that still require validation
- WhatsApp preferred only when the patient has consented and the channel is available; SMS fallback or preference-based.
- Direct booking initially limited to providers with actively maintained schedules.
- Labs and radiology start with request-based workflows; direct capacity-based scheduling later.
- No online payment in MVP.
- No medical records, diagnosis, prescriptions, or results storage in MVP.
- Public brand name and domain remain undecided; repository codename is temporary.
- Provider request-response SLA and pending expiry duration must be agreed with pilot providers.
- Cancellation and no-show policies must be configured per provider and disclosed before booking.

## Required validation before production
- Field survey of providers, operating hours, actual booking practices, prices, and active status.
- Patient interviews across city and villages, including users with limited digital literacy.
- Verification process for physician credentials and facility licensing.
- Legal review of Egypt's Personal Data Protection Law and health-data processing obligations.
- Select SMS and WhatsApp providers after checking Egypt coverage, Arabic support, pricing, templates, delivery receipts, contracts, and data processing terms.
- Confirm map provider coverage, terms, and cost.
- Define hosting/data residency and incident-response requirements.
- Validate Prisma schema and SQL constraints using the pinned toolchain before creating the first production migration.
