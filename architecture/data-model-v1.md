# Data model (physical schema)

**Generated from the code on 2026-12-13, at commit `ee759634`, and updated the same day for `homepage_settings`, which landed in #102 (commit `0ade383`).** Source of truth: `prisma/schema.prisma` (57 models) and the 37 SQL migrations under `prisma/migrations/`, which between them create 57 tables and 55 foreign keys. The table names below are the real names in PostgreSQL; the Prisma model name is given in brackets only where it differs.

This replaces the earlier v1.0 logical model, which described a design that was never built. What was wrong in it is listed at the end, so nobody reintroduces it.

**How to tell this page has gone stale.** It is only true for the commit above. Against a later tree, these three counts should still read 57, 57 and 55:

```
grep -c '^model ' prisma/schema.prisma
grep -rho 'CREATE TABLE [^(]*' prisma/migrations | sed 's/CREATE TABLE //;s/"//g' | sort -u | wc -l
grep -rho 'CONSTRAINT "[a-z_]*_fkey"' prisma/migrations | sort -u | wc -l
```

If any of them changed, a table or a foreign key was added, dropped or renamed, and this page needs the same edit in the same commit.

## Identity and access

- `users` [User] — everyone who signs in: clinic owners, managers, doctors and reception staff. Holds a phone or an email (at least one), an Argon2 password hash, `status` (ACTIVE / INVITED / SUSPENDED) and `password_change_required`, which is set when an admin hands over a password. Patients do not sign in and have no row here: a patient exists as a `patient_profiles` row, and a booking carries its own name and phone. Links to `auth_sessions`, `refresh_tokens`, `device_tokens`, `organization_memberships`, `doctor_profiles` (0..1), `patient_profiles` (0..1), `audit_logs` (as actor), `staff_notification_reads`, `directory_claims`, `booking_consents` (as the person who attested).
- `auth_sessions` [AuthSession] — one browser session for a staff or owner sign-in. Only the SHA-256 of the token is stored; 12 hours; revoked on logout; `family_id` ties a session to its refresh chain. Links to `users` (deleted with the user).
- `refresh_tokens` [RefreshToken] — rotating refresh tokens for the native app. Presenting a token that was already rotated revokes the whole family. Links to `users`.
- `patient_profiles` [PatientProfile] — the patient record behind a booking that has an account. Optional by design: a booking carries its own name and phone snapshot. Links to `users` (0..1, set to null if the user is deleted) and `bookings`.
- `phone_verifications` [PhoneVerification] — one phone verification attempt: code hash, attempt count, expiry, and the short-lived token issued on success. Phone verification is switched off at the moment; the table is what it comes back to. No foreign keys: the phone number is the key.
- `platform_admins` [PlatformAdmin] — the platform owner's own account, a separate identity from `users` so that the person who runs the platform is never a clinic member. Holds the TOTP secret, when it was proven, and the last accepted counter so a code cannot be replayed. Links to `platform_admin_sessions`, `platform_admin_recovery_codes`, `platform_admin_login_challenges`, `platform_admin_device_tokens`, `platform_admin_push_subscriptions` (all deleted with the admin).
- `platform_admin_sessions` [PlatformAdminSession] — administrator web sessions; hashed token, expiry, revocation.
- `platform_admin_recovery_codes` [PlatformAdminRecoveryCode] — ten single-use codes, hashed, handed out once at enrolment: the way back in when the phone is lost.
- `platform_admin_login_challenges` [PlatformAdminLoginChallenge] — the half-finished sign-in between the password step and the code step: short-lived, single use, attempt-limited.
- `platform_admin_device_tokens` [PlatformAdminDeviceToken] — a phone registered for the owner's alerts. It receives "a message arrived", never the message itself.
- `organization_memberships` [OrganizationMembership] — who may act for which facility and in what role: OWNER / MANAGER / DOCTOR / RECEPTION / STAFF, with INVITED / ACTIVE / REVOKED. A row with `branch_id` limits the member to that branch; a null one is clinic-wide. Links to `users`, `organizations` and `branches`; the branch link is composite on (id, organization_id), so a membership can never point at a branch belonging to another clinic.

## Geography

Three tables, one chain: `villages` → `districts` → `governorates`. Arabic name on each, optional English name on the top two.

- `governorates` [Governorate] — the top level; Mutubas sits in Kafr El Sheikh.
- `districts` [District] — one level down. Links to `governorates`.
- `villages` [Village] — the level a facility is actually placed at. Links to `districts`; referenced by `branches`.

## Facilities

