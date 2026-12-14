# Building a mobile app (or any other client) on this API

Base URL: `/api/v1`. Everything is JSON. Public endpoints need no login.

## Patient flows (no account)
- Search: `GET /directory/services?q=&villageId=&category=`
- Free slots: `GET /directory/services/:serviceId/slots?date=YYYY-MM-DD` (Cairo local date)
- Phone check: `POST /bookings/otp/request {phone}` then `POST /bookings/otp/verify {phone, code}` -> `verificationToken` (15 min, single use)
- Book: `POST /bookings` with header `Idempotency-Key` (16-128 chars, generate once per attempt and reuse on retry) and body `{branchServiceId, mode: DIRECT|REQUEST, patientName, patientPhone, slotId | preferredStartAt, verificationToken}`. The response has `publicReference` and a one-time `manageToken`: store both in the device keychain.
- Manage: `POST /bookings/manage/lookup` and `/bookings/manage/cancel` with `{publicReference, manageToken}`. The lookup
  answers with the appointment, the service and its price, the clinic, the status, and `history` (one entry per change,
  `kind` is created/confirmed/rescheduled/cancelled/completed/no_show/expired, with `previousStartAt` on a move). See
  `docs/NOTIFICATIONS.md`.
- Errors worth handling: 409 slot taken, 429 limits (per phone / per IP / OTP), 401 bad or expired token or OTP, 503 messaging provider down.

## The app's first screen

`apps/mobile` opens on a first screen (`src/screens/HomeScreen.tsx`), not on the search list. Top to bottom: the
wordmark in the header, then the slogan «من البيت للعيادة على ميعاد» as the headline, the promise «وقتك محفوظ ودورك
معروف» under it, the greeting, and the question. Under those: one search box, one card carrying the nearest open time
the API is offering (`/directory/services` -> the earliest `nextSlotAt` that is still ahead, with the price and length
read from `/directory/services/:id` when the place publishes them), and the specialities as square tiles carrying the
real number of places in each from `/directory/listings`. When no service has an open time the card says so in words and
points at the directory instead of showing an empty box.

Two lines are brand assets and are never printed twice on one screen (`src/brand.ts`): the header carries the wordmark
alone, and the slogan is the headline of the first screen. Cairo is bundled as four static weights in
`assets/fonts/`; Android ignores `fontWeight` on a custom family, so a weight is a family name there (`src/ui.tsx`).

A place the API marks `featured` carries the site's «مميز» label on its row and on its page (`ui.tsx`, `Featured`). The
app does not reorder any list itself: the order comes from the API.

