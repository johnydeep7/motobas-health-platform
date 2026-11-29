# Implementation backlog — after v0.6.0

## Completed in v0.6.0
- CSRF double-submit control for cookie-authenticated mutations.
- Origin allow-list checks.
- Initial process-local rate limits for sensitive endpoints.
- Patient self-service lookup/cancel page.

## Next implementation gate
1. Replace process-local rate limiting with Redis-backed distributed throttling and add abuse telemetry.
2. Add automated CSRF, rate-limit, cookie-path, and role-scope integration tests.
3. Add provider booking queue endpoints with pagination/filtering and a calendar/queue UI.
4. Add public booking creation UI that captures the one-time manage token and shows it once without putting it in a URL.
5. Add patient manage-token rotation/reissue workflow that does not reveal an existing token.
6. Add notification worker with provider abstraction, consent checks, retry/dead-letter handling, and delivery status callbacks; keep disabled until a provider is configured.
7. Add MFA for platform administrators and security event monitoring.
8. Run Prisma validate/generate, baseline migrations, booking-integrity SQL, PostgreSQL integration tests, and complete web/API production builds.
9. Conduct independent security and privacy review before public launch.
