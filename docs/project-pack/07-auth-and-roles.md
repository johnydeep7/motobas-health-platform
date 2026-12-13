# Auth and roles

There are three identities in this product, and they are deliberately separate: the patient (no account at all),
the clinic user (staff, owner, manager, doctor, reception), and the platform administrator (the owner of the
platform). A clinic login can never reach the admin panel, and an admin session never appears as a clinic member.

## The patient: no account, by design

A patient never signs up, never sets a password, and has no row in `users`. A booking carries its own name and
phone snapshot, so the record stays correct even if the person is later given an account. This was the owner's
product decision: the easiest possible path to a booking, no fee, no login wall.

What identifies a booking:

- **The public reference**, like `MTB-C9A807A2F0`, which a person can read out loud at a desk.
- **The manage token**, a separate random value returned once at booking time. `POST /bookings/manage/lookup`
  needs both. The patient's browser keeps the pair so `/manage-booking` reopens the booking.
- **The consent record** (`booking_consents`), which stores the notice version the patient agreed to.
- **The phone**, which is what the per-phone booking limit counts (5 bookings an hour per phone, on top of the
  per-address limit and `BOOKINGS_PER_SERVICE_PER_HOUR`, default 30 per service).

A patient can reschedule or cancel their own booking until `CHANGE_CUTOFF_HOURS` (default 2) before the visit,
erase it (`POST /bookings/manage/erase`), and ask for deletion by email through `/delete-account`. Deleting a
clinic user is blocked while live bookings would be orphaned (`GET /auth/account/deletion-impact` says why).

## Clinic users: one login, five roles

`users` holds clinic users only. Each has a phone or an email, an Argon2 password hash, a status
(ACTIVE, INVITED, SUSPENDED) and `password_change_required`, which is set when the owner hands over a password
so the account must change it at first sign-in.

**Sessions.** `POST /auth/login` sets `motobas_session`, HttpOnly, `SameSite=Lax`, `Secure` in production, path
`/api/v1`, valid 12 hours. Only the SHA-256 of the token is stored, in `auth_sessions`. The native app sends the
same token as `Authorization: Bearer`, gets a 30-minute access token plus a 30-day refresh token, and a rotated
refresh token that is presented twice revokes the whole family.

**CSRF.** Any unsafe request that arrives with a session cookie must also carry `x-csrf-token` equal to the
`motobas_csrf` cookie (readable by the page on purpose) and an `Origin` inside `WEB_ORIGIN`. The check uses a
timing-safe compare on SHA-256 digests. Login and the public writes are exempt.

**Brute force.** Two tiers, in `login-throttle.ts`: a wrong password from one address for one account refuses
that pair for 5 minutes after 8 failures, and many failures across addresses only add a delay of up to 2
seconds. There is deliberately no hard account-wide lock: an earlier version let a stranger keep a clinic out of
its own panel by failing ten logins every quarter of an hour.

**Roles** (`organization_memberships.role`). A membership with a `branch_id` is limited to that branch; a null
one is clinic-wide. The guard is `OrganizationMembershipGuard` plus `@OrganizationRoles(...)`.

| Role | What it can do |
|---|---|
| OWNER | Everything in the organization, including members, payments account, payment destination, and the branch profile. |
| MANAGER | The same operational set: branches, services, doctors, items, offers, photos, members, day screen, reports. Not the payments account or the destination. |
| DOCTOR | Own profile, own hours and slots at `/staff/me`; on the day screen can confirm, check in, complete, no-show, cancel and reschedule. |
| RECEPTION | The day screen, phone bookings, check-in, reissuing a patient's manage token, editing service prices. Not the profile, photos, offers or members. |
| STAFF | A member without any of the panel roles above: they can sign in, see their organization and read the staff notification bell, and no management route lists STAFF. |

Deactivating a member ends their sessions immediately. The owner can set or generate a password for any clinic
account (`POST /platform-admin/manage/users/:id/password`), which also ends that account's sessions and forces a
change at next sign-in.

## Platform administrator: a separate identity with TOTP

`platform_admins` is a different table from `users`, so the person who runs the platform is never a clinic
member and cannot be added as one by accident. Sign-in is two steps when TOTP is enrolled: the password creates a
short-lived single-use challenge (`platform_admin_login_challenges`), and the code completes it. The session
cookie is `motobas_admin_session`; `PlatformAdminGuard` accepts only that. Ten single-use recovery codes are
issued at enrolment, hashed, and are the way back in when the phone is lost. The TOTP counter of the last
accepted code is stored, so a code cannot be replayed.

`GET /platform-admin/security/status` reports whether TOTP is on. Whether the owner has actually enrolled is a
fact about the live account, not about the code, so check that endpoint rather than assuming.

## The OTP switch, and its current state

Phone verification exists in the code (`phone_verifications`, `apps/api/src/messaging/otp.service.ts`) and is
**switched off in production right now**: `OTP_REQUIRED=false` in `render.yaml`, and the live API answers
`GET /api/v1/bookings/otp/config` with `{"required":false}` (checked 2026-12-13). The clients read that endpoint
and hide the code step, so a booking needs no code today.

Turning it on is not just a flag. Production refuses `MESSAGING_PROVIDER=console`, and the free stack has no paid
SMS or WhatsApp channel, so with `OTP_REQUIRED=true` and no real provider every OTP request would answer 503 and
nobody could book. The order is: choose a channel, set the provider, verify it sends, then set `OTP_REQUIRED=true`.
The Telegram bot path exists (`docs/TELEGRAM.md`) but has only ever been exercised against a stub server.

## The visitor address

Rate limits are only as good as the address they count. The site sits in front of the API, so it computes the
visitor's address from the forwarded chain and signs it with `INTERNAL_PROXY_SECRET`; the API trusts that header
only when the signature matches, and otherwise falls back to the socket address. `TRUST_PROXY=1` is set in
production for the proxy in front of the site. Without this, every visitor would share the proxy's address and
one person's loop would lock out everybody.

Refusals and failures are written to `security_events` with hashed addresses (salted with `SECURITY_EVENT_SALT`),
and `.github/workflows/security-watch.yml` fails a scheduled run when a spike crosses its threshold, which is how
the owner is told without a paid alerting service.
