# Release notes — v0.6.0

## Scope
Security hardening and patient self-service interface, built on v0.5.0.

## Changes
- Double-submit CSRF protection for authenticated cookie mutations.
- Exact Origin allow-list validation for authenticated unsafe HTTP methods.
- Process-local rate limiting for organization/admin login and public booking endpoints.
- Patient booking lookup/cancellation page at `/manage-booking`; reference and management token are submitted in POST bodies, never query parameters.
- Security test matrix and deployment limitations documented.
- No external notification provider was added and no outbound SMS/WhatsApp messages are sent.

## Validation status
Static source review and syntax checks only. Full dependency-backed TypeScript builds, Prisma validation, browser tests, CSRF/rate-limit integration tests, PostgreSQL concurrency tests, and production proxy/cookie verification have not been run in this environment. This release is not production-ready.
