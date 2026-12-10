# Incident record: repository visibility and database dump artifacts, 10 December 2026

## What happened

- `johnydeep7/motobas-health-platform` was set to public at **2026-12-10T02:56:38Z** and back to private at **2026-12-10T03:08:37Z**, a window of 11 minutes 59 seconds.
- During that window the repository held eight Actions artifacts from the nightly backup workflow, named `db-backup-<run_id>`, all unexpired. They were created between 2026-12-02T16:01Z and 2026-12-09T22:52Z with 30-day retention. Each one was a full `pg_dump` of the production database in custom format, plus a `contents.txt` listing table names.
- The eight artifacts were deleted at **2026-12-10T03:09Z**. 101 other artifacts remain in the repository; none is a database dump.
- No dump was created during the window. The last backup run was 2026-12-09T22:51Z.
- Artifact metadata (name, size, run id, creation date) was readable without authentication while the repository was public. Artifact bytes were not: GitHub requires a signed-in account to download an artifact, from a public repository too. GitHub keeps no download record for artifacts, so this record makes no claim about whether anything was downloaded.
- The backup workflow `.github/workflows/backup-db.yml` is disabled (`disabled_manually`).

## Rule that comes out of it

A database dump must never be an Actions artifact. Artifacts inherit the repository's visibility, and visibility can change without anyone revisiting the workflows that publish them. Any future dump is encrypted on the runner before it leaves it and goes to storage we control, never to this repository.
