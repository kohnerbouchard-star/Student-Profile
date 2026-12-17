# Econovaria Current System Map

**Source audit date:** 2026-12-17 (Asia/Seoul)\
**Audited `main`:** `8485d0b620891ec1bf844750c64d4180aac5d8fb`\
**Scope intake:** `AUDIT-20261217`\
**Evidence class:** pinned source review, repository checks, synthetic behavioral reproductions, embedded PostgreSQL fixtures, and exact-main hosted CI

This is the current feature and ownership map at the commit above. It replaces older runtime descriptions in the ARCH-000 maps for present-day navigation, while preserving those documents as historical baselines. It is not a deployment inventory or a release approval. Hosted source parity, enabled schedules, content activation, and complete gameplay acceptance were not established by this audit.

The [completion ledger](../roadmaps/econovaria-beta-completion-roadmap-v1.md) remains authoritative for status. The [current full audit](../audits/econovaria-full-code-audit-2026-12-17.md) records remaining defects and evidence. The [December 8 remediation plan](../roadmaps/econovaria-audit-remediation-2026-12-08.md) retains the six completed corrective scopes and their historical receipts. Recheck current source before relying on this dated map.

## 1. Application structure

```mermaid
flowchart TD
  Player["Player Terminal"] --> BFF["Same-origin API proxies"]
  Admin["Admin v2"] --> BFF
  BFF --> PlayerAPI["Player API and sessions"]
  BFF --> AdminAPI["Admin API and sessions"]
  PlayerAPI --> Domains["Domain handlers and services"]
  AdminAPI --> Domains
  Domains --> SQL["Transactional SQL and scoped state"]
  Clock["SQL cron and configured callers"] --> Workers["Authenticated workers"]
  Workers --> Domains
  Clock --> SQL
  SQL --> Projections["Player and Admin read models"]
  Projections --> Domains
```

The database is a major application layer: settlement, inventory posting, job transitions, lease ownership, game lifecycle, and idempotency often live in SQL. A TypeScript dependency graph alone does not describe transaction ownership.

| Surface | Current source owner | Boundary |
| --- | --- | --- |
| Player application | [`player-terminal/`](../../player-terminal), especially [`core/route-renderer.js`](../../player-terminal/src/core/route-renderer.js) | Sixteen routes; server-derived game/player identity and public DTO identifiers |
| Admin application | [`admin/v2.html`](../../admin/v2.html), [`admin/v2/`](../../admin/v2), [navigation registry](../../admin/v2/src/core/navigation-registry.js) | Eighteen native v2 routes; `/admin` and `/admin/` rewrite to v2 |
| Shared and retained browser code | [`frontend/`](../../frontend), [`admin/`](../../admin) | Login, configuration, session and selection helpers remain active; retained v606 source is not the normal Admin entrypoint |
| Same-origin transport | [`api/`](../../api), [`vercel.json`](../../vercel.json) | Admin, Player, and session proxies; browser code does not own database writes |
| Edge composition | [`backend/supabase/functions/`](../../backend/supabase/functions) | Authentication, dispatch, request context, workers, and Admin read/write composition |
| Domain implementation | [`backend/src/domains/`](../../backend/src/domains) | Thirty folders: 27 with implementation, two empty scaffolds, one test-only namespace |
| Durable state and transactions | [`backend/supabase/migrations/`](../../backend/supabase/migrations) | Forward migrations, scoped SQL/RPCs, append-only evidence, leases and outboxes |
| Auth, archives, and content | [`backend/src/platform/`](../../backend/src/platform), [content pack](../seed-content/executable/beta-pack-v1/pack-v1.json) | Supabase Auth/session infrastructure, R2 archive lifecycle, separately activated versioned content |

The owner has authorized the complete Admin and Player redesign in the [frontend master](../roadmaps/econovaria-frontend-redesign-master-v1.md). Preserve working capabilities and public contracts while implementing that scope. Retained v606 files are not the normal Admin entrypoint.

## 2. Backend domains

“Implemented source” means code exists and its role was traced. It does not mean every hosted feature or release gate passed. Domain names below link to their implementation folders.

### Identity and classroom

