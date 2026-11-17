# Backup and recovery runbook

This runbook is for the synthetic-data simulation. Production backups must be encrypted, access-controlled, monitored, stored in a separate failure domain, and covered by an approved retention and legal-hold policy. Never put secrets or patient data in source control.

## Required schedule

Configure an external scheduler (for example, Azure Backup or a secured operations runner) to:

1. Take a consistent MongoDB backup at least daily and before schema deployments.
2. Back up the encrypted report/image storage volume at least daily, after the MongoDB snapshot or using a coordinated snapshot.
3. Encrypt backup artifacts with a key managed separately from the source database. Keep keys in Key Vault/KMS; a backup without its key is unrecoverable.
4. Retain at least 30 daily and 12 monthly recovery points, subject to the organisation's approved retention and legal-hold schedule.
5. Alert on missed jobs, failed integrity checks, or restore-point age beyond the recovery objective.

The repository does not configure a production backup scheduler or remote backup destination. The commands below are manual verification examples, not evidence that scheduled backups are running.

## Create a local test backup

From the project directory with Docker Compose running and MongoDB healthy:

```powershell
New-Item -ItemType Directory -Force .\backup-test | Out-Null
docker compose exec -T mongo mongodump --db aarogya_drishti --archive --gzip > .\backup-test\aarogya.archive.gz
docker compose cp api:/var/lib/aarogya/reports .\backup-test\reports
```

Verify the archive is non-empty and record a SHA-256 checksum. Encrypt and copy both artifacts to the approved backup destination before considering the backup protected. Treat these local artifacts as sensitive even though the app is intended for synthetic data.

## Restore test

Perform restore tests in an isolated environment, never over the live database:

1. Create a separate MongoDB database and isolated encrypted-report directory with the matching test key.
2. Restore the archive into the isolated MongoDB instance using `mongorestore --drop --gzip --archive=<archive-file>`.
3. Restore the report directory and verify file permissions and decryption using an authorised application request.
4. Start the API against the isolated database and run `npm test` from `server`.
5. Verify health, login, patient/consent history, encrypted report reads, append-only audit history, and that no restored user can access another patient's record.
6. Record restore duration, checksum results, operator, date, and any failures in the organisation's change record; delete the isolated data securely after approval.

## Recovery sequence

1. Declare the incident, identify the latest known-good backup, and prevent writes to the damaged deployment.
2. Provision isolated infrastructure and restore the Mongo archive and encrypted file volume together.
3. Restore encryption keys from the approved key-management service; do not generate replacements for existing encrypted objects.
4. Rotate database credentials, application secrets, session signing keys, storage credentials, and provider tokens if compromise is suspected.
5. Verify data counts, health checks, consent gates, audit access, file decryption, and role boundaries before reconnecting users.
6. Reconcile writes made after the backup only through a reviewed recovery procedure. Never replay untrusted sync operations blindly.
7. Notify the privacy/security incident owner and follow applicable breach assessment and notification procedures.

## Recovery objectives

The application has no configured production RPO/RTO, cross-region replica, or remote backup target. The deployment owner must approve and test those objectives before any non-synthetic use.