- `organizations` [Organization] — the legal or business entity behind one or more places. Holds name, type (CLINIC, LABORATORY, RADIOLOGY, INDIVIDUAL_PRACTICE, PHARMACY, HOSPITAL, MEDICAL_COMPLEX, OPTICS, MEDICAL_SUPPLIES), the clinic-written introduction, logo, verification state (UNVERIFIED / PENDING / VERIFIED / REJECTED / SUSPENDED) with its dates, `is_featured` (pinned to the top of results, and labelled «إعلان» only while the FEATURED_PLACEMENT switch is on), and `payment_destination` (CLINIC or PLATFORM). Links to `branches`, `organization_memberships`, `directory_listings`, `directory_claims`, `staff_notifications`, `facility_submissions`, `payment_accounts`.
- `branches` [Branch] — one physical place of an organization: address line, directions text, optional point, phone, the photo links the clinic pasted itself, and `is_active`. Links to `organizations` and `villages`; and from it `branch_services`, `doctor_organization_links`, `organization_memberships`, `branch_hours`, `branch_photos`, `facility_items`, `facility_offers`, `staff_notifications`, `facility_submissions`.
- `branch_hours` [BranchHours] — the opening hours a clinic publishes for one branch: weekday 0 = Sunday to 6 = Saturday, times as Cairo wall-clock "HH:MM". A weekday with no row is a day the clinic has not described, not a day it is closed. Links to `branches` (deleted with the branch).
- `branch_photos` [BranchPhoto] — photos a facility uploaded for its own page. The bytes live in the database because the platform runs on free hosting with no file storage, and the public page reads them from a cacheable endpoint. A browser-made thumbnail sits beside each one, and `is_cover` marks the single photo the search card shows. Links to `branches` (deleted with the branch).
- `facility_items` [FacilityItem] — the facility's own catalogue: a product a pharmacy sells, a department in a complex, an extra item a clinic offers. Deliberately not bookable: an item has no schedule. Holds price and currency, `is_available` (shown as «متوفر» or «غير متوفر»), `is_visible` (hidden without being deleted), a free-text group and a position. Links to `branches` (deleted with the branch).
- `facility_offers` [FacilityOffer] — a promotion the facility publishes on its page, with optional start and end dates; an offer past its end date stops showing. Links to `branches` (deleted with the branch).
- `facility_submissions` [FacilitySubmission] — what a facility filled in about itself and sent for review: the proposed payload, the owner's corrected version when he changed something, the facility's note, and the decision. Nothing in the payload reaches a public page until the owner approves; approving copies the values into the live tables, and that copy is the only path that publishes. Links to `organizations` and `branches`.

## Doctors, services and scheduling

- `doctor_profiles` [DoctorProfile] — a doctor's professional identity, separate from the login: full name, bio, credential reference, default appointment length (20 minutes) and verification state. Links to `users` (0..1), `specialties`, `doctor_organization_links`, `branch_services`, `availability_slots`.
- `specialties` [Specialty] — the controlled specialty list, Arabic name and optional English.
- `doctor_specialties` [DoctorSpecialty] — the many-to-many join between doctors and specialties, keyed on both columns.
- `doctor_organization_links` [DoctorOrganizationLink] — which doctor works at which branch, with an active flag.
- `medical_services` [MedicalService] — the catalogue of what a place can offer: name, category (CONSULTATION / LAB_TEST / RADIOLOGY_EXAM / OTHER), description, active. Links to `branch_services`.
- `branch_services` [BranchService] — one service as one branch offers it, and the row a booking actually points at: booking mode (DIRECT, REQUEST or CONTACT_ONLY), duration, buffer, capacity, home collection, preparation instructions, price with the date it was last verified, whether online payment is accepted, and an optional doctor. Links to `branches`, `medical_services`, `doctor_profiles`, `schedule_rules`, `schedule_exceptions`, `availability_slots`, `bookings`.
- `schedule_rules` [ScheduleRule] — the recurring weekly rule behind the slots: weekday, start and end time, effective from and to, active. Links to `branch_services`.
- `schedule_exceptions` [ScheduleException] — one date that differs from the rule: closed, or different hours, with a reason. Links to `branch_services`.
- `availability_slots` [AvailabilitySlot] — the generated inventory a patient picks from: start and end, capacity, booked count, status (OPEN / BLOCKED / CLOSED). `slot_key` makes regeneration idempotent, so running the generator twice cannot double a day. Links to `branch_services`, `doctor_profiles` (optional) and `bookings`.

## Booking and payment

