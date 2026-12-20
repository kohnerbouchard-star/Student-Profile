# Econovaria operations

## Current operating guides

- [Release operations](release-pipeline.md) governs environment setup, staging, production promotion, verification and compatible recovery. Target identities come from [environments.json](../../config/release/environments.json).
- [CI validation](ci-validation.md) covers routing, generated workflows and rollout of the four main checks. See [repository settings](github-repository-settings.md) for policy recommendations and [workflow inventory](release-workflow-inventory.md) for historical dispositions.
- [Backup and restore](backup-restore-runbook.md) separates encrypted capture, custody and independent restore evidence.
- [Incident response](incident-response-runbook.md) and [legacy containment](legacy-service-containment.md) cover escalation and ownership.

## Records and templates

- The [change-control policy](production-change-control.md) and [execution plan](production-grade-execution-plan.md) document governance and launch criteria.
- The [production manifest](production-manifest-2026-07-17.json) and [branch audit](branch-cleanup-2026-07-17.md) are dated snapshots.
- The [staging rehearsal](staging-readiness-preflight.md) is historical. The [isolated platform](isolated-staging-release-platform.md) and [earlier promotion procedure](release-promotion-runbook.md) redirect to the current runbook.
- The environment and promotion templates, `schemas/` and `evidence/` document earlier contracts and records.

These records cannot authorize a release or establish the state of a current
candidate. Use the [release receipts](release-pipeline.md#qualification-and-immutable-evidence)
for the exact source and attempt.

Do not put API keys, access tokens, passwords, refresh tokens, database URLs, or
secret values in this directory. Record secret names and owners only.
