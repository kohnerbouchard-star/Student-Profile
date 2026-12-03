# OPS-STAGE-001 — protected recovery evidence transport

This draft adds an exact-main, staging-only manual publisher for a redacted
recovery summary, plus a protected evidence preflight. The publisher verifies
the actual GitHub review history alongside the existing recovery contract
before offering one bounded recovery.json artifact. The preflight accepts the
producer run ID, artifact ID and GitHub sha256 ZIP digest from that separate run.
This removes the in-tree receipt requirement without weakening source identity.

The preflight reads both runs' independent staging approvals from GitHub, checks
exact-main replay and rehearsal provenance, and requires the runtime catalog to
match exactly. It reuses the suffix receipt gate and held qualification record
from e68862aceb5bfc3c198cccf7cd951a73c3b5d2db. It has no database credentials,
SQL execution, deployment step or invocation of the held apply runner. A valid
evidence bundle reports apply held until the authoritative all-caller fence and
old-worker drain can be separately reviewed.

The artifact will contain only the redacted JSON when the publisher is separately
authorized to run. Backup bytes and private custodian evidence stay outside GitHub.
The review is scoped to synthetic fixtures, workflow trigger safety and archive
binding. Actual approval, recovery timings and all live evidence remain pending.

Local verification with Node 22.23.1 and Python 3 from the repository root:

    node --test scripts/operations/staging-recovery-evidence/verify.test.mjs

## Current-main source reconciliation — 2026-12-03

Existing PR1069 normally integrates main edd76e93d47c53aa064802a91ab6b806ea48d702, preserving both the original protected transport and merged PR1068 verifier. Both obsolete suffix-digest rejection regressions remain alongside the transport's automatic-event, wrong-source, wrong-target, missing-review, artifact and held-apply tests. Only the existing preview-disabled branch is added to current main's Vercel exclusions, with its strict equality regression. Actual PR1069 authority retains every current-main required/critical check and denies deployment, mutation and secret values. Both Roster roles must pin one complete authority-inclusive source carrier.

Protected publisher/preflight workflow source and control.mjs are unchanged from ffc00af4592b3e5138ca4dcbd510bc7b1b43b8bb. They remain manual-only, exact-main, first-attempt, affirmative-input and staging-environment guarded; PR CI runs synthetic receipt fixtures only. This historical eec-target evidence transport is distinct from clean-stage Edge convergence in PR1082. It does not authorize a hosted invocation, generate real approvals, make old restore proof current, enable the held apply runner or qualify an expanded suffix. Keep draft and merge-held behind PR1082's legacy activation retirement, then reconcile actual main and qualify renewed exact-head gates.

Focused current-main source qualification passed 49/49 synthetic receipt, protected-transport, suffix and authority cases under exact Node 22.23.1 (and supplemental Node24). Actual PR1069 scope accepts 14 changed paths under 16 locks; required/critical identities remain exactly main's 108/66. Full complete-pair Roster runtime equivalence passes. Protected workflow, transport implementation and control.mjs bytes remain exactly the original published owner; only tests/config/docs/authority and pin integration are reconciled. These checks do not supply live approvals or restore evidence.

Extended local qualification uses Node22.23.1, npm10.9.7 and Deno2.9.3: root and backend dependency installation with lifecycle scripts disabled, full npm test and backend core TypeScript pass. Aggregate Edge typechecking stops with connection refused at the unchanged frozen Supabase SDK URL https://esm.sh/@supabase/supabase-js@2.108.2/denonext/supabase-js.mjs. Backend smoke reached the same frozen download and remains unqualified. No proxy, CA, lockfile, SDK pin, assertion or runtime/release guard was changed to work around this external limitation. Fresh exact-head hosted qualification remains mandatory.

## Current clean-staging review — 2026-12-03

OPS-STAGE-001 remains IMPLEMENTED_NOT_MERGED. Prepare on exact main b6ffd2c3d57d47f54e0cf5520736ef3d07d03969 while Banking1084 is separately owned and has sequence priority. Preserve original1069 head d6ac196cd38f1c8ad99766639725f092f4215f27 and its protected receipt/transport. No branch publication or new CI is needed before Banking finishes; this tranche is an unreferenced source review only.

### Evidence identities and limits

