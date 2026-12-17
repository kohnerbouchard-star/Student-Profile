# Backup Retention and Recovery Objectives

**Implementation update: 18 December 2026.** [PR #1159](https://github.com/kohnerbouchard-star/Student-Profile/pull/1159) implements the [agreed correction](../roadmaps/econovaria-release-pipeline-overhaul-v1.md#18-december-backup-and-recovery-correction) under RP-07/RP-09. Source implementation is distinct from hosted verification and activation. This source change does not alter live retention rules, schedules, credentials, release approval or data. Existing archives and longer retention already configured must be preserved.

## Current source and activation status

At inspected main `febbafc4819de6f1d47f93854202a9a57201d55c`, [#1154](https://github.com/kohnerbouchard-star/Student-Profile/pull/1154) provides an independent daily/manual backup owner. The [workflow](../../.github/workflows/database-backup.yml) requires explicit per-environment enablement for scheduled capture and uses protected environments for all capture. Staging additionally relies on human bucket-policy review. A schedule in source is not evidence of an available recovery point or unattended operation.

The existing storage contract requires a matching private R2 bucket and a lock of at least 30 days. Production inspects the policy automatically; staging records manual policy review rather than claiming automatic inspection. Live enablement and a current successful production restore were not established by the 17 December review. The same review's organization API returned the Free plan, so managed daily backups or PITR must not be assumed. See the [operational runbook](backup-restore-runbook.md) for the observed blockers and required qualification.

## Environment and change policy

| Situation | Recovery requirement in the revised source |
| --- | --- |
| Explicitly disposable staging | The owner confirmed on 18 December that staging is only a testing database and its data need not be preserved. Configuration records `dataPolicy: disposable`; ordinary/first-staging releases and dispatcher bootstrap omit archive/full-restore controls while retaining replay, schema/permission, worker and authenticated application checks. No reset is implied. |
| Staging with unique or otherwise important data | Use `dataPolicy: preserve`. Initial deployment and material data changes require recovery evidence; unknown classification cannot silently become disposable. Exact corrective rehearsal applies independently of data classification. |
| Routine production protection | Maintain one independent daily backup operation with manual on-demand capture, private encrypted storage, minimum 30-day retention and visible failures/staleness. |
| Destructive or significant production data change | Establish a suitable recovery point before the change, based on the allowed loss of recent data and a usable recovery procedure. Capture a fresh archive through the same operation when needed. |
| Periodic recovery exercise | Restore a selected representative production archive independently of normal deployment at least every 30 days and after incompatible schema, export, recovery-procedure or recipient-key changes. Record measured results and authenticate the explicit periodic qualification. |

A future release integration may accept verified managed recovery when it is actually enabled, covers the required point and has a usable restoration procedure. The current release validator does not implement that alternative. [Supabase's managed-backup availability and limitations](https://supabase.com/docs/guides/platform/backups) must be checked for the selected project before adopting it. Paid service activation is outside this source implementation.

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

The revised source uses a **24-hour maximum fresh-capture age**, a distinct **30-day maximum periodic restore-qualification age**, and the existing **30-hour backup alert threshold**. Compatibility binds the periodic exercise to the same project, schema/export/PG format, public role/extension bootstrap metadata, recovery procedure and recipient identity. The tested archive and newest capture remain separately identified; source checks never assert that the newest archive was restored. These limits are separate from achieved RPO/RTO. Daily capture can be delayed or fail, and a backup within 24 hours may still be too old for a particular production migration. Verify the actual point rather than treating either threshold as an acceptable data-loss promise. Ordinary production readiness expires when either the fresh-capture or periodic-qualification limit is reached. Exact candidate/archive controls retain their earlier bounds, with the additional 15-minute limit for corrective continuations. See [the current release contracts](release-pipeline.md).

## Retention

The current compatibility check requires exact schema/ACL and public role/extension bootstrap fingerprints. Any such change, including an additive schema change, requires a new qualification before the next recovery-gated production migration; application-only releases do not require it. The implementation does not infer semantic compatibility between different schemas.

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
- Simplifying backup requirements must retain migration target/history validation, transactional application, worker-state protection and applicable runtime acceptance. Preserve the canonical release owner and the applicable held-release authorization boundary during source implementation and later activation.