| Domain | Implemented responsibility | Integration boundary or limit |
| --- | --- | --- |
| [auth](../../backend/src/domains/auth) | Staff signup/login, account policy and authenticated bootstrap | MFA, recovery and cookie sessions also involve Edge, platform and BFF modules |
| [players](../../backend/src/domains/players) | Enrollment, public credentials, archive, Player login/logout, request scope, bootstrap and capabilities | Shared authentication/context consumers span most domains; the December capability correction removed retired production metadata |
| [game-sessions](../../backend/src/domains/game-sessions) | Teacher-owned games, lifecycle, settings, selection, timezone and join codes | Admin composition and SQL also own provisioning and transitions; lifecycle fences affect workers |
| [licensing](../../backend/src/domains/licensing) | Purchased game licenses, activation, payment receipts, issuance and email queues | Five payment/license Edge implementations are classified temporary staging; separate from Progression skills called licenses |
| [attendance](../../backend/src/domains/attendance) | Clock-in, scanner/roster, corrections, notes, date locks and reward adjustment | Depends on Player scope, game time and Economy; absent-player notification delivery is unsupported in compatibility routes |
| [contracts](../../backend/src/domains/contracts) | Definition, assignment, acceptance, submissions/resubmissions, review, rewards and Story decisions | Money/inventory effects use durable transactions; evidence links exist, direct material uploads and submission-specific messaging do not |
| [progression](../../backend/src/domains/progression) | XP/level/reputation reads, prerequisites, skill spending, achievements, reward claims and staff corrections | Crafting claim now emits a committed progression award and Workshop is consumed by Crafting prerequisites; other advertised skills and additional producers remain separately scoped |

### Economy and physical production

| Domain | Implemented responsibility | Integration boundary or limit |
| --- | --- | --- |
| [economy](../../backend/src/domains/economy) | Currency accounts, posted/held/available balances, initial grants, adjustments and ledger history | Shared monetary authority is substantially SQL-owned; payment/transfer orchestration also lives in business-banking |
| [banking-fx](../../backend/src/domains/banking-fx) | Instant/standard FX quotes and orders, holds, cancellation, history and standard-order settlement | Worker, one-minute scheduler manifest, authenticated tick CLI and staging service templates exist; current hosted activation is not established by this audit |
| [fx](../../backend/src/domains/fx) | Authoritative FX fixings, rate calculations, effective times, macro readiness and daily orchestration | Rate formation is distinct from settling Player/Business standard FX orders |
| [business](../../backend/src/domains/business) | Formation, co-ownership, activation, stockroom, procurement, manufacturing, equipment, workforce, offers, treasury, reports, governance and IPO | The shared SQL timer invokes queue/lease/completion manufacturing orchestration; operating-period scheduling has source owners. Timer isolation and current hosted operation remain separate qualifications |
| [business-banking](../../backend/src/domains/business-banking) | Player payments, checking/savings transfers, personal/business lending and obligations | Actual company operations delegate to Business; Admin/SQL own loan review and servicing |
| [inventory](../../backend/src/domains/inventory) | Holdings, available/reserved quantities, custody and teacher-reviewed redemption | Shared item/account/journal model; effect use is a Crafting API concern; funded dispute refunds still bypass the canonical inventory journal |
| [crafting](../../backend/src/domains/crafting) | Recipes, prerequisites, timed start/cancel/claim, equipment, salvage and item effects | Player claim checks server completion time and grants output; it does not require autonomous completion scheduling |
| [store](../../backend/src/domains/store) | Catalog, stock/visibility, quotes, purchases, multicurrency funding, receipts and Business offers | Uses canonical inventory and money paths; custom image persistence and legacy global-pause action are unsupported |
| [marketplace](../../backend/src/domains/marketplace) | Drafts/listings, inventory reservation, quote/settle/cancel, moderation, orders, disputes and refunds | Funded settlement now uses the canonical inventory transfer; funded dispute reversal remains a separate direct-holdings writer under draft #1126 |
| [stocks](../../backend/src/domains/stocks) | Market ticks, instruments, price/history/news reads, portfolio, watchlist, orders, settlement and Business shares | Owns the live Market/Portfolio implementation; integrates after-tick Story execution and archive workers |
| [markets](../../backend/src/domains/markets) | Financial statements, bond/orderbook/risk calculations and simulations | Standalone foundation: no non-test import into another domain or Edge entrypoint was found |

### World, communication, and composition

