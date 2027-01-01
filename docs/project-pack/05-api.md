# The API surface

Base path: **`/api/v1`** (set once in `apps/api/src/main.ts` with `setGlobalPrefix`). Every route below is
relative to it. Bodies and responses are JSON unless the route says otherwise.

247 route decorators exist across 28 controllers. Exact request and response shapes live in `api/openapi-v1.yaml`,
`api/platform-admin-openapi-v1.yaml` and `api/scheduling-openapi-v1.yaml`, and in the DTO classes beside each
controller. This file gives every route, who may call it, and what it is for.

## Conventions every route follows

- **Validation.** Every body is a class DTO validated by `class-validator` through a global `ValidationPipe`.
  A bad body is a 400 with a message in Arabic, not a stack trace.
- **Errors are Arabic-facing.** Refusals carry `message` in English for logs and `messageAr` for the user, for
  example the 429 body and the 413 body in `main.ts`.
- **Auth is a cookie or a bearer token.** `motobas_session` (staff) or `motobas_admin_session` (platform
  admin), both HttpOnly, or `Authorization: Bearer <token>` for the native app. See `07-auth-and-roles.md`.
- **CSRF on unsafe methods when a session cookie is present.** A POST, PUT, PATCH or DELETE that arrives with a
  session cookie must carry `x-csrf-token` matching the `motobas_csrf` cookie, and an `Origin` in `WEB_ORIGIN`.
  Login and the public writes (bookings, claims, the two public forms, OTP) are exempt because they carry no
  session.
- **Rate limits are per address and per path**, defined in one table in `main.ts`: login 8 per 15 min, refresh
  30, admin login 5, admin TOTP 8, OTP request 6, OTP verify 15, clinic signup 4 per hour, each public form 5
  per hour, booking 60 per 15 min, booking manage 20, directory reads 240 per minute, analytics 120 per minute.
  Counters live in PostgreSQL (`rate_limit_counters`) so they survive restarts and are shared by every instance;
  Redis overrides them when `REDIS_URL` is set. A refusal is a 429 with `Retry-After` and an Arabic message.
- **Body size.** 100 KB by default, 3 MB on the two photo upload routes only, and an oversized body is a 413
  with an Arabic message rather than a 500.
- **Public reads are cached** with a short `Cache-Control` (directory 30 s in-process, home page 60 s,
  announcements 30 s) and the header is only set after a successful read, so a failure is never cached.
- **Idempotency.** A booking carries a client idempotency key and a per-phone uniqueness rule; a repeated
  request returns the existing booking instead of creating a second one.

## Guards, and what each one means in the tables below

| Guard | What it proves |
|---|---|
| *(none)* | Public. No session read, no cookie required. |
| `SessionAuthGuard` | A valid, unexpired staff session for an ACTIVE user. Attaches `authUser` with the user's memberships. |
| `OrganizationMembershipGuard` | The signed-in user has an ACTIVE membership in the `:organizationId` in the path, with one of the roles in `@OrganizationRoles(...)`. A membership with a `branchId` only covers that branch. |
| `PlatformAdminGuard` | A valid platform administrator session. A clinic session never satisfies it. |
| `BookingAbuseGuard` | The booking request solved the signed challenge and stays inside the per-service hourly limit. |
| Shared secret | `POST /telegram/webhook` checks `x-telegram-bot-api-secret-token`; the payment webhooks verify their provider signature. |

## Public reads

| Method | Path | What it returns |
|---|---|---|
| GET | `/health` | `{status, database, release, timestamp}`; 503 when the database is unreachable. The release is the commit actually serving. |
| GET | `/directory/villages` | Villages with their district, for the filters. |
| GET | `/directory/areas` | Districts and areas. |
| GET | `/directory/specialties` | The controlled speciality list. |
| GET | `/directory/services` | The medical service catalogue, searchable. |
| GET | `/directory/services/:serviceId` | One service with its place, price and preparation notes. |
| GET | `/directory/services/:serviceId/slots` | Free slots for that service on a Cairo day. |
| GET | `/directory/listings` | Directory places, filtered by speciality, kind, village and text. |
| GET | `/directory/listings/:id/booking` | Whether a listing can be booked, and its bookable services. |
| GET | `/directory/places` | The bookable branches (verified organization, active branch, active service). |
| GET | `/directory/clinics/:branchId` | One branch's public page data. |
| GET | `/directory/village-pages` | The village pages that have content. |
| GET | `/directory/today-slots` | The nearest free appointments today, for the home strip. |
| GET | `/directory/branches/:branchId/photos/:photoId` | The photo bytes, cacheable. |
| GET | `/public/homepage` | Everything the home page renders: the owner's copy and section order, the counted figures, the places open now, the running offers, the questions. Cached 60 s. |
| GET | `/public/features` | The feature switches as a boolean map. |
| GET | `/public/ads` | The ad for a slot, only while a campaign is inside its dates. |
| GET | `/public/ads/:id/image` | The ad image bytes. |
| GET | `/public/site-contact` | The contact lines the owner filled in; empty fields are omitted. |
| GET | `/announcements?audience=web\|app` | The live announcements for that audience, `[]` when none. |
| GET | `/public/patient-reminders/config` | The VAPID public key, or a flag that reminders are off. |
| GET | `/bookings/otp/config` | `{required: boolean}`, so the clients hide the code step while verification is off. |
| GET | `/bookings/challenge` | A signed, short-lived, single-use challenge for the booking form. No table, no account. |
| GET | `/bookings/consent` | The consent notice text and its version, served by the API so the page and the stored booking use one string. |

