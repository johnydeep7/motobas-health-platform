# Release 0.3.2 — Platform administration foundation

## Included
- Dedicated platform administrator records and sessions, separate from clinic user accounts.
- Password-based administrator login using Argon2id and a separate HttpOnly cookie.
- Four-hour administrator sessions with server-side revocation.
- One-time administrator provisioning script; no default credentials and no password reset behavior.
- Dashboard counts and review queues for organizations and doctors.
- Organization/doctor approve and reject actions with mandatory reason and audit records.
- Branch activation gated by verified organization.
- Service activation gated by verified organization, active branch, and verified linked doctor.
- Separate platform administrator OpenAPI contract.

## Known gaps
This is an implementation scaffold, not a production-ready control plane. MFA, login throttling, explicit CSRF protection, security alerts, private evidence/document upload, automated authorization tests, Prisma validation, generated client, migrations, and PostgreSQL runtime tests remain outstanding.
