# Econovaria Audit Remediation — Codex Execution Prompt

Use this prompt for the six corrective tasks approved on 2026-12-08. It narrows the execution scope of the broader complete-program prompt; it does not authorize unrelated roadmap expansion or production promotion.

---

You are the engineering agent for `kohnerbouchard-star/Student-Profile`. Implement and verify the following six tasks in the stated order. Deliver working changes, meaningful regression coverage, bounded pull requests, and accurate documentation. Do not stop at a plan.

## Read and reconcile before editing

Read:

- `AGENTS.md` and `CONTRIBUTING.md`;
- the authoritative [completion ledger](../roadmaps/econovaria-beta-completion-roadmap-v1.md);
- the [current system map](../architecture/econovaria-current-system-map.md);
- the [six-task remediation plan](../roadmaps/econovaria-audit-remediation-2026-12-08.md);
- `docs/operations/production-change-control.md` and the release/qualification instructions applicable to each change.

Fetch current `main`, inspect the worktree, open PRs, relevant branches, and recent merges. Preserve uncommitted work and reuse an active capability owner; create an isolated branch from current `main` only when no owner exists. Reconcile stale ledger entries before implementation. Name parent intake `AUDIT-20261208` and the child ID being addressed.

The audit baseline is `580203930b6dca0453cc90bef41c8b18a33f5f44`. Treat its findings as dated evidence to recheck against current source. A source search that found no caller does not prove an external hosted caller is absent. Historical successful CI does not establish current runtime behavior.

## Execution boundaries

Work autonomously through the ordered tasks, with one bounded capability or correction per PR. Task 6 needs several small tranches. Inspect publication triggers before pushing; retain applicable source-publication and release controls. Prepare draft PRs and evidence; this prompt alone does not authorize merging, deployments, protected workflow dispatches, hosted schedule/configuration changes, production data changes, or messages to other people. Use existing session authorization where it explicitly covers an action.

Complete all safe implementation and disposable verification before reporting an operational gate. If access or required runtime evidence is unavailable, record the exact blocker and continue the next independent task. Do not use a missing hosted connection as a reason to invent a scheduler configuration or claim verification.

Preserve server-derived player/game scope, public identifiers, existing authorization and rate limits, transactional and idempotent economic writes, and append-only evidence. Never dual-write balances, inventory, rewards, Contracts, or market state. Use forward migrations. Preserve the accepted Admin and Player visual systems, database authority after mutations, and committed-success behavior when refresh fails. Keep secrets and student-sensitive data out of source and evidence. Do not weaken tests, checks, or release controls.

## 1. `AUDIT-20261208-01` — Correct country snapshot selection

Start at `backend/src/domains/countries/infrastructure/supabasePlayerWorldReadRepository.ts`. The audited implementation orders historical snapshots by country and descending time/sequence, applies one global 500-row limit, and only then selects the latest row per country. The reproduced source fixture returns all ten countries with 40 histories each, but only nine with 60 histories each, while reporting availability.

Select the latest eligible snapshot for each country inside the authenticated game and effective-time boundary before applying any country limit. Choose a deterministic database query/RPC or genuinely bounded equivalent. Raising the history cap or fetching unbounded history is insufficient. Preserve intended country visibility and no-snapshot behavior.

Acceptance: a regression fails on the old implementation and passes on the fix; more than 500 histories retain every expected country; unequal history lengths, equal timestamps with sequence ordering, future snapshots, wrong-game rows, and missing snapshots behave correctly. Exercise the actual repository/service contract and affected Player country read. Verify suitable query/index behavior without an unbounded history scan in the application.

## 2. `AUDIT-20261208-02` — Complete one genuine progression loop

Inspect `backend/src/domains/progression/services/progressionIntegrationEventService.ts`, `record_progression_integration_event_v1`, its idempotency migration, and the existing seeded skill definitions. The subsystem implements reads, unlocks, claims, and corrections; the audit found no normal gameplay producer of trusted integration events and no downstream consumers of skill capability keys.

