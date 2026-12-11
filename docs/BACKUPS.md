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

## Proving a restore

`.github/workflows/restore-verify.yml` does it end to end and needs nothing but a manual run
(Actions -> Restore verification -> Run workflow). It pulls the newest encrypted backup, decrypts it,
loads it into a throw-away PostgreSQL 18 service container, and compares every table's row count with
`counts.tsv` from the same archive. It fails when any table differs, and prints the counts either way.
Run it monthly, and after any change to the schema.

## The old cron script

`scripts/backup-db.sh` still works for a self-hosted database (it keeps 14 days in a local directory). It
is not what runs in production: nothing executes it on the free hosting, and it has no off-machine copy.