## Public writes (no session)

| Method | Path | What it does |
|---|---|---|
| POST | `/bookings` | Creates a booking. Needs the challenge and the consent version; returns the public reference, the manage token and, when payment is on, a checkout URL. Rate limited, idempotent. |
| POST | `/bookings/manage/lookup` | Finds a booking from its reference plus manage token. |
| POST | `/bookings/manage/reschedule` | Patient moves their own booking, until the cutoff (`CHANGE_CUTOFF_HOURS`, default 2 h before). |
| POST | `/bookings/manage/cancel` | Patient cancels their own booking. |
| POST | `/bookings/manage/erase` | Patient erases their own booking's personal data. |
| POST | `/bookings/otp/request` | Sends a verification code for a phone. Switched off today; returns 503 without a messaging provider. |
| POST | `/bookings/otp/verify` | Checks the code and issues the short-lived booking token. |
| POST | `/public/patient-reminders/subscribe` | Stores a browser push subscription for a booking's reminders. |
| POST | `/public/patient-reminders/unsubscribe` | Removes it. |
| POST | `/public/contact` | The contact form. Stored with a reference; rate limited 5 per hour per address. |
| POST | `/public/partner` | The partnership form. Same shape. |
| POST | `/public/clinic-signup` | A facility applies to join. Creates a PENDING organization; nothing is public until the owner approves. |
| POST | `/directory/listings/:id/claim` | «هل دي عيادتك؟ استلم الصفحة»: a claim on a directory listing, queued for the owner. |
| POST | `/analytics/track` | One counted event (page view, search, place view, contact tap, booking started or confirmed). Counts only, no personal data. |
| POST | `/analytics/track-batch` | Up to a batch of the same events from the app. |
| POST | `/telegram/webhook` | Telegram updates, accepted only with the configured secret header. |
| POST | `/payments/webhook/paymob/:organizationId` | Paymob callback for one clinic's account, signature verified. |
| POST | `/payments/webhook/paymob-platform` | Paymob callback for the platform account. |
| POST | `/payments/webhook/mock` | The mock provider's callback. Refused in production. |
| GET | `/payments/mock/:paymentId` | The mock checkout page. Refused in production. |
| POST | `/payments/mock/:paymentId/complete` | Completes a mock payment. Refused in production. |

## Staff: session required, no organization in the path

| Method | Path | Who | What it does |
|---|---|---|---|
| POST | `/auth/login` | public | Identifier plus password; sets the session and CSRF cookies, or returns the token for the app. |
| POST | `/auth/refresh` | public | Rotates a refresh token. Replaying a rotated token revokes the family. |
| POST | `/auth/logout` | session | Ends the session. |
| GET | `/auth/me` | session | The signed-in user with their memberships. |
| POST | `/auth/change-password` | session | Changes the password, ends the other sessions. |
| GET | `/auth/account/deletion-impact` | session | What deleting this account would remove or keep. |
| DELETE | `/auth/account` | session | Deletes the account after verification. |
| POST | `/devices` | session | Registers an Expo push token for staff alerts. |
| DELETE | `/devices` | session | Removes it. |
| GET | `/staff/notifications` | session | The bell list, limited to what the user's memberships cover. |
| GET | `/staff/notifications/count` | session | The unread count for the header bell. |
| POST | `/staff/notifications/read-all` | session | Marks everything read. |
| POST | `/staff/notifications/:id/read` | session | Marks one read. |
| GET | `/me/doctor` | session | The doctor's own profile, services, hours and slots. |
| PATCH | `/me/doctor` | session | Updates the doctor's bio and default appointment length. |
| POST | `/me/doctor/services/:serviceId/hours` | session | Adds an hours rule to one of the doctor's services. |
| DELETE | `/me/doctor/services/:serviceId/hours/:ruleId` | session | Removes it. |
| POST | `/me/doctor/services/:serviceId/slots/generate` | session | Generates slots from the rules. |
| POST | `/organizations` | session | Creates an organization owned by the signed-in user. |