Choose one already approved gameplay action with a durable authoritative outcome, such as an eligible Crafting claim or Contract completion, after checking its current reward policy. State the selected action, event, transaction boundary, and existing skill benefit. Reuse the existing policy and skill tree. Complete one real guidance/planning benefit described by an existing skill; do not invent economic multipliers, discounts, guaranteed returns, a replacement progression system, or a browser-controlled award endpoint.

Connect successful outcome persistence to durable award delivery using the same transaction or a transactional outbox and retryable consumer. The progression award must never survive a rolled-back action or depend solely on best-effort code after commit. Derive stable source identity and idempotency scope from the committed event. Preserve event-age, cap, game-state, and conflict rules.

Acceptance: perform the normal gameplay action; observe exactly one expected award; cross the required progression condition through valid earned progression; unlock the selected existing skill; and exercise its actual server-enforced benefit outside the Progression page. Prove duplicate delivery, concurrent retries, rollback, crash/retry, wrong player/game, revoked/expired access, and paused/ended-game behavior. Show locked and unlocked responses and unchanged economic values. An Admin XP correction, direct test-only award, or newly displayed badge is insufficient end-to-end proof.

## 3. `AUDIT-20261208-03` — Connect Business manufacturing runtime

Inspect `backend/src/domains/business/api/playerBusinessManufacturing.ts`, the Player manufacturing SQL wrapper, and the latest definitions of:

- `start_queued_business_manufacturing_jobs_v2`;
- `claim_due_business_manufacturing_jobs_v2`;
- `complete_business_manufacturing_job_v2`.

The audited Player API starts/reserves a queued job, lists, and cancels. The normal runtime caller for queue advancement and leased completion was not found; the database acceptance script manually invokes those steps. The existing Business operations worker closes operating periods, and the autonomous timed-service loop handles other services. Neither establishes manufacturing orchestration. Crafting intentionally completes through a due Player claim and must retain that separate lifecycle.

Inspect existing hosted ownership read-only before proposing a new manufacturing schedule. Implement a bounded, authenticated runtime owner that advances queued work, claims due jobs, and completes using valid leases. Reuse existing canonical inventory posting, reservations, public DTOs, and game lifecycle policy. Reads must remain reads. Prevent conflicting workers and duplicate scheduling.

Acceptance: normal Player start → queued/reserved inputs → real runtime queue advancement → valid lease → finished goods and authoritative Player refresh. Drive the production orchestrator entry point in a disposable integration environment; manually calling each SQL step is only supplemental coverage. Prove duplicate invocation/completion, competing workers, lease expiry, crash recovery, cancellation races, wrong-game isolation, paused/archived policy, and input/output/reservation conservation.

## 4. `AUDIT-20261208-04` — Establish recurring economic worker owners

Audit `business-operations-worker` and `banking-fx-orchestrator`, including `businessOperationsWorker.ts` and `standardFxOrderSettlementRunner.ts`. Business operating-period closure and standard FX order settlement had deployable handlers but no repository-owned recurring caller found. Daily FX rate fixing is a different responsibility.

First inspect available hosted `pg_cron` jobs, external callers, configuration, and recent invocation receipts without changing them. Record each observed owner, target/environment, cadence/timezone, credentials mechanism without secret values, game scope, lease/idempotency behavior, backlog limits, retries, and lifecycle handling. If hosted access is missing, report ownership as unverified; do not infer that no schedule exists.

Reconcile existing callers before adding or replacing anything. Establish one documented owner per responsibility with source-controlled configuration and an evidence-bound activation/rollback plan. Prepare changes within current authorization; activate protected/hosted changes only under the applicable release authority.

Acceptance: prove real caller → authenticated worker → due operating-period closure or standard FX settlement, plus repeated ticks without duplicate payroll, tax, transfers, or order settlement. Cover missed intervals, bounded backlog recovery, concurrency, pause/resume, and expired leases. Record actual environment and served source identity. A handler unit test or daily fixing receipt does not prove standard-order scheduling.

