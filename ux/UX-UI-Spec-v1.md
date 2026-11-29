# UX/UI Specification v1.0

## 1. Design direction
- Product language: Arabic first; all primary layouts use RTL.
- Layout: mobile-first, responsive, usable on low-to-mid-range Android phones.
- Visual direction: calm, clinical, trustworthy; restrained blue/teal palette, high contrast, no decorative clutter.
- Primary objective: help a patient find a suitable service and complete a booking with minimal typing.
- Provider objective: let reception staff process the next booking from one operational screen.
- Accessibility: semantic headings, keyboard focus, large touch targets (minimum 44x44 CSS px), visible labels, error text not conveyed by color alone.

## 2. Navigation model
### Public patient site
1. Home
2. Search results
3. Provider/service profile
4. Booking flow
5. Booking status/manage booking
6. Help/contact

Primary navigation should not exceed four visible items on mobile. Search remains the dominant action.

### Provider portal
1. Today
2. Calendar
3. Booking requests
4. Services and schedule
5. Profile / branch settings

Staff see only features granted by organization membership. Doctor and reception interfaces share components but differ by permissions.

### Admin portal
1. Verification queue
2. Organizations and branches
3. Doctors and services
4. Taxonomy and locations
5. Support and audit

## 3. Patient journeys
### Journey A — Find a doctor and book a confirmed slot
1. Open home page without login.
2. Search by specialty, doctor name, or service.
3. Select village/area or use current location only if user explicitly grants it.
4. Apply filters: date, provider type, price range (only where verified), distance (only when location is available).
5. Open profile and review verification label, branch address, price, consultation duration, and available slots.
6. Select a slot marked as available for direct booking.
7. Enter patient name and mobile number; optional note must be operational, not a medical history field.
8. Review booking summary and privacy/communication choices.
9. Submit once; show booking reference and confirmed status only after API success.
10. Send confirmation via consented channel(s).

### Journey B — Request a booking requiring provider confirmation
1. Select a provider/service without verified live availability.
2. Choose a preferred date/time or one of the suggested windows.
3. Submit minimal contact details.
4. Show `طلبك قيد المراجعة` and a reference; do not show `تم تأكيد الحجز`.
5. On approval, notify the patient with the confirmed time. On rejection/expiry, show the reason where supplied and a next step.

### Journey C — Manage booking without an account
1. Patient opens secure management link or requests an OTP using booking reference + mobile.
2. Verify possession of the mobile number.
3. Display only the booking summary necessary for management.
4. Permit cancellation/reschedule only within provider policy.
5. Record action and notify provider.

## 4. Patient screen specifications
### Home
- Search field with examples: `اسم الطبيب أو التخصص أو الخدمة`.
- Location selector: `مطوبس المدينة` plus verified villages from the managed location directory.
- Four service entry points: doctors/clinics, laboratories, radiology, all services.
- Shortcuts to common specialties must be driven by actual search/booking data after launch; do not invent popularity rankings.
- Explain booking statuses and how the service works.

### Search results
- Cards show: provider/service name, type, specialty or service category, village/area, verified address indicator, verified price if available, booking mode, next available time only when backed by live availability.
- Filters are progressive: show core filters first; advanced filters behind a control.
- Never rank paid placements as organic relevance without a clear `إعلان` label.
- Empty state offers broader area/service choices, not fabricated results.

### Provider profile
- Display only verified/approved claims: name, specialty, professional credentials where verified, organization, branch, address, phone, price, hours, service list.
- Show last verification/review date internally; expose a trust indicator to patients.
- Prominent booking action; phone/WhatsApp contact secondary.
- Clearly distinguish direct availability from request-only booking.

### Booking form
- Fields: patient name, mobile number, selected slot/preferred window, optional short operational note.
- No mandatory account, national ID, date of birth, diagnosis, or medical history in MVP.
- Consent for service messages is separate from marketing consent.
- Preserve entered data on recoverable validation/network errors.
- Disable duplicate submit while request is in flight; API idempotency remains mandatory.