## Staff: organization routes (membership enforced, roles in brackets)

| Method | Path | Roles | What it does |
|---|---|---|---|
| GET | `/organizations/:organizationId` | any member | The organization with the caller's membership. |
| GET | `/organizations/:organizationId/branches` | OWNER, MANAGER | Branches. |
| POST | `/organizations/:organizationId/branches` | OWNER, MANAGER | Adds a branch. |
| POST | `/organizations/:organizationId/branches/:branchId/doctors` | OWNER, MANAGER | Adds a doctor. |
| GET | `/organizations/:organizationId/branches/:branchId/profile` | OWNER, MANAGER | The facility profile. |
| PATCH | `/organizations/:organizationId/branches/:branchId/profile` | OWNER, MANAGER | Edits it. |
| GET | `/organizations/:organizationId/branches/:branchId/services` | OWNER, MANAGER | Services with prices and booking mode. |
| POST | `/organizations/:organizationId/branches/:branchId/services` | OWNER, MANAGER | Adds a service. Hidden until the owner activates it. |
| PATCH | `/organizations/:organizationId/branches/:branchId/services/:serviceId` | OWNER, MANAGER, RECEPTION | Edits it. |
| GET | `/organizations/:organizationId/members` | OWNER, MANAGER | The team. |
| POST | `/organizations/:organizationId/members` | OWNER, MANAGER | Invites a member. |
| PATCH | `/organizations/:organizationId/members/:membershipId` | OWNER, MANAGER | Changes role or status. Deactivation ends their sessions. |
| GET | `/organizations/:organizationId/branches/:branchId/page` | OWNER, MANAGER | The facility page as the owner sees it, including hidden items. |
| POST, PATCH, DELETE | `/organizations/:organizationId/branches/:branchId/items[/:itemId]` | OWNER, MANAGER | The catalogue: products, departments, extras. Not bookable. |
| POST, PATCH, DELETE | `/organizations/:organizationId/branches/:branchId/offers[/:offerId]` | OWNER, MANAGER | Dated offers on the page. |
| GET, POST | `/organizations/:organizationId/branches/:branchId/photos` | OWNER, MANAGER | Photos (base64 upload, 3 MB body). |
| DELETE | `/organizations/:organizationId/branches/:branchId/photos/:photoId` | OWNER, MANAGER | Deletes a photo. |
| POST | `/organizations/:organizationId/branches/:branchId/photos/:photoId/cover` | OWNER, MANAGER | Makes it the cover. |
| GET, POST | `/organizations/:organizationId/branches/:branchId/profile-submission` | OWNER, MANAGER | What the facility filled in and sent for approval. Nothing is published before approval. |
| GET, POST, DELETE | `/organizations/:organizationId/branches/:branchId/services/:serviceId/schedule/rules[/:ruleId]` | OWNER, MANAGER | The weekly hours behind the slots. |
| POST | `.../schedule/exceptions` | OWNER, MANAGER | One date that differs: closed or different hours. |
| POST | `.../schedule/slots/generate` | OWNER, MANAGER | Generates slots from the rules. Idempotent. |
| GET | `.../schedule/slots` | OWNER, MANAGER | The generated inventory. |

## Staff: bookings and money for their organization

