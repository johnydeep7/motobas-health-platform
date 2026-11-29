# 0.11.0 - hardening: refresh tokens, Redis limits, push groundwork, admin and doctor screens, deployment

## Added
- Refresh tokens for the app: 30-minute access token + 30-day rotating refresh token. Replay of a used refresh token revokes the whole login. `POST /auth/refresh`. The Expo app refreshes on 401 transparently (tested in a browser run by expiring the session).
- Redis-backed rate limit (`REDIS_URL`), shared across API instances, falls back to per-process counters if Redis is down. Tested against a real Redis with two API instances.
- Push groundwork: `POST/DELETE /devices`, Expo push provider (`PUSH_PROVIDER=expo`), "new booking" alerts to staff devices through the outbox, no patient data in the push, dead tokens removed. App registers when an EAS project id exists.
- Platform admin: web page `/admin` and an "الإدارة" tab in the app (dashboard, review queue, verify/reject). Admin login now returns a CSRF token (web) or a bearer token (app).
- Doctor experience: doctors see only their own services' bookings (API-enforced, already tested), an "اليوم" (today) filter in the app, and the reassign-token button is hidden for roles that cannot use it.
- Booking state machine (`booking.state.ts`), enforced for every status change.
- Deployment: `infra/Dockerfile.api`, `infra/Dockerfile.web`, `infra/docker-compose.prod.yml`, Caddy with automatic TLS, `docs/DEPLOYMENT.md`.
- `docs/LEGAL-COMPLIANCE-CHECKLIST.md` (engineering checklist, not legal advice), `docs/ENGINEERING-PATTERNS.md`.
- Staff and admin web pages are `noindex`.

## Verified
- Typecheck (api, web, app), API and Next builds, Android bundle export, web export.
- 30 integration tests (19 old + 11 new) including the Redis cross-instance test.
- Chrome run of the app: booking, OTP, my bookings, staff login, token refresh after the session was killed, admin login and verification (DB checked).

## Not verified / open
- Docker images and compose file were not built or run (no Docker available here).
- Push delivery to a real device (needs EAS build + project id). Native device/emulator run.
- Real WhatsApp/SMS adapter, legal review and consent screens, a dedicated doctor profile/schedule app screen (doctors can use the staff screens), platform-admin screens for branch/service activation (API exists), independent security review.
