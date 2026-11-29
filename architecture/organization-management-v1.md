# Organization, branch, and provider management — v1

## Implemented API surface

All routes use the `/api/v1` prefix and require an authenticated session unless noted.

| Method | Route | Access | Behavior |
|---|---|---|---|
| POST | `/organizations` | Authenticated user | Creates an unverified organization and an active OWNER membership in one transaction |
| GET | `/organizations/:organizationId` | OWNER, MANAGER | Returns organization status, branches, locations, and active memberships |
| POST | `/organizations/:organizationId/branches` | OWNER, MANAGER | Creates an inactive-by-default branch using an existing village ID |
| POST | `/organizations/:organizationId/branches/:branchId/doctors` | OWNER, MANAGER | Creates an unverified doctor profile and optional specialty links |
| POST | `/organizations/:organizationId/branches/:branchId/services` | OWNER, MANAGER | Creates an inactive branch-service offering |

## Trust and publication rules

- New organizations default to `UNVERIFIED`.
- New branches are not published until the organization is verified and the branch is explicitly activated.
- New doctor profiles default to `UNVERIFIED`.
- New branch-service offerings are created with `isActive=false`.
- The public directory already requires verified organizations, active branches, active services, and verified doctor profiles when a doctor is attached.
- No API in this module can mark an organization, doctor, branch, or service as verified.
- Doctor account linking is deliberately excluded. A manager must not be able to attach an arbitrary existing user account to a doctor profile. A separate invitation and acceptance workflow is required.

## Authorization

The session guard resolves active memberships from the database. The organization membership guard checks organization ID and role. Organization-wide overview is restricted to OWNER and MANAGER because it includes branch and membership data. Branch-level membership cannot use organization-wide management endpoints.

## Audit trail

Organization, branch, doctor-profile, and service-offering creation writes an AuditLog row in the same database transaction as the entity.

## Remaining work

- Admin verification queue and evidence review.
- Branch activation/deactivation workflow.
- Doctor invitation and account-claim workflow.
- Staff membership invitations, role changes, and revocation.
- Specialty and service taxonomy management by platform administrators.
- Pagination and search for large organization workspaces.
- Integration tests proving cross-organization and cross-branch access denial.