| Method | Path | Roles | What it does |
|---|---|---|---|
| GET | `/bookings/organizations/:organizationId/branches/:branchId` | OWNER, MANAGER, DOCTOR, RECEPTION | The booking list for a branch. |
| GET | `/bookings/organizations/:organizationId/branches/:branchId/day` | OWNER, MANAGER, DOCTOR, RECEPTION | The day screen: arrivals, no-shows, the queue. |
| GET | `/bookings/organizations/:organizationId/day` | OWNER, MANAGER | The day across branches. |
| GET | `/bookings/organizations/:organizationId/branches/:branchId/:bookingId/consent` | OWNER, MANAGER, DOCTOR, RECEPTION | The consent that booking was made under. |
| POST | `/bookings/organizations/:organizationId/branches/:branchId/phone-booking` | OWNER, MANAGER, RECEPTION | A booking taken by phone at the desk. |
| POST | `.../:bookingId/confirm` | OWNER, MANAGER, DOCTOR, RECEPTION | Confirms a REQUEST booking into a slot. |
| POST | `.../:bookingId/check-in` | OWNER, MANAGER, DOCTOR, RECEPTION | Patient arrived. |
| POST | `.../:bookingId/complete` | OWNER, MANAGER, DOCTOR, RECEPTION | Visit done. |
| POST | `.../:bookingId/no-show` | OWNER, MANAGER, DOCTOR, RECEPTION | Patient did not come. |
| POST | `.../:bookingId/cancel` | OWNER, MANAGER, DOCTOR, RECEPTION | Cancels, returning the slot. |
| POST | `.../:bookingId/reschedule` | OWNER, MANAGER, DOCTOR, RECEPTION | Moves it. |
| POST | `.../:bookingId/reissue-token` | OWNER, MANAGER, RECEPTION | Issues a new manage token, for a patient who lost theirs. |
| GET | `/bookings/organizations/:organizationId/branches/:branchId/analytics` | OWNER, MANAGER, DOCTOR, RECEPTION | Counts for that branch. |
| GET | `/bookings/organizations/:organizationId/branches/:branchId/reports/hourly` | OWNER, MANAGER | Visits by hour. |
| GET | `/bookings/organizations/:organizationId/reports/hourly` | OWNER, MANAGER | The same across branches. |
| GET | `/bookings/organizations/:organizationId/analytics` | OWNER, MANAGER | Organization counts. |
| POST | `/bookings/organizations/:organizationId/branches/:branchId/services/:serviceId/online-payment` | OWNER, MANAGER | Starts an online payment for a booking. Off unless a payment provider is configured. |
| PUT | `/payments/organizations/:organizationId/destination` | OWNER | Who receives the money: the clinic or the platform. |
| GET | `/payments/organizations/:organizationId/overview` | OWNER | Payments summary. |
| GET, PUT, DELETE | `/payments/organizations/:organizationId/account` | OWNER | The clinic's Paymob credentials, stored encrypted with `PAYMENT_CREDENTIALS_KEY`. |

## Platform administrator

Every route here needs a platform administrator session, which a clinic login cannot obtain.

| Method | Path | What it does |
|---|---|---|
| POST | `/platform-admin/login` | Password step. |
| POST | `/platform-admin/login/totp` | Code step, when TOTP is enrolled. |
| DELETE | `/platform-admin/logout` | Ends the admin session. |
| GET | `/platform-admin/security/status` | Whether TOTP is on, when it was last proven. |
| POST | `/platform-admin/security/totp/start`, `/confirm`, `/disable` | Enrol, prove or remove the authenticator. |
| POST | `/platform-admin/security/recovery-codes` | Issues ten single-use recovery codes, hashed. |
| GET | `/platform-admin/system/memory` | Process memory, for the free instance's 512 MB. |
| GET | `/platform-admin/dashboard`, `/overview`, `/health` | Platform-wide numbers and state. |
| GET | `/platform-admin/reports/day`, `/analytics`, `/hourly` | Reports across the platform, no patient data. |
| GET | `/platform-admin/audit-log` | Every panel action, with actor and reason. |
| GET | `/platform-admin/review-queues` | What is waiting for approval. |
| GET | `/platform-admin/branches` | All branches with their state. |
| POST | `/platform-admin/organizations/:organizationId/review` | Approve or reject a facility. |
| POST | `/platform-admin/organizations/:organizationId/branches/:branchId/activation` | Activate or deactivate a branch. |
| POST | `/platform-admin/organizations/:organizationId/branches/:branchId/services/:serviceId/activation` | Activate or deactivate a service. |
| POST | `/platform-admin/doctors/:doctorId/review` | Verify a doctor profile. |
| GET | `/platform-admin/directory-listings` | Directory places in review. |
| POST | `/platform-admin/directory-listings/:id/review` | Confirm or reject one. |
| GET | `/platform-admin/payment-destinations` | Which clinics are set to receive their own money. |
| PUT | `/platform-admin/organizations/:organizationId/payment-destination` | Sets it. |
| PUT | `/payments/admin/organizations/:organizationId/destination` | The same, from the payments module. |

### The control panel: `/platform-admin/manage/*`

