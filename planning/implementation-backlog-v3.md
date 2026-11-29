# Implementation backlog — revision 0.3.1

## Completed in this revision

- Organization creation with creator OWNER membership in one transaction.
- Organization overview restricted to OWNER/MANAGER.
- Branch creation scoped to an organization and validated against existing village taxonomy.
- Doctor profile creation with optional existing specialty links.
- Branch-service offering creation scoped to the target organization and branch.
- Audit log entries written transactionally for all creation operations.
- Publication defaults are closed: organizations and doctors remain unverified; branch-service offerings are inactive.
- Arbitrary doctor user-account linking is intentionally excluded pending a secure invitation/claim workflow.

## Next implementation gate

1. Add platform-admin identity and authorization, separate from organization roles.
2. Build organization/doctor/branch verification queue and review evidence workflow.
3. Add branch activation and service-offering activation only after approval.
4. Add staff and doctor invitation, acceptance, role changes, and revocation.
5. Add specialty/service taxonomy read endpoints and verified seed process.
6. Add pagination, filtering, and organization dashboard views.
7. Add integration tests for cross-organization and branch-scope access denial.
8. Run Prisma validate/generate and PostgreSQL migrations on a Docker-enabled environment.
