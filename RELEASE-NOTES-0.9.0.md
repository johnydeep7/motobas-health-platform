# 0.9.0 - found by running everything in a real browser

Verified: fresh migrations, API + web build, 19 integration tests, and a Chrome run through search, booking with OTP, staff login, confirm with slot picker (screenshots taken).

## Real bugs fixed
- Scheduling date validation regex was double-escaped, so every slots endpoint (public slots, staff slots, slot generation) answered 400. Nothing could ever be booked as DIRECT.
- Staff web writes could never pass CSRF: the cookie was scoped to the API path and unreadable from the page. Login now also returns `csrfToken`.
- Reception and doctors could not read slots (endpoint was OWNER/MANAGER only). Now OWNER/MANAGER/RECEPTION/DOCTOR can read; writes stay OWNER/MANAGER.

## Added
- Mobile-ready auth: `X-Client-Type: mobile` on login returns a bearer `accessToken` (browsers never get it). See docs/MOBILE-CLIENT.md.
- Staff web: confirm pending requests and reschedule with a slot picker.
- Tests: scheduling (rules, overlap, slot generation, role limits), bad dates, bearer auth.

## Still open
- Redis-backed IP rate limit (not built: no Redis here to test it), push notifications, refresh tokens for the app, doctor and platform-admin screens, real WhatsApp/SMS account, legal review, hosting.
- The native app and a marketing landing page are not started (waiting for the owner's choice of technology and scope).