| Area | Routes |
|---|---|
| Organizations | `GET`, `POST /organizations`, `PATCH /organizations/:id`, `POST /organizations/:id/status`, `DELETE /organizations/:id` (needs a reason and the typed name, goes to the audit log) |
| Branches | `POST /organizations/:orgId/branches`, `PATCH`/`DELETE /organizations/:orgId/branches/:branchId` |
| Members | `GET`, `POST /organizations/:orgId/members`, `POST /organizations/:orgId/members/:membershipId/status` |
| Services | `GET`, `POST /medical-services`, `PATCH`/`DELETE /medical-services/:id`, `POST /branches/:branchId/services`, `PATCH`/`DELETE /branches/:branchId/services/:serviceId` |
| Doctors | `GET`, `POST /doctors`, `PATCH /doctors/:id`, `POST /doctors/:id/link`, `DELETE /doctors/:id/link/:branchId`, `DELETE /doctors/:id` |
| Specialities | `GET`, `POST /specialties`, `PATCH`/`DELETE /specialties/:id` |
| Directory | `GET /directory-listings`, `POST /directory-listings`, `PATCH`/`DELETE /directory-listings/:id`, `POST /directory-listings/:id/visibility`, `PUT /directory-listings/:id/hours`, `POST /directory-listings/:id/link`, `POST /directory-listings/:id/unlink` |
| Claims | `GET /directory-claims`, `POST /directory-claims/:id/decision` |
| Places | `GET /places` (the bookable ones), `POST /districts`, `PATCH`/`DELETE /districts/:id`, `POST /villages`, `PATCH`/`DELETE /villages/:id` |
| Users | `GET /users`, `PATCH /users/:id`, `POST /users/:id/status`, `POST /users/:id/password` (sets or generates one, ends their sessions), `DELETE /users/:id` |
| Facility pages | `GET /branches/:branchId/page`, items, offers and photos, the same routes the clinic has but for any branch |
| Submissions | `GET /profile-submissions`, `PATCH /profile-submissions/:id`, `POST /profile-submissions/:id/approve`, `POST /profile-submissions/:id/reject` |
| Bookings | `GET /bookings`, `POST /bookings/:id/cancel`, `DELETE /bookings/:id`, `GET /bookings/:id/consent` |
| Analytics and payments | `GET /analytics`, `GET /payments` |
| Home page | `GET`, `PATCH /homepage` |
| Announcements | `GET`, `POST /announcements`, `PATCH /announcements/:id`, `POST /announcements/:id/active`, `DELETE /announcements/:id` |
| Inbox | `GET /inbox`, `GET /inbox/unread`, `POST /inbox/:id/status`, `POST /inbox/:id/note` |
| Contact details | `GET`, `PATCH /site-contact` |
| Feature switches | `GET /features`, `PATCH /features/:key` |
| Ad spaces | `GET`, `POST /ads`, `PATCH`/`DELETE /ads/:id`, `POST /ads/preview` |
| Follow-ups | `GET /follow-ups` (the reminders, by status), `GET`, `PATCH /follow-up-settings` (the default gap in days, the shortest and the longest, and the reminder's title and text) |
| Counts and rules | `GET /section-counts` (what is waiting in each tab), `GET`, `PATCH /rules` (the booking acceptance a new facility starts with) |
| Booking settings per facility | `PATCH /organizations/:id/booking-acceptance`, `PATCH /organizations/:id/cancel-cutoff` |
| Own account | `PATCH /profile`, `POST /change-password` |

### The owner's own alerts and automation

| Method | Path | What it does |
|---|---|---|
| GET, POST, DELETE | `/platform-admin/devices` | The owner's phones that receive alerts. |
| GET | `/platform-admin/push` | Whether this browser is subscribed to booking alerts. |
| POST | `/platform-admin/push/subscribe`, `/unsubscribe` | Subscribe or stop. |
| POST | `/platform-admin/push/test` | Sends one test alert. |
| GET | `/platform-admin/automation/status` | Channels, the notification queue, the last run of each job. |
| GET | `/platform-admin/automation/digest` | The saved digest for one Cairo day, yesterday by default. |
| GET | `/platform-admin/automation/digests` | The list of saved digests. |

## Two behaviours worth knowing before you touch the API

- **The booking challenge is not a captcha.** `GET /bookings/challenge` returns a signed, short-lived, single-use
  value, and `POST /bookings` requires the answer to it. It is checked with one HMAC and one hash, needs no
  table, no account and no third party, which is why it can be handed to every visitor on a free plan.
  `BookingAbuseGuard` adds the per-service hourly ceiling (`BOOKINGS_PER_SERVICE_PER_HOUR`, default 30).
- **The public API never reads a session cookie.** A staff or admin cookie sitting in the same browser must not
  block a patient booking, so the public routes ignore it and the CSRF check exempts them explicitly.