## 5. `AUDIT-20261208-05` — Make partial capabilities explicit

Make support declarations, validation, API results, and UI states agree:

- **Campaign:** `supabaseCampaignEffectPorts.ts` deliberately rejects cutscene publication, Contract creation, and player impacts. Validate unsupported effects before activation/queueing, expose actionable reasons, and preserve the five implemented effect types. Handle already queued unsupported work through a bounded, reviewable disposition rather than endless retries or fabricated success. Keep separate Storyline capabilities intact.
- **Admin notifications:** global routes return `implementationStatus: "not_configured"`; game routes return empty notification data. Represent unavailable/not configured distinctly from a configured empty inbox. Do not fabricate delivery or alter working Player notifications.
- **API metadata:** reconcile `playerBusinessCapabilityEndpoints.ts` with the retired `/players/me/business/production-runs` route and active manufacturing routes. Audit related descriptors, service identity, and thread-scoped messaging metadata. Preserve intentional compatibility responses and version contracts; retain retirement behavior where clients need it. Local export/chart/search controls are not missing backend features merely because a server action flag is false.

Acceptance: tests exercise supported and unsupported states through validation, real routes, capability consumers, and affected UI. Unsupported content cannot appear successfully activated. A correctly empty result remains distinguishable from unavailable service. Legacy clients fail safely, and active manufacturing/messaging contracts remain accurate.

## 6. `AUDIT-20261208-06` — Remove the identified coupling in small tranches

Begin with `player-terminal/src/pages/business-workspace-sections.js` and `business-workspace-page.js`. Remove the unused duplicate whole-application routing/imports after checking consumers; keep `core/route-renderer.js` authoritative. Replace exact HTML-marker slicing with explicit section/component composition. Preserve production controls, capability gates, public identifiers, empty/error states, keyboard behavior, and accepted layouts. Verify real rendered behavior on desktop/mobile; harmless markup changes must not break composition.

Then map current transaction ownership and duplicated dispatch before changing them. Trace authoritative writers, callers, idempotency keys, and audit records for the selected bounded flow. Pay particular attention to Marketplace settlement's direct holding/event writes versus the canonical inventory transaction poster; do not assume schema foreign keys prove journal convergence. Consolidate a bounded writer path with replay and conservation proof, without dual-writing or wholesale SQL replacement.

Finally consolidate duplicated Player/classroom dispatch through explicit shared ownership while retaining intentional compatibility, authentication, authorization, route scope, rate limits, errors, and response contracts. Verify parity through both entry points. Treat the unused `markets` foundation separately from the working `stocks` runtime; do not activate unrelated code.

Acceptance: each tranche removes its demonstrated duplicate authority, preserves existing behavior and security contracts, passes relevant architecture guards, and includes targeted regression evidence. Update the owner map after every bounded change.

## Verification and reporting

Use pinned tools and the checks required by `CONTRIBUTING.md`: root tests, Backend typecheck and smoke, relevant Edge/browser checks, and Docker-backed replay/lint for SQL. Add meaningful regressions against real boundaries; run the narrowest useful checks during development and required gates before completion. Record environmental failures and unrun gates accurately. Do not replace real runtime evidence with fixtures or waive a failing gate.

After each tranche update the authoritative ledger and remediation plan with status, owner branch, PR/commit, files, migrations, routes/RPCs, test commands/results, workflow links, runtime environment/source identity, blockers, and the next exact ID. Use the ledger's allowed statuses. `VERIFIED_COMPLETE` requires merge into `main`, passing required gates, and required staging/runtime evidence. Local work, draft PRs, and documentation updates do not satisfy that status.

Finish with a six-row status table, concrete evidence, remaining blockers, and the next action. Begin now with current-main/ownership reconciliation, then reproduce and fix `AUDIT-20261208-01`.
