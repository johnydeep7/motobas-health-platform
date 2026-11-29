# 0.21.0

Second research pass on the Metoubes directory seed: 39 entries (was 28), still all UNVERIFIED and hidden.

- Per-field corroboration (existence, address, phone): CORROBORATED, SINGLE, CONFLICT, MISSING. Conflicting values are not stored.
- Conflicts and notes are kept per entry and shown to the admin with the status.
- New admin payment-destination API and web screen (PLATFORM switch), and the directory review list on the admin page.
- New migration 20261126100000 (field_status, conflicts). New kind RADIOLOGY.
- Tests: corroboration rules, evidence must be among the sources, conflicted phones never stored, real seed checks. Full suite run.
