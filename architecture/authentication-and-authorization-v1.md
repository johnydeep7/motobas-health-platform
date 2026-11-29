# Authentication and authorization design — v1

## Session model

- Staff authentication only; patient booking remains guest-first.
- Login identifier is email or phone plus password.
- Password verification uses Argon2id.
- The API creates a cryptographically random opaque session token.
- Only SHA-256(token) is stored in `auth_sessions`; raw token exists only in the HttpOnly cookie and request memory.
- Session lifetime: 12 hours. Logout revokes the server-side session.
- User suspension invalidates access immediately because each guarded request checks `User.status`.

## Cookie policy

`HttpOnly`, `SameSite=Lax`, path restricted to `/api/v1/auth`, `Secure` in production. CORS is credentialed and must use an explicit allow-list. Do not use wildcard origins with credentials.

## Authorization model

`OrganizationMembership` is the source of organization access. Active membership and role are required. Branch-scoped memberships cannot access another branch; an organization-wide membership (`branchId = null`) can access all branches in that organization. Use `OrganizationRoles(...)` with `OrganizationMembershipGuard` on organization-scoped routes. Always verify resource ownership in the service/database query; guards are not a substitute for tenant-scoped queries.

## Account lifecycle

No public staff registration. Accounts are provisioned by a verified owner/admin invitation process. Password reset, invitation acceptance, MFA, login throttling, and suspicious-login detection remain required before production.

## Threat controls and remaining work

- Generic login error prevents direct user enumeration.
- Random session tokens and hashed-at-rest storage reduce token database exposure.
- Server-side revocation supports logout and incident response.
- Add edge rate limiting and monitoring before public exposure.
- Add CSRF defenses if deployment uses cross-site cookie contexts or changes SameSite policy.
- Add audit events for login success/failure and membership changes; avoid logging passwords, cookies, or raw tokens.
- Add integration tests for expiry, revocation, suspended users, inactive memberships, cross-organization and cross-branch access.
- Do not treat this foundation as a completed security review.


## Scope enforcement refinement (0.3.1)

- An organization-wide route requires an active organization membership with `branchId = null`.
- A branch route accepts either an organization-wide membership or an active membership scoped to that exact branch.
- Creating a doctor profile also checks the requested branch against the actor's active membership, because the branch identifier is supplied in the request body.
- This prevents a manager scoped to Branch A from reading organization-wide membership data or creating records in Branch B.
