# Econovaria Audit Remediation — 2026-12-08

**Parent intake:** `AUDIT-20261208`\
**Audited source:** `580203930b6dca0453cc90bef41c8b18a33f5f44`\
**Authority:** the [completion ledger](econovaria-beta-completion-roadmap-v1.md)\
**Context:** [current system map](../architecture/econovaria-current-system-map.md)\
**Execution:** [Codex prompt](../prompts/econovaria-audit-remediation-prompt-v1.md)

The product owner requested these six corrective tasks in this order after the source audit. This plan records implementation scope and acceptance; it does not mark the fixes complete or authorize production promotion. Refresh `main`, branches, PR ownership and runtime evidence at execution time. The audit found only dependency PRs #1100–#1102 open; retained feature branches must still be inspected for relevant ownership before creating replacement work.

## Ordered ledger

This checkpoint uses the Business workspace merge at `fd0a42905161c0a050ae6828a2afcbab0cd44309` as its `main` baseline. Protected runs with pending receipts appear under the next action.

| Order / ID | Outcome | Current status | Verified evidence | Blocker and next action |
| --- | --- | --- | --- | --- |
| 1 — `AUDIT-20261208-01` | Correct latest-per-country reads | `VERIFIED_COMPLETE` | [#1104](https://github.com/kohnerbouchard-star/Student-Profile/pull/1104) merged at `0de2d6ebbc45` after exact-head checks. Protected staging returned ten countries across 632 histories and verified fixture cleanup. [Staging receipt](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/48017232853) | — |
| 2 — `AUDIT-20261208-02` | One committed gameplay action earns exactly one award and unlocks a real benefit | `VERIFIED_COMPLETE` | [#1105](https://github.com/kohnerbouchard-star/Student-Profile/pull/1105) merged at `d5bf494957ef` after exact-head checks. Protected staging confirmed two claims, two awards totaling 160 XP, six outputs, replay safety and authoritative Workshop Basics access. [Staging receipt](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/48016178653) | — |
| 3 — `AUDIT-20261208-03` | Normal Business manufacturing queue-to-goods execution | `VERIFIED_COMPLETE` | [#1112](https://github.com/kohnerbouchard-star/Student-Profile/pull/1112) merged at `a837a4086896` after exact-head checks. The normal timer posted six finished units exactly once, and the authoritative Player read showed completion. A separate PostgreSQL session recovered the expired lease. [Staging receipt](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/48004288964) · [Native timer rerun](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/48183064109) | — |
| 4 — `AUDIT-20261208-04` | Accountable recurring owners for Business periods and standard FX | `VERIFIED_COMPLETE` | Protected clean staging at exact #1109 head `9e6ef49a3764` proved one authenticated FX settlement, one Business operating-period close and payroll run, a zero-work repeat for each timer, paused-game isolation and cleanup. | Completed after 113 applicable checks and merge at `7db117e50892`. [#1109](https://github.com/kohnerbouchard-star/Student-Profile/pull/1109). [Protected timer receipt](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/48215381035) |
| 5 — `AUDIT-20261208-05` | Capability declarations and UI reflect actual support | `IMPLEMENTED_NOT_MERGED` | Campaign [#1107](https://github.com/kohnerbouchard-star/Student-Profile/pull/1107) merged at `2d01d7c19e68` after exact-head checks. Protected SQL proved the unsupported-effect denials and replay-safe notification delivery. The deployed Player and Classroom roots returned equivalent manifests, disabled unsupported local actions, and denied missing sessions. Both cumulative Admin Preview notification assets matched the reviewed source. [Player and Classroom receipt](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/48209781876) [Campaign receipt](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/48016178653) | Finish protected authenticated Dashboard and drawer acceptance for [#1108](https://github.com/kohnerbouchard-star/Student-Profile/pull/1108) and [#1117](https://github.com/kohnerbouchard-star/Student-Profile/pull/1117). Qualify the combined Player/Classroom source with the approved Messaging migration pair before merging [#1106](https://github.com/kohnerbouchard-star/Student-Profile/pull/1106). [Admin prerequisite retry](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/48210343898) |
| 6 — `AUDIT-20261208-06` | Remove the demonstrated frontend, transaction and dispatch coupling | `IMPLEMENTED_NOT_MERGED` | Business [#1110](https://github.com/kohnerbouchard-star/Student-Profile/pull/1110) merged at `fd0a42905161` after 65 applicable checks passed. Desktop and mobile Chromium and exact staged assets verified the workspace. Marketplace [#1113](https://github.com/kohnerbouchard-star/Student-Profile/pull/1113) passed funded settlement, replay and two-session concurrency. Dispatch [#1111](https://github.com/kohnerbouchard-star/Student-Profile/pull/1111) passed native entrypoint parity and 16 protected dispatch reads with forged-identity and foreign-game denials. [Business Chromium](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/47963484981/job/147131494746) · [Marketplace staging](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/48016178653) · [Marketplace native matrix](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/47961733507/job/147125565792) | Finish Marketplace exact-head checks. Rerun protected dispatch with the approved Messaging schema and matching builds before merging. [Player and Classroom receipt](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/48209781876) |

The linked draft pull requests record one owner per correction or capability and contain the exact implementation commits, file scopes, verification and runtime evidence. Use bounded PRs; task 6 is explicitly several tranches. Preserve the order for implementation, but continue independent safe work when a protected runtime gate blocks a prior tranche. Record that dependency rather than pretending the gate passed.

## Draft source and verification checkpoint

Each row names the published draft head at this checkpoint. The linked PR records its changed files, transaction or route owner, test commands and remaining gates. Local and hosted read-only evidence did not change staging or production.

The counts describe GitHub Actions workflow runs on those exact heads. At the December 8 merge-readiness review, all ten corrective PRs and documentation PR #1103 were open drafts without submitted reviews. `main` was still at `580203930b6dca0453cc90bef41c8b18a33f5f44`. No task met the completion criteria.

| Child | Scope | Owner branch | Exact draft head | Verification and open evidence |
| --- | --- | --- | --- | --- |
| `01` | Country snapshots [#1104](https://github.com/kohnerbouchard-star/Student-Profile/pull/1104) | `fix/audit-20261208-01-country-snapshots` | [`38a9f63b0d8c`](https://github.com/kohnerbouchard-star/Student-Profile/commit/38a9f63b0d8ca9f313644aecd951cba74c809498) · [checks](https://github.com/kohnerbouchard-star/Student-Profile/pull/1104/checks) | Real PostgreSQL/PostgREST proved 625 uneven histories, eligible ties and cutoff, and intact Player and World contracts. Pinned root, backend typecheck and smoke passed. 24 workflows passed and one skipped. Staged source and receipts remain open. |
| `02` | Crafting and Progression [#1105](https://github.com/kohnerbouchard-star/Student-Profile/pull/1105) | `feat/audit-20261208-02-crafting-progression` | [`60a8e1769b00`](https://github.com/kohnerbouchard-star/Student-Profile/commit/60a8e1769b00fd481c34dc97158c840010e710fd) · [checks](https://github.com/kohnerbouchard-star/Student-Profile/pull/1105/checks) | Player claims earned 160 XP, unlocked Workshop Basics and changed the server-owned plan. Native retries, rollback, cap checks, focused desktop/mobile, and the corrected mounted Edge suite passed. 58 workflows passed, five failed, and four skipped. Four failures stop at Phase 15 suffix approval. The separate isolated Progression workflow rejects a fifth migration under its historical four-file guard. Staged Crafting acceptance remains open. |
| `03` | Manufacturing [#1112](https://github.com/kohnerbouchard-star/Student-Profile/pull/1112) | `feat/audit-20261208-03-manufacturing` | [`8bc375f01288`](https://github.com/kohnerbouchard-star/Student-Profile/commit/8bc375f0128868d4fde3972244fbc997363f5080) · [checks](https://github.com/kohnerbouchard-star/Student-Profile/pull/1112/checks) | The protected clean-staging apply and synthetic timer proof passed. Native PostgreSQL also verified lease recovery across distinct sessions. Database Replay and Loan Review are still red at Phase 15. [Staging receipt](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/48004288964) · [Native timer rerun](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/47979360326) |
| `04` | Business periods and standard FX [#1109](https://github.com/kohnerbouchard-star/Student-Profile/pull/1109) | `feat/audit-20261208-04-worker-schedulers` | [`e165a0792da7`](https://github.com/kohnerbouchard-star/Student-Profile/commit/e165a0792da7eeba691e6f6f80279205f29b2582) · [checks](https://github.com/kohnerbouchard-star/Student-Profile/pull/1109/checks) | The timer and caller passed seven focused checks, pinned root, backend typecheck and smoke. 61 workflows passed, two failed at Phase 15, and two skipped. Business reported a missing staging signing secret and FX rejected a deliberately invalid token. The Operations host, protected prerequisites, and authenticated due-work receipts remain open. |
| `05` | Campaign effects [#1107](https://github.com/kohnerbouchard-star/Student-Profile/pull/1107) | `fix/audit-20261208-05-campaign-effects` | [`67a3d5873180`](https://github.com/kohnerbouchard-star/Student-Profile/commit/67a3d5873180e54e278a857f9818b1bbf48e8918) · [checks](https://github.com/kohnerbouchard-star/Student-Profile/pull/1107/checks) | Native Campaign disposition and focused Admin World checks passed, as did pinned root, backend typecheck and smoke. 60 workflows passed, two failed at Phase 15, and two skipped. Staged Campaign evidence remains open. |
| `05` | Admin inbox [#1108](https://github.com/kohnerbouchard-star/Student-Profile/pull/1108) | `fix/audit-20261208-05-admin-notifications` | [`b541a237905c`](https://github.com/kohnerbouchard-star/Student-Profile/commit/b541a237905cf92970837b09f67b0cce137ead2e) · [checks](https://github.com/kohnerbouchard-star/Student-Profile/pull/1108/checks) | Actual Admin handler, focused UI states, pinned root and Player notifications passed. 62 workflows passed, including Admin Browser E2E, and two skipped. Admin Shell Smoke failed when the Logout overlay intercepted the Inventory redemption review click. [Shell smoke](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/47961608469) |
| `05` | Player API metadata [#1106](https://github.com/kohnerbouchard-star/Student-Profile/pull/1106) | `fix/audit-20261208-05-api-metadata` | [`ac67b94899ad`](https://github.com/kohnerbouchard-star/Student-Profile/commit/ac67b94899ad663ef48f252471173cd402fd5538) · [checks](https://github.com/kohnerbouchard-star/Student-Profile/pull/1106/checks) | Pinned root, backend typecheck and the Player handler and consumer contracts passed for Manufacturing, thread-scoped Messaging and local actions. 42 workflows passed, two skipped, and two Web Session workflows outside the required check list were canceled. |
| `06A` | Business workspace [#1110](https://github.com/kohnerbouchard-star/Student-Profile/pull/1110) | `refactor/audit-20261208-06a-business-workspace` | [`416c70552cbf`](https://github.com/kohnerbouchard-star/Student-Profile/commit/416c70552cbf1681c964c375acc71a8c743dccd7) · [checks](https://github.com/kohnerbouchard-star/Student-Profile/pull/1110/checks) | Pinned root, route ownership and production behavior contracts passed. Hosted CI passed the previously timed-out seller flow on desktop and mobile and all 393 full Chromium cases. 36 workflows passed and one skipped. [Hosted browser rerun](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/47963484981/job/147131494746) |
| `06B` | Marketplace inventory writer [#1113](https://github.com/kohnerbouchard-star/Student-Profile/pull/1113) | `refactor/audit-20261208-06b-marketplace-writer` | [`3e51b6cb82f2`](https://github.com/kohnerbouchard-star/Student-Profile/commit/3e51b6cb82f24483730084c4a53d81671f4191cd) · [checks](https://github.com/kohnerbouchard-star/Student-Profile/pull/1113/checks) | Scoped SQL conservation, canonical journal, replay and rollback passed. 38 workflows passed, two failed at Phase 15, and two skipped. Full native settlement and reciprocal two-session concurrency remain open. |
| `06C` | Player/classroom dispatch [#1111](https://github.com/kohnerbouchard-star/Student-Profile/pull/1111) | `refactor/audit-20261208-06c-player-economy-dispatch` | [`3ff6e4a600bf`](https://github.com/kohnerbouchard-star/Student-Profile/commit/3ff6e4a600bf7a0f57eca1e894630f449cb5318a) · [checks](https://github.com/kohnerbouchard-star/Student-Profile/pull/1111/checks) | Seven cases passed through both real Edge entrypoints. Pinned root, backend typecheck, smoke, Player security and finite source contracts passed. 49 workflows passed, four skipped, and two Web Session workflows outside the required check list were canceled. |

Pinned local source gates use `npm test`, `npm --prefix backend run typecheck:all` and `npm --prefix backend run smoke`. The relevant draft checks and scope notes record separate browser, transaction and Edge fixtures.

The owner approved the recorded SHA-256 digests for `20261208004252` and `20261208032433` on #1112 head `8bc375f01288` for clean staging. Protected run `48004288964` used the project-bound Supabase Management API through GitHub’s `staging` environment. It committed the two migrations after executing `public.run_due_autonomous_timed_services_v1` and verifying the authoritative Player states `queued`, `in_progress` and `completed`, six finished units, a single completion receipt, no duplicate on repeat, and balanced cancellation events. A separate read confirmed a 470-row migration ledger, both normalized digests, an empty fixture state, and the existing minute-based Cron entry disabled. Separate-session lease recovery passed on disposable PostgreSQL. [Protected staging run and receipt](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/48004288964) · [Native timer run](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/47979360326)

Task 03 is `VERIFIED_COMPLETE`. All 77 applicable exact-head checks passed at `aea4c81182ec`. PR #1112 merged into `main` at `a837a4086896fa1be2c335c52ec789b3a8456a94`. The approved staging SQL remained byte-identical through the merge. [Database Replay](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/48183063870) · [Loan Review](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/48183063388) · [Native timer rerun](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/48183064109)

Task 04 passed the protected Business and FX timer run. The staged receipt and exact merge requirements are recorded below.


### Protected qualification and merge progress

The shared disposable replay prerequisite merged into `main` as `9e7cbeefcc5bb8f3d113fecd5dc04a43cb9efae3`. The historical Phase 15 rehearsal still rejects migrations beyond its certified scope. Disposable replay checks the complete proposed source. [PR #1115](https://github.com/kohnerbouchard-star/Student-Profile/pull/1115)

Protected clean staging committed `20261208003418` (Crafting), `20261208005701` (Campaign), `20261208005833` (standard FX), and `20261208010231` (Marketplace) after combined PostgreSQL replay and lint. An independent clean-project read confirmed a 474-row ledger, all four normalized digests, zero games and no active Cron jobs. The protected runtime run verified **two Crafting claims and replays, exactly two awards with 160 XP, six outputs and Workshop Basics authority**. It verified five supported Campaign claims, three unsupported-effect denials and one notification delivery with unchanged replay evidence. The Marketplace path committed one funded partial sale in the fixture, with one canonical transfer, two compatibility events, balanced Checking deltas and a preserved seller reservation. Each proof rolled back its synthetic data. [Protected migration receipt](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/48010950792) · [Protected economic receipts](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/48016178653)

The protected Country runtime verified Player Edge v11 and all ten expected countries across 632 histories, selected the latest tied snapshot, preserved public detail parity and excluded the future and foreign-game snapshots. The project’s current publishable key passed the authenticated retry, and the synthetic games and sessions were removed. Exact-head checks passed at `e133d7fe50b3`. PR #1104 merged into `main` at `0de2d6ebbc4506a094ffd26835d4df424202da08`. [Protected Country receipt](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/48017232853) · [Merged PR #1104](https://github.com/kohnerbouchard-star/Student-Profile/pull/1104)

Crafting completed disposable native acceptance and the applicable GitHub checks at `4e5263bf1fd8`, including the final Chromium Store-listing job. PR #1105 merged at `d5bf494957efc0967c0edaf1238d6341eae5660b`. The protected migration and economic receipts above cover its unchanged migration and Crafting authority. [Crafting CI](https://github.com/kohnerbouchard-star/Student-Profile/pull/1105/checks) · [Merged PR #1105](https://github.com/kohnerbouchard-star/Student-Profile/pull/1105)

The hosted systemd timers reached the real clean-staging settlement window. FX created one settlement receipt. The Business Edge worker returned HTTP 401 before closing a period. Recovery archived the two synthetic games and removed the temporary authority. Business authentication requires a corrected staging rerun. The exact-head Admin Shell Smoke passed. The protected Admin browser and Player/classroom probes are still in progress. [Worker qualification](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/48019203784) · [Admin Shell Smoke](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/48010872041)

Campaign #1107 is merged at `2d01d7c19e6897fff610bfce2c4bb7c5820ee5eb` after 96 passing exact-head checks. Protected staging verified five supported claims, three denied unsupported effects and one replay-safe notification delivery. The later cumulative Admin Preview and Player/Classroom source carry the merged Campaign contract. [Merged Campaign PR](https://github.com/kohnerbouchard-star/Student-Profile/pull/1107) · [Economic receipt](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/48016178653)

The first two-root Player/Classroom run exercised four metadata operations and 16 dispatch reads on protected clean staging. It denied missing sessions, forged identities and foreign-game access, preserved durable table counts, and removed its synthetic data. Messaging #1116 subsequently merged at `2e44eb1098f2` and changed both runtime source graphs. The owner approved the exact ordered migration pair and matching purger, Player and Classroom builds. A disposable 476-migration replay and separate-session atomic reapply passed. The canonical purge batch removed the target game’s populated friendship and preserved the comparison game’s friendship. The protected transaction committed both approved migrations together, recorded 476 ledger entries, and attested the matching four-file purger at version 16. The exact Player and Classroom runtimes passed 17 friendship checks, equivalent manifests and 16 dispatch reads, with all synthetic data removed and the approved archive pairs preserved. [Protected Player/Classroom receipt](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/48228962151) [Protected Messaging and purger receipt](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/48225871793) · [Protected cumulative Player and Classroom run](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/48228093283) [Previous protected Player/Classroom receipt](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/48209781876) · [Messaging PR](https://github.com/kohnerbouchard-star/Student-Profile/pull/1116)

The corrected Business signer uses the configured public project URL when hosted ingress rewrites the request URL. Exact local tests reject other projects, altered routes and replayed requests. Separate PostgreSQL sessions verified one retry of the Business close and recovery of an expired FX lease. Native catch-up handled two missed Business periods one per signed tick. Final protected staging exercised the signed zero-game preflight, then native FX and Business systemd ticks at the real settlement boundary. Its receipt recorded one FX settlement with six journal lines, one Business close and payroll run, one idle repeat for each worker, and no activity for the paused comparison game. Cleanup archived both synthetic games, released fixture funding, removed the temporary Business signer and FX verifier, and preserved existing archives. [Hosted diagnostic](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/48205612539) · [Protected scheduler rerun](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/48215381035)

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

Initial validation resolved 290 relative Markdown links, found no material scope or accuracy blocker in independent review, and passed 79 targeted authority, deployment-configuration and publication-contract tests on supplemental Node 24.22.3. Published documentation head `98a27a9dd0b9a47936b2755b9e1a1959cfd1267e` recorded 27 passing workflow runs and one skip. This revision needs fresh exact-head checks and review before merge. [Documentation checks](https://github.com/kohnerbouchard-star/Student-Profile/pull/1103/checks)