| Evidence | Verified public source | Meaning |
| --- | --- | --- |
| Current protected clean staging | scripts/release-target/contract.mjs TARGETS.staging = hyagywlfurjjscsfxhkr | Current source binding; production remains cgiukdjwicykrmtkhudh. |
| Retired staging | TARGETS.retiredStaging and legacy suffix-control PROJECT = eecvbssdvarfcykcfrny | Historical transport remains pinned here; it is not current clean-target authority. |
| Current release evidence | release-target contract and merged release-clean-staging scope | Exact clean project/source/run/attempt/file hashes and at most24-hour freshness; protected reviewer/exact-main policy, Edge convergence and database parity are separately required. Old exceptions/approvals are not transplanted. |
| Legacy recovery evidence | existing receipt verifier, control and protected transport | Different backup/restore/RPO/RTO/check schema, independent producer/preflight reviews, bounded ZIP and exact digests, historical batch/fence gates. This does not substitute for current release evidence. |

A read-only query of workflow_dispatch run metadata for exact current main b6ffd2c3 returned no runs. No protected artifact, review history, backup, live schema/ledger, credential or private custodian provenance was downloaded/exported. Accordingly this review claims no current hosted recovery or release certificate. Source bindings and synthetic behavior are proven; live qualification remains separate.

The source plans also differ: APPROVED_SUFFIXES.slice(1) currently has19 entries, while legacy control.loadBatch requires15 and fails before transport with19 !=15. Its historical rehearsal acceptance still names15 applied/16 certified. Do not widen the batch, change the target constant, recalculate acceptance into a passing record, reuse retired approvals or turn NOT_RUN into PASS. Clean staging migration/Edge release proof is governed by the current source contract; a migration head alone is not full service recovery evidence.

### Minimal guard and preserved transport

Keep manual publisher/preflight workflows, offline receipt verifier, legacy control, qualification NOT_RUN record, ZIP/digest limits, first-attempt/exact-main/independent reviews, and unconditional apply/fence hold intact. Add only a canonical-target guard at the start of the actual CLI, before event/receipt reads, batch assembly or GitHub provenance calls. Since legacy PROJECT is retired and differs from current clean staging, the CLI refuses with the existing bounded failure output. Exported offline synthetic receipt/transport verification remains available unchanged; this guard does not relabel old evidence or port the legacy protocol to the clean target. The synthetic-only verifier workflow watches the canonical target contract too, and authority locks that unchanged file read-only.

Future clean-target transport requires separately reviewed receipt/batch compatibility, current exact-source protected evidence and the existing fence/worker-drain and qualification prerequisites. Replacing a project string alone is insufficient. No apply runner, SQL execution, DB credential, deployment path, hosted setting or workflow dispatch is enabled.

### Disposable proof

All17 recovery/transport synthetic groups pass under Node22.23.1/Python3. Four added cases distinguish retired/current targets, reject current clean release receipts or clean-labeled historical receipts as legacy recovery authority, and execute publisher/preflight CLIs using newly owned temporary directories with a fake gh binary and synthetic sentinel input. Both reject with fixed output, no API marker, no receipt file and no sentinel disclosure. No genuine provenance is fetched. A negative control removing only the new CLI guard makes the publisher regression fail because the fake API marker is written; source is restored immediately afterward. The legacy preflight independently remains blocked by its19-versus15 source assembly mismatch. Existing positive legacy format/digest/review/held-apply tests still pass.

### Independent source sequencing

#735 and #1077 have no code/import/workflow dependency on the1069 transport. The bounded735 candidate changes only seven manual/probe production-origin/CORS constants, keeps the active automatic release packet main-identical, and preserves its deferred packet/hash and shared ownership merge hold. It can be reconciled/qualified as source independently; actual activation/release remains separately held.

#1077 independently supplies environment-bound recovery/verification destinations and fails closed without a valid protected clean-preview origin. Its source can be reconciled and tested independently. Hosted preview/sender/Auth-site/redirect configuration and synthetic Staff email/recovery acceptance are separate owner-authorized operations, not supplied by1069 receipts. Neither source review requires changing hosted Auth or sending/resetting mail. The common suffix/Vercel/Roster/roadmap files require ordinary sequential reconciliation after Banking; they are not operational dependencies on1069.

Current-main qualification:91 combined receipt/transport/suffix/release/authority cases, full Node22.23.1/npm10.9.8 root npm test and backend core TypeScript pass. Both full aggregate Edge typecheck and smoke are attempted and exit1 at the unchanged frozen SDK2.108.2 esm.sh connection refusal; no dependency, CA, proxy, import or workflow workaround is applied. Canonical release-target source, all backend/Player runtime and existing release/authorization controls are main-identical. Source candidate/pair verification and protected historical byte comparisons are recorded before review. Keep original d6ac branch and all refs unchanged; any future CI refresh follows Banking and current-main reconciliation.


## Post-1077 read-only source qualification — 2026-12-03

