# Dashboard optional panel isolation

Item: DASHBOARD-OPTIONAL-PANELS-001.
Status: IMPLEMENTED_NOT_MERGED in draft #1083. Initial implementation source
2021f3e1; current main normally integrated. Source-only; no live fix or release claim.
Actual PR 1083 has an exact-path verification manifest; no inherited CI receipt or
Roster source pin is claimed as fresh qualification.

Only Dashboard Store listing and Contracts convenience reads are isolated.
A failed read returns bounded optionalPanels availability metadata; empty arrays
under an unavailable panel are explicitly unconfirmed. Successful empty reads
retain the existing healthy response shape. Every healthy snapshot and query-trace
golden remains unchanged.

Game/session/ownership, cash, stock holdings, orders, trades, inventory/purchase
reads and market reads retain their original fail-closed behavior. Optional reads
also propagate 401/403 authorization failures. No permissions, identifiers, routes,
economic writes or database definitions change.

The Player projection retains previously loaded dedicated route data when a
Dashboard convenience read fails. Counts and inventory estimates become unknown,
and Contracts guidance reports unavailable until its dedicated read succeeds.
Dedicated ready/loading/unsupported resource states retain their authority.

## Verification

- New frontend regressions failed on the predecessor and pass on the candidate.
- Native Deno repository and authenticated HTTP suite: 64 pass; financial snapshot
  hashes and exact scoped query traces remain unchanged.
- 50 focused frontend normalization/readiness characterization checks pass.
- Full Player verification and full backend typecheck (28 Edge roots) pass.
- Backend smoke passes.
- Mounted real adapter/shell desktop/mobile qualification: 10/10 pass on pinned
  Chromium 147. All external requests are blocked. Optional failures preserve entry
  and Banking navigation; core 401 produces the existing signed-out waiting state
  and core 503 an error, with no authenticated Dashboard or retained terminal data.
- Root npm test passes on the committed union with main edd76e93, including the
  regenerated architecture inventory and exact currency assembly guard.
- Financial/finite-source/actual-PR authority guards: 106 pass. No checks, source
  readers, allowlist scopes or thresholds are weakened.
- Final implementation/verification source: 8a401175 (documentation receipt follows).

## No-live-change receipt and merge order

No hosted settings, credentials, databases, deployments, emails, password flows,
branch protection or release/production changes. The feature branch opts out of
Vercel deployment. No live mutations or authenticated production sessions used.

Merge dependency: #1082 must land first so vercel.json source changes no longer
trigger the retired automatic production domain-activation workflow. Normally
integrate actual main and rerun exact-head qualification before merge; this draft
does not contain or duplicate that release patch.

Protected staging validation and release authorization remain separate. Banking
money precision and the existing #735/#1077 ownership are outside this patch.

## Exact-head CI contract repair (2026-12-03)

Continue existing #1083 at `eb19afdc2cafe06d1ccafb6e8efe64887f4ef553`, preserving actual main `edd76e93d47c53aa064802a91ab6b806ea48d702`. Runs `47061078120`, `47061077976` and `47061077637` exposed a missing exact preview opt-out assertion and a replay guard bound to the old projection signature. The suffix assertion now adds only this branch's exact opt-out, retaining whole-config equality. The historical replay helper accepts two exact paired signatures (old/old or optionalPanels/optionalPanels); mixed, replaced or duplicated inputs and removal of `&& marketOpen` remain rejected. Existing inline historical upgrades, ownership counts and inactive-state denial remain intact. Runtime Dashboard/projection, core reads/errors and trace bytes are unchanged from the predecessor.

Validation: 39 layout/suffix cases, 146 native calendar tests, eight synthetic Staff timezone cases, Create Game timezone smoke, migration-source audit and 86 native Dashboard handler/repository cases pass. The actual predecessor fails the installed-layout regression. The complete six-script historical generator sequence leaves installed source/migrations unchanged, and a second full replay produces a byte-identical patch. Repository `npm test`, core backend TypeScript and 41 retained authority/currency/layout tests pass on Node22.23.1/npm10.9.8. Aggregate Edge typecheck stops on unchanged frozen esm.sh Supabase SDK connection refusal; dependency/lock policy is unchanged. Full smoke and fresh hosted exact-head CI remain unqualified locally. The exact PR authority retains prior requirements and adds these guarded replay paths/jobs plus its own Roster attestation. The complete public source carrier includes all code, authority and evidence; its pin child changes only four SHA/tree values. No workflow/verifier/runtime predicate, hosted setting, database, deployment or financial write change. Merge remains held behind #1082 and fresh actual-main integration.