- `bookings` [Booking] — the appointment itself. Holds the public reference the patient quotes, the name and phone snapshot taken at booking time (a booking needs no account), the branch and service, an optional slot, status (PENDING / CONFIRMED / CHECKED_IN / COMPLETED / CANCELLED / NO_SHOW / EXPIRED / REJECTED), mode, source (WEBSITE / PHONE / WALK_IN / ADMIN), preferred and confirmed times, an operational note, the idempotency key, the manage-token hash and its expiry, a cancellation reason, an expiry for a pending request, and the payment method. Links to `patient_profiles` (optional), `branch_services`, `availability_slots`, `payments`, `booking_events`, `notification_logs`, `staff_notifications`, `patient_push_subscriptions`, `booking_consents`.
- `booking_events` [BookingEvent] — append-only history of what happened to a booking: event type, old and new status, reason, the actor (a user or a platform admin) and metadata. Nothing updates or deletes these. Links to `bookings`.
- `booking_consents` [BookingConsent] — the patient's agreement to the booking notice, kept so it can be produced later: the version, the exact Arabic text that was on screen, its SHA-256, the channel (WEBSITE or PHONE), who attested it, and when. One row per booking, written in the same transaction as the booking. A staff phone booking has none, because the patient never saw the page. Links to `bookings` and `users` (the attesting staff member).
- `patient_push_subscriptions` [PatientPushSubscription] — one browser that asked to be reminded about one booking. Free and self-hosted: the reminder goes through the browser's own push service, so no SMS or WhatsApp account is needed. The row belongs to the booking, not to an account, and dies with it. It records which appointment instant was already reminded for, evening and hour, so a reschedule reminds again and a repeat never does. Links to `bookings`.
- `payments` [Payment] — one payment attempt for a booking: provider, provider reference, destination, amount in the currency's minor unit (piastres for EGP), currency, status (PENDING / PAID / FAILED / EXPIRED / REFUND_DUE / REFUNDED), expiry and when it was paid. Links to `bookings` (deleted with the booking).
- `payment_accounts` [PaymentAccount] — a facility's own payment-provider account: provider, public key, encrypted secret and HMAC secret, and the integration ids. Links to `organizations`.

## Directory

The directory is information only, and deliberately separate from `organizations`: a place can be listed before anyone claims it.

- `directory_listings` [DirectoryListing] — a place collected from public sources: hospitals, pharmacies, doctors, family health units. Holds name, kind, specialty, village name, address text, optional point, phone, the sources it came from, a per-field status, recorded conflicts, an hours note and when those hours were last checked, verification state and who verified it, and `is_featured` (same «إعلان» rule as organizations). It is not bookable and never public until VERIFIED. Links to `directory_listing_hours`, `directory_claims`, and `organizations` (optional: the facility that claimed it).
- `directory_listing_hours` [DirectoryListingHours] — published hours for a directory place: one row per open window, or one row for a day known to be closed, with `ends_next_day` for a window that runs past midnight. A weekday with no row is a day nobody published, which the pages show as unknown rather than closed. Links to `directory_listings`.
- `directory_claims` [DirectoryClaim] — a place owner asking to take over its page. Holds the claimant's contact details, the place's phone as they gave it, the specialty the page showed when the claim was made, their message, a hash of the visitor address, and the decision. Approving it creates the organisation (PENDING), the branch and the owner membership, and links them; nothing is linked or published before that. Links to `directory_listings`, `organizations`, `users`.

## Notifications and messages

- `notification_outbox` [NotificationOutbox] — the event queue. One row per thing that happened: event key and type, the aggregate it belongs to, the payload, when it becomes available, attempts and the last error. It is written in the same transaction as the change that caused it, and the dispatcher reads it. No foreign keys: the payload carries the identifiers.
- `notification_logs` [NotificationLog] — the older per-message delivery log: channel, status, masked destination, provider message id, attempts, failure code. Nothing writes it now; the outbox and `staff_notifications` took over. Rows are scrubbed when an account is deleted.
- `staff_notifications` [StaffNotification] — one thing a clinic's staff should see in their in-app bell, such as a new booking for their branch. Written once per outbox event key, so replaying the outbox cannot duplicate it. Carries the branch (a branch-scoped member sees only theirs, a clinic-wide member sees all) and the booking, plus the Arabic title and body built by the API so every client shows the same words. Links to `organizations`, `branches`, `bookings`.
- `staff_notification_reads` [StaffNotificationRead] — per-staff read state for those notifications. Links to `staff_notifications` and `users`.
- `device_tokens` [DeviceToken] — staff phones registered for push.
- `consent_records` [ConsentRecord] — consent by purpose (SERVICE_MESSAGES / MARKETING), channel, policy version and source. Nothing writes it today; it is deleted when a booking's account is deleted.
- `telegram_links` [TelegramLink] — phone to Telegram chat id. Only the Telegram adapter touches it, and Telegram is not the channel the platform runs on.
- `inbound_messages` [InboundMessage] — one row per submission from /contact or /partner: kind (CONTACT / PARTNER), name, normalised phone, city, partner type, topic, message, status (NEW / READ / ANSWERED / CLOSED / SPAM), the owner's note, a spam score and reason. The admin inbox reads and answers from here, so a message is never only in an email.

