# Security hardening — v0.6.0

## Implemented in this increment

- Double-submit CSRF token for cookie-authenticated organization and platform-admin mutations. The session cookie remains HttpOnly; `motobas_csrf` is readable by the first-party web client and must be copied to the `X-CSRF-Token` request header.
- Unsafe cookie-authenticated requests require an exact `Origin` match against `WEB_ORIGIN`; missing and unlisted origins are rejected.
- Login and public booking-management endpoints have process-local request limits:
  - Organization login: 8 requests / 15 minutes / IP.
  - Platform-admin login: 5 requests / 15 minutes / IP.
  - Public booking creation: 12 requests / 15 minutes / IP.
  - Patient management lookup/cancel: 20 requests / 15 minutes / IP.
- `Retry-After` is returned for rate-limited requests.
- Patient-facing `/manage-booking` page submits the reference and secret in POST bodies only, uses `no-store`, and does not place the management token in the URL.
- The page displays only the restricted public booking response and warns that PENDING is not confirmed.
- Global response headers retain `nosniff`, `no-referrer`, and frame denial.

## Client integration contract

After organization login, read the `motobas_csrf` cookie and include its value as `X-CSRF-Token` for every POST, PUT, PATCH, or DELETE request made with the `motobas_session` cookie. Do the same for platform-admin requests using the admin-path CSRF cookie. Do not expose or copy the HttpOnly session cookie.

## Important limitations

- Rate limits are in-memory and reset on process restart. They are not shared between replicas and are not sufficient as a production distributed limiter. Replace with Redis-backed throttling before scaling or public launch.
- IP-based limits depend on correct reverse-proxy configuration. Do not enable broad `trust proxy` settings; configure only the known proxy hop/network at deployment.
- No CAPTCHA, bot scoring, WAF, MFA, anomaly alerting, or automated security penetration test is included.
- CSRF middleware is application middleware and requires deployment verification with the actual web/API origin topology and cookie path behavior.
- The patient page currently requires the patient to enter the one-time token manually. The initial booking response must be used to display/store it securely; automated deep-link delivery is intentionally not implemented because secrets must not appear in URLs.
- The web application still needs full booking creation, provider calendar, and staff queue screens.

## Required security integration tests

1. Authenticated mutation with matching Origin + CSRF cookie/header succeeds.
2. Missing Origin, unlisted Origin, missing CSRF header, mismatched CSRF header, and expired/cleared CSRF cookie are rejected with 403.
3. GET requests are not blocked by CSRF middleware.
4. Platform-admin cookie path and organization-session cookie path do not cause token confusion.
5. Each rate limit returns 429 and `Retry-After` after its configured threshold.
6. Rate-limit counters isolate IP and endpoint and expire after the configured window.
7. Patient lookup/cancel sends token only in JSON POST body; access logs, analytics, and referrer headers contain no token.
8. Public management response remains free of patient name, phone, internal branch IDs, and operational notes.

## Release gate

Do not expose production booking until distributed rate limiting, CSRF integration tests, PostgreSQL lifecycle concurrency tests, Prisma validation, full builds, provider-side authorization tests, and a security review have passed.