## Normal integration after source release wiring merge (2026-12-03)

User-authorized exact main ce3ba6bbd630498557aa8c93ef6b37cd49064cf0 (#1082) is normally merged into existing #1083 head01b06b46d9a4f0ba33624659479dc7397062f34b with both exact public parents preserved. The complete, locally qualified resolution is checkpoint71f3e90198a5873def00644e7ffbb40d4843f2eb; temporary local conflict-resolution truncation was corrected before qualification/publication by restoring full Git blobs and applying only the reviewed additions. Public history is not rewritten. Both roadmap histories and exact branch preview opt-outs are retained, main's two clean-staging CSP variants/restrictive config checks are preserved, and main's source pins are temporary until a complete public #1083 carrier is attested. Dashboard/backend/Player implementation and security guards are byte-identical to the predecessor. Optional Store/Contracts convenience reads remain the only isolated failures; auth/game/ledger failures remain fail-closed.

The old prerequisite that #1082 must first merge is satisfied for source wiring only. This is not protected staging acceptance, release authorization or a live Dashboard fix. #1082's first clean-target publication hold remains; production release branch/settings/databases/credentials are unchanged. The #1083 actual-PR manifest is narrowed to its new main-relative diff plus required read-only verifier guards, with all prior #1083 and merged-main required/critical checks retained. No permission, workflow, release request, function manifest or applying path is changed. Qualification and explicit push/merge-trigger review follow before publication. #1084 is isolated; local BFF work is not included.

### Integrated qualification and trigger review

Pinned Node22.23.1/npm10.9.8/Deno2.9.3: repository npm test, full Player verification,104 focused authority/currency/layout/suffix/CSP/release contracts,86 native Dashboard handler/repository cases,146 calendar cases, Treasury retained source family/marketplace funding/migration validation and historical generator replay/idempotency pass. Backend core TypeScript passes; aggregate Edge typecheck and backend smoke stop on unchanged frozen esm.sh Supabase SDK connection refusal. No dependency/lock/TLS substitution.14 mounted desktop/mobile cases (10 optional/core-entry cases plus4 retained Dashboard hierarchy/World navigation cases) pass on supplemental Chromium147.0.7727.0, Playwright1.59.1. The exact pinned CfT147.0.7727.15/revision1217 download returns403; exact pinned-browser hosted CI remains a gate. Temporary local runner uses dedicated port44186, removes the serverless-only single-process flag and disables unavailable ffmpeg video artifacts; committed browser config, assertions, screenshots and failure traces are retained.

Push/merge trigger review against the exact main-relative diff: Vercel main deployment remains false, the exact Dashboard branch remains false, release/production remains true. No workflow, release request, Edge function manifest, auth/security/platform source or applying control file changes. Domain activation is now a tokenless contract. Matching live-parity, Edge convergence, Admin cutover and release-publish jobs require explicit dispatch/main authorization; Phase15 applying jobs are disabled, and legacy Economic Asset reconcile is restricted to PR503. License and web-session automatic applying paths require disjoint manifest/release-request changes. Matching unconditional Vercel/Admin/Beta jobs are credential-free source tests. The sole workflow-run observer only reports status for its separate release orchestrator and adds no applying path. No feature-push or eventual main-merge applying release is authorized by this diff; no merge is performed. Production release ref is independently rechecked as196b88e6dec9fc951ae0e690fe96057d67bf7bf5 before publication.

The complete public merge carrier will have old #1083 head01b06b46 and exact maince3ba6bb as its two parents, with a tree equal to this locally qualified union including authority and evidence. The final follow-up changes only four own-branch Roster SHA/tree values; Roster policy is unchanged. Fresh exact-head source, pinned browser, disposable backend and Roster CI remain mandatory. Protected staging acceptance/live release authorization remain separate. #1084 and the local-only BFF revision are not integrated.

## Post-#1038 current-main reconciliation (2026-12-03)

Existing draft #1083 predecessor `e29ced2e5b91865f2328917740e64e7bd9f1a4f7` integrates exact current main `087db7322551097e552d0465dab80ce91d5e23f5` with both parents preserved. GitHub reports a merge conflict. Its still-served synthetic candidate `0a5facd3f5e9828241dfdfbe27aa51ccbf1e1c94` has parents old main `ce3ba6bbd630498557aa8c93ef6b37cd49064cf0` and the predecessor, so prior successful checks do not certify the new union. No republish is justified solely by a base SHA change; the actual conflict and strict whole-tree Roster projection require this reconciliation.

Resolve three overlapping integration files from complete main blobs: preserve main's Story and release branch preview opt-outs, add only this Dashboard branch's opt-out in both config and exact equality expectation, and temporarily retain main pins until a complete union carrier is available. Automatically merged Story runtime/tests, inventory and roadmap are preserved; no Story behavior is reintroduced. The Dashboard/backend/Player implementation and all core denial/security guards remain identical to the predecessor. Keep actual PR1083 authority scoped to its main-relative diff; no deployment/mutation/secret grant changes.

At preparation, the predecessor has45 successful workflows, two skips and six running workflows. Publication is held until all predecessor runs terminate; no cancellation, rerun or workflow dispatch. Requalification, final source pins, trigger review and exact public tree receipts follow before any new draft head. No merge, hosted settings, credentials, DB, deployment, release-branch or #1084 change is authorized or performed.

### Local qualification of the new union

Pinned Node22.23.1/npm10.9.8/Deno2.9.3: full repository npm test and Player verify,104 focused authority/layout/release/CSP/suffix contracts,86 native Dashboard cases,146 calendar cases and11 native Story runner/loop cases pass. The full six-script historical generator sequence leaves no runtime drift; repeating it produces byte-identical worktree output. Core backend TypeScript passes. The generated architecture inventory correctly counts1668 combined source files; the automatic three-way merge retained1667, so only that generated count is reconciled. Actual PR1083 authority remains byte-identical and accepts22 current changed paths under24 locked paths before its final source pin is refreshed. Roster's temporary main pins correctly reject the new projection; no verifier/policy change is made, and final complete-carrier equivalence plus all131 regressions remain required before publishing the final head.

Both mounted Dashboard suites pass all14 desktop/mobile cases on supplemental Chromium147.0.7727.0 with Playwright1.59.1. Exact pinned CfT147.0.7727.15/revision1217 acquisition again returns403. Temporary local runner retains assertions, failure traces and screenshots, uses dedicated loopback port44187 and disables unavailable ffmpeg video only outside the repo. Full Edge typecheck and backend smoke stop on unchanged frozen esm.sh Supabase SDK connection refusal. No dependency, lock, TLS or browser-policy substitution is committed.

Trigger review is retained against exact main087db732: workflow/BFF/function-manifest/migration/release-request bytes are identical to main. Vercel config is exactly main plus only the Dashboard branch deployment-disabled entry; both main CSP variants and production-release true/main false remain equal. Existing dispatch-only, disabled and PR503-scoped applying jobs remain ineligible for this PR push/merge. The prior-head 49 successful/two skipped/two still-running workflows are preserved without cancellation or rerun; publication remains held pending their terminal states. Production release is independently still196b88e6dec9fc951ae0e690fe96057d67bf7bf5. No live fix or protected staging qualification is claimed.

### Continuation and publication boundary

The complete local rehearsal head `a18af88d405d94cb0d18ebb0796a3097a9c3b20e` / tree `8d4ce88f5c6ddef93b78a3492d29d1d843d413b5` passes strict Roster runtime equivalence and all131 regressions; actual PR1083 authority accepts23 changed paths under24 locks. Its source pins are local rehearsal metadata only, and are replaced with the eventual complete public carrier before final publication. The exported recovery bundle verifies locally; no history rewrite is required.

On continuation, exact main remains `087db7322551097e552d0465dab80ce91d5e23f5`; predecessor now has50 successful workflows, two skips and only Business Player Store Cutover V2 run47082893639 still active in full Chromium verification. All five other jobs in that run are successful, including connected Store, two-game isolation, replay/lint and all Edge roots. No failed or canceled predecessor workflow is waived. A complete carrier may be stored as an unreferenced Git object to preserve reviewed source without triggering CI; the feature branch stays on its predecessor until that last workflow is terminal and any failure is diagnosed. The final publication binds both source pins to the exact public carrier and reruns strict equivalence,131 regressions, actual-PR authority and restrictive release guards. No applying trigger changes, deployment or hosted mutations accompany this source-only continuation.

## Post-#1003 reconciliation and fresh qualification (2026-12-03)

Normally integrate exact main `e085c6509f16c9c2d72495281d7448a8daa7020f` into published #1083 predecessor `0636fbfb51fc17d1ed1a34cc0d5fa91e0f201a55`, preserving public history and both parents. GitHub reports conflict. Resolve only full-main Vercel config plus the exact Dashboard deployment-disabled branch, the same restrictive suffix expectation and temporary main Roster pins pending a complete union carrier. Keep #1003 purger constant error diagnostics, login storage regression, root test wiring, PR1003 authority and full CI contract inventory exactly as merged. No runtime/API/SQL/workflow/security or financial-policy change beyond inherited main. Dashboard/Player bytes, paired timezone predicate guard and actual PR1083 authority remain unchanged from the predecessor.

Predecessor has50 successful workflows, two skips and one terminal Crafting Item Runtime failure. Run47088129736/job144189580645 stops at setup-deno before application tests: v2.x resolves stable2.9.8 and GitHub Releases returns HTTP403 for deno-x86_64-unknown-linux-gnu.zip. This is tool acquisition failure, not an application pass; the check stays mandatory. No workflow edit, version replacement, skip, allow-failure or dismissal is added. Fresh exact-head qualification must execute it normally. No previous active run is superseded.

Source-only scope retains all release/CSP/authority boundaries, #1084 isolation and separate protected staging acceptance. Exact local qualification, complete public-carrier pins and trigger safety follow before the existing draft branch is normally advanced. No merge, deployment, hosted configuration/credentials/database mutation or workflow dispatch.

### Post-#1003 source qualification and trigger receipt

Pinned Node22.23.1/npm10.9.8/Deno2.9.3: full repository npm test, full Player verify,112 focused guards including all eight inherited purger/login regressions,90 native Dashboard/purger-binding cases (86+4),146 calendar cases,25 retained Crafting cases, complete six-script timezone replay/idempotency and UI smoke pass. Core backend TypeScript passes. Aggregate Edge typecheck and full backend smoke each exit1 at the unchanged frozen esm.sh SDK2.108.2 connection refusal; neither is qualified or waived. No dependency/lock/CLI/TLS changes. Previous14 mounted Dashboard cases and predecessor hosted browser passes are historical evidence; exact new-head hosted browser qualification remains required, with all browser source/config bytes unchanged.

Actual PR1083 authority remains byte-identical and accepts22 main-relative changed paths under24 locked paths before final source repin. Both own pins must reference the complete public union carrier; strict runtime equivalence,131 Roster regressions and actual final23-path authority are required again before one normal expected-head update. No Roster or authority policy changes.

Exact-main byte checks preserve all #1003 purger source/diagnostics/login regression/CI inventory/root test wiring. Workflow, BFF, migration/function-manifest and release-request bytes match main; no applying control file changes. Vercel config equals main plus only this Dashboard branch's deployment-disabled entry, preserving both exact CSP variants, main=false and release/production=true. Existing dispatch-only/disabled/PR503-scoped applying gates remain unchanged and ineligible for this source update. Production release is independently still196b88e6dec9fc951ae0e690fe96057d67bf7bf5, #1084 remains6a1db4f5910c801ba4357eb46afaeeed4f404706. No deployment, hosted mutation, workflow dispatch or merge. Fresh Crafting Item Runtime remains mandatory despite the predecessor's acquisition-only403; fresh exact-head CI will run normally.
