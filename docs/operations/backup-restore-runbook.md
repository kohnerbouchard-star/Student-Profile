# Backup and Isolated Restore Runbook

**Implementation update: 18 December 2026. RP-07 and RP-09 remain IN_PROGRESS.** [PR #1159](https://github.com/kohnerbouchard-star/Student-Profile/pull/1159) implements the [backup and recovery correction](../roadmaps/econovaria-release-pipeline-overhaul-v1.md#18-december-backup-and-recovery-correction) on the existing branch. The owner confirmed that staging is disposable test data. This runbook describes the revised source; hosted role/credential provisioning, real backup/restore qualification, schedule activation and release acceptance remain separate. Use the [release runbook](release-pipeline.md) for the command/evidence contracts. The beta roadmap remains completion authority.

## Current implementation and observed limits

The implementation extends main `febbafc4819de6f1d47f93854202a9a57201d55c`. [PR #1154](https://github.com/kohnerbouchard-star/Student-Profile/pull/1154) has merged: **Database Backup** owns scheduled/manual capture, while **Recover Release** authenticates restore evidence or performs compatible runtime recovery. Do not recreate the extraction or restore the retired custody entry point.

On 17 December, [backup run 50041463657](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/50041463657/job/154264435759) received an empty `RELEASE_BACKUP_DB_URL` and stopped at `DATABASE_BINDING` before export. The same review found the configured staging reader absent and managed `pg_net` privileges granted to `PUBLIC`. These are dated observations, not assertions that credentials or permissions can never change. That baseline also had a separately reproduced first-staging recovery-selection defect; PR #1159 corrects both lookup and validation selection. Neither a green source test nor this documentation establishes a successful live capture or restore.

The revised ordinary/first-staging and dispatcher-bootstrap paths omit archive/full-restore evidence for the explicitly disposable staging project. Preserved or unclassified staging retains its recovery basis; exact corrective continuations remain strict. Selected production changes require a fresh authenticated capture plus valid periodic restore qualification. Ordinary application releases do not capture new backups. The [recovery validator](../../scripts/release-pipeline/recovery.mjs) supports these explicit archive contracts; managed PITR is not an implemented alternative.

## Operating policy

| Operation | Responsibility in the revised source |
| --- | --- |
| Disposable staging release | The owner confirmed that current test data needs no preservation. Use native migration replay, schema/permission checks and authenticated application acceptance without requiring a full archive/restore. Keep target, migration-history, transactional and worker checks. This classification does not reset the database or automatically recreate acceptance identities. |
| Production backup | One independently scheduled daily and manually runnable capture owner; encrypt and retain archives in the existing private destination. Report failures and unavailable or stale backups independently of application releases. |
| Restore verification | Exercise a selected real production archive in a disposable isolated target at least every 30 days and after incompatible schema, export, recovery-procedure or recipient-key changes. The responsible custodian signs the periodic qualification; its tested archive stays distinct from later fresh captures. |
| Risky production migration | Confirm a suitable recovery point before a destructive or significant data change. Use the same backup operation for a fresh pre-change archive when needed. Managed recovery can become an alternative only after availability and the corresponding release integration are verified. |
| Actual database recovery | Deliberately select the recovery point and destination under the applicable operational authorization. This remains distinct from a restore exercise and from compatible application recovery. A workflow failure must not automatically restore a live database. |

The 17 December connected organization metadata reported the Free plan. Do not assume paid managed backups or PITR are available. [Supabase documents managed daily backups on paid plans and recommends regular off-site exports for Free projects](https://supabase.com/docs/guides/platform/backups). No plan purchase or provider setting change is part of this source implementation.

## Backup credentials and scheduling

Use the minimum effective permissions that support the intended export, including complete reads across required row-level security boundaries. Evaluate a dedicated export login separately from the migration identity, which needs schema/data change authority. Retain the read-only session default as protection against accidental writes; do not describe it as an absolute permission boundary.

The revised staging checker permits the three reviewed `pg_net` table/sequence objects and the `DELETE`-only cleanup capability on `cron.job_run_details`, after validating exact object identity, extension membership, `supabase_admin` ownership and nondelegable managed `PUBLIC` grants. The cron-history exception also requires RLS to remain enabled and rejects any additional write privilege; it does not extend to `cron.job`. It permits direct `pg_read_all_data` membership without administrative delegation, and rejects other membership paths. It retains complete reads, RLS coverage, unexpected application-write/ownership/creation authority and SECURITY DEFINER routine checks; large objects require explicit SELECT without write access. It compares a sanitized privilege fingerprint before and after export. [Supabase explains that new roles inherit platform `PUBLIC` privileges](https://supabase.com/kb/troubleshooting/custom-role-inherits-privileges-that-were-not-explicitly-granted-ddaa1c) and that [project owners cannot individually revoke the managed `pg_net` grants](https://supabase.com/kb/troubleshooting/revoking-access-to-pg_net-objects-has-no-effect-0bbc16). Record the remaining capabilities and confine the credential to trusted backup automation. Preserve checks for missing read coverage, unintended application write authority, wrong target and unexpected privilege changes. Do not grant broad application writes or alter shared extension grants merely to satisfy a failing check.

The complete-schema replay exposed the additional cron-history permission. [The upstream pg_cron extension grants PUBLIC DELETE on its execution-history table](https://github.com/citusdata/pg_cron/blob/main/pg_cron--1.2--1.3.sql), normally constrained by per-user RLS. `BYPASSRLS` gives the full-data reader a real ability to delete that history when it is not operating in a read-only transaction. The checker records this managed capability separately and still rejects application writes, direct scheduler-definition writes and extra cron-history privileges. Keep the credential confined to trusted backup automation; neither the role name nor a read-only default establishes that it is incapable of writes. The replay emits sanitized predicate booleans and counts before any failing assertion, without object data or raw ACLs.

[Supabase also documents that `pg_read_all_data` exposes the PUBLIC cron APIs](https://supabase.com/kb/troubleshooting/revoking-privileges-on-storage-pg_cron-vault-and-extension-objects-has-no-effect-916576#limit-access-to-pg_cron): the intended role can schedule or update its own named jobs and remove its own jobs. These native C functions are not SQL SECURITY DEFINER routines. The catalog check therefore establishes the reviewed ACL policy and read-only capture session, not an absence of scheduler or native-extension side effects. Review the scheduler inventory for unexpected jobs owned by the export login. No scheduler function was invoked by this review.

[Supabase's dedicated-reader example](https://supabase.com/kb/troubleshooting/pg_dump-fails-with-query-would-be-affected-by-row-level-security-policy-1d5783) uses `BYPASSRLS` and `pg_read_all_data`. It instructs that custom role to use `pg_dump` directly because the CLI dump command switches to `postgres`. The revised checker accepts that read role. Apply the reviewed forward migration `20261217232954_backup_reader_internal_trigger_privileges_v1.sql` through the canonical release path before qualifying a reader against the application catalog: it closes PUBLIC access to 15 internal privileged trigger functions while preserving intended runtime use. The native test demonstrates why merely exempting trigger functions would allow a forged temporary-table invocation. Do not enable row-security filtering merely to make an incomplete export pass.

The existing [backup workflow](../../.github/workflows/database-backup.yml) defines staging at 01:17 UTC (10:17 Korea time), production at 02:43 UTC (11:43 Korea time), and a freshness check at minute 31 of each hour. Scheduled capture requires the matching `BACKUP_STAGING_ENABLED` or `BACKUP_PRODUCTION_ENABLED` flag; manual dispatch is separate. Live flag values and unattended operation were not established by the review. All capture jobs use protected environments; the staging runbook also requires human bucket-policy review for each capture. A cron expression therefore does not prove that a daily staging backup runs without an operator. Resolve and verify the approval/schedule arrangement before claiming unattended protection; this document does not change environment protections.

The hourly **Database Backup** summary reports each target separately. It checks the most recently updated completed capture from runs created in the last 72 hours. A rerun can finish later than a higher run ID. A failed capture raises an alert even if an older receipt remains fresh.

| State | Interpretation and operator action |
| --- | --- |
| `disabled` | Scheduled monitoring is off for this target. A green watchdog provides no custody evidence. |
| `missing` | No completed capture was found in the search window. Inspect pending approvals and schedule delivery. |
| `failed` | Inspect the reported run, attempt and conclusion. Correct the cause before another capture. |
| `unverified` | The history, attempt or receipt could not be authenticated. Reconcile the evidence and access. |
| `stale` | The authenticated receipt is over 30 hours old measured from capture start. Investigate overdue capture. |
| `current` | The watchdog verified the custody receipt within the alert window. Check the separate 24-hour migration limit and independent restore evidence before relying on it. |

Missing, failed, unverified and stale results fail the hourly check. The health report never certifies a restore. Release qualification selects successful captures separately and still requires the applicable recovery evidence.

Optional staging backup remains independent of ordinary staging releases. Keep the object uploader scoped to the target bucket. Configuration inspection is a separate permission: [Cloudflare's object-level tokens do not support its configuration REST API](https://developers.cloudflare.com/r2/api/tokens/). Production retains the existing automated policy-read check until a reviewed implementation replaces it. Staging's broader policy-token requirement was removed in #1152; do not reinstate it as an unresolved prerequisite. Preserve existing locks and archives while the operational policy is corrected.

## Phase 1 — Select authority

For a restore exercise, record the archive and source project, captured source commit and migration head, intended recovery scope, disposable target, operator and evidence location. Validate the target before any restore command. It must differ from the source and must not be production or shared staging. Preserve any existing approved recovery procedure and its target restrictions.

For a migration readiness check, identify the actual data-loss tolerance and available recovery point for the selected production change. The archive freshness limit is currently 24 hours; the change may require a fresher point according to its accepted data-loss window. Periodic production restore qualification has a separate maximum of 30 days. Exact corrective continuations still use their exact archive/candidate rehearsal. Managed recovery would require a future verified integration. See [retention and recovery objectives](backup-retention-policy.md).

## Phase 2 — Capture recovery package

Use **Database Backup** on trusted `main` for the selected protected environment once its prerequisites are qualified. Both manual and scheduled capture must use the same maintained implementation. The current exporter uses a PostgreSQL 17 custom archive, age encryption, conditional object creation and byte readback. Only a successful capture with its verified receipt establishes a stored backup. Keep decryption material separate from routine export/upload credentials.

Record archive SHA-256, byte size, source project, source commit, migration head, timestamps, export/tool versions, companion dependencies and storage reference. The receipt also records a schema digest derived from that exact custom archive and a recovery-procedure/format/recipient compatibility record; the schema extraction is only a hash input, not an additional restore operation. Preserve the existing minimum 30-day retention lock. Secret values, archive contents and connection strings must not appear in public repository evidence or Actions artifacts.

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

**Recover Release → controls** defaults to `restore_purpose: exact` for existing version-1 exact rehearsal reports. Use `restore_purpose: periodic` only for a signed version-2 `database-restore-qualification` report for production. The CLI authenticates its original capture, target, signature, compatibility and required observations; it emits periodic controls through the existing artifact mechanism. An ordinary production release separately authenticates the newest suitable capture and verifies compatibility with that qualification and the current procedure. Receipts explicitly record the tested archive and `latestCaptureRestored: false`. Never fabricate coverage, signatures or a successful restore. See the [release runbook](release-pipeline.md#custody-procedure) for execution details.

Compatibility currently requires exact schema, ACL and public role/extension bootstrap fingerprints. Even an additive schema change invalidates reuse; there is no semantic compatibility classifier. After a schema-changing deployment, the next production migration that requires recovery evidence needs a new qualification. Ordinary application-only releases do not require that drill.

Repository validation proves only that the control contract is present and fail-closed. A real rehearsal is complete only after connected evidence exists.

## Qualification and activation still required

- Retain the first-staging selection, preserved/disposable policy, fresh-capture/periodic qualification and exact-correction regressions when modifying the interfaces.
- Demonstrate complete export with the documented effective role capabilities, successful encrypted upload/readback and one representative isolated restoration before declaring the backup path operational.
- Verify enabled scheduling, protected execution, failure notification and missing/stale-backup reporting from actual attempts. Keep disabled, failed, captured, restored and application-verified states distinct.
- Complete hosted staging migration/runtime acceptance under its confirmed disposable policy; source tests already cover its lack of an archival prerequisite and retained safeguards. Risky production changes must still reject missing, stale or incompatible recovery evidence.
- Reconcile this runbook, the existing release runbook and RP-07/RP-09 records with the implementation and observed activation state. Preserve existing archives and the canonical release authority; record any later authorized activation separately from this source implementation.
