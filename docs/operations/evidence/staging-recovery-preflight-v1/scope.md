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
