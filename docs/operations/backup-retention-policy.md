# Backup Retention and Recovery Objectives

**Documentation update: 18 December 2026.** This policy records the [agreed backup and recovery correction](../roadmaps/econovaria-release-pipeline-overhaul-v1.md#18-december-backup-and-recovery-correction) under RP-07/RP-09. The correction is pending implementation and verification. It changes no live retention rule, schedule, credential, release approval or data. Existing archives and longer retention already configured must be preserved.

## Current source and activation status

At inspected main `febbafc4819de6f1d47f93854202a9a57201d55c`, [#1154](https://github.com/kohnerbouchard-star/Student-Profile/pull/1154) provides an independent daily/manual backup owner. The [workflow](../../.github/workflows/database-backup.yml) requires explicit per-environment enablement for scheduled capture and uses protected environments for all capture. Staging additionally relies on human bucket-policy review. A schedule in source is not evidence of an available recovery point or unattended operation.

The existing storage contract requires a matching private R2 bucket and a lock of at least 30 days. Production inspects the policy automatically; staging records manual policy review rather than claiming automatic inspection. Live enablement and a current successful production restore were not established by the 17 December review. The same review's organization API returned the Free plan, so managed daily backups or PITR must not be assumed. See the [operational runbook](backup-restore-runbook.md) for the observed blockers and required qualification.

## Environment and change policy

| Situation | Planned recovery requirement |
| --- | --- |
| Staging reproducible from migrations and fixtures | Document replaceability and preserve unique data before applying the simplified release policy. Migration replay, schema/permission checks and application smoke tests remain required; a full archival restore is not a universal staging prerequisite. |
| Staging with unique or otherwise important data | Protect that data according to its actual recovery needs. The label "staging" is insufficient justification to discard it. |
| Routine production protection | Maintain one independent daily backup operation with manual on-demand capture, private encrypted storage, minimum 30-day retention and visible failures/staleness. |
| Destructive or significant production data change | Establish a suitable recovery point before the change, based on the allowed loss of recent data and a usable recovery procedure. Capture a fresh archive through the same operation when needed. |
| Periodic recovery exercise | Restore a selected representative archive independently of normal deployment, on a cadence recorded during qualification and after material changes to backup or restore behavior. Record measured recovery results. |

The planned release policy may accept verified managed recovery as an alternative when it is actually enabled, covers the required point and has a usable restoration procedure. The current release validator does not implement that alternative. [Supabase's managed-backup availability and limitations](https://supabase.com/docs/guides/platform/backups) must be checked for the selected project before adopting it. Paid service activation is outside this documentation change.

## Objectives

RPO describes how much recent data could be lost; RTO describes the time needed to restore service. A configured schedule, retained file or green source test proves neither. Record the available recovery point and measured restore duration; choose the production change's acceptable loss window through the existing release review, without introducing another evidence service or approval framework.

The values below were earlier planning estimates. They remain visible for review but are **unmeasured and are not active guarantees or additional release gates**. Reconcile them with the first representative recovery exercise and the actual importance of each data domain.

| Recovery domain | Earlier proposed RPO | Earlier proposed RTO |
|---|---:|---:|
| Database schema and migration ledger | 24 hours | 4 hours |
| Application data and financial ledger | 24 hours | 4 hours |
| Auth mapping and configuration names | 24 hours | 6 hours |
| Storage inventory and referenced objects | 24 hours | 8 hours |
| Edge Function source and release identity | One approved release | 2 hours |

The current source uses a 24-hour maximum age for the relevant archive/restore evidence and a 30-hour backup alert threshold. Those are separate from achieved RPO/RTO. Daily capture can be delayed or fail, and a backup within 24 hours may still be too old for a particular production migration. Verify the actual point rather than treating either threshold as an acceptable data-loss promise. The ordinary signed-controls lifetime is bounded by the archive's start time plus the configured age; corrective continuations retain their shorter limit. See [the current release contracts](release-pipeline.md).

## Retention

- Preserve the existing minimum 30-day R2 lock for retained database archives and required maintenance checkpoints. Continue using the separate private bucket for each environment; do not mix their recovery points.
- Retain encrypted archives outside the source database platform, with the decryption material recoverable separately. Record SHA-256, byte size, source commit, migration head, source project, timestamps, scope and custody reference.
- A retention deadline projected from a manually reviewed rule must remain identified as a projection. It is not a fresh automated inspection of the live bucket.
- Lifecycle expiry must respect the effective lock and any existing longer retention. This update does not delete archives, shorten locks, enable a new cleanup job or replace an established deletion policy.
- Never commit archive bytes, credentials, connection strings, access codes or private encryption material. Public evidence contains sanitized metadata only.

The previous seven-daily/four-weekly/twelve-monthly tiers were proposals without activation evidence in this policy. They do not describe a verified running schedule and must not be used to reduce the 30-day minimum. Longer-term retention can be reviewed against storage cost and recovery needs separately; it is not a new prerequisite for simplifying staging. Preserve any longer-lived archives that already exist.

[Cloudflare bucket locks](https://developers.cloudflare.com/r2/buckets/bucket-locks/) prevent overwrites and deletion while applicable. Administrative authority can change the rules, so describe the boundary accurately. Keep routine upload credentials scoped to objects, without authority to change retention. [Object access and bucket-configuration inspection use different permission scopes](https://developers.cloudflare.com/r2/api/tokens/). Keep policy administration separate from capture credentials.

## Safety gates

- For an isolated recovery exercise, source and target identities must be explicit and different; the target must not be production or shared staging. Actual live recovery is a distinct deliberate operation with a selected point and destination under its operational authorization.
- Restore testing must isolate schedulers, webhooks, workers and external integrations before restored state can act. Synthetic fixtures verify the tooling only; qualify a representative archive before claiming live recovery coverage.
- Checksums establish file integrity. Restored schema, data relationships and application behavior establish the corresponding recovery scope. Label any missing Storage bytes, global role dependencies or provider configuration explicitly.
- Evidence must remain redacted and identify failures, manual interventions and checks that were not executed. Keep backup availability, restore success and complete application recovery distinct.
- Simplifying backup requirements must retain migration target/history validation, transactional application, worker-state protection and applicable runtime acceptance. Preserve the canonical release owner and existing pause during this documentation-first correction.