## Admin, analytics and audit

- `platform_admin_push_subscriptions` [PlatformAdminPushSubscription] — one browser the owner switched booking alerts on in. Same free Web Push path as the patient reminders. Keeps the last attempt and the push service's answer, so the panel can say plainly whether the phone really rang.
- `security_events` [SecurityEvent] — failed logins, locked accounts and refused requests, counted per route, address hash and minute. Read by the admin panel, the daily digest and the security watch. No patient data and no raw address.
- `audit_logs` [AuditLog] — who did what to which entity, with a reason and metadata, written by admin and staff actions. Links to `users` (the actor, when it was a person).
- `analytics_events` [AnalyticsEvent] — privacy-safe counters: page views, place views, contact taps, the booking funnel steps, and the channel a visit came from so a visit that starts in a WhatsApp group and books later is still counted for WhatsApp. No patient identity and no booking detail.
- `announcements` [Announcement] — a message the owner writes and visitors read inside the page or the app: audience (WEB / APP / BOTH), style (BAR / MODAL), trigger (PAGE_LOAD / AFTER_BOOKING), optional button, dates and an on/off switch. In-page only: no push service and no queue.
- `rate_limit_counters` [RateLimitCounter] — key, count and reset time. The limiter creates the table on first use.
- `site_contact_settings` [SiteContactSettings] — one row: the email, phone, WhatsApp number and extra lines the site shows, edited in the panel. An empty field is simply not rendered.
- `ad_slots` [AdSlot] — an advertisement in one fixed space: SEARCH_TOP above the results, or HOME_BANNER on the home page. Holds the image bytes and a phone-width copy, dates, an on/off switch and a position. Nothing is sold or billed through it; it is the mechanism only.
- `feature_switches` [FeatureSwitch] — the owner's switches, each with an Arabic label and description. A missing row reads as off, which is what keeps a fresh database quiet.
- `homepage_settings` [HomepageSettings]: one row, fixed id `home`, holding what the owner writes for the home page instead of a developer: the headline, the subline, the search box's placeholder, the three quick words under it, the order of the body sections with the count each may show, the line under the numbers saying where they come from, and the footer sentence about paid positions. Every column is nullable on purpose: a missing row or a cleared field reads as the default in the code, so the page still renders on a fresh database and after a rollback. `updated_by` is the administrator who saved it. No foreign keys.

## Corrections to the previous version of this document

The old file was a pre-build logical model, and it drifted far enough from what was built to mislead. What it claimed that is not true:

- **Tables it named that do not exist.** `roles`, `permissions`, `role_permissions` (authorisation is `organization_memberships.role` plus the separate `platform_admins` account), `addresses` (folded into `branches.address_line`, `directions`, `latitude`, `longitude`), `schedules` (now `schedule_rules`), `time_off` (now `schedule_exceptions`), `service_prices` (now `branch_services.price`, `currency`, `price_verified_at`), `doctors` (now `doctor_profiles`), `staff_profiles` (staff are `users` plus a membership), `organization_verifications` (now `organizations.verification_status`, `verified_at`, `last_reviewed_at`), `booking_assignments` (now `bookings.slot_id` and `branch_services.doctor_id`), `booking_cancellation_reasons` (now the free text `bookings.cancellation_reason`), `notification_preferences` (not built), `notification_templates` (templates live in the API code, not in the database), `reviews` (not built), `admin_cases` (now `facility_submissions`, `directory_claims` and `inbound_messages`).
- **`availability_slots` was described as optional, "use only if the scheduling design requires it".** It is the live inventory: slots are generated, a booking points at one, and capacity is enforced on the row.
- **It listed 33 tables, of which 19 exist and 14 never did.** It also left out 35 of the tables that existed when this page was written: `platform_admins` and its five companions, `auth_sessions` and `refresh_tokens`, `phone_verifications`, `payments` and `payment_accounts`, `directory_listings` with its hours and claims, `facility_items`, `facility_offers`, `facility_submissions`, `branch_hours`, `branch_photos`, `booking_consents`, `patient_push_subscriptions`, `staff_notifications` with read state, `device_tokens`, `announcements`, `ad_slots`, `feature_switches`, `analytics_events`, `security_events`, `inbound_messages`, `site_contact_settings`, `rate_limit_counters`, `schedule_rules`, `doctor_profiles` and `telegram_links`.

Two tables in this schema are not written by the current code and are kept only because removing a table is a migration for no gain: `consent_records` and `notification_logs`. `telegram_links` is written, but only by the Telegram adapter, which is not the channel in use.