| Domain | Implemented responsibility | Integration boundary or limit |
| --- | --- | --- |
| [countries](../../backend/src/domains/countries) | Country directory/details and historical economic context | Latest-per-country selection was corrected by merged #1104; the earlier global-cap omission is historical |
| [world](../../backend/src/domains/world) | Locations/routes, arrival overview, travel quote/depart/arrive, residency and recovery | Full travel runtime is distinct from the Countries fallback; the directory defect is not proof travel is broken |
| [arrival](../../backend/src/domains/arrival) | Questionnaire, deterministic class scoring and arrival selection | Starter grants and profile identity also live in SQL; identity initialization is not gameplay XP accrual |
| [campaign](../../backend/src/domains/campaign) | Timeline/state transitions, outbox, retries, news, notifications, market shocks, scarcity and route effects | Concrete adapter deliberately rejects cutscene publication, Contract creation and player impacts |
| [storylines](../../backend/src/domains/storylines) | Stock-triggered narratives, decisions, Contracts/rewards, impacts, cutscenes, relationships and character replies | Separate from Campaign adapter support; character replies are authored deterministic rules, not an AI model service |
| [messaging](../../backend/src/domains/messaging) | Same-game threads, sending, reads/search, policy, retention and moderation | Attachments are disabled; some legacy compose/submission-message routes are unsupported |
| [notifications](../../backend/src/domains/notifications) | Player inbox/delivery reads and acknowledgement; explicit Story publication port | Player delivery and the bounded Admin loan-review feed are implemented; this is not a general Admin inbox. `notification-worker` remains a README placeholder |
| [game-dashboard](../../backend/src/domains/game-dashboard) | Consolidated Player/game/account snapshot and optional stock/news/Contract/Store/Story panels | Deliberate cross-domain read model; optional reads have independent availability |
| [game-realtime](../../backend/src/domains/game-realtime) | Public event envelopes and backend scoped broadcast publisher | Normal Player freshness uses visibility-aware polling and local invalidation; no connected browser push subscription was found |
| [analyst](../../backend/src/domains/analyst) | Empty layer scaffolds | No Analyst gameplay implementation in this folder |
| [audit](../../backend/src/domains/audit) | Empty layer scaffolds | Actual logging exists in Admin APIs, shared observability and SQL |
| [games](../../backend/src/domains/games) | Legacy permission test only | Implemented game lifecycle belongs to `game-sessions` |

## 3. Feature surfaces and direct ownership

### Player Terminal

Direct owners below describe normal route composition. They deliberately do not assign intended future Progression integration to every gameplay route.

| Route | Main features | Direct domain owners |
| --- | --- | --- |
| Dashboard | Financial/activity overview, country intelligence, next actions | game-dashboard, countries |
| World | Arrival, geography, travel, residency and recovery | world, arrival, countries |
| News | News/intelligence and related market context | countries, stocks |
| Market | Instruments, local search, charts, watchlist, funded purchases, sales, Business shares | stocks, business |
| Portfolio | Positions, valuation, allocation and returns | stocks |
| Banking | Accounts, balance availability, history/export, transfers and FX | economy, banking-fx, business-banking |
| Loans | Offers, applications, repayment and credit obligations | business-banking |
| Contracts | Accept, respond, review history and Story decisions | contracts, storylines |
| Business | Company workspace, production, workforce, offers, treasury, reporting and governance | business, store, stocks |
| Crafting | Recipes, timed jobs, claims and production prerequisites | crafting, inventory |
| Store | Catalog, stock, funding quotes and purchases | store |
| Marketplace | Listings, sales/purchases, receipts and disputes | marketplace |
| Inventory | Owned/reserved items, redemption, equipment/use/salvage | inventory, crafting |
| Messages | Threads, search, sending and read state | messaging |
| Profile | Player identity/profile and credentials context | players |
| Progression | XP/reputation, skills, achievements and claims | progression |

Source: [route renderer](../../player-terminal/src/core/route-renderer.js), [page modules](../../player-terminal/src/pages), and [resource plan](../../player-terminal/src/api/resource-plan.js). Banking export, chart ranges and Market search include local controls: a false backend action flag does not alone make these missing features.

### Admin v2

All eighteen registered routes have concrete v2 controllers. These concern owners are reached through `admin-api` and its SQL/read-model composition; a matching domain folder is not always the direct implementation owner.

| Route | Main concern owners |
| --- | --- |
| Overview | game-sessions, players, attendance, contracts, store |
| Players | players |
| Attendance | attendance |
| Market | stocks |
| Banking | economy |
| Loans | business-banking |
| Contracts | contracts |
| Business | business |
| Crafting | crafting |
| Store | store |
| Marketplace | marketplace |
| Inventory | inventory |
| World management | world, arrival, campaign |
| News/events | campaign |
| Messages | messaging |
| Progression | progression |
| Settings | game-sessions |
| Logs | `admin-api/logs.ts`, audit SQL and shared observability; no implemented `audit` domain |

