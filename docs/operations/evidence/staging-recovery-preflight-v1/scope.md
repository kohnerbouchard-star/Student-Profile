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
