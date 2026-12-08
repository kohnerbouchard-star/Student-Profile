# Econovaria Audit Remediation — 2026-12-08

**Parent intake:** `AUDIT-20261208`\
**Audited source:** `580203930b6dca0453cc90bef41c8b18a33f5f44`\
**Authority:** the [completion ledger](econovaria-beta-completion-roadmap-v1.md)\
**Context:** [current system map](../architecture/econovaria-current-system-map.md)\
**Execution:** [Codex prompt](../prompts/econovaria-audit-remediation-prompt-v1.md)

The product owner requested these six corrective tasks in this order after the source audit. This plan records implementation scope and acceptance; it does not mark the fixes complete or authorize production promotion. Refresh `main`, branches, PR ownership and runtime evidence at execution time. The audit found only dependency PRs #1100–#1102 open; retained feature branches must still be inspected for relevant ownership before creating replacement work.

## Ordered ledger

| Order / ID | Outcome | Current status | Draft evidence and remaining work |
| --- | --- | --- | --- |
| 1 — `AUDIT-20261208-01` | Correct latest-per-country reads | `IMPLEMENTED_NOT_MERGED` | [#1104](https://github.com/kohnerbouchard-star/Student-Profile/pull/1104). Real disposable PostgREST returned all ten countries with 625 uneven histories. Staged source and receipt remain open. |
| 2 — `AUDIT-20261208-02` | One committed gameplay action earns exactly one award and unlocks a real benefit | `IMPLEMENTED_NOT_MERGED` | [#1105](https://github.com/kohnerbouchard-star/Student-Profile/pull/1105). Real Crafting claims earned 160 XP, Workshop Basics unlocked, and the scoped Crafting read exposed the plan. Native concurrency and focused desktop/mobile tests passed. Independent migration approval and staging remain open. |
| 3 — `AUDIT-20261208-03` | Normal Business manufacturing queue-to-goods execution | `IMPLEMENTED_NOT_MERGED` | [#1112](https://github.com/kohnerbouchard-star/Student-Profile/pull/1112). Exact hosted timer identity is recorded. Two native schema replays passed. The final timed-entrypoint and separate-session fixtures await a functioning disposable Docker service and staged runtime. |
| 4 — `AUDIT-20261208-04` | Accountable recurring owners for Business periods and standard FX | `BLOCKED` | [#1109](https://github.com/kohnerbouchard-star/Student-Profile/pull/1109). Proposed callers and an FX lifecycle fence are in source. External owner reconciliation, local end-to-end due-work verification, approved FX verifier provisioning and staged worker receipts remain open. |
| 5 — `AUDIT-20261208-05` | Capability declarations and UI reflect actual support | `IMPLEMENTED_NOT_MERGED` | [#1107](https://github.com/kohnerbouchard-star/Student-Profile/pull/1107) Campaign, [#1108](https://github.com/kohnerbouchard-star/Student-Profile/pull/1108) Admin notifications, [#1106](https://github.com/kohnerbouchard-star/Student-Profile/pull/1106) API metadata. Native Campaign SQL and focused handler and consumer suites passed. Mounted Admin and staging evidence remain open. |
| 6 — `AUDIT-20261208-06` | Remove the demonstrated frontend, transaction and dispatch coupling | `IMPLEMENTED_NOT_MERGED` | [#1110](https://github.com/kohnerbouchard-star/Student-Profile/pull/1110) Business workspace, [#1113](https://github.com/kohnerbouchard-star/Student-Profile/pull/1113) Marketplace writer, [#1111](https://github.com/kohnerbouchard-star/Student-Profile/pull/1111) economy dispatch. Real-entrypoint parity passed in both roots. Full native Marketplace concurrency and a mounted Business seller-flow rerun remain open. |

The linked draft pull requests record one owner per correction or capability and contain the exact implementation commits, file scopes, verification and runtime evidence. Use bounded PRs; task 6 is explicitly several tranches. Preserve the order for implementation, but continue independent safe work when a protected runtime gate blocks a prior tranche. Record that dependency rather than pretending the gate passed.

## 1. Correct the country query

**Finding:** [`readLatestGameSnapshots`](../../backend/src/domains/countries/infrastructure/supabasePlayerWorldReadRepository.ts) orders country IDs before descending history, applies one 500-row cap, then reduces to the latest row per country. The visible country list depends on those truncated IDs. The actual repository/service fixture returns ten countries from 400 histories but nine from 600 histories, still reporting `available`.

**Change:** select the latest eligible snapshot per country inside the authenticated game and effective-time boundary before applying collection limits. Use a deterministic database query/RPC or a genuinely bounded equivalent. Raising the cap or downloading all history is not a solution.

**Acceptance:**

- Reproduce the defect on unchanged source, then demonstrate the same test passes after the correction.
- Retain every expected country with more than 500 histories and unequal history lengths; preserve deterministic tie/sequence ordering, future-time exclusion, game isolation and intended no-snapshot behavior.
- Exercise the repository/service and affected Player directory/intelligence read. Review index/query behavior appropriate to the chosen fix.
- Preserve public identifiers and the separate full World/travel contract.

**Primary paths:** Countries [repository](../../backend/src/domains/countries/infrastructure/supabasePlayerWorldReadRepository.ts), [service](../../backend/src/domains/countries/services/playerWorldReadService.ts), and [Player country selection](../../player-terminal/src/core/player-terminal-actions.js).

## 2. Complete one real Progression loop

**Finding:** the [trusted integration service](../../backend/src/domains/progression/services/progressionIntegrationEventService.ts) and SQL award mechanics exist, but the audit found no ordinary gameplay caller. Existing skill capability keys describe guidance/planning access; no downstream benefit consumer was found. Admin corrections, profile initialization, reward claims and unlock presentation do not establish the missing loop.

**Change:** choose one approved existing gameplay action whose current policy supports a progression event. Record the action, committed outcome, event identity, transaction boundary and selected existing skill benefit. Connect it through the same transaction or a durable transactional outbox with retryable delivery. Reuse the current policy/tree; do not invent financial bonuses, multipliers or a browser award command.

**Acceptance:**

- Normal gameplay commits an eligible outcome; progression receives exactly one expected award derived from that outcome.
- Rollback yields no award. Duplicate requests, duplicate deliveries, concurrent retries and crash recovery cannot double-award or lose the durable delivery obligation.
- Earn the prerequisite through valid gameplay, unlock an existing skill, and exercise an actual server-enforced guidance/planning benefit outside the Progression page. Verify both locked and unlocked states.
- Preserve game/player ownership, authorization, cap/event-age rules, lifecycle fences and economic values.

**Primary paths:** [progression runtime migration](../../backend/supabase/migrations/20260721160000_add_progression_reputation_runtime_v1.sql), [event idempotency](../../backend/supabase/migrations/20260721162000_harden_progression_event_idempotency_v1.sql), and the selected gameplay domain's real command and transaction owner. Relevant historical workstream: `REF-036`; recheck its current status without inheriting an old completion claim.

## 3. Connect Business manufacturing orchestration

**Finding:** the [Player API](../../backend/src/domains/business/api/playerBusinessManufacturing.ts) supports read/start/cancel. Start reserves inputs and queues a job. The audit found no normal caller for `start_queued_business_manufacturing_jobs_v2`, `claim_due_business_manufacturing_jobs_v2`, or `complete_business_manufacturing_job_v2`; the [database acceptance script](../../scripts/business-player-manufacturing-database.mjs) manually calls them. Existing Business operating-period work is different. Crafting's due Player-claim model is also different and remains valid.

**Change:** inspect possible external ownership first, then connect one bounded authenticated manufacturing runtime owner. It must advance queued work, claim due leases and complete with valid lease evidence. Retain canonical inventory posting, reservations and lifecycle policy. Listing/refreshing must remain read-only.

**Acceptance:**

- Demonstrate Player start → queued/reserved inputs → normal runtime queue start → leased due completion → finished goods → authoritative Player refresh.
- Drive the actual production orchestration entrypoint in a disposable environment. Directly invoking the three SQL stages is supplemental, not the integration proof.
- Cover competing workers, repeated completion, lease expiration, worker crash/retry, cancellation races, wrong-game access and paused/archived policies.
- Reconcile input consumption, reserved/available quantities, output quantities and inventory journal evidence without dual writes.

**Primary SQL:** [worker/read commands](../../backend/supabase/migrations/20260823110100_business_manufacturing_worker_and_read_v2.sql), [Player wrapper](../../backend/supabase/migrations/20260823110500_business_manufacturing_player_api_v2.sql), and [latest runtime repair](../../backend/supabase/migrations/20261109121000_repair_business_manufacturing_runtime_v2.sql). Inspect subsequent migrations and dynamic definition changes before implementation.

## 4. Establish Business-period and standard-FX scheduler owners

**Finding:** [Business operations](../../backend/src/domains/business/services/businessOperationsWorker.ts) and [standard FX settlement](../../backend/src/domains/banking-fx/services/standardFxOrderSettlementRunner.ts) have bounded worker implementations, but recurring callers were not found in repository source. That does not prove hosted callers are absent. Daily FX fixing and standard-order settlement have different responsibilities.

**First action:** inspect actual hosted `pg_cron` configuration, external schedulers/callers, target environment/source identity and recent receipts read-only. Record unavailable access as `RE_AUDIT_REQUIRED` or a concrete blocker. Do not add a duplicate schedule based on source absence.

**Owner record, separately for each responsibility:**

- Accountable caller and target; cadence/timezone; configuration source and release authority.
- Authentication mechanism without secret values; game-state/scope fences; lease and idempotency rules.
- Batch/backlog bounds, retry/missed-interval behavior, failure visibility, recovery and rollback.
- Last successful invocation and economic outcome tied to the actual served source, or explicitly unverified fields.

**Acceptance:** real caller → authenticated worker → due period closure or standard FX settlement, with repeated ticks proving no duplicate payroll, tax, transfer or order effects. Exercise bounded backlog recovery, concurrent callers, expired leases and pause/resume. Prepare source-controlled configuration and activation evidence within authorization; protected hosted changes require the existing release process. Handler tests and daily FX-fixing receipts alone do not close this item.

**Primary entrypoints:** [Business worker](../../backend/supabase/functions/business-operations-worker/index.ts), [FX settlement orchestrator](../../backend/supabase/functions/banking-fx-orchestrator/index.ts), [separate fixing orchestrator](../../backend/supabase/functions/fx-orchestrator/index.ts), and [deployment manifest](../../backend/supabase/edge-function-manifest.json).

## 5. Make partial capabilities explicit

| Capability | Required correction | Acceptance |
| --- | --- | --- |
| Campaign effects | Validate concrete support before activation/enqueue. Cutscene, Contract creation and player-impact adapters deliberately throw unavailable. Preserve five supported effects and separate Storyline support. | Unsupported content has an actionable rejection; already queued unsupported work has a bounded disposition; no fabricated success or endless retry |
| Admin notifications | Propagate `not_configured`/unavailable distinctly from a working inbox with zero messages; reconcile global and game views | UI/API tests distinguish unconfigured, configured-empty and populated states; working Player delivery remains unchanged |
| API metadata | Reconcile retired instant production descriptors with active manufacturing; check service identity and thread-scoped messaging metadata | Metadata, handlers and consumers agree; intentional legacy retirement/version behavior remains safe |

Sources: [Campaign ports](../../backend/src/domains/campaign/infrastructure/supabaseCampaignEffectPorts.ts), [Admin global routes](../../backend/supabase/functions/admin-api/adminGlobalRoutes.ts), [game routes](../../backend/supabase/functions/admin-api/gameRoutes.ts), [Business descriptors](../../backend/src/domains/players/contracts/playerBusinessCapabilityEndpoints.ts), and [Business handler](../../backend/src/domains/business/api/playerBusinessHttpHandler.ts).

The old `/players/me/business/production-runs` handler returns `410` with `business_instant_production_retired`; use the actual manufacturing route family instead of advertising the old action as operational. Preserve compatibility where it is intentionally consumed. Local Banking export, chart range and Market search controls are not backend gaps merely because related server action flags are false.

## 6. Remove the specific coupling

### 6A — Business rendering and routing

Remove the unused whole-application route map/imports from [Business sections](../../player-terminal/src/pages/business-workspace-sections.js) after checking callers. Keep [the core renderer](../../player-terminal/src/core/route-renderer.js) authoritative. Replace exact-marker HTML slicing in [the workspace page](../../player-terminal/src/pages/business-workspace-page.js) with explicit section/component composition.

Verify actual mounted behavior, production controls, capability gates, loading/empty/error states, keyboard operation and accepted desktop/mobile layouts. A harmless markup change must not silently remove or duplicate production content.

### 6B — Transaction ownership

Map current writers and callers before changing them: source command, authenticated owner, atomic transaction, inventory/money effects, idempotency scope, audit/journal evidence and compatibility readers. Start with the demonstrated difference between [Marketplace funded settlement](../../backend/supabase/migrations/20260827101000_multicurrency_marketplace_funding_settlement_v1.sql) and the canonical inventory poster.

Converge one bounded writer path with replay, concurrency, failure and conservation evidence. Shared schema identities and foreign keys do not prove one writer; different writers do not prove present corruption. Never dual-write, rewrite unrelated SQL, or delete a compatibility path without consumer/parity proof.

### 6C — Dispatch ownership

Consolidate duplicated [Player economy dispatch](../../backend/supabase/functions/player-api/dispatchPlayerEconomyRoutes.ts) and [classroom economy dispatch](../../backend/supabase/functions/classroom-api/dispatchPlayerEconomyRoutes.ts), then only the demonstrated adjacent duplicate scope. Preserve entrypoint-specific authentication, authorization, game/player context, rate-limit keys, response/error contracts and compatibility. Verify equivalent supported behavior and negative security cases through both entrypoints.

Keep `markets` foundation work separate from the functioning `stocks` runtime. Clean imports alone do not prove transactional convergence. Update the current owner map after each subtranche.

## Verification and closure record

Use pinned tools and the required checks in [CONTRIBUTING](../../CONTRIBUTING.md). Run meaningful focused regressions during development, then applicable full checks. SQL requires disposable replay/lint and transaction tests; UI requires relevant mounted/browser coverage; worker ownership requires normal-path runtime evidence. Preserve every required gate and report unavailable tools or credentials accurately.

Update the authoritative ledger and this table after each tranche:

| Field | Required record |
| --- | --- |
| Identity | Child ID, status, owner branch, PR and exact commit |
| Source | Changed files, migrations, routes/RPCs and transaction owner |
| Verification | Commands/results, workflow links, regressions and remaining failures |
| Runtime | Environment, served source identity, caller/receipt evidence or explicit unverified status |
| Coordination | Dependencies, unresolved blockers and next exact task |

Allowed statuses are those in the authoritative ledger. `VERIFIED_COMPLETE` requires merge into `main`, passing required checks, and required staging/runtime evidence. A local fix, draft PR, source-only workflow, documentation update or manual SQL-stage demonstration does not meet that threshold.

## Documentation publication record

The documentation branch is `docs/econovaria-audit-reconciliation-20261208`, published as [draft PR #1103](https://github.com/kohnerbouchard-star/Student-Profile/pull/1103). Documentation status is `IMPLEMENTED_NOT_MERGED`; the table above tracks the separate corrective drafts. Initial reviewed source carrier: `1fbd458787284694dc616527219ea841f8978f34`. Publication preparation adds only that branch's `false` Vercel deployment opt-out and the matching exact whole-configuration regression expectation. Existing `main: false`, `release/production: true`, CSP, routes and all other deployment settings remain unchanged. The normal actual-PR-number verification manifest and coupled Roster source pins qualify the documentation carrier; they do not authorize deployment, hosted mutation or feature completion. No application feature implementation or SQL migration is part of this tranche.

Documentation validation: 290 relative Markdown links resolve; independent source/documentation review found no material accuracy or scope blocker; 79 targeted authority, deployment-configuration and publication-contract tests passed on supplemental Node 24.22.3. The PR-bound authority and exact Roster source projection are checked separately. Pinned-tooling CI on the final draft head remains the merge qualification gate; no live gameplay evidence is claimed by those checks.