Source: [Admin navigation](../../admin/v2/src/core/navigation-registry.js), [controller composition](../../admin/v2/src/app.js), and [Admin documentation](../../admin/README.md). Read-oriented oversight and a route's presence do not imply every management command is supported. The Overview and drawer use the bounded [loan-review notification read](../../backend/supabase/functions/admin-api/loanReviewNotifications.ts), merged through #1118.

## 4. Runtime clocks and service ownership

These are source definitions, not a statement that hosted jobs are enabled or healthy. Inspect actual callers, environment/source identity, schedule configuration and recent receipts before changing schedules.

| Responsibility | Source execution path | Audit qualification |
| --- | --- | --- |
| Stock ticks and Story hook | SQL scheduler → `stock-market-orchestrator` → runner handler/Story hook in process | Defined; separate signed runner endpoint also exists |
| Campaign transitions/effects | Every-minute configured SQL caller → `campaign-orchestrator` | Defined; three effect adapters unavailable |
| Daily FX fixing | Every-minute configured SQL caller → `fx-orchestrator` claims due fixing | Defined; not standard FX order settlement |
| Standard FX settlement | `economy-workers-v1.json` and `run-economy-worker-tick.mjs` → `banking-fx-orchestrator` → leased runner | One-minute source schedule and service templates exist; current hosted activation/health unverified |
| Business operating periods | Same scheduler manifest/tick CLI → `business-operations-worker` → payroll/tax recovery and period closure | Source caller, lifecycle fences and observation tooling exist; current hosted activation/health unverified |
| Business manufacturing | `run_due_autonomous_timed_services_v1` → bounded manufacturing helper → queue-start, lease and completion RPCs | Connected in source by #1112; outer timer isolation remains under #1121 |
| Crafting completion | Player claim → server due-time check → output posting | On demand by design |
| Country macro progression | Hourly SQL job at minute 7 advances due daily state | Defined; historical snapshots grow |
| Autonomous timed services | Every-minute SQL job → Marketplace expiry, loan servicing, then manufacturing helper | Current outer game loop is unbounded and lacks failure isolation; a preceding failure skips manufacturing |
| Character replies | SQL job every ten seconds, bounded to 200 jobs | Authored deterministic replies |
| Tick archive | Configured 15-minute SQL caller → `stock-tick-archiver` | R2 Parquet archival and verified bounded purge |
| Game purge | Configured five-minute SQL caller → `game-data-purger` | Confirmed/armed requests plus schema/digest guards |
| License issuance/email | Optional every-minute configured callers | Temporary staging classification |
| Notification worker | No executable entrypoint | README-only placeholder; existing Player/Story delivery remains implemented elsewhere |
| Other lifecycle/retention | SQL cleanup, expiration, candle/runtime retention and storage-health jobs | Separate bounded jobs; hosted timezone and activation unverified |

Sources: [Edge manifest](../../backend/supabase/edge-function-manifest.json), [worker entrypoints](../../backend/supabase/functions), [Business period worker](../../backend/src/domains/business/services/businessOperationsWorker.ts), [standard FX runner](../../backend/src/domains/banking-fx/services/standardFxOrderSettlementRunner.ts), and [current timed-service migration](../../backend/supabase/migrations/20261208004252_connect_business_manufacturing_timed_services_v1.sql), [worker scheduler manifest](../../ops/worker-schedulers/economy-workers-v1.json), and [worker tick CLI](../../scripts/run-economy-worker-tick.mjs).

No `schedule` trigger was found in the 111 [GitHub workflow YAML files](../../.github/workflows) on audited main. Draft #1154 proposes an independent opt-in backup schedule and is not part of this source snapshot. Older descriptions of scheduled GitHub macro/timed-service jobs are historical. Literal SQL cron times are not converted to the user's timezone because the hosted cron timezone was not inspected.

## 5. Shared economic authority and content

The shared physical economy follows `game_items` → `economic_parties` → `inventory_accounts` → holdings/reservations → inventory transactions/lines, with game-scoped relationships. Store, Crafting, item use/salvage and Business paths call the canonical inventory poster. Funded Marketplace settlement converged through merged #1113 and the December canonical-transfer migration. Funded dispute refunds still update holdings directly; draft #1126 owns the inverse-transfer correction. This is a source-confirmed journal/provenance gap, not measured live corruption. Preserve ownership, conservation, retry and compatibility when completing that owner. See [asset ownership ADR](adr-economic-asset-ownership-core-v2.md) and the [current audit](../audits/econovaria-full-code-audit-2026-12-17.md#remaining-application-findings).

