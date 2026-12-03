# OPS-STAGE-001 — staging recovery artifact verifier

The source-only verifier accepts an independently pinned GitHub artifact for a
staging release. The ZIP contains one bounded, redacted recovery.json object.
The verifier compares the selected artifact ID, raw ZIP SHA-256, producer run,
repository, exact current main release, staging target and canonical suffix batch.
It retains the scope, freshness, measured RPO/RTO and eight acceptance checks for
the native and managed restore target forms.

The caller must obtain producer and current apply-run metadata and each run's
review history directly from the same repository's trusted GitHub API. The named
human reviewer must differ from the recovery operator and both run actors. Any
review fields embedded in the ZIP are rejected. The synthetic fixture proves
validation behavior. The fixture grants no release approval.

Read-only local check with Node 22.23.1 and Python 3:

    node --test scripts/operations/staging-recovery-evidence/verify.test.mjs

The PR workflow runs only that fixture, without a protected environment or a
database step. The protected producer and apply transport still require separate
authorization and integration review. Allowlisted transport must download and
verify the receipt and review histories before database credentials are exposed.
Real recovery timing, custody, Auth/Storage/Edge and connected acceptance,
runtime-catalog equality, suffix qualification and the staging write fence
remain operational prerequisites.


## 2026-12-03 main reconciliation

Normal integration of a61559cff558f7071d1a3569c8e1364ba539d832 preserves all original verifier gates. Carries PR1072's current suffix digest fixture and explicit rejection of the superseded digest. Actual PR1068 exact-path authority retains current-main PR1075 required/critical identities. Roster pins name the complete integrated source, and the exact owner branch remains preview-disabled. No protected workflow dispatch, receipt upload, hosted recovery evidence, live SQL or deployment. Fresh final-head CI required.

Current main has 20 approved rehearsal entries. The independently pinned receipt fixture uses suffix digest a0f66e10e5847b5232020e68bb94dbe3fc98f8bf724ee972dafa4bdafcc2b23f, with explicit rejection of both prior digests. This changes test data only; the verifier still derives and requires the exact checked-in manifest digest.
