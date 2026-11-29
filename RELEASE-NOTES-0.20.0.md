# 0.20.0

Directory seed for Metoubes and nearby villages, all unverified and hidden.

- New table directory_listings (migration 20261126090000), separate from Organization. Not bookable.
- Seed file with sources per entry, idempotent import script (`npm run directory:import`).
- Public GET /directory/listings returns VERIFIED only, grouped by specialty.
- Admin list with counts per specialty, and verify or reject with audit.
- Tests: seed validity, idempotent import, unverified never public, verify makes it public, re-import keeps the decision (4 new).
- Docs: docs/DIRECTORY-SEED.md.
