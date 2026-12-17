# Econovaria full codebase audit and frontend status — 17 December 2026

**Documentation owner:** [PR #1155](https://github.com/kohnerbouchard-star/Student-Profile/pull/1155), `docs/frontend-checklist-reconciliation-20261217`. This audit extends the existing checklist reconciliation instead of creating a competing documentation owner. These changes remain proposed until that PR is merged. Initial audit/documentation implementation: [`9a3008f586ab779567b2ea4cd4d18d12b72c41ea`](https://github.com/kohnerbouchard-star/Student-Profile/commit/9a3008f586ab779567b2ea4cd4d18d12b72c41ea).

## Executive assessment

**The application has made real implementation progress, and its current main branch passes the established source checks. It still has material correctness and permission defects.** This audit confirms 13 remaining application findings: four High and nine Medium. The highest priorities are granular Admin permission aliases, ambiguous economic-write retries, shared timed-service isolation and paid Store-to-Crafting identity. Existing correction owners are preserved rather than replaced.

The most significant new finding is the Admin alias policy mismatch. With synthetic reduced Staff grants, actual guard/handler execution denies the canonical Logs and Contract-submission reads but returns protected records through their aliases. Same-game ownership, no-grant and canonical positive controls still behave as expected. This is a bounded capability-enforcement defect, not evidence of unauthenticated or cross-class access.

Frontend development is underway and visible in merged source. Shared controls, responsive Admin Overview/navigation, exact Banking/Stock values, independent Market history/quote refresh, review preservation, safer request references and Overview denial handling are merged. The copy of the redesign master on main lagged behind those merges. The retained frontend branch already had a newer checkpoint and substantial additional work. Its task labels and main's labels cannot be used as an overall development percentage.

This tranche updates documentation and sanitized audit evidence. It implements no runtime fix, migration, route, RPC or deployment. The global completion authority remains the [beta roadmap](../roadmaps/econovaria-beta-completion-roadmap-v1.md), with frontend scope in the [existing master](../roadmaps/econovaria-frontend-redesign-master-v1.md). Required hosted acceptance remains open.

## Source, coverage and method

| Boundary | Examined source or evidence |
| --- | --- |
| Repository | kohnerbouchard-star/Student-Profile |
| Audited main | `8485d0b620891ec1bf844750c64d4180aac5d8fb` |
| Retained frontend source | `918f1807f62ea9d4904a29a691d7851a07cdea65`, feat/econovaria-frontend-redesign-freshness-20261210 |
| Prior audit comparison | The earlier December 16 audit used `dd052015b1b0f579a74bd47a1db73a793b9c2fa7`; later merges include #1152, #1123, #1143, #1144 and #1145 |
| Main inventory | 5,340 tracked files, 476 SQL migrations, 111 workflow YAMLs, 30 backend domain folders, 28 Edge source roots, 16 Player routes and 18 Admin routes |
| Local tooling | Node 22.23.1, npm 10.9.8; Deno 2.9.3 for attempted aggregate backend checks |
| Exact-source verification | All 5,340 downloaded source blobs matched the pinned Git tree; initial working tree was clean |
| Remote release evidence | Exact-main Release Pipeline CI and staging-candidate jobs inspected directly |

The review combined repository-wide checks with focused source tracing and adversarial reproductions across browser transport, mounted controllers, session/permission boundaries, reporting, MFA, Campaign execution, effective SQL, worker orchestration, release controls and active ownership. Later SQL rewrites were checked before attributing a defect to an earlier migration. The inventory is not a claim of manual line-by-line review of all 5,340 files or full execution of every hosted feature. The full retained frontend branch was not certified; targeted source differences and its existing evidence were reconciled separately.

The audit used no real student records. Frontend reproductions import the actual modules with synthetic transports. Backend reproductions verify 31 source blob hashes and explicitly list 13 stubbed external or unexercised import boundaries. The database reproductions execute the actual effective function bodies in embedded PostgreSQL 17.5 with minimal synthetic tables and dependent-service stubs. These fixtures prove their bounded behaviors; they are distinct from full native replay and protected runtime acceptance.

Machine-readable observations: [frontend](../operations/evidence/code-audit-2026-12-17/frontend-reproductions.json), [backend](../operations/evidence/code-audit-2026-12-17/backend-reproductions.json), [database](../operations/evidence/code-audit-2026-12-17/database-reproductions.json), and [verification summary](../operations/evidence/code-audit-2026-12-17/verification.json).

## Priority and ownership summary

| Finding | Priority | Evidence | Correction ownership |
| --- | --- | --- | --- |
| 01 Admin permission aliases | High | Guard/handler reproduction with negative controls | New bounded Admin authorization correction |
| 02 Lost economic key after damaged success response | High | Actual transport/API reproduction; 503 control | Coordinate FRD-012/020/312; no dedicated open fix identified |
| 03 Shared timer rollback/isolation | High | Actual SQL fault injection and 200-game invocation | Existing #1121 / FOLLOWUP-20261210-02 |
| 04 Paid Store/Crafting identity | High | Effective provisioning/trigger/activation trace | Existing #1114 / FOLLOWUP-20261210-01 |
| 05 Funded refund journal bypass | Medium | Effective refund/settlement comparison | Existing #1126 / FOLLOWUP-20261210-08 |
| 06 Final-loan receipt replay | Medium | Actual effective SQL and replay controls | New forward correction; retain ownership/hash checks |
| 07 Attendance history/export truncation | Medium | Actual handlers with 1,200 synthetic records | FRD-203 read/export boundary |
| 08 Flagged Logs pagination | Medium | Actual adapter with sparse flags | FRD-218; mounted V2 filter reachability is limited |
| 09 Players data retained after denial | Medium | Actual transport/controller reproduction | FRD-013/202; coordinate #1153 without assuming coverage |
| 10 Mixed refresh Retry-After | Medium | Actual refresh components; 60-second wait retried after 1,001 ms | Existing retained FRD-014 correction |
| 11 Campaign contract mismatch | Medium | Validator/decoder/worker/adapter reproduction | #1124 audience owner; separate reason/ID follow-up |
| 12 Attendance class date | Medium | Actual helper and route trace with fixed clock | Existing retained class-date work, FRD-016/203 |
| 13 Pending MFA cleanup | Medium | Actual lifecycle with exact SDK response shape | New bounded Staff MFA correction |

## Remaining application findings

### AUDIT-20261217-01 — High: Admin aliases weaken granular permissions

`adminSecurityGuard.ts:143–170` requires the permission returned by `requiredAdminPermission`, reads server-owned grants, and denies absent grants. The permission map at `250–280` maps `logs` to `audit.read` and `contracts` to `contracts.manage`, but does not include `player-logs` or `contract-submissions`; unknown game resources fall back to `game.read` for reads. The handlers still accept those aliases: `gameRoutes.ts:266–285` reads contract submissions through both forms, and `411–419` routes both Logs forms to `loadLogsPage`. The BFF's `validProxyPath` in `web-session-api/sessionHttp.ts:33–38` accepts all these paths.

Using a synthetic, active, correctly versioned `game_admin` that owns the requested game, with only `game.read`:

| Request suffix under `/games/:gameId` | Required permission selected | Observed result |
| --- | --- | --- |
| `GET /logs` | `audit.read` | 403 `staff_permission_denied`; no protected read |
| `GET /player-logs` | `game.read` | 200; one synthetic audit record returned |
| `GET /contracts/:contractId/submissions` | `contracts.manage` | 403; no protected read |
| `GET /contract-submissions` | `game.read` | 200; one synthetic student submission including evidence returned |

Controls passed: canonical `/logs` succeeds with `audit.read`; `/player-logs` fails with no grants; requesting a game not owned by this Staff user fails with 404 and no protected read. This is a same-game capability mismatch. It does not establish unauthenticated access, cross-game access, stale-claim acceptance, or an MFA bypass.

The fine-grained permission intent is supported by the repository, not inferred solely from route names. `docs/security/security-convergence-v2.md:208,241` describes granular server-owned grants and route-to-permission enforcement. `docs/architecture/admin-ui-v2-logs.md:7,91` declares `audit.read` and denial before the protected read. Migration `20260726095000_add_staff_permission_grants_v2.sql:177–188` increments the Staff claim version on grant insert/update/delete, calls the table least privilege, and defines a grant as the capability required by the route map. Default `game_admin` provisioning grants many permissions; the demonstrated defect matters when an operator deliberately reduces those grants. A class owner with a revoked capability can still use a less-protected alias.

The same audit found a related loan review policy mismatch. With `game.read` and `game.update`, `POST /economy/loan-applications/:id/review` is denied for missing `economy.adjust`, while `/loan-applications/:id/review` reaches the actual `review_player_loan_application_v1` adapter and returns the fixture's 200. `businessBankingOperations.ts:115–126` explicitly accepts both. The latest SQL body in `20261103082914_qualify_business_loan_review_status_v1.sql:11–35` checks game ownership and does not check the granular permission, but SQL execution was not reproduced. Record this as an additional legacy-policy inconsistency requiring an explicit authorization decision; do not describe a demonstrated real loan mutation.

**Explicit exclusion:** legacy `/contract-submissions/:id/decision` is deliberately protected by `game.update` in `contractReviewOperation.ts:56–69`, with compatibility tests in `contractReviewOperation.test.ts:27,84`. It is not evidence of an accidental mutation bypass. Any alias cleanup must preserve or deliberately retire this reviewed compatibility policy.

Recommended correction: define and test the effective capability for every served alias, make read aliases equivalent to their canonical capabilities, and keep any intentional legacy exception explicit. Cover guard plus route dispatch with reduced-grant fixtures and retain no-grant, wrong-game, stale-version, and mutation assurance controls. The retained frontend branch has the exact same guard blob `2b8ba63cf01ea9dd1015680df4901812f5a2ffb3`; its frontend changes do not resolve this finding.

Sources: [permission map](https://github.com/kohnerbouchard-star/Student-Profile/blob/8485d0b620891ec1bf844750c64d4180aac5d8fb/backend/supabase/functions/admin-api/adminSecurityGuard.ts#L250), [read aliases](https://github.com/kohnerbouchard-star/Student-Profile/blob/8485d0b620891ec1bf844750c64d4180aac5d8fb/backend/supabase/functions/admin-api/gameRoutes.ts#L266), [grant model](https://github.com/kohnerbouchard-star/Student-Profile/blob/8485d0b620891ec1bf844750c64d4180aac5d8fb/backend/supabase/migrations/20260726095000_add_staff_permission_grants_v2.sql#L177), [intentional contract compatibility](https://github.com/kohnerbouchard-star/Student-Profile/blob/8485d0b620891ec1bf844750c64d4180aac5d8fb/backend/supabase/functions/admin-api/contractReviewOperation.ts#L56).

### AUDIT-20261217-02 — High: damaged success responses lose economic operation keys

The actual installed `createStudentProfileFetchRequest` calls `response.json()` before preserving HTTP context. A malformed HTTP-200 JSON body becomes REQUEST_FAILED/status 0. `PlayerApi.execute()` does not retain its idempotency key for that error. Two identical Crafting submissions therefore use two keys.

Fresh reproduction imports the actual Player API, adapter, backend route resolver and fetch transport; only fetch is synthetic. Result: two requests, two keys, retained state `none`, and two accepted operations in a simulated key-idempotent server. A 503 JSON negative control sends two requests with one retained key. This proves a client defect and duplicate-operation risk, not measured live duplicate debits. The ordinary Crafting lifecycle restores the button on error, so a user can retry. Market has additional receipt controls; do not generalize all Market flows as exposed.

Sources: [transport, lines 140–184](https://github.com/kohnerbouchard-star/Student-Profile/blob/8485d0b620891ec1bf844750c64d4180aac5d8fb/player-terminal/src/integrations/student-profile-api-call.js#L140-L184), [key classification, lines 79–81](https://github.com/kohnerbouchard-star/Student-Profile/blob/8485d0b620891ec1bf844750c64d4180aac5d8fb/player-terminal/src/api/player-api.js#L79-L81), [write catch, lines 479–484](https://github.com/kohnerbouchard-star/Student-Profile/blob/8485d0b620891ec1bf844750c64d4180aac5d8fb/player-terminal/src/api/player-api.js#L479-L484), [normal action recovery](https://github.com/kohnerbouchard-star/Student-Profile/blob/8485d0b620891ec1bf844750c64d4180aac5d8fb/player-terminal/src/core/player-terminal-lifecycle.js#L312-L335).

Correction: classify post-dispatch body failures as unknown outcomes, keep the original key until authoritative receipt/rejection, and test the real transport plus API. The retained branch still uses the same unsafe parse behavior. Coordinate with FRD-012/020/312; no specific open fix owner was verified.

### AUDIT-20261217-03 — High: one timer failure rolls back other classes and skips manufacturing

**Priority: High. Confidence: actual SQL reproduction plus latest-definition tracing. Owner: #1121 / FOLLOWUP-20261210-02.**

The current outer `public.run_due_autonomous_timed_services_v1` iterates every active, ready game ordered by ID, without a limit or a per-game exception boundary. It invokes Marketplace expiry and loan servicing in that loop. The separately bounded manufacturing helper is called only after the loop. Its exception handler cannot catch or isolate a failure that occurred earlier in Marketplace or loan work.

The fixture injected a Marketplace failure in the second of three classes. PostgreSQL sequence counters, which survive the failed statement, showed two Marketplace calls and one loan-service call. The earlier healthy class's table writes were rolled back (`committed_events = 0`), and the manufacturing helper was never called. With the failure removed, one call returned all 200 synthetic games. This proves the outer transaction/control-flow defect; the fixture does not measure hosted workload latency.

**Source:** [current outer timer](https://github.com/kohnerbouchard-star/Student-Profile/blob/8485d0b620891ec1bf844750c64d4180aac5d8fb/backend/supabase/migrations/20261208004252_connect_business_manufacturing_timed_services_v1.sql#L139), especially 139–174. The existing private helper at lines 14–17/67 already has an eight-game, five-job, 90-second-lease design and per-game/per-completion exception handling. Do not conflate its bounds with the unbounded outer loop.

**Required correction:** finish the existing owner’s bounded rotating admission and independent domain/game failure boundaries while retaining the existing manufacturing queue and lease authority. Verify healthy work after an early failure, rollback within the failed domain, concurrent ticks, timeout/restart/lease recovery and backlog rotation against the full native replay. Preserve game lifecycle fences.

### AUDIT-20261217-04 — High: paid Store and Crafting ingredients can have different identities

**Priority: High. Confidence: source-confirmed provisioning/identity chain; no new complete fresh-class loop in this tranche. Owner: #1114 / FOLLOWUP-20261210-01.**

`create_provisioned_game_v1` clones Store entries without copying `source_item_stable_id` or precreating the target's canonical item identity. The Store trigger cannot find the not-yet-imported physical item and creates `store.<item_key>` with `source_kind = 'store_created'`. Subsequent physical-pack synchronization uses the authored physical `item_key` as the canonical key, allowing a separate `game_items` identity. The full-game wrapper invokes the original provisioning step before physical activation. Supply resolution can find the newly created physical identity without rebinding the already-cloned Store offer. Thus a paid purchase may credit a Store identity while Crafting checks the physical identity.

**Sources:** [clone fields](https://github.com/kohnerbouchard-star/Student-Profile/blob/8485d0b620891ec1bf844750c64d4180aac5d8fb/backend/supabase/migrations/20260724030000_add_game_creation_provisioning_orchestrator_v1.sql#L401) (401–425); [Store identity fallback](https://github.com/kohnerbouchard-star/Student-Profile/blob/8485d0b620891ec1bf844750c64d4180aac5d8fb/backend/supabase/migrations/20260806120055_repair_store_source_identity_resolution_v2.sql#L59) (59–121); [physical item synchronization](https://github.com/kohnerbouchard-star/Student-Profile/blob/8485d0b620891ec1bf844750c64d4180aac5d8fb/backend/supabase/migrations/20260806120430_repair_seed_and_supply_canonical_identity_v2.sql#L172) (172–206); [full-game wrapper](https://github.com/kohnerbouchard-star/Student-Profile/blob/8485d0b620891ec1bf844750c64d4180aac5d8fb/backend/supabase/migrations/20260725123000_persist_memorable_game_join_codes_v1.sql#L140).

Later dynamic rewrites of the base provisioning function add failure observability and inherit the market window; they do not repair these clone fields. The source name/key promotion helpers are insufficient when the clone lacks the authored source identity and a distinct physical identity already exists.

**Required correction:** retain the existing #1114 owner, precreate/preserve the canonical game-local identity before offer creation, and qualify new class → positive-price purchase → Inventory → actual recipe consumption → output → item use. Repeat activation/replay without duplicating items. #1114's described scope is new provisioning; existing affected classes require a separate compatibility assessment rather than an assumed backfill.

### AUDIT-20261217-05 — Medium: funded refunds bypass the canonical Inventory journal

**Priority: Medium. Confidence: effective source trace; no fresh complete refund runtime reproduction. Owner: #1126 / FOLLOWUP-20261210-08.**

`refund_marketplace_funding_v1` directly debits the buyer's `inventory_holdings`, creates or credits the seller's holding, and inserts two `inventory_events`. The later financial-posting compatibility patch only changes optional fee/tax posting rows. It does not replace this Inventory block. The Inventory context triggers populate item/account scope and do not create a canonical Inventory transaction. The accounting position trigger is also not the canonical transaction poster.

By contrast, December's funded **settlement** convergence replaces the forward transfer with `economy_private.post_inventory_transaction_v2`, preserving the sale/purchase provenance. The refund therefore lacks the symmetric canonical inverse transaction. The confirmed defect is the second write authority and missing inverse provenance; the audit did not measure live inventory loss or claim that the financial reversal is nontransactional.

**Sources:** [refund holding/event writes](https://github.com/kohnerbouchard-star/Student-Profile/blob/8485d0b620891ec1bf844750c64d4180aac5d8fb/backend/supabase/migrations/20260827101500_multicurrency_marketplace_funding_refund_v1.sql#L445) (445–515); [funded Admin dispatch](https://github.com/kohnerbouchard-star/Student-Profile/blob/8485d0b620891ec1bf844750c64d4180aac5d8fb/backend/supabase/migrations/20260827101500_multicurrency_marketplace_funding_refund_v1.sql#L734) (734–763); [later financial-only rewrite](https://github.com/kohnerbouchard-star/Student-Profile/blob/8485d0b620891ec1bf844750c64d4180aac5d8fb/backend/supabase/migrations/20260827103500_multicurrency_marketplace_financial_posting_compatibility_v1.sql#L304) (304–331); [canonical settlement](https://github.com/kohnerbouchard-star/Student-Profile/blob/8485d0b620891ec1bf844750c64d4180aac5d8fb/backend/supabase/migrations/20261208010231_converge_marketplace_funded_inventory_posting_v1.sql#L79) (79–151); [context-only trigger](https://github.com/kohnerbouchard-star/Student-Profile/blob/8485d0b620891ec1bf844750c64d4180aac5d8fb/backend/supabase/migrations/20260806120040_add_economic_asset_projection_context_triggers_v2.sql#L14).

**Required correction:** finish the existing inverse-transfer owner; bind the reversal to original settlement provenance, retain atomic money/funding reversal, reject unavailable or reserved items, preserve cost/quantity evidence and same-key replay, and qualify concurrent refunds/transfers and foreign-game rejection in native SQL. Do not add a second parallel refund path.

### AUDIT-20261217-06 — Medium: final loan payoff cannot replay its saved receipt

**Priority: Medium. Confidence: actual effective SQL reproduction and complete caller trace. Dedicated owner not identified.**

After the same-game/Player loan lookup and row lock, the function checks `status` and raises `LOAN_NOT_PAYABLE` for a paid loan. The existing payment lookup and request-hash comparison occur later. A full payoff changes the status to `paid`; if the success response is lost, retrying the same operation key cannot reach its saved receipt.

The fixture made a full 100-unit payoff, observed `status = paid`, then retried the same key and received `LOAN_NOT_PAYABLE`. A partial 100-unit payment on a separate 200-unit loan replayed successfully. A different amount under that partial-payment key produced `IDEMPOTENCY_KEY_CONFLICT`, and a different Player received `LOAN_NOT_FOUND`. Across both distinct payments there were exactly two synthetic ledger debits and two receipts; replay did not produce a duplicate debit. The bug is a broken success-recovery contract, not proven double charging.

The exact source reconstruction includes the August 26 bank-identity predicate rewrite. That rewrite changes Business balance selection and leaves status/replay ordering intact. The application route calls this RPC directly after request authentication/rate limiting; no response cache on that traced path repairs the ordering. The existing source-characterization test explicitly preserves this known limitation and therefore passes while it exists.

**Sources:** [loan lock and early status check](https://github.com/kohnerbouchard-star/Student-Profile/blob/8485d0b620891ec1bf844750c64d4180aac5d8fb/backend/supabase/migrations/20260812113000_bind_loan_repayment_accounts_v1.sql#L280) (280–325), [paid-state update](https://github.com/kohnerbouchard-star/Student-Profile/blob/8485d0b620891ec1bf844750c64d4180aac5d8fb/backend/supabase/migrations/20260812113000_bind_loan_repayment_accounts_v1.sql#L429), [identity rewrite](https://github.com/kohnerbouchard-star/Student-Profile/blob/8485d0b620891ec1bf844750c64d4180aac5d8fb/backend/supabase/migrations/20260826100000_business_bank_identity_runtime_v1.sql#L75), [direct route](https://github.com/kohnerbouchard-star/Student-Profile/blob/8485d0b620891ec1bf844750c64d4180aac5d8fb/backend/src/domains/business-banking/api/playerBusinessBankingHttpHandler.ts#L141), [repository RPC](https://github.com/kohnerbouchard-star/Student-Profile/blob/8485d0b620891ec1bf844750c64d4180aac5d8fb/backend/src/domains/business-banking/infrastructure/supabasePlayerBusinessBankingRepository.ts#L249), [known-limitation test](https://github.com/kohnerbouchard-star/Student-Profile/blob/8485d0b620891ec1bf844750c64d4180aac5d8fb/scripts/business-banking-runtime-contract.mjs#L335).

**Required correction:** retain same-game/Player ownership and locking, find a matching saved payment/hash before applying new-payment status rules, and test lost-response full payoff with one durable debit/receipt. A new forward migration is required; do not change the applied historical function migration in place. Replace the known-limitation assertion with behavioral regression coverage when the fix lands.

### AUDIT-20261217-07 — Medium: attendance history and export truncate at the response cap

`readExtensions.ts:189–200` issues a date-filtered attendance query without database pagination or an exact count. It then calculates `total = records.length` and slices that returned array (`219–221`). `backend/supabase/config.toml:8` configures `max_rows = 1000`. The CSV route at `gameRoutes.ts:199–223` loops over this same already-truncated result, so its own page loop does not recover older rows.

With 1,200 synthetic records for 30 students across 40 days and a 1,000-row response cap, the actual history handler reports 1,000 total and five pages of 200. Page six is empty. The actual CSV handler exports 1,000 records. The query recorder confirms no database range pagination. This proves behavior for the repository's configured cap; the audit did not inspect the hosted instance's current cap or count any live missing records.

Use a stable database ordering with a unique tie-breaker, server-side filtering and count, and real database pagination. CSV should iterate that authoritative result with a documented explicit export bound. Test a dataset above the cap, search/status filters that match records beyond the first response, and stable records across pages. Raising the cap alone does not fix the algorithm.

The retained frontend branch still calculates `records.length` and slices in memory at `readExtensions.ts:231–233`; its class-date correction does not fix history or export.

Sources: [history query](https://github.com/kohnerbouchard-star/Student-Profile/blob/8485d0b620891ec1bf844750c64d4180aac5d8fb/backend/supabase/functions/admin-api/readExtensions.ts#L189), [export loop](https://github.com/kohnerbouchard-star/Student-Profile/blob/8485d0b620891ec1bf844750c64d4180aac5d8fb/backend/supabase/functions/admin-api/gameRoutes.ts#L199), [configured API cap](https://github.com/kohnerbouchard-star/Student-Profile/blob/8485d0b620891ec1bf844750c64d4180aac5d8fb/backend/supabase/config.toml#L8).

### AUDIT-20261217-08 — Medium: flagged Logs filter runs after pagination

`logs.ts:59–64` pages `audit_log` before reading flags for the returned rows (`78–90`). `flagged=true` is applied to the current page at `128`, while the total at `130` retains the unfiltered database count. The reproduction used 60 audit rows with one flag on row 60: flagged page one returned no rows and total 60, while page two returned the single matching row. A user of this API cannot treat the count or page boundaries as the filtered result set.

Apply the flag predicate before count and pagination through a scoped join, view or RPC and test sparse flags across multiple pages. Current Admin V2 `LogsApi` does not expose `flagged`; the architecture document lists it as an existing backend parameter. Thus this is a verified backend contract defect, not evidence that the currently mounted V2 Logs filter is failing.

Source: [Logs query/filter/count](https://github.com/kohnerbouchard-star/Student-Profile/blob/8485d0b620891ec1bf844750c64d4180aac5d8fb/backend/supabase/functions/admin-api/logs.ts#L59).

### AUDIT-20261217-09 — Medium: Players retains protected cached data after denial

The real Admin API client received a successful synthetic roster followed by HTTP 403 `{code:'staff_permission_denied'}` on the same `/api/admin/games/.../players` route. The real Players controller retained the same model, one row and a synthetic private note in `stale` state with `PERMISSION_DENIED`. `PlayersRoute` renders that stale model and offers Refresh.

This is continued display of previously fetched data, not a server authorization bypass or new unauthorized database fetch. A whole-session/class teardown may clear the page; the reproduced case is a resource-specific denial while the current UI permission context remains loaded. #1145 fixes the analogous Overview case only. The retained Players source still has this catch path.

Sources: [Players controller, lines 177–199](https://github.com/kohnerbouchard-star/Student-Profile/blob/8485d0b620891ec1bf844750c64d4180aac5d8fb/admin/v2/src/routes/players/PlayersController.js#L177-L199), [shared failed-read retention](https://github.com/kohnerbouchard-star/Student-Profile/blob/8485d0b620891ec1bf844750c64d4180aac5d8fb/admin/v2/src/core/data-state.js#L78-L85), [stale rendering](https://github.com/kohnerbouchard-star/Student-Profile/blob/8485d0b620891ec1bf844750c64d4180aac5d8fb/admin/v2/src/routes/players/PlayersRoute.js#L190-L203).

Correction: clear protected data for authoritative permission/session denial while preserving stale data for temporary availability failures. Scope with FRD-013/202 and review other route controllers. Do not claim #1153 class-return handling automatically covers every live resource denial.

### AUDIT-20261217-10 — Medium: mixed refresh ignores per-resource Retry-After

The actual invalidation controller, PlayerApi, store and freshness coordinator were exercised with a successful Crafting read and Inventory failure carrying 429 / Retry-After 60,000 ms. Inventory was requested again after **1,001 ms**. The mixed-result branch leaves the failed resource pending but records no independent retry deadline. When the later request fails alone, the catch path honors its delay.

Source: [partial refresh handling, lines 195–214](https://github.com/kohnerbouchard-star/Student-Profile/blob/8485d0b620891ec1bf844750c64d4180aac5d8fb/player-terminal/src/realtime/player-invalidation-controller.js#L195-L214). This can generate excess traffic; no production egress attribution was measured.

Existing correction owner: the retained frontend branch implements `retryUntil` per resource in this same module, including mixed-error recording around lines 233–258. It should be extracted and qualified through the existing FRD-014/021 owner, not reimplemented independently. Branch source: [retained invalidation controller](https://github.com/kohnerbouchard-star/Student-Profile/blob/918f1807f62ea9d4904a29a691d7851a07cdea65/player-terminal/src/realtime/player-invalidation-controller.js#L229-L258). This audit inspected that correction but did not run the entire retained branch.

### AUDIT-20261217-11 — Medium: Campaign authoring and execution accept different contracts

The actual `strictEffects` validator and worker decoder disagree on at least three cases:

| Input | Authoring validation | Worker decode |
| --- | --- | --- |
| `notify_players` with `audience: affected_players` | Accepts | Rejects `campaign_event_invalid`: invalid audience |
| `set_route_state` with `state: open`, `reason: normal`, valid route ID | Accepts | Rejects `campaign_event_invalid`: invalid route state/reason |
| `notify_players` with `all_players` and a 129-character lowercase definition ID | Accepts | Rejects `campaign_event_invalid`: invalid definition identifier |

`worldRuntimeValidation.ts:67–77` permits definition IDs up to 160, `affected_players`, and `normal`; `campaignEffectWorker.ts:248–261,309–322` permits a maximum of 128, `all_players`/`affected_locations`, and excludes `normal`. The three synthetic commands passed into the actual worker batch produce claimed 3, completed 0, failed 3. Separately, `affected_locations` passes the decoder but the actual notification adapter rejects it with `campaign_effect_audience_unsupported` before any database access (`supabaseCampaignEffectPorts.ts:79–80,332–342`).

This is a local validator-to-worker contract reproduction. It does not execute the full authoring HTTP request, a PostgreSQL enqueue, or a deployed worker, and does not establish a count of existing failed commands. The authoring source forwards these validated payloads to `execute_campaign_event_atomic_v2` at `campaignOperations.ts:191–216`; persistence behavior belongs to the native database qualification boundary.

PR [#1124](https://github.com/kohnerbouchard-star/Student-Profile/pull/1124) is the existing audience owner (`FOLLOWUP-20261210-06` in the roadmap). Its reviewed patch adds shared audience assertions to authoring, worker and delivery and forward migration coverage. It leaves the `token(item, 160)` and `normal` authoring rules unchanged. Preserve that owner for audience and separately align the identifier/reason contracts. Use shared canonical payload validation and tests proving that every author-accepted payload can decode and reach a supported delivery adapter. The retained frontend branch still contains these three authoring rules.

Sources: [authoring validator](https://github.com/kohnerbouchard-star/Student-Profile/blob/8485d0b620891ec1bf844750c64d4180aac5d8fb/backend/supabase/functions/admin-api/worldRuntimeValidation.ts#L54), [worker constraints](https://github.com/kohnerbouchard-star/Student-Profile/blob/8485d0b620891ec1bf844750c64d4180aac5d8fb/backend/src/domains/campaign/services/campaignEffectWorker.ts#L248), [delivery restriction](https://github.com/kohnerbouchard-star/Student-Profile/blob/8485d0b620891ec1bf844750c64d4180aac5d8fb/backend/src/domains/campaign/infrastructure/supabaseCampaignEffectPorts.ts#L79).

### AUDIT-20261217-12 — Medium: Attendance Today uses Seoul rather than the class timezone

`gameRoutes.ts:180–184` calls `loadAttendanceEnhanced` without a date. Its default is `todayIsoDate()` (`readExtensions.ts:101–105`), which hardcodes `Asia/Seoul` (`common.ts:68–74`). At the frozen instant `2026-12-16T04:00:00Z`, that helper returns December 16 while a class in `America/Los_Angeles` is on December 15. The reproduction proves the helper mismatch and source trace; it does not prove any live student attendance was recorded incorrectly.

The retained frontend branch already changes this read to load the class attendance-window configuration and call `readLocalDateForTimeZone` (`readExtensions.ts:112–116` on `918f1807…`). Preserve that existing owner rather than opening a competing implementation. Qualify the branch correction around local midnight and daylight saving changes; do not mark it fixed on main or live merely because branch source exists. Other consumers of the common Seoul helper need individual scope review.

Sources: [main date default](https://github.com/kohnerbouchard-star/Student-Profile/blob/8485d0b620891ec1bf844750c64d4180aac5d8fb/backend/supabase/functions/admin-api/readExtensions.ts#L101), [Seoul helper](https://github.com/kohnerbouchard-star/Student-Profile/blob/8485d0b620891ec1bf844750c64d4180aac5d8fb/backend/supabase/functions/admin-api/common.ts#L68), [retained branch correction](https://github.com/kohnerbouchard-star/Student-Profile/blob/918f1807f62ea9d4904a29a691d7851a07cdea65/backend/supabase/functions/admin-api/readExtensions.ts#L112).

### AUDIT-20261217-13 — Medium: abandoned MFA enrollment cleanup misses pending factors

`mfaEnrollmentLifecycle.ts:30–45` reads only `totp` and `phone`, ignoring `all`. Cleanup at `68–93` searches those results for an unverified factor with the requested friendly name before enrolling. `staff-mfa-api/index.ts:2` pins Supabase JS `2.108.2`; the lockfile pins its auth-js `2.108.2` dependency. In that exact SDK's `GoTrueClient.ts:5833–5860`, `_listFactors()` places every factor in `all`, and only verified factors in the typed arrays.

The actual lifecycle was exercised with `{ all: [pendingFactor], totp: [], phone: [] }`: it reads zero factors and calls `enroll` without `unenroll`. The repository's prior fixture shape, with a pending factor inside `totp`, reads one and therefore misses this integration mismatch. The synthetic provider returns a name-conflict error for the attempted enrollment; no live provider rejection or user lockout was tested. The demonstrated defect is skipped cleanup for the real SDK shape, with a risk of repeated enrollment failure or accumulated pending factors after abandonment.

Normalize from `all` with a safe fallback/deduplication policy, retain the verified-factor conflict protection, and test actual SDK-shaped verified, pending, mixed, and empty responses. The lifecycle file on the retained frontend branch has the same blob `50e6df8c9d68b5dfc62da3e6e44ee00c33a51a35`.

The exact npm auth-js 2.108.2 source was inspected as an intermediate reference; it is not vendored into the application.

Sources: [factor parser and cleanup](https://github.com/kohnerbouchard-star/Student-Profile/blob/8485d0b620891ec1bf844750c64d4180aac5d8fb/backend/supabase/functions/staff-mfa-api/mfaEnrollmentLifecycle.ts#L30), [pinned import](https://github.com/kohnerbouchard-star/Student-Profile/blob/8485d0b620891ec1bf844750c64d4180aac5d8fb/backend/supabase/functions/staff-mfa-api/index.ts#L2), [versioned SDK package](https://www.npmjs.com/package/@supabase/auth-js/v/2.108.2).

## Frontend development status

### What has actually merged

| Area | Current merged behavior | Main source evidence |
| --- | --- | --- |
| Foundations and controls | Registered scope, inventories, reference compositions, semantic tokens/assets and installed Admin/Player control catalogues | #1132/#1133/#1134; FRD-000/002/003/004/006 and the established FRD-010 catalogue acceptance |
| Admin Overview and navigation | Selected class and navigation remain usable at narrow sizes; loan notices refresh independently; leaderboard refresh retains filters/selection and clears denied data | #1118/#1135/#1145 |
| Player Banking and resource refresh | Exact decimal account presentation; Banking FX and Business workforce participate in the freshness model | #1129/#1122 |
| Player Market | Selected-asset history and quotes update without discarding trade review; exact Stock read values and reviewed trade amounts survive transport | #1136/#1139/#1144 |
| Player request/session behavior | Cryptographic operation references and honest unresolved sign-out handling | #1143; damaged-success retry handling remains finding 02 |

These are implemented changes to the existing modular applications. They do not establish that every redesigned screen has complete responsive, copy, accessibility and connected acceptance. The Market render seam is narrower, while the general app renderer still replaces shell HTML for other state changes. Overview's denial correction does not automatically apply to Players or every Admin route.

Pinned merge references: [#1134](https://github.com/kohnerbouchard-star/Student-Profile/commit/5a9e78e5669712430a85e9127b4d975f6d9433e4), [#1135](https://github.com/kohnerbouchard-star/Student-Profile/commit/6821a18b0bfac86f785c5250fba6643205f1e0ea), [#1136](https://github.com/kohnerbouchard-star/Student-Profile/commit/fcd2edf8ddfbf478f2a1747e2b82ba2819b34ca2), [#1139](https://github.com/kohnerbouchard-star/Student-Profile/commit/08d4184b8c52010157ae040151354f224ba4b864), [#1143](https://github.com/kohnerbouchard-star/Student-Profile/commit/0bdd8608229108b145517d58fde07af16b0baa5b), [#1144](https://github.com/kohnerbouchard-star/Student-Profile/commit/6445b8d2f27cb5b6f39d6e5fb5bda847b8b17212), [#1145](https://github.com/kohnerbouchard-star/Student-Profile/commit/8485d0b620891ec1bf844750c64d4180aac5d8fb). Each is an ancestor of audited main.

### Active source, branch integration and remaining acceptance

Merged [#1153](https://github.com/kohnerbouchard-star/Student-Profile/pull/1153) covers bounded Admin return/class-access and draft recovery; draft [#1138](https://github.com/kohnerbouchard-star/Student-Profile/pull/1138) owns active Story delivery and saved-response recovery. Other active owners include #1127 friendship/removal reply eligibility, #1125 supported skill spending and #1130 World-travel progression. Preserve these owners.

The retained frontend branch has additional responsive/layout, resource, narrative, class-date and acceptance work. It already contains candidate fixes for the mixed-resource backoff and class-date findings, but retains the damaged-response, Players-denial, permission-alias, attendance-history and MFA issues described above. Its exact tree has 510 migrations versus main's 476 and diverges by 592 branch-only and 183 main-only commits from merge base `fcd2edf8`. These include later main changes absent from the branch; they are not counts of new features. The retained checkpoint itself describes an earlier conflicted integration rehearsal. This audit does not authorize or qualify a wholesale merge of that tree.

The [retained master at the examined revision](https://github.com/kohnerbouchard-star/Student-Profile/blob/918f1807f62ea9d4904a29a691d7851a07cdea65/docs/roadmaps/econovaria-frontend-redesign-master-v1.md) records six VERIFIED_COMPLETE, 30 IN_PROGRESS, three IMPLEMENTED_NOT_MERGED and 43 PLANNED task labels. Before reconciliation, main recorded five, two, one and 74. The reconciled ledger proposed in PR #1155 records six verified foundation/control tasks, ten active/partial tasks and 66 PLANNED tasks. These counts express differently scoped acceptance states. **They are not a valid development-completion percentage.** Several PLANNED route parents already have merged child improvements, while their dependencies and full-parent acceptance remain open.

All 34 full route parents remain unverified under the redesign's complete acceptance rule. In particular, selective HTTP refresh is implemented, but a complete authorized pub/sub handover and reconnect contract is not established by this review. The complete narrative/Chronicle loop, whole-app rendering containment, comprehensive copy/visual/accessibility/device acceptance, cross-role journeys and protected combined release remain open. Source presence and synthetic screenshots cannot substitute for those proofs.

## Architecture and release reconciliation

The six December 8 corrective scopes retain their recorded completion. The system map has been corrected so it no longer says that Crafting has no progression consumer, manufacturing has no normal caller, forward funded settlement directly writes holdings, or the Admin loan-notification feed is unconfigured. Current source supplies a concrete Crafting-to-progression loop, a bounded manufacturing helper called by the shared timer, canonical forward funded Inventory settlement and bounded Admin loan notices. The remaining timer/refund/skill gaps are separate and precisely scoped.

Business-period and standard-FX scheduler manifests, authenticated tick tooling, lifecycle fences and service templates exist. Merged #1123 adds read-only worker observation. These establish source ownership and preserve historical qualification; this audit did not prove sustained current production activation. An idle queue alone is not liveness evidence. See the [updated system map](../architecture/econovaria-current-system-map.md) and [scheduler ownership runbook](../operations/economy-worker-scheduler-ownership-v1.md).

Release source has advanced: #1152 is merged at `6c8f36fd82b54c7147b3b0f1c130716ab14089c8`, so its staging policy-token blocker is resolved in source. Draft #1154 is the existing owner for independent backups and revised risk-based recovery checks. The draft's schedule and release conditions must not be presented as current merged behavior. RP-07/RP-09 remain IN_PROGRESS; the current staging apply/deploy/verify job is pending. The audit made no deployment or database change.

**Main enforcement gap:** GitHub reports main unprotected, and the sole returned active ruleset targets only `refs/heads/release/candidate`, with deletion/non-fast-forward/linear-history rules. No required main source check is enforced by that inspected configuration. Configure the chosen canonical gate on the actual integration branch through the repository owner; this report does not modify settings or waive existing checks. Sources: [main branch metadata](https://api.github.com/repos/kohnerbouchard-star/Student-Profile/branches/main) and [inspected ruleset](https://api.github.com/repos/kohnerbouchard-star/Student-Profile/rulesets/28320777).

## Verification results and practical limits

| Check | Outcome and qualification |
| --- | --- |
| Full root npm test | PASS on Node 22.23.1/npm 10.9.8; one native PostgreSQL fixture explicitly skipped because native tools were unavailable |
| Full Player verify | PASS; actual committed suite and audits, including 46 canonical artifacts and 230 Player source files |
| Backend core TypeScript | PASS |
| Source credential scan | PASS; no high-confidence credentials found |
| Local full Edge typecheck / backend smoke | BLOCKED by connection refusal for pinned esm.sh Supabase 2.108.2; the dependency and lockfile were not changed. Smoke executed earlier offline suites before the real-root import failed |
| Exact-main hosted source/backend checks | PASS, verified from [Release Pipeline CI 49721542149](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/49721542149) job steps |
| Exact-main full disposable/native database checks | PASS in that hosted run: full replay and PostgreSQL 17 migration/maintenance qualification; not newly reproduced natively in this workspace |
| Focused behavioral reproductions | PASS in the sense that assertions reproduced the defects and their stated controls; this does not mean the defects are fixed |
| Player dependency advisory scan | Zero reported advisories in its locked dependency tree |
| Root/backend dependency advisory scans | NOT RUN: automatic approval review rejected metadata egress to npm. No bypass or alternate metadata submission was attempted |
| Staging candidate | Build PASS; apply/deploy/verify PENDING in [run 49721542089](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/49721542089) |

Passing existing suites is compatible with these findings. The paid-loan source-characterization check explicitly preserves the current replay limitation. Other missing cases involve layer combinations: actual SDK factor shape, body-parsing uncertainty, aliases versus canonical permissions, filtered datasets larger than response caps, and partial success with a rate-limited resource. The proposed corrective tests should exercise those behaviors rather than merely assert that implementation strings exist.

No fresh full live browser/device matrix, physical scanner exercise, production data-integrity survey, hosted authorization penetration test, workload qualification, schedule activation, backup capture/restore or deployment-parity certification was performed. The audit found a scoped authorization mismatch; it does not certify the rest of the application as free of security defects.

## Ordered next actions

1. Correct Admin alias capability mapping and ambiguous economic-response key retention. Keep reduced-grant, wrong-game, no-grant, stale-claim, replay and payload-conflict controls.
2. Finish existing #1121 timer isolation and #1114 paid ingredient identity, then qualify their current-main native and connected behavior.
3. Complete #1126 inverse Inventory refunds and the final-loan receipt-order correction without introducing a second transaction authority.
4. Repair attendance history/export and MFA cleanup; clear protected cached data after denial. Reuse the retained branch's backoff and class-date corrections with bounded integration.
5. Complete #1124 audience work and explicitly align its remaining reason/identifier contracts. Continue supported-skill, Messaging, travel and Story owners separately.
6. Reconcile frontend source in bounded capabilities, preserve all route/visual/accessibility/copy and cross-role acceptance, and qualify the exact combined candidate through the existing release process. Continue #1154 for backup extraction rather than creating another pipeline.

## Documentation changed by this tranche

The current system map, global beta roadmap, frontend master, release plan and release runbook now point to the same source snapshot, distinguish merged work from retained/draft work, and name the unresolved corrections. The original 82 frontend IDs, detailed task cards and historical acceptance records are preserved. Sanitized reproduction observations accompany this report. Source fixes and protected runtime completion are future work under the owners above.

The PR-bound verification manifest records the owner-requested audit/documentation scope, exact allowed files and required checks, with production actions and secret handling disallowed. The existing roster source pins are refreshed in a separate qualification-metadata commit to the reviewed immutable documentation/source snapshot. Its fail-closed comparison, seven-file overlay and complete connected workflow remain in force. Pin equivalence alone does not establish connected runtime or hosted acceptance.