Normally integrate actual main1776110c49da2195d4ceb129a724bd614110b2f6 into held2a62a064 and preserved original draft d6ac196c history.735 and1077 are merged; their production origin/CORS fixes, deferred inert packets, source guard, generated preview destination rules, legacy production returns and all193 required/114 critical verification identities are retained. Only additive roadmap, strict config/suffix, actual1069 authority and complete paired-source pins reconcile. No backend, API, Player, release-target, current release request or current live workflow source changes.

Safely testable scope is the existing offline receipt format, ZIP/digest/source/review validation and early stale-target CLI rejection. The exact synthetic workflow command runs with env -i, no credentials and fake GitHub APIs:17/17 groups pass.183 combined receipt, URL, ownership, release, suffix and source-authority cases pass. The actual fake-CLI publisher/preflight tests verify rejection before API marker, receipt output or sentinel disclosure. Removing only the early target guard makes the publisher regression fail by observing the fake API marker; restore source afterward. Full root tests pass. Core/Edge and smoke are checked separately without changing frozen imports or pins; no missing hosted recovery proof is fabricated.

The operational blocks are independent and remain explicit: legacy PROJECT is retired eec while canonical clean staging is hyagy; source assembly has19 entries while the reviewed legacy control requires15. An isolated loadBatch call on a nonexistent disposable root rejects19!=15 before file reads. Neither a project-string swap, expanded batch count, relabeled release receipt, stale approval nor migrated head supplies compatibility. The five legacy protocol/receipt/workflow files below remain exact original published bytes; qualification stays NOT_RUN with null source/batch and false review flags. All-caller fence, old-worker drain and apply qualification remain held. The next operational work is a separately reviewed clean-target19-entry receipt/batch compatibility design, then fresh exact-source independently protected backup/restore provenance. No private custody, artifact/review API, archive, DB, hosted catalog or credential is fetched here.

Active and proposed1069 branch configurations both already contain the exact false deployment exclusion. Candidate config is current main plus that retained entry, and only release/production has a true rule; no matching true rule or alternate tracked config applies. Static14-path inspection selects zero direct branch push and no main-push recovery publisher/preflight or web-session release/login observer. The synthetic verifier workflow is PR-only, credential-free and cannot dispatch either manual workflow. Other selected hosted/parity/publication jobs remain manual-only. Read-only Vercel metadata finds exactly one repository project and zero deployment records for this branch; it does not establish provider root/override details or hosted source identity. No provider setting changes.

One normal existing-draft update may queue exact source CI after final source/pair and current-ref checks. Keep draft and apply/hosted acceptance held, regardless of green synthetic tests. Source merge readiness and actual recovery compatibility are distinct.1069 is not superseded by1077's URL selection, and731 remains independent; neither useful source/history is discarded or closed. No deployment, dispatch, hosted reset/mail, DB write, guard waiver or branch deletion.

Bounded source/hold receipt:

```json
{
  "sourceMain": "1776110c49da2195d4ceb129a724bd614110b2f6",
  "preservedDraftHead": "d6ac196cd38f1c8ad99766639725f092f4215f27",
  "preservedReadOnlyReview": "2a62a06420669e0818b2757b58aad3092ac8d136",
  "manualPublisherAndPreflightUnchanged": true,
  "applyAuthorized": false,
  "hostedAcceptance": "NOT_RUN",
  "privateProvenanceFetched": false,
  "targetBinding": {
    "currentCleanStaging": "hyagywlfurjjscsfxhkr",
    "legacyTransport": "eecvbssdvarfcykcfrny",
    "compatible": false
  },
  "batchBinding": {
    "currentEntries": 19,
    "legacyRequiredEntries": 15,
    "compatible": false
  },
  "candidatePaths": [
    ".github/workflows/econovaria-staging-recovery-evidence.yml",
    ".github/workflows/econovaria-staging-suffix-apply.yml",
    ".github/workflows/staging-recovery-artifact-verifier.yml",
    "docs/operations/contracts/player-cross-cutting/pr-1069.json",
    "docs/operations/evidence/staging-recovery-preflight-v1/scope.md",
    "docs/operations/evidence/staging-suffix-apply-v1/qualification.json",
    "docs/roadmaps/econovaria-beta-completion-roadmap-v1.md",
    "scripts/operations/staging-recovery-evidence/protected-transport.mjs",
    "scripts/operations/staging-recovery-evidence/verify.mjs",
    "scripts/operations/staging-recovery-evidence/verify.test.mjs",
    "scripts/operations/staging-suffix-apply/control.mjs",
    "scripts/operations/staging-suffix-qualification/contract.test.mjs",
    "scripts/roster-connected/sources.json",
    "vercel.json"
  ],
  "directBranchPushMatches": 0,
  "activeAndCandidateBranchOptOutFalse": true,
  "retainedLegacyFiles": [
    {
      "path": ".github/workflows/econovaria-staging-recovery-evidence.yml",
      "originalBlob": "e6aeca8ccb565f6b1bb8ed7f654a1e2ca0e2d856",
      "sha256": "1886647f3a025f532ba81eca01cef1cefd0b862e811fe5a5f5589dbf3c8171eb"
    },
    {
      "path": ".github/workflows/econovaria-staging-suffix-apply.yml",
      "originalBlob": "4e3861ebba7f169356c2d884c223dd3d6fb73918",
      "sha256": "ba8d16d87145fd99e84955e865c11e29567edfabacaf976334b6c59a4752d0f0"
    },
    {
      "path": "scripts/operations/staging-recovery-evidence/verify.mjs",
      "originalBlob": "c4da21cd1c575f9cc7526d5ae0b21a2ae48724e6",
      "sha256": "c38048febd92632e443c4997f8d12cc06b369488f363dc60cc13e0898ecb3204"
    },
    {
      "path": "scripts/operations/staging-suffix-apply/control.mjs",
      "originalBlob": "1aabb8bba2832b3003e09e1b737525e8f751af09",
      "sha256": "2ac20b3a795cda3af47bd1e32d96283305caa041b3c82cabd73f84e62211a381"
    },
    {
      "path": "docs/operations/evidence/staging-suffix-apply-v1/qualification.json",
      "originalBlob": "dc7410620f81a699067a81bfbf79a42dd55c2d80",
      "sha256": "85e6e185eb839b743a7105c508f82d581d8635238e90a8aa8a0db7d3ee6ec721"
    }
  ],
  "protectedSelectedJobs": [
    {
      "path": ".github/workflows/admin-v2-production-cutover.yml",
      "event": "push",
      "id": "production",
      "if": "github.event_name == 'workflow_dispatch' && inputs.release_authorized == true && github.ref == 'refs/heads/main'"
    },
    {
      "path": ".github/workflows/admin-v2-production-cutover.yml",
      "event": "pull_request",
      "id": "production",
      "if": "github.event_name == 'workflow_dispatch' && inputs.release_authorized == true && github.ref == 'refs/heads/main'"
    },
    {
      "path": ".github/workflows/production-git-release.yml",
      "event": "push",
      "id": "staging-evidence",
      "if": "github.event_name == 'workflow_dispatch' && inputs.release_authorized == true && github.ref == 'refs/heads/main'"
    },
    {
      "path": ".github/workflows/production-git-release.yml",
      "event": "push",
      "id": "production-evidence",
      "if": "github.event_name == 'workflow_dispatch' && inputs.release_authorized == true && github.ref == 'refs/heads/main'"
    },
    {
      "path": ".github/workflows/production-git-release.yml",
      "event": "push",
      "id": "publish-release-branch",
      "if": "github.event_name == 'workflow_dispatch' && inputs.release_authorized == true && github.ref == 'refs/heads/main'"
    },
    {
      "path": ".github/workflows/production-git-release.yml",
      "event": "pull_request",
      "id": "staging-evidence",
      "if": "github.event_name == 'workflow_dispatch' && inputs.release_authorized == true && github.ref == 'refs/heads/main'"
    },
    {
      "path": ".github/workflows/production-git-release.yml",
      "event": "pull_request",
      "id": "production-evidence",
      "if": "github.event_name == 'workflow_dispatch' && inputs.release_authorized == true && github.ref == 'refs/heads/main'"
    },
    {
      "path": ".github/workflows/production-git-release.yml",
      "event": "pull_request",
      "id": "publish-release-branch",
      "if": "github.event_name == 'workflow_dispatch' && inputs.release_authorized == true && github.ref == 'refs/heads/main'"
    },
    {
      "path": ".github/workflows/release-integrity.yml",
      "event": "pull_request",
      "id": "live-parity",
      "if": "github.event_name == 'workflow_dispatch' && github.ref == 'refs/heads/main'"
    },
    {
      "path": ".github/workflows/release-promote.yml",
      "event": "pull_request",
      "id": "authorize-promotion",
      "if": "github.event_name == 'workflow_dispatch'"
    },
    {
      "path": ".github/workflows/staging-readiness-preflight.yml",
      "event": "pull_request",
      "id": "staging-preflight",
      "if": "github.event_name == 'workflow_dispatch'"
    }
  ]
}
```