The merged Crafting claim loop provides a real progression producer and consumes Workshop prerequisites. This does not implement downstream benefits for all twelve skills. Draft #1125 owns spending restrictions for unsupported benefits, and #1130 owns configured World-travel awards. Purchased game licensing, item/recipe authorizations, and Progression access skills are different systems despite similar labels.

Content is an activation layer. The [beta pack](../seed-content/executable/beta-pack-v1/pack-v1.json) contains 240 instruments, 144 calibrated items, 50 Store entries, 50 locations, ten arrival packages/tutorial chains, 50 authored Contracts, 25 campaign events, 30 news entries, 30 notifications, twelve skills and twelve achievements. These are pack counts, not deployed-game counts. Its activation and production authorization flags are false. [`seed.sql`](../../backend/supabase/seed.sql) is an empty checkpoint; versioned importers, provisioning and migrations carry real content.

## 6. Current corrections and remaining findings

The six `AUDIT-20261208` corrections are merged and retain the bounded completion evidence in the global roadmap. Their original missing-producer, missing-manufacturing-caller, country-cap, settlement-writer and Admin-feed descriptions are historical. Do not reopen those completed scopes from this map.

The [17 December audit](../audits/econovaria-full-code-audit-2026-12-17.md) records the remaining defects separately: Admin permission aliases, ambiguous economic retries, timer isolation, funded refund provenance, fresh-class Store/Crafting identity, final-loan receipt replay, attendance/reporting limits, retained protected Player data, per-resource backoff, Campaign contract mismatches, attendance timezone and interrupted MFA cleanup. Existing correction owners remain #1114, #1121, #1124, #1126 and the retained frontend owner. #1125, #1127, #1130 and #1138 retain their separate feature/behavior acceptance.

The source map is descriptive. Current release qualification is still governed by RP-07/RP-09 and the canonical release CLI; source implementation, hosted activation and production acceptance remain distinct.

## 7. Inventory and evidence limits

| Measurement at audited commit | Count | Interpretation |
| --- | ---: | --- |
| Tracked files | 5,340 | Whole repository at the immutable source, before this documentation tranche |
| Backend domain folders | 30 | 27 implementation-bearing, two empty, one test-only |
| Player / Admin routes | 16 / 18 | Registered surfaces; complete redesign acceptance is a separate requirement |
| Edge `index.ts` roots | 28 | Actual source roots; the manifest also classifies retired and unavailable entries |
| SQL migrations | 476 | Canonical source history; no new live ledger capture in this audit |
| Workflow YAMLs | 111 | No scheduled trigger on audited main; independent backup work is still a draft |
| Seed-content files | 375 | Design, definitions, evidence and generated content |

The [architecture inventory](inventories/econovaria-architecture-inventory-v2.json) reproduced byte-for-byte under the root suite: 1,690 JS/TS files in that inventory's scope, 85 persistence-location candidates, 68 classified cross-domain imports and zero oversized source files. The separate runtime-size guard examined 1,711 JS/TS files and found zero bounded exceptions; the Player write-policy guard covered 106 endpoints with zero documented exceptions. Different scopes must not be mixed into a single total. Lexical candidates are not automatically architectural defects.

Pinned Node 22.23.1 / npm 10.9.8 passed the complete root command, full Player verification and backend core TypeScript. The root command explicitly skipped one native PostgreSQL fixture because native server tools were unavailable. Fresh focused frontend/backend reproductions and two embedded PostgreSQL fixtures establish the bounded defects in the audit. Local full Edge checking and backend smoke were blocked by connection refusal for the unchanged pinned esm.sh dependency. [Exact-main Release Pipeline CI](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/49721542149) separately passed full backend checks, disposable full migration replay and native PostgreSQL 17 migration/maintenance checks.

No new hosted scheduler inventory, complete browser/device matrix, physical scanner acceptance, protected persona journey, load test or production source-parity test was performed. The [staging candidate run](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/49721542089) built successfully but its apply/deploy/verify job remained pending at the audit snapshot. A source CI pass is not a deployment receipt.

## Maintenance

After each corrective tranche, update this map only for verified source changes and link the implementation PR/commit. Update the authoritative ledger and remediation plan separately with qualification status and runtime evidence. Preserve the distinction between source integration, deployed activation, and `VERIFIED_COMPLETE`.