## Staff flows
- Login: `POST /auth/login` with header `X-Client-Type: mobile` -> `accessToken` (30 minutes) and `refreshToken` (30 days, rotating). Send `Authorization: Bearer <accessToken>` on every call. No cookies and no CSRF header are needed for bearer calls.
- Refresh: `POST /auth/refresh {refreshToken}` -> new `accessToken` + new `refreshToken`. The old refresh token dies on use. Presenting an already-used refresh token revokes the whole login (theft/replay protection), so the app must store the newest refresh token before using the new access token, and never retry a refresh with the old one. Refresh on a 401, once, then retry the request.
- Logout: `POST /auth/logout` with the bearer token (optionally `{refreshToken}`) revokes the access session and the refresh family.
- Push (staff): `POST /devices {token: ExponentPushToken[...], platform}` and `DELETE /devices {token}`. Pushes say only "new booking"; they never contain patient data.
- Platform admin: `POST /platform-admin/login` with `X-Client-Type: mobile` -> `accessToken` (4 hours, no refresh). Use it as a bearer on `/platform-admin/*`.
- Bookings: `GET /bookings/organizations/:org/branches/:branch`, then `.../:bookingId/confirm | cancel | reschedule | reissue-token`.
- Slots: `GET /organizations/:org/branches/:branch/services/:serviceId/schedule/slots?from=&to=`
- Notifications (the clinic's bell, no external channel needed): `GET /staff/notifications?organizationId=&limit=`,
  `GET /staff/notifications/count`, `POST /staff/notifications/:id/read`, `POST /staff/notifications/read-all`.
  Scope follows the member's memberships (a branch member sees their branch, a clinic-wide member sees all branches).
  Full shapes in `docs/NOTIFICATIONS.md`.
- Booking push stays as it is; the bell is the durable list the app reads on open.

## Booking protection (0.42.0)

`POST /bookings` is behind three fences, and only one of them asks a client for anything. Everything here is free: no
account, no external service, no table.

- **The silent challenge.** `GET /bookings/challenge` answers `{ token, difficulty, expiresInMs }`. The token is
  signed, valid for two minutes and single use. To answer it, hash `token + "." + n` with SHA-256 for `n` = 0, 1, 2 …
  until the digest starts with `difficulty` zero bits, then send `X-Motobas-Challenge: <token>` and
  `X-Motobas-Solution: <n>` with the booking. The web booking page does this in the background while the patient types,
  so the form is not slower and nothing is shown.
- **Nothing fails when the challenge does not arrive.** A missing, wrong or expired answer is not an error: the booking
  goes through on the tighter limits below. A patient's browser can always book.
- **The app has to send nothing today.** A request counts as app-shaped when it sends `X-Client-Type: mobile` (the
  header the app already sends at login), `X-Motobas-Client: app`, or a User-Agent from the React Native/okhttp stack.
  The last rule is what covers the APKs already installed, which send no explicit marker on booking. App-shaped
  requests get their own wider ceiling and never need a challenge.
- **When the app adopts the challenge**, send `X-Client-Type: mobile` on every booking and, once the same solver exists
  in the app, the two challenge headers. That request lands in the verified ceiling, which is wider again.
- **The ceilings** (per address per 15 minutes): 30 verified, 15 app-shaped, 8 with neither. Per branch service per
  hour, whatever address or phone the callers use: 30 created bookings (`BOOKINGS_PER_SERVICE_PER_HOUR`). Staff phone
  bookings are not counted.
- **One honest limit.** A caller that reaches the API directly can put any address it likes in `X-Forwarded-For`, so
  the address ceilings are best effort there. The per-service ceiling counts created bookings, not attempts, which is
  what actually bounds a script and what keeps it from being turned against real patients.

## Erasing a patient's details (no account)

A patient has no login, so the proof that the data is theirs is the booking's management token, the same one the app
already stores to show and cancel the booking.

- `POST /bookings/manage/erase` with `{publicReference, manageToken}` removes the name and the phone from that booking.
  The appointment stays: same reference, same time, same status, same slot, so the clinic still knows someone is coming.
  The name becomes «محذوف» and the number becomes a placeholder that no message can be sent to. Also removed in the same
  transaction: the patient profile if nothing else points at it, the name inside the clinic's bell items, the masked
  destination in the notification log, any queued message for the booking, and the OTP and consent rows for that number.
- The call is idempotent: a second call answers `{erased: true, alreadyErased: true}`.
- A wrong or expired token answers 401, and nothing changes.
- The app calls it once per saved booking, then clears the saved bookings and the remembered name and number from the
  device. A booking whose token has expired is reported to the patient rather than hidden.

## Deleting a staff account

- `GET /auth/account/deletion-impact` (bearer) answers what deleting the signed-in account would do:
  `{canDelete, blockers: [{code, organizationName, message}], memberships}`. `message` is the Arabic sentence the app
  shows, so the wording stays in one place.
- `DELETE /auth/account` (bearer) deletes the login, its sessions, its refresh tokens, its device tokens and its
  memberships. The doctor profile is kept and simply loses its link to a login, so a clinic's doctors and their bookings
  survive. One audit row is written (`USER_ACCOUNT_DELETED`) with no name, email or number in it.
- Refused with 409 when the person is the only active owner of a clinic, and when that clinic has bookings still to
  come: `{code: 'SOLE_OWNER_WITH_LIVE_BOOKINGS' | 'SOLE_OWNER', message, blockers}`. The app shows the message and the
  support address; nothing is deleted.

## Announcements (0.46.0)

The owner writes these in the platform panel (`/admin/manage` → الإعلانات); the site and the app only read them.

- Public: `GET /announcements?audience=web|app`. Only what is live right now: switched on, inside its date window if it
  has one, and meant for that audience (`BOTH` reaches both). At most five, newest first. `Cache-Control: public,
  max-age=30`, so the read is cheap on a free instance and a change can take half a minute to reach a device.
- The clients fetch it after the page has painted and never block on it, so an announcement cannot slow or break a page.
  A dismissal is remembered on the device, not on the server: there is no identity here to remember it against.
- Writing: `/platform-admin/manage/announcements` (admin session): `GET` list with 30-day counters, `POST` create,
  `PATCH /:id`, `POST /:id/active {active, reason}`, `DELETE /:id {reason, confirmName}` (the typed words must match the
  announcement text). Every change writes an audit row, and a delete keeps the words in it.
- Counters come from `analytics_events`: `ANNOUNCEMENT_VIEW`, `ANNOUNCEMENT_DISMISS`, `ANNOUNCEMENT_CLICK` with the
  announcement id in `detail` (an id or a short tag only; free text is refused). The panel shows seen / dismissed /
  clicked per announcement over 30 days, next to `INSTALL_TAP`, `APP_INSTALLED` and `SAVED_BOOKING_OPEN`.
- Nothing is pushed: no notification service, no paid provider. A client that is closed simply sees the announcement the
  next time it opens.

## Web (browser) clients
Cookie session (HttpOnly) plus CSRF: send the `csrfToken` from the login response in `X-CSRF-Token` on writes, and run the web app on an origin listed in `WEB_ORIGIN`.

## Push notifications
Not built. Booking messages go out through the messaging provider (WhatsApp/SMS adapter). For push, add a provider that sends to FCM/APNs from `outbox.dispatcher.ts`.
