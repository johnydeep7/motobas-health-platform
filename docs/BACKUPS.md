# Database backups

The production database is Neon, project `motobas`, branch `production`. Its connection string is the
`DATABASE_URL` secret of this repository, which is what the API on Render uses too.

This repository is **public**, so a database dump may never be stored here: not as an artifact, not in a
release, not in a commit, not in a log. That is why the old `backup-db.yml` (which uploaded a dump as a
workflow artifact) was disabled on 2026-12-10 and replaced.

## How the nightly backup works

`.github/workflows/backup-db.yml` runs on GitHub Actions, scheduled three times a day at 02:17, 09:17 and
16:17 UTC. GitHub's scheduler is best effort and can start a run hours late, so the three slots give the
day three chances; each run looks at the backup repository first and exits immediately when a backup for
the current UTC day is already there. `workflow_dispatch` takes one on demand, with `force` to overwrite
the same day's backup.

One run does this on the runner:

1. `pg_dump --no-owner --no-privileges --format=plain` of the production database, gzipped.
2. Records `table|rows` for every table in the `public` schema as `counts.tsv`.
3. `tar.gz` of `dump.sql.gz` and `counts.tsv`, then gpg symmetric encryption (AES-256, SHA-512 key
   derivation) into `motobas-YYYYMMDD-HHMMSS.tar.gz.gpg`.
4. Decrypts the ciphertext again to prove it opens, then deletes the plaintext dump from the runner.
5. Pushes the encrypted file to the private repository **`johnydeep7/motobas-db-backups`** with a write
   deploy key, keeping the last 30 days and deleting anything older.

Nothing unencrypted leaves the runner, and the workflow fails if anyone ever adds an artifact upload to it.

## Where the backups are and how to open one

They are in `johnydeep7/motobas-db-backups`, folder `backups/`, one file per day. The passphrase is not in
either repository: it lives in the owner's Instinct vault under the entry **`motobas-backup-passphrase`**,
and in this repository as the `BACKUP_GPG_PASSPHRASE` secret. The deploy key that writes to the backup
repository is the `BACKUP_REPO_DEPLOY_KEY` secret, and its public half is a deploy key on that repository.

To restore by hand:

```bash
gpg --decrypt motobas-YYYYMMDD-HHMMSS.tar.gz.gpg > motobas.tar.gz
tar -xzf motobas.tar.gz            # -> dump.sql.gz and counts.tsv
createdb motobas_restore
gunzip -c dump.sql.gz | psql "postgresql://.../motobas_restore" -v ON_ERROR_STOP=1
```

`counts.tsv` holds the row count of every table when the dump was taken, so you can check a restore:

```sql
select count(*) from public.users;   -- compare with the line for public.users in counts.tsv
```

## Second copy on Google Drive

`.github/workflows/drive-backup.yml` copies the newest encrypted file (never the plaintext dump) from the
private backup repository into a folder in the owner's Google Drive, keeping the last 14 copies. It is off
until the owner approves the Google side: it needs a service account with Drive access stored as the
`GOOGLE_DRIVE_SA_JSON` secret and the destination folder's id as `GOOGLE_DRIVE_FOLDER_ID`. Without those
secrets the run does nothing and says so in its summary.

## Proving a restore

`.github/workflows/restore-verify.yml` does it end to end: it pulls the newest encrypted backup, decrypts
it, loads it into a throw-away PostgreSQL 18 service container, and checks that every table and every row
the archive carries came back. It runs by itself every Monday at 03:30 UTC, and by hand at any time
(Actions -> Restore verification -> Run workflow). Run it by hand too after any change to the schema.

The expected numbers come from the dump file itself. A plain-format dump writes one `COPY` block per
table and one line per row, so the workflow counts those lines and compares them with what the restored
database holds; a table that is missing, or empty where the backup has rows, fails the run. `counts.tsv`
(the production counts taken while the backup ran) is printed next to the result as context, and a small
difference there is expected: production keeps writing, so it can be a few rows ahead of the file. On
2026-12-27 three `audit_logs` rows were written in the 25 seconds between `pg_dump` and the count query,
and the older check, which compared the restore with that live count, failed a restore that was good.

### Verified restores

| When | Backup file | Tables | Rows in the backup | Rows restored | Result |
| --- | --- | --- | --- | --- | --- |
| 2026-12-27 | `motobas-20261227-084510` | 90 | 16,519 | 16,519 | every table and every row came back |
| 2026-12-25 | `motobas-20261225-085832` | 80 | 15,339 | 15,339 | every table and every row came back |

The 2026-12-27 run is [52114222116](https://github.com/johnydeep7/motobas-health-platform/actions/runs/52114222116),
the 2026-12-25 run is [51835315955](https://github.com/johnydeep7/motobas-health-platform/actions/runs/51835315955).
In the 2026-12-27 restore the tables that carry the platform's own data all came back whole: organizations 5,
branches 5, users 8, bookings 55, medical_services 42, availability_slots 1,341, directory_listings 159,
patient_profiles 53, analytics_events 9,329, audit_logs 4,028, and 84 applied migrations in
`_prisma_migrations`. The 37 tables that were empty are empty in production too (payments, patient accounts,
physio and dental tables, Telegram, visit notes); nothing was empty that should have held rows.

## The readable directory export

The nightly backup restores everything, but it is encrypted: nobody reads it without the passphrase. The directory
data — the 159 places, their hours and the 27 villages — also has a plain copy that a person can open.

`scripts/export-directory.sh` writes `directory-listings.csv`, `directory-hours.csv`, `villages.csv` and
`export.json` (when it was taken and the row count of every file). It reads only the directory tables, never a
booking or a patient, so the copy holds nothing private.

`.github/workflows/directory-export.yml` runs it on the first of every month (and by hand from Actions), loads the
three CSV files into a throw-away PostgreSQL 18 container, and fails unless every row the files hold matches
`export.json`. Only then does it push them to `johnydeep7/motobas-db-backups`, folder `directory/`, one set per
month, keeping the last 12.

To run it by hand against any database:

```bash
DATABASE_URL=postgres://... scripts/export-directory.sh directory-export
```

A readable copy was taken on 2026-01-02 against production: 159 listings, 160 hour rows, 27 villages, and all three
CSV files parsed back to those counts.

## The old cron script

`scripts/backup-db.sh` still works for a self-hosted database (it keeps 14 days in a local directory). It
is not what runs in production: nothing executes it on the free hosting, and it has no off-machine copy.
