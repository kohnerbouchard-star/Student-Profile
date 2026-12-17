# Backup and Isolated Restore Runbook

**Documentation update: 18 December 2026. RP-07 and RP-09 remain IN_PROGRESS.** This runbook implements the documentation portion of the [backup and recovery correction](../roadmaps/econovaria-release-pipeline-overhaul-v1.md#18-december-backup-and-recovery-correction). The revised operating policy below is planned work; the executable checks and paused release have not changed. Use the [release runbook](release-pipeline.md) for the current command and evidence contracts. The global beta roadmap remains the completion authority.

## Current implementation and observed limits

The inspected source is main `febbafc4819de6f1d47f93854202a9a57201d55c`. [PR #1154](https://github.com/kohnerbouchard-star/Student-Profile/pull/1154) has merged: **Database Backup** owns scheduled/manual capture, while **Recover Release** authenticates restore evidence or performs compatible runtime recovery. Do not recreate the extraction or restore the retired custody entry point.

On 17 December, [backup run 50041463657](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/50041463657/job/154264435759) received an empty `RELEASE_BACKUP_DB_URL` and stopped at `DATABASE_BINDING` before export. The same review found the configured staging reader absent and managed `pg_net` privileges granted to `PUBLIC`. These are dated observations, not assertions that credentials or permissions can never change. The source also has a separately reproduced first-staging recovery-selection defect; its correction is tracked in the canonical plan. Neither a green source test nor this documentation establishes a successful live capture or restore.

The current first-staging and dispatcher-bootstrap paths still require the custom archive and signed restore evidence. Selected production changes and corrective rehearsals also require recovery evidence. Ordinary later application releases do not inherently perform a new backup. The [current recovery validator](../../scripts/release-pipeline/recovery.mjs) accepts the custom archive/restore contract; managed PITR is not yet an alternative implemented path.

## Planned operating policy

| Operation | Responsibility after the correction is implemented and verified |
| --- | --- |
| Rebuildable staging release | Establish that migrations and fixtures can reconstruct the needed state, preserve any unique data, then use migration replay, schema/permission checks and application smoke tests. Remove the mandatory full archive and signed restore prerequisite for that reconstructible state. Keep target, migration-history, transactional, worker and runtime checks. |
| Production backup | One independently scheduled daily and manually runnable capture owner; encrypt and retain archives in the existing private destination. Report failures and unavailable or stale backups independently of application releases. |
| Restore verification | Exercise a selected real archive in a disposable isolated target on a documented periodic cadence, and after material backup/recovery changes. Establish the cadence and responsible operator during initial qualification. A fresh full exercise is not a prerequisite for every ordinary release. |
| Risky production migration | Confirm a suitable recovery point before a destructive or significant data change. Use the same backup operation for a fresh pre-change archive when needed. Managed recovery can become an alternative only after availability and the corresponding release integration are verified. |
| Actual database recovery | Deliberately select the recovery point and destination under the applicable operational authorization. This remains distinct from a restore exercise and from compatible application recovery. A workflow failure must not automatically restore a live database. |

The 17 December connected organization metadata reported the Free plan. Do not assume paid managed backups or PITR are available. [Supabase documents managed daily backups on paid plans and recommends regular off-site exports for Free projects](https://supabase.com/docs/guides/platform/backups). No plan purchase or provider setting change is part of this documentation update.

## Backup credentials and scheduling

Use the minimum effective permissions that support the intended export, including complete reads across required row-level security boundaries. Evaluate a dedicated export login separately from the migration identity, which needs schema/data change authority. Retain the read-only session default as protection against accidental writes; do not describe it as an absolute permission boundary.

The follow-up must replace the staging requirement for zero effective writes everywhere with a documented policy compatible with managed Supabase. [Supabase explains that new roles inherit platform `PUBLIC` privileges](https://supabase.com/kb/troubleshooting/custom-role-inherits-privileges-that-were-not-explicitly-granted-ddaa1c) and that [project owners cannot individually revoke the managed `pg_net` grants](https://supabase.com/kb/troubleshooting/revoking-access-to-pg_net-objects-has-no-effect-0bbc16). Record the remaining capabilities and confine the credential to trusted backup automation. Preserve checks for missing read coverage, unintended application write authority, wrong target and unexpected privilege changes. Do not grant broad application writes or alter shared extension grants merely to satisfy a failing check.

[Supabase's dedicated-reader example](https://supabase.com/kb/troubleshooting/pg_dump-fails-with-query-would-be-affected-by-row-level-security-policy-1d5783) uses `BYPASSRLS` and `pg_read_all_data`. It instructs that custom role to use `pg_dump` directly because the CLI dump command switches to `postgres`. The current staging checker rejects all role membership, so provisioning that example alone cannot satisfy current code. Correct and qualify the policy before retrying credential setup. Do not enable row-security filtering merely to make an incomplete export pass.

The existing [backup workflow](../../.github/workflows/database-backup.yml) defines staging at 01:17 UTC (10:17 Korea time), production at 02:43 UTC (11:43 Korea time), and a freshness check at minute 31 of each hour. Scheduled capture requires the matching `BACKUP_STAGING_ENABLED` or `BACKUP_PRODUCTION_ENABLED` flag; manual dispatch is separate. Live flag values and unattended operation were not established by the review. All capture jobs use protected environments; the staging runbook also requires human bucket-policy review for each capture. A cron expression therefore does not prove that a daily staging backup runs without an operator. Resolve and verify the approval/schedule arrangement before claiming unattended protection; this document does not change environment protections.

Keep the object uploader scoped to the target bucket. Configuration inspection is a separate permission: [Cloudflare's object-level tokens do not support its configuration REST API](https://developers.cloudflare.com/r2/api/tokens/). Production retains the existing automated policy-read check until a reviewed implementation replaces it. Staging's broader policy-token requirement was removed in #1152; do not reinstate it as an unresolved prerequisite. Preserve existing locks and archives while the operational policy is corrected.

## Phase 1 — Select authority

For a restore exercise, record the archive and source project, captured source commit and migration head, intended recovery scope, disposable target, operator and evidence location. Validate the target before any restore command. It must differ from the source and must not be production or shared staging. Preserve any existing approved recovery procedure and its target restrictions.

For a migration readiness check, identify the actual data-loss tolerance and available recovery point for the selected production change. A sufficiently recent archive and usable restoration procedure, or verified managed recovery after its planned integration, can meet that need. The age of the latest full restore exercise is a separate measure of recovery confidence. See [retention and recovery objectives](backup-retention-policy.md).

## Phase 2 — Capture recovery package

Use **Database Backup** on trusted `main` for the selected protected environment once its prerequisites are qualified. Both manual and scheduled capture must use the same maintained implementation. The current exporter uses a PostgreSQL 17 custom archive, age encryption, conditional object creation and byte readback. Only a successful capture with its verified receipt establishes a stored backup. Keep decryption material separate from routine export/upload credentials.

Record archive SHA-256, byte size, source project, source commit, migration head, timestamps, export/tool versions, companion dependencies and storage reference. Preserve the existing minimum 30-day retention lock. Secret values, archive contents and connection strings must not appear in public repository evidence or Actions artifacts.

Coverage must be explicit:

- Database schema, application data, migration ledger, sequences, functions, policies and grants, including required Auth identities and their relationships.
- Role definitions and extension/bootstrap prerequisites needed by restoration. A single `pg_dump` archive does not include cluster-wide role definitions; [PostgreSQL documents these as separate recovery inputs](https://www.postgresql.org/docs/17/backup-dump.html).
- Actual Storage file bytes when used, with their matching database metadata. Supabase database backups do not include those bytes. An inventory alone does not restore a missing file.
- Exact Edge/application source, provider configuration and configuration names, plus a secure route to required credentials. Their presence in source control does not demonstrate that a full project has been restored.

Reuse the established coverage; record limitations without representing a partial export as full application recovery. Do not claim a single atomic snapshot across separately captured database and Storage services unless demonstrated.

## Phase 3 — Verify before restore

Fetch the selected stored archive independently, check its digest against the successful receipt and confirm that the required decryption material and companion inputs are available. A matching checksum proves byte integrity, not recoverability.

Use a disposable private recovery environment. Disable or isolate restored schedulers, webhooks, workers and external integrations before they can act. Do not overwrite a shared environment to prove recovery. Synthetic fixtures can verify the tooling but do not establish that a representative live archive restores correctly.

## Phase 4 — Restore and reconstruct

Follow the existing isolated `restore-offline` procedure in the [release runbook](release-pipeline.md#custody-procedure), using a compatible PostgreSQL image and the recorded role/extension prerequisites. Preserve its local isolation and error handling. Do not remove guards to run a restore against a live service.

Reconstruct the configuration and application components required by the declared exercise scope from the recorded source. Verify the result against that source and the archive snapshot. An actual production recovery uses the separately selected destination and recovery point; a passed rehearsal never dispatches it automatically.

## Phase 5 — Validate

Verify restored migration identity, schema, permissions and representative data relationships. Check applicable economic invariants, including balances, ledger references, Inventory, Contracts, stock holdings/orders and Auth mapping. Compare counts and totals with the same backup snapshot, not the moving source database.

For a full application recovery claim, also verify required Storage bytes, configuration and Edge source, then run connected Admin, Player desktop and Player mobile smoke tests in the isolated environment. Record database-level success separately when those application checks have not run. Supabase's [backup guidance](https://supabase.com/docs/guides/deployment/ci/backups) likewise distinguishes generating a dump from checking that it restores.

## Phase 6 — Finalize evidence

Record start/end timestamps, measured data-loss window (RPO) and elapsed recovery time (RTO), archive/target identities, failures, manual interventions and the checks actually completed. Confirm that the exercise did not modify production, and record disposal of the temporary target. Scan public evidence for credentials, tokens, access codes, personal data and sensitive payloads; publish only the necessary sanitized identifiers and results.

The current signed-controls format remains the release consumer until its replacement is implemented. Do not fabricate coverage, signatures or a green receipt to bridge that transition. Under the planned policy, periodic recovery evidence stays independently visible; ordinary releases do not acquire a new mandatory full-restore exercise merely because that evidence is recorded separately.

Repository validation proves only that the control contract is present and fail-closed. A real rehearsal is complete only after connected evidence exists.

## Qualification required by the follow-up

- Correct the first-staging evidence lookup/validation mismatch and test the actual CLI-to-adapter boundary.
- Demonstrate complete export with the documented effective role capabilities, successful encrypted upload/readback and one representative isolated restoration before declaring the backup path operational.
- Verify enabled scheduling, protected execution, failure notification and missing/stale-backup reporting from actual attempts. Keep disabled, failed, captured, restored and application-verified states distinct.
- Demonstrate that reconstructible staging can complete the revised migration/runtime qualification without a full archival restore prerequisite, while risky production changes reject missing or unsuitable recovery points.
- Reconcile this runbook, the existing release runbook and RP-07/RP-09 records with the implementation and observed activation state. Preserve current pauses, archives and release authority during this documentation-first step.