### Booking confirmation/status
- Prominent reference and status.
- Provider, branch, service, date/time, address, cancellation policy.
- Pending state includes expected response window and says it is not yet confirmed.
- Provide add-to-calendar only after confirmed booking (future enhancement).

## 5. Provider and reception journeys
### Daily operations screen
- Default view: today, current branch, provider filter if authorized.
- Top summary: pending requests, confirmed today, checked-in, remaining capacity (only if configured).
- Main list grouped by time; one-tap actions for confirm, reject, check-in, complete, no-show, cancel, reschedule according to permission.
- Search by patient name or booking reference; mask phone numbers in list where practical.
- Create telephone/walk-in booking with the same availability validation as public booking.

### Schedule setup
- Guided setup: choose branch/service -> days -> start/end -> appointment duration -> buffer -> capacity -> booking mode.
- Preview generated slots before activation.
- Exceptions/time off are separate from recurring weekly hours.
- Editing a schedule that intersects confirmed bookings triggers a conflict review; no silent cancellation.

### Staff access
- Each staff member has an individual account.
- Manager invites staff and assigns branch/provider scope.
- Revoke access immediately when employment ends.
- Audit log records actor and before/after values for important actions.

## 6. Service-specific UX
### Doctors/clinics
- Direct slot booking only for actively maintained schedules.
- Request booking where availability is not live.
- Doctor may practice at multiple branches; branch and schedule must be explicit.

### Laboratories
- Search by lab, test/service category, branch, and home collection availability.
- MVP uses appointment/request workflow; do not present unverified test prices or turnaround times.
- No test-result upload, interpretation, or storage in MVP.

### Radiology
- Search by examination type and branch.
- Request workflow by default; show preparation instructions only when approved by center.
- Do not infer equipment availability or appointment duration.

## 7. Arabic content and interaction rules
- Use plain Egyptian-friendly Modern Standard Arabic; avoid medical jargon where a common phrase exists.
- Use Arabic-Indic or Western numerals consistently based on usability testing; support phone entry in international format.
- Dates display in `Africa/Cairo` local time; API timestamps remain UTC.
- Every status has text plus visual treatment.
- Confirm destructive actions and ask for a reason for provider-side cancellation/rejection when operationally appropriate.
- Do not use color alone to indicate availability or booking state.

## 8. Design tokens (initial)
- Spacing scale: 4, 8, 12, 16, 24, 32 px.
- Content width: 1120–1200 px desktop; mobile gutters 16 px.
- Border radius: 8–12 px for controls/cards.
- Body text: 16 px minimum for primary mobile content.
- Primary button height: 48 px mobile.
- Form labels remain visible; placeholders are examples, not labels.
- Motion is subtle and respects reduced-motion preference.

## 9. UX acceptance tests
1. A first-time patient can find a listed doctor and submit a booking without account creation.
2. A pending request is never presented as confirmed.
3. A patient can identify the village/branch and address before submitting.
4. A reception user can create a telephone booking from the daily screen without changing pages repeatedly.
5. A user with no permission cannot see or alter another branch's bookings.
6. A failed notification does not hide or roll back the booking result.
7. Core flows are usable at 360 px viewport width and with keyboard navigation.
8. Usability testing includes participants from Motobas city and villages and users with limited digital literacy.

## 10. Out of scope for MVP UX
- Patient medical records, prescriptions, test results, diagnosis, triage, telemedicine, payments, loyalty points, and native mobile apps.


## Patient booking management — v0.6.0

Route: `/manage-booking`. The patient enters the public booking reference and the one-time management token received in the initial booking response. Both values are sent only in JSON POST bodies to the lookup/cancel endpoints. Never include the token in a URL, browser history, analytics, or referrer. The page displays booking status and confirmed time only; PENDING is explicitly described as awaiting provider confirmation. Cancellation requires a deliberate confirmation action. The page is `no-store` and uses a no-referrer policy.
