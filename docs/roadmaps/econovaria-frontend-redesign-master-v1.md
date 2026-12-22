# Econovaria Frontend Redesign Master Plan — Admin + Player

**Document ID:** ECON-FRONTEND-REDESIGN-V1\
**Prepared:** 10 December 2026, Asia/Seoul\
**Version:** 1.0 — implementation plan; source/status reconciliation 17 December 2026\
**Repository:** `kohnerbouchard-star/Student-Profile`\
**Canonical repository destination:** `docs/roadmaps/econovaria-frontend-redesign-master-v1.md`\
**Scope:** complete Player frontend, complete Admin frontend, shared components and integration, relevant minimum backend contracts, and qualified release.\
**Implementation status:** IN_PROGRESS. Foundations, shared controls and several bounded Admin/Player improvements are merged. Broader implementation and acceptance continue on the named owners below; full redesign and release completion are not claimed.\
**Original planning anchor:** `c4caaef8150196cf58f1c044bfff34b9c06e4b64`. **Audited main:** `8485d0b620891ec1bf844750c64d4180aac5d8fb` (17 December 2026 review).

## Start here

This is the single detailed execution reference for the Econovaria frontend redesign. It contains the design direction, complete screen coverage, immutable task IDs, dependencies, acceptance criteria, progress ledger, verification requirements and session handoff rules. **Admin and Player are both required deliverables.** Admin is not a later optional polish exercise.

The repository-wide authority remains `docs/roadmaps/econovaria-beta-completion-roadmap-v1.md`. Register this redesign there and link this master; do not replace that roadmap or reopen its already verified corrective work. This master owns detailed redesign scope and execution evidence. Keep global parent status synchronized in the same changeset. Do not maintain a second independent task-status spreadsheet.

Codex must read the current checkpoint and progress ledger at the beginning of every session, select actual unblocked work, and update them after each meaningful implementation tranche. Do not regenerate the plan from scratch or treat a previous chat summary as current completion evidence.

The owner's request explicitly permits redesign of the existing visual systems. Preserve working capabilities, authority and supported public contracts while changing presentation. The request to draft this plan is not a claim that implementation has started or a new authorization to deploy future redesign commits.

Local verification receipts for the previous candidate are retained in its source worktree. This integration keeps the roadmap summaries and ships source and test code. GitHub checks must qualify the exact integration head.

### Current checkpoint — update this block every session

| Field | Reconciled value |
| --- | --- |
| Last reconciled | 18 December 2026, Asia/Seoul; [full source audit](../audits/econovaria-full-code-audit-2026-12-17.md) |
| Main source | `7e1c24d9e1f9c8a0ed7d6063a8ba0175dae8c440` fetched for the consolidated integration. `febbafc4819de6f1d47f93854202a9a57201d55c` was verified for FRD-106/115/203/301. December source audit used `8485d0b620891ec1bf844750c64d4180aac5d8fb`. Foundations #1132/#1133 and controls #1134 are merged. Later bounded improvements include #1135/#1136/#1139/#1143/#1144/#1145. |
| FRD-104/201/310 paired control readability | Runtime `176ed01dc` combines the tested Market Watch label and Overview Retry wrap fixes from their existing owners. Eight paired WebKit Market cases and four paired WebKit Overview cases passed. Evidence `work/frd300-exact-webkit-review/integrated-*.log`. Previous exact candidate `560cd87ac` remains the source for its existing signed-in evidence. Hosted acceptance and publication of the updated scope remain open. |
| Current work | Complete bounded integration and acceptance under existing owners. #1153 merged bounded Admin return/class access and recovery; #1138 merged bounded active Story delivery and response recovery. Verify hosted acceptance before closing full tasks. |
| Consolidated CI qualification | Draft [#1160](https://github.com/kohnerbouchard-star/Student-Profile/pull/1160), published head `e4ce8bc96823f43aaf8b1e195bf0fabb14c140e3`, is in review. Local corrective source starts at `c445b3ee4f4562a3138d19e02bc4c29ba35beeeb`. FRD-101, FRD-104 through FRD-107, FRD-111, FRD-113, FRD-201, FRD-202, FRD-205, FRD-215 and FRD-310 retain their existing owners. Corrections cover the Player submit target, Overview reflow, roster review checkbox placement, Player stylesheet owners, and contracts for Banking, Store, Market and Admin Messages. Root verification passed 944 TAP cases. Local Admin verification passed 415 tests, focused contracts passed 216, Market business browser passed 8, and the Admin browser, Overview, Roster import, Messages and Banking readiness fixtures passed. Hosted Roster stopped at `student-access-30` after runtime equivalence and cleaned up. Next obtain independently reviewed PR-specific Player authority and repeat the exact-head hosted jobs. FRD-300 staging acceptance remains open. |
| FRD-106 and FRD-202 CI follow-up | Draft [#1160](https://github.com/kohnerbouchard-star/Student-Profile/pull/1160) at `b6ba7cbb2b4b123f580c05eac8d0008e5c1789cd` hit a Currency Authority Deno formatting failure. Local `7e5373c17a3f596ea356beffc23a49a2994c89a5` formats only the Player session currency test. All nine workflow command steps passed locally with Node 22.23.1 and Deno 2.8.3. Hosted CI pins Deno 2.9.3. [Roster run 50214017524](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/50214017524) passed source equivalence and stopped during `student-access-30` with cleanup confirmed. The redacted artifact does not identify the failed assertion. Twelve observed jobs share the missing independent PR-specific Player authority check. Next review the exact path packet and reconcile the completed CI wave. Connected Roster and FRD-300 remain open. |
| FRD-200 multiplayer CI follow-up | [Player Multiplayer and Load E2E](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/50214017646/job/154865199494) timed out on the legacy Share shortcut while the selected-game card mounted. `scripts/player-multiplayer-browser-acceptance-core.mjs` now locates the selected-game card's visible accessible Share control. The persisted-code and no-rotation assertions are unchanged. Admin game-session controls and a synthetic browser fixture opening Share twice passed locally. Hosted connected verification remains open. |
| FRD-201 and FRD-310 browser CI follow-up | [Admin Browser E2E](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/50214017634/job/154865213907) reached the Overview leaderboard and found the final record label wrapping at 320px with 200% text. `admin/v2/styles/routes/overview.css` gives stacked labels more room by reducing inline padding. The unchanged Overview browser regression passed all four local viewports, including its 320px enlarged-text and overflow assertions. Hosted Linux verification remains open. |
| Next exact work | FRD-302 has local signed-in evidence for written, scheduled, Story, quiz, required-link, reference-link, inventory rewards and one matching lost-response reward retry. Direct file upload remains a separate capability dependency. FRD-303 has local signed-in loan approval, selective notice clearing, Player repayment and a recorded Market tick during an immutable buy quote followed by exact Portfolio and Checking readback. Next qualify signed-in reviewer scope and uncertain-reply financial replay through their existing owners when fixture access permits. FRD-304 now has local signed-in proof of the paid Store to Crafting and Progression journey in a fresh class, including Admin readback and native claim replay. FRD-304 also verified Workshop Basics and its actual Crafting benefit after two paid claims, with one point spent and exact unlock replay. FRD-113/212/304 verified local redemption, teacher approval and fulfillment, exact replay and the Player's durable receipt. FRD-305 verified signed-in Business formation, workforce hiring and a scheduled manufacturing completion in a disposable class. The manufactured stock settled through a Business Store offer. FRD-112/211/305 verified the independent local funded Marketplace purchase, Buyer dispute, Admin refund, both Player receipts and exact replay. FRD-306 reconciled merged Story delivery with News & Events and Contracts, and corrected Player choice-revision copy. The connected teacher-to-Player Chronicle journey depends on the authorized FRD-033 history read and confirmed FRD-034 event linkage. FRD-307 now has local signed-in friendship, resilient reply, durable history, and teacher search and moderation evidence. FRD-310 corrected split labels at 200% text in Market buy/sell reviews and the Overview leaderboard, with local Chromium viewport and native workspace zoom evidence. FRD-310 also corrected Admin Players sort-label reflow and styled Attendance overflow. Player Contracts and Profile Attendance passed local targeted checks. FRD-117/310 corrected enlarged-text clipping in the Player mobile navigation and verified local Chromium reachability and More focus return. FRD-307/312 fixed the Admin Messaging policy request identity and verified a local signed-in save, lost-response recovery and exact settings restoration. The mounted Player verified the teacher’s class-policy change for new conversations, retained existing history and re-enabled the form after the teacher restored the policy. The signed-in late-acknowledgement case retained the one already-accepted reply and removed both reply composers after friendship removal. FRD-303/312 verified that a signed-in Player’s unchanged Loan repayment retries after a lost reply commit exactly once. FRD-313 measured the local signed-in Player Market and removed duplicate route-triggered requests. FRD-204/313 now has a local Admin Market Monitor request comparison and prevents an early Refresh from restarting the initial three reads. A longer Player cadence run revealed and corrected chart replacement during a Banking timestamp refresh. It sampled 12 Market returns and simulated hidden visibility. The Admin Market Monitor signed-in class-switch sample verified retirement of held reads and a bounded visibility return using simulated hidden state. The page heading now shows the current class at phone width. The adapted Market access-state correction clears mounted protected data and has phone-width focus evidence. FRD-204/313 now refreshes the open Admin chart independently and respects the class retry window. Next reconcile how a removed Market asset retires its detail through the existing inspector owner. Native background and long-run Player memory remain open. The existing-class scope and hosted acceptance remain separate. FRD-301 retains physical scanner, rapid scan and hosted gates. Market/Overview, Banking, Loans, Contracts, Marketplace, Inventory, Crafting, Store, Business, Dashboard/Attendance, Portfolio/Market Monitor, Progression, Messages, Profile/Settings, News, World, Admin Logs, Player/Admin navigation and Admin Players have local receipts. FRD-300 connected acceptance remains open. Outstanding audit work remains with the FRD-013/014/020/031 owners. FRD-001/005 retain the classroom device/engine policy and representative matrix. |
| Player state | Shared controls, precise Banking/Stock values, Banking/Workforce freshness, mounted Market quote/history updates with review preservation, stronger request references and unresolved-sign-out handling are merged. Whole-app rendering separation, complete transport handover, narrative/Chronicle and full route acceptance remain open. |
| Admin state | Shared controls, responsive Overview/navigation, bounded loan notices and Overview refresh/access-denial handling are merged. #1153 merged return/class-access/draft recovery. A retained local FRD-202 patch now clears Players data on authoritative resource denial and has a mounted fixture receipt. Main and hosted qualification remain open. |
| Retained development source | `feat/econovaria-frontend-redesign-freshness-20261210` at `918f1807f62ea9d4904a29a691d7851a07cdea65`. Its December 16 master contains broader implementation/evidence. Preserve it and reconcile bounded source through existing owners. |
| Integration boundary | The retained branch and main have diverged: 592 branch-only and 183 main-only commits from merge base `fcd2edf8ddfbf478f2a1747e2b82ba2819b34ca2`. These counts are history, not feature totals. Its 510-migration tree is not the audited 476-migration main tree and has no combined release qualification from this audit. |
| Local entry and Attendance | FRD-301 Player Arrival source tree `a70542ff3b1021577d3e55b3283f758cc42788c1` based on local Admin Players head `ef87f1ce1ad7f0f7ad54bb6f70c80cf6cd6f59e6`. Entry and Attendance fixture evidence is recorded in the task card. Connected two-class acceptance remains open. |
| Local visual comparison | FRD-311 paired Player Market (FRD-104) and Admin Overview (FRD-201) on tested tree `24530c3a46aac803fa15515e14f5d348dcfcb558`. Source and capture receipt. Owner visual approval and connected FRD-300 remain open. |
| Local Banking visual comparison | FRD-106/205 integrated for FRD-311 on tree `8ad6b5d717c2f789629d7831c4a4109e91ead9a6`. Banking receipt. Owner approval and signed-in outcomes remain open. |
| Local Loans visual comparison | FRD-107/206 integrated for FRD-311 on tree `e6989e57e595f2acbafd117d0144f64c90fd76c6`. Loans receipt. Owner approval and hosted cross-role acceptance remain open. See FRD-303 for the signed-in local decision and repayment. |
| Local Contracts visual comparison | FRD-108/207 integrated for FRD-311 on tree `7a7eca404cedb8a95e34342f3a3592c08865d704`. Contracts receipt. Owner approval, FRD-032 and signed-in publication and review outcomes remain open. |
| Local Marketplace visual comparison | FRD-112/211 integrated for FRD-311 on tree `37cf18cf6c80a78efefb2032da13145ac81e250f`. Marketplace receipt. Owner approval, seller/dispute reflow and signed-in purchase, refund and inventory outcomes remain open. |
| Local Inventory visual comparison | FRD-113/212 integrated for FRD-311 on tree `623172d6debc02160537b1f8a9dcae92d4ec8650`. Inventory receipt. Authority for Admin balances/destination, recipe linkage, visual approval and signed-in fulfillment remain open. |
| Local Crafting visual comparison | FRD-110/209 integrated for FRD-311 on tree `7fd1dafe0bb1119dc85b8366c0902da574100f7d`. Crafting receipt. Oversight ingredient/output projection, visual approval and signed-in acquisition through output remain open. |
| Local Store visual comparison | FRD-111/210 integrated for FRD-311 on tree `134c836e071f485570d9847a13c3db048b4288c6`. Store receipt. Owner approval, signed-in publication and paid purchase through Inventory/Crafting remain open. |
| Local Business visual comparison | FRD-109 Production and FRD-208 integrated for FRD-311 on tree `3e9f1de2b47cee10a5ed42b3a118e7c09fbe6463`. Business receipt. Owner approval, remaining Player subworkspaces, and signed-in manufacturing, oversight and freshness remain open. |
| Local Portfolio and Market Monitor comparison | FRD-105/204 integrated for FRD-311 on tree `dfe47d823fc60aab5d99e0baa63aa9129274da2b`. Portfolio and Market Monitor receipt. Owner approval, live scoped updates and signed-in trade-to-holdings reconciliation remain open. |
| Local Dashboard and Attendance comparison | FRD-101/203 integrated for FRD-311 on tree `7512208c06a96ea6eae24593454584825b8c4695`. Dashboard and Attendance receipt. Owner approval, physical scanner, date and export scope, and signed-in reward proof remain open. |
| Local Progression comparison | FRD-116/216 integrated for FRD-311 on tree `13fe57a510700454533b5cac8739b92d4ea66747`. Progression receipt. Owner approval and signed-in correction, reward and Crafting benefit proof remain open. |
| Local Messages comparison | FRD-114/215 integrated for FRD-311 on tree `eab0e1abbd4e2961ab026b34cc52df82a0da838d`. Messages receipt. Owner approval, older history, search-result replies and signed-in moderation and policy proof remain open. |
| Local Profile and Settings comparison | FRD-115/217 integrated for FRD-311 on tree `41f8df53a8df4c53acce3f5b388cc28b613b3ea4`. Profile and Settings receipt. Owner approval, assigned-country projection and signed-in dependent readback remain open. |
| Local News comparison | FRD-103/214 integrated for FRD-311 on tree `765d48dcc3ae8ec95171e7e521f61542dace20fb`. News receipt. Owner review, signed-in acceptance, Player across-route reading context and FRD-031/034 delivery and outcome proof remain open. |
| Local World comparison | FRD-102/213 integrated for FRD-311 on tree `20b73b0d158ac22a0d637db075c74e54489dd481`. World receipt. Owner review, signed-in travel and cross-role exact-class reconciliation remain open. |
| Local Admin Logs comparison | FRD-218 integrated for FRD-311 on tree `9203f234e3345f5d5845293dd8fb610537f50af5`. Logs receipt. Owner review, signed-in acceptance, related record links, supported export and status/flagged query support remain open. |
| Local navigation comparison | FRD-117/219 integrated for FRD-311 on tree `01f03398fc5b89ac3bcf23367b08748f7889a546`. Navigation receipt. Local menus mounted 16 Player and 18 Admin routes. Hosted record-level links, contextual help, owner review and the device matrix remain open. |
| Local Admin Players comparison | FRD-202 and AUDIT-20261217-09 exercised on tree `c8c109a1d9616967b97300a4d943247a25f2b93a`. Players receipt. Hosted class scope, Player login/attendance consequences and visual owner review remain open. |
| Local accessibility checkpoint | FRD-310 shared review dialogs, branch `feat/shared-review-dialog-reflow-20261217` at base `febbafc4819de6f1d47f93854202a9a57201d55c`. Admin Settings confirmation, Player Market buy/sell review and both notification drawers verified in local Chromium fixtures, including native 200% page zoom and forced colors for the drawers. The class picker and Player More also have native zoom and keyboard evidence. Existing merged work and separate retained owners remain recorded below. |
| Task-count meaning | These are acceptance labels, not an implementation percentage. Some PLANNED route parents already contain working child improvements while their start dependencies remain open. Neither a route's presence nor its parent's label measures how much UI exists. |
| Cross-role state | Preserve all 34 route-parent requirements and the separate paired journeys. No complete new device/visual matrix or protected combined Player/Staff acceptance was performed by this source audit. |
| Existing dependencies | Fetched main contains #1114 at `986f99f65`, #1121 at `f2c5d2c2b`, #1124 at `9dbec729c`, #1125 at `1e4f54d67`, #1126 at `ac62df013`, #1127 at `8d9888708` and #1130 at `76edc9bf9`. #1118/#1122/#1129 are merged. The mixed-load qualification [#1131](https://github.com/kohnerbouchard-star/Student-Profile/pull/1131) remains open. The affected hosted journeys still require evidence. |
| Release state | Exact-main Release Pipeline CI passed; staging run 49721542089 built its candidate but apply/deploy/verify remained pending. RP-07/RP-09 remain IN_PROGRESS. Backup extraction has existing draft owner #1154. |
| Evidence limits | Main has merged source and recorded bounded browser evidence. The retained branch has additional local/branch evidence. Neither establishes complete redesign, production activation or the whole classroom support matrix. |
| Documentation ownership | This reconciliation corrects the main copy and links evidence. It does not replace the retained implementation branch, alter task definitions, remove scope or certify its source. |

### How to read this checkpoint

The main copy had remained at the December 13 foundations checkpoint. The retained development copy was already updated on December 16. Before this reconciliation, main recorded 5 VERIFIED_COMPLETE, 2 IN_PROGRESS, 1 IMPLEMENTED_NOT_MERGED and 74 PLANNED tasks; the retained copy recorded 6, 30, 3 and 43 respectively. These dated counts explain the documentation mismatch. They must not be presented as a percentage of development effort or usability. The ledger below changes only source/evidence statuses supported by this audit and names the remaining owners.

### Contents

1. Mission and completion boundary
2. Source baseline and coordination
3. Design contract for Admin and Player
4. Responsive and interaction contract
5. Data, rendering and realtime contract
6. Narrative, choices and Chronicle contract
7. Complete route and global-flow coverage
8. Milestones, parallel ownership and task selection
9. Master progress ledger
10. Detailed task cards
11. Verification and release acceptance
12. Dependency, decision, evidence and handoff records
13. Source references

## 1. Mission and completion boundary

Create a polished economic strategy-game experience for students and a coherent operational console for teachers/admins. Every in-scope user must be able to find the relevant feature, understand its information, perform its supported action, see its authoritative result and recover from expected failures at supported sizes.

Required outcomes:

- All 16 current Player routes and 18 current Admin routes are explicitly redesigned or deliberately retained with documented acceptance; newly discovered required routes enter the same inventory.
- Login, supported recovery/MFA, game/class selection, first use, navigation, deep links, error/denial states, notifications, overlays, drafts and session transitions are included.
- Existing supported actions remain discoverable and connected; no attractive placeholder is counted as a working feature.
- Economic information is rich, contextual, precise and honest about missing/stale/uncertain values.
- Prices, graphs, relevant derived summaries and event-driven information update without replacing unrelated UI or resetting ongoing work.
- Story briefings, meaningful choices, confirmed outcomes and durable history form one coherent experience, with corresponding teacher visibility and supported controls.
- Shared components are responsive and consistent while Player and Admin retain suitable, different density.
- Both applications and their cross-role journeys have functional, browser/layout, visual and applicable runtime evidence.
- Release identity, compatibility and observation are handled through the existing release process.

### Scope boundaries

Use the existing modular JavaScript applications and domain APIs. A framework migration, replacement backend, new economic engine, new authentication scheme or API-name rewrite is not required by this redesign. Introduce a new dependency only for a demonstrated need with an explicit decision and migration/verification cost.

The agreed new presentation and minimum required integration include contextual inspectors, selective updates, narrative panels/queue, active-session delivery and durable Chronicle reads. If an existing contract cannot support one, create the smallest explicit dependency rather than faking it in the browser.

Do not expand this project into deferred AI NPC work, every draft war/life mechanic, a new market simulation, a generic notification platform or a complete new content-authoring engine. Capture genuine new requests in Scope Intake with their impact. Only the owner can remove or defer required scope; missing functionality is not silently reclassified as optional.

## 2. Source baseline and coordination

The planning basis is the current version of `Econovaria_Frontend_Blueprint_2026-12-10.md`, plus the Codex execution list and production-promotion handoff saved on 10 December. Their substantive findings are incorporated here so Codex need not reconstruct the chat.

### Verified source facts at the anchor

| Area | Finding and implication |
| --- | --- |
| Routes | 16 Player routes and 18 Admin v2 routes; route presence is not full journey or visual acceptance. [S1], [S2] |
| Served Admin | Normal `/admin` entry serves v2. Retained legacy files are not authority to replace the current UI. [S3] |
| Player rendering | Normal data changes can reach a renderer that assigns shell HTML; live-status-only changes already have narrower handling. Preserve that improvement and isolate ordinary data changes. [S4], [S5] |
| Styling | Player layers legacy/recovery CSS alongside newer tokens. Migrate component ownership, not just values. Admin has its own token/controller system. [S6] |
| Freshness | `bankingFx` and `businessWorkforce` were omitted from generic freshness/invalidation despite route use. Reconcile with the existing follow-up work before implementing another fix. [S7] |
| Market history | Quote directory and selected-asset history are different read paths. The chart needs an explicit history owner. Preserve truthful timestamps, gaps and bounded observations. [S8] |
| Backend publication | A committed stock tick can be published through the existing Broadcast foundation. Browser admission and actual subscriptions still need qualification. [S9] |
| Story | Delivery briefing, Contracts choices/reasoning and response presentation exist separately. A durable unified Chronicle and active-session delivery must be explicitly integrated. [S10] |
| Campaign | Supported kinds include news/notification, market shock, store scarcity and route state. Unsupported cutscene/contract/player-impact kinds are not enabled by a new card or editor. [S11] |
| Testing | Existing source/browser checks are meaningful. The prior audit did not find an approved-image comparison pipeline or obtain a fresh all-screen visual certificate. [S12] |
| Earlier fixes | The six December audit corrections are closed in their bounded scopes. Do not reopen or recode the merged Business composition, canonical funded sale or dispatch convergence merely because the frontend is being redesigned. [S13] |

### Existing work to coordinate

| Existing owner or queue | Relationship to this plan |
| --- | --- |
| #1114, `fix/paid-crafting-store-identity-20261208` | Paid Store → Crafting identity in newly provisioned classes. Required for the affected connected economy proof; current proposal is not an existing-class backfill. |
| Merged #1118, `feat/admin-loan-review-notifications` | Authoritative pending-loan queue notices on Overview/drawer. Reuse its model and exact count/limited list; do not call it a general unread/dismiss inbox. |
| Merged #1119, `ci/cancel-superseded-pr-checks` | Small CI throughput lane. Do not rewrite all workflows or bypass checks as part of visual work. |
| Existing Codex queue B3/C2/C3/B6/B7/B8 | FX/workforce freshness; precise Banking decimals; historical message reply availability; Campaign audience validation; supported skills; canonical refund ownership. Map actual current roadmap IDs and owners at adoption. |
| Existing operations queue B2/B4/B9 | Timed-service fairness, economic outcome observability/persistent callers, mixed activity and restore qualification. UI should report honest state; it does not replace those operating capabilities. |
| Existing production-promotion Task 0 | Keep its source candidate, migrations, publication holds, parity and recovery evidence separate. Refresh current state rather than treating the dated handoff as a current deployment certificate. |

This table originated in the planning snapshot. The current checkpoint above supersedes its historical open/draft assumptions; notably #1118, #1119, #1122 and #1129 are merged. Inspect current heads and retained branches before starting overlapping work.

## 3. Design contract for Admin and Player

### 3.1 Shared identity, different workspaces

Player: a restrained economic strategy-game interface. Use original world scenes, company/country identity and character context around readable economic panels. Important story moments receive visual weight; routine transactions remain clear and efficient.

Admin: a related, denser operational console for repeated classroom work. Emphasize selected class, student identity, queues, deadlines, review context and authoritative outcomes. Avoid theatrical transitions during attendance or review work.

Both surfaces share control behavior, typography rules, semantic status meanings, icon family and formatting contracts. They do not share one global privileged application store or force identical density.

### 3.2 Information architecture

| Surface | Primary organization | Supporting detail |
| --- | --- | --- |
| Player frame | Current game/player context, restrained relevant resources, navigation, attention and current objective | Stable during data updates; no permanent wall of competing counters. |
| Player activity | Dashboard; World/News; Market/Portfolio/Banking/Loans; Business/Crafting/Store/Marketplace/Inventory; Contracts/Messages; Profile/Progression | Preserve recognized destinations and authorized deep links; group navigation without hiding required actions. |
| Player inspector | Company, country, item, recipe, account, contract, skill and event | Summary → requirements/relationships → actual history. Wide side panel; narrow drawer/detail view. |
| Player narrative | Quiet feed, major briefing, meaningful decision, result and Chronicle | Importance governs attention; recorded consequences connect back to economic entities. |
| Admin frame | Selected class, navigation, appropriate role, attention and supported quick actions | Context stays visible near privileged actions and during detail/review. |
| Admin work | Classroom; economic oversight; world/content monitoring; communication/progression; settings/logs | Each route has list/detail/review patterns appropriate to the activity. |
| Admin inspector | Student, account, business, application, submission, listing, event or log record | Contextual relationships and permitted evidence; no hidden branch/private cross-class disclosure. |

### 3.3 Concrete reference compositions

**Player Market:** a compact page header and market/freshness state; asset search/type controls; an asset list; selected company identity/price; chart with real time meaning; related holdings/news; and a trade entry/review area. At narrow widths, retain the selected asset and use intentional tabs or stacked panels. Never squeeze every desktop column into a phone.

**Player Dashboard:** the most useful next action and current objective, a small set of precisely named resources, due decisions/contracts, and recent confirmed outcomes. Any optional financial/grade summary must have an actual data source. New-player and partially unavailable states deserve designed content.

**Story decision:** chapter/place/speaker context, an original illustration, concise narrative, clearly different option cards, requirements and known tradeoffs, deadline/no-response behavior, then pending/confirmed result. Allow deeper context to expand without overwhelming the main choice.

**Admin Overview:** selected class and useful status, actual pending work, supported quick actions and relevant summaries. A loan notice opens the matching application. A blank or unavailable source does not look like a healthy zero.

**Admin Players/Attendance:** searchable roster with readable names/public identities and dependable detail; one easily reached scanner with large last-scanned name, smaller public ID, actual status/reward and rapid return to ready. Keyboard focus and repeated use matter as much as card styling.

**Admin Contracts/Loans:** queue/list on the left where space allows, selected record and relevant player context in the main area, requirements/evidence/terms, then a deliberate review action. Preserve review position and drafts while counts or related data refresh.

### 3.4 Working visual rules

These are implementation defaults to validate in FRD-003/004, not immutable pixel values regardless of content.

| Element | Starting rule |
| --- | --- |
| Color | Reuse/reconcile the current identity into semantic background, surface, text, border, action, success, caution and danger tokens. Story accents must not overwrite financial/status meaning. |
| Typography | Legible body and numeric type with Korean fallback; tabular numbers for aligned values. Decorative character belongs in suitable headings, not long body text or dense tables. |
| Sizing | Body around 16 CSS px as a working baseline; compact data may be smaller only after readability review. Do not scale the whole application to fit. |
| Spacing | A 4px-based working scale, with repeated 8/12/16/24/32px relationships; use semantic tokens rather than unrelated per-page values. |
| Controls | A consistent comfortable control height around 40–44px where appropriate; separate documented compact Admin variants. Touch reachability and long labels govern actual sizing. |
| Panels | Consistent header/body/action relationships, bounded prose widths and intentional data density. Content determines height unless a deliberate viewport region requires a bound. |
| Iconography | One SVG-backed family with coherent size/stroke; labeled or accessibly named controls. No arbitrary glyph substitutions. |
| Images | Original/licensed scene/portrait/company/country/item taxonomy, intentional crops, declared fallback and size budget; never embed essential interface text only in artwork. |
| Motion | Restrained transitions and local real-data change indication; reduced-motion support. No perpetual movement implying economic updates that did not occur. |
| Copy | Explain the action, requirement and result in player/teacher language. Internal UUIDs, SQL and implementation terms belong only in appropriate diagnostics. |

### 3.5 Component catalogue

Foundations: shell/navigation, headings, toolbar, button/icon button, input/select/numeric field, field error, tabs, badges, menu, tooltip, pagination, loading/empty/error/stale/unavailable states.

Data and workflow: resource summary, precise money/time value, table/row detail, list/filter, card, entity link/inspector, chart/observation detail, form/action bar, confirmation, receipt, drawer, notification/attention queue and unsaved-change prompt.

Game: objective, requirement, item/recipe detail, effect/duration, narrative scene, decision option, reasoning prompt, confirmed outcome and Chronicle entry.

Admin: roster/player detail, scanner status/result, review queue, submission/application inspector, authoring sections, settings group and log detail. Reuse primitives while retaining task-specific behavior.

Each catalogue entry needs its style owner, public interface/action hooks, applicable states, available-space behavior, keyboard/touch pattern and a rendered example with realistic difficult content.

## 4. Responsive and interaction contract

### 4.1 Supported acceptance matrix

| Dimension | Required cases |
| --- | --- |
| Ordinary desktops/laptops | 1440×900, 1366×768 and 1280×720 |
| Short available height | 1024×540 and a short dialog within the laptop cases |
| Wide display | 1920×1080 for stretch, density and line-length behavior |
| Narrow layouts | 768px and 390px widths; applicable ordinary content reflows at 320 CSS px |
| Enlargement | Actual browser/text enlargement through 200%; distinguish it from a viewport-only simulation |
| Input | Keyboard-only, mouse and supported touch interaction |
| Browser compatibility | FRD-001/005 records intended engines/devices and version support policy from actual product use; test representative critical paths on that set. Pin the visual baseline environment separately. |
| Content | Empty, one item, normal class, 30–40 students, large lists, long English/Korean text, large/zero/negative/small-decimal values where supported, failed/missing imagery |
| Reads | Initial loading, retained-data refresh, populated, empty, partial, stale, unavailable, denied, failed and retry |
| Writes | Validation, prepared review, pending, rejected, uncertain response, committed success, follow-up refresh failure and replay/repeated activation |
| Context | Class/game switch, logout, expiration/revocation, changed access, invalid/deep-linked route and lifecycle restrictions |

Test representative combinations deeply, then cover all routes through the established component patterns and required gates. Do not multiply every viewport by every role by every possible state on every small change.

### 4.2 Non-negotiable behavior

1. Required text and controls remain readable and reachable. `overflow: hidden` or forced zoom-out is not a clipping fix.
2. Flex/grid children can shrink/wrap appropriately; long labels and identifiers do not force ordinary page overflow.
3. Wide tables, charts and maps have deliberate local scrolling or an appropriate alternative. Their surrounding headings, filters and actions still reflow.
4. Dialogs account for both width and height. The body can scroll without making confirmation/cancel unreachable or covering required text.
5. Resizing preserves selected entity, chart range, filters, scroll, expanded detail, draft values and the open review state.
6. Menus/drawers/modals/sticky elements follow a documented stacking and focus order. Important information is available beyond hover.
7. A modal moves focus inside, contains keyboard traversal, and restores focus to a logical opener/next step. Safe close/Escape preserves a required decision as pending; it must not falsely acknowledge or choose it.
8. Use clear local pending states; do not disable unrelated application controls for a single panel request.
9. Keep valid data visible during refresh and explain stale/reconnecting state. Unknown and unavailable values are not zero.
10. Color alone never conveys price direction, status, selection or an error. Reduced motion remains usable.

The W3C reflow and dialog guidance informs these targets [W1], [W2]. It is not a claim of complete WCAG conformance without a full applicable audit.

## 5. Data, rendering and realtime contract

### 5.1 Ownership

| Layer | Owns | Does not own |
| --- | --- | --- |
| View/component | DOM, accessible presentation and local UI interaction | Database access or economic authority |
| Feature controller | Workflow, drafts, validation, reviewed command and lifecycle | A second balance/inventory ledger |
| Resource/read model | Normalized authoritative data, scope/version, selective subscriptions and freshness | Route navigation or another feature's private state |
| Transport adapter | HTTP/polling/stream, cancellation, admission, normalization and recovery | Ad hoc DOM updates or invented economic effects |
| Backend domain | Identity, permissions, prices, balances, inventory, decisions and committed consequences | Trust in a client-selected game/player owner |

Player and Admin remain separate applications with separate session/privilege contexts. Share low-level components/formatters/contracts where useful, not one cross-role global store or privileged client. Keep dependencies through public module interfaces; avoid new deep cross-feature imports or circular coupling.

Use the smallest useful subscription boundary. A price row or selected chart can update without the shell. A deliberately changed route can mount/unmount its own workspace. Do not build a speculative rendering framework or rewrite every working Admin controller merely to match Player internals.

### 5.2 Data versus UI versus command state

- Authoritative data: quote, history, holding, balance, inventory, application, submission, event record.
- UI state: selected entity, range, sort/filter, active tab, scroll, open detail and draft text.
- Command state: reviewed payload/terms/version/expiry, idempotency context, pending/uncertain/confirmed outcome.

Refresh merges authoritative data through its owner. It does not overwrite the other two categories. Commands remain bound to the context reviewed; class switching never retargets them.

### 5.3 Update policy

| Data | Trigger and consumer behavior |
| --- | --- |
| Prices/history | New committed observation or selected-range read; update affected quote/chart widgets only. |
| Portfolio valuation | Verified holdings plus actual prices; label valuation separately from spendable cash or realized profit. |
| Balances/inventory/loans/production | Successful command or relevant authoritative event plus bounded reconciliation; refresh proven dependents. |
| Admin review counts/notices | Authoritative pending queue/read or its invalidation; preserve list position/drafts and avoid duplicate notice storage. |
| Story/messages | Delivery/unread invalidation; update attention first, then apply queue/interruption policy. |
| Countdown | Local display timer derived from server time; no full-page fetch per second. |
| Static/history details | On open, user request or relevant invalidation; local loading/error state. |

Selective rendering is the first deliverable and can use existing polling. Network pub/sub is a transport enhancement after that boundary works. The existing publisher should be assessed before adding another event backbone.

### 5.4 Connection and recovery requirements

Define public IDs and event type/schema version, ordering scope, event/observation identity, occurrence time, authorized game scope and payload completeness. Do not assume all event types share one global sequence or that a nullable existing field is a replay cursor.

Provide a race-safe snapshot/subscription handover, duplicate/out-of-order handling, missed-event recovery, reconnect backoff/jitter, bounded fallback and lifecycle disposal. Best-effort publication does not eliminate reconciliation. Avoid one network connection per widget and one full history/page read per event.

These stream-specific requirements apply when push is the qualified choice. If scoped polling is retained on evidence, its adapter instead proves authorized reads, deduplication, visibility/route control, freshness/request budgets and stale-response protection. Both choices must deliver active-session information, preserve local interaction and converge to authoritative state; do not require a nonexistent stream to certify a valid polling choice.

Validate schema/version, context, public identifiers and required domain values before changing resources. Invalid or unsupported payloads cannot partially mutate state or crash a subscriber. Record the issue and use bounded, coalesced reconciliation where appropriate; repeated bad data must not cause a retry/refetch/reconnect loop.

Admission must fit current Player/Staff sessions and expiry/revocation. Separate game-public market information from private holdings, balances, reasoning and hidden story branches. The existing Broadcast channel/payload needs review before browser exposure. If SSE is chosen, its endpoint must actually support streaming and the hosting limits must be checked. [S9]

The source stock scheduler specifies a minute cadence at the anchor; hosted operation must be verified. A five-second browser freshness policy is not a five-second economic tick. Graphs display real recorded points and real gaps. Candles/OHLC, volume, previous close and comparison controls are exposed only when their data contract supports them. [S8], [S9]

## 6. Narrative, choices and Chronicle contract

### 6.1 Attention tiers

| Tier | Presentation | Interaction rule |
| --- | --- | --- |
| Routine information | Badge/feed/compact notification | No interruption of current work; ordinary quote ticks normally stay in the market. |
| Major development | Illustrated briefing | Show at a safe point; acknowledge/revisit according to the real policy. |
| Meaningful choice | Illustrated decision with distinct options | Preserve prerequisites/deadline; queue behind unfinished commitments; never choose automatically on close. |
| Confirmed result | Outcome panel and recorded history | Reflect only committed authority and link to affected resources. |

### 6.2 Event presentation model

Specify a public event/delivery reference and presentation version; category/chapter/location; speaker/institution; title and body; media keys/crops/fallback; option IDs and text; actual prerequisites; known cost/reward/duration; deadline/no-response rule; uncertainty disclosure; canonical command owner; and recorded-result/history references.

The model describes information. It does not allow the browser to execute arbitrary effect instructions or invent economic values. Render content safely, keep approved asset mapping explicit, and make all choices usable if media fails.

Use the strategy-game pattern of contextual events, meaningful tradeoffs and inspectable aftermath. Preserve Econovaria's own characters, world and artwork. The existing global narrative is a content foundation; draft jobs, family, war or relationship mechanics become playable only when their owning systems support them.

### 6.3 Choice lifecycle

Eligibility/delivery → queued attention → opened briefing/decision → explicit reviewed option → pending command → authoritative rejection or committed outcome → relevant resource reconciliation → Chronicle.

Acknowledgement, dismissal, choice commitment, teacher reasoning review and presentation replay are separate operations. A reasoning revision does not reverse or re-execute the original economic choice. A popup never pauses the shared real-time simulation unless a supported server-authorized classroom operation does so.

Required events remain discoverable while deferred. Queue order respects prerequisites and chronology as well as urgency. Reconnect backlog requires paging or a digest that does not lose unresolved decisions. Newest-first publication alone is insufficient.

### 6.4 Durable history and teacher visibility

The Chronicle is a scoped, paginated composition of durable records: event, recorded choice, confirmed result, relevant entity, supported effect/expiry, unresolved obligation and optional reasoning/review. Reuse existing records; add missing reads/contracts deliberately. An unread inbox or local array is not enough.

Bind historical records to an immutable authored/presentation version or sufficient stored snapshot of the reviewed choice and known terms. A later content edit cannot silently change the meaning of an earlier decision. Missing historical media uses a safe fallback without substituting another option or outcome; this does not require duplicating every asset or creating a second economic ledger.

Player replay opens recorded presentation only. Staff can inspect permitted class delivery/completion/review state and use real supported controls. Publication, delivery, acknowledgement and choice completion must remain distinct. Do not expose hidden branches or another student's private records.

### 6.5 Content acceptance

Begin with a small executable reference pack, then cover the agreed in-scope authored set. The manifest records every required media key, source/license, version, dimensions/crop, alternative text, fallback and content owner. No essential action depends on video autoplay or a large media download. New mechanics or mass content expansion are separately scoped.

## 7. Complete route and global-flow coverage

Each route below is present at the source anchor. Its target description is an acceptance requirement, not a declaration that every suggested sub-action already exists. FRD-002 must expand route rows into all supported actions and resolve missing required capabilities through the dependency register. The corresponding task card defines the concrete work.

### 7.1 Player — all 16 routes

| Route | Task | Target experience |
| --- | --- | --- |
| Dashboard | [FRD-101](#frd-101) | A command view of current resources, objectives, attention and recent outcomes. |
| World | [FRD-102](#frd-102) | A navigable world with country context, supported travel and arrival decisions. |
| News | [FRD-103](#frd-103) | Readable news connects world developments to useful entity information. |
| Market | [FRD-104](#frd-104) | A complete investor workspace with real history, relevant context and safe trading. |
| Portfolio | [FRD-105](#frd-105) | Holdings, valuation and supported performance information are understandable. |
| Banking | [FRD-106](#frd-106) | Players can understand accounts and complete supported transfer and FX flows. |
| Loans | [FRD-107](#frd-107) | Players can inspect loan terms, apply, follow review and manage supported repayment. |
| Contracts | [FRD-108](#frd-108) | Assignments, narrative choices, submissions and feedback form complete workflows. |
| Business | [FRD-109](#frd-109) | Business information and supported operations connect into a coherent workspace. |
| Crafting | [FRD-110](#frd-110) | Recipes, requirements, jobs and results are clear and connected to inventory. |
| Store | [FRD-111](#frd-111) | A complete item discovery, purchase review and receipt flow. |
| Marketplace | [FRD-112](#frd-112) | Listings, seller context, supported trading and disputes are coherent. |
| Inventory | [FRD-113](#frd-113) | Owned items and their supported uses are easy to inspect. |
| Messages | [FRD-114](#frd-114) | Friendship, threads, unread state and messaging are clear and recoverable. |
| Profile | [FRD-115](#frd-115) | Player identity, preferences and supported edits are understandable. |
| Progression | [FRD-116](#frd-116) | Progress, rewards and skill benefits are truthful and connected to gameplay. |

### 7.2 Admin — all 18 routes

| Route | Task | Target experience |
| --- | --- | --- |
| Overview | [FRD-201](#frd-201) | A selected-class command view for attention and supported quick actions. |
| Players | [FRD-202](#frd-202) | A readable roster and dependable player lifecycle/detail workflow. |
| Attendance | [FRD-203](#frd-203) | Fast repeated scanning with a clear authoritative result and reward. |
| Market Monitor | [FRD-204](#frd-204) | A stable class market monitoring workspace. |
| Banking | [FRD-205](#frd-205) | Teachers can inspect accounts/ledger and perform supported interventions safely. |
| Loans | [FRD-206](#frd-206) | An actionable application queue with complete review and outcome. |
| Contracts | [FRD-207](#frd-207) | Teachers can author supported work, review submissions and confirm outcomes. |
| Business Oversight | [FRD-208](#frd-208) | Teachers can inspect business health and supported operational details. |
| Crafting Operations | [FRD-209](#frd-209) | Recipe/job oversight agrees with actual Player requirements and results. |
| Store | [FRD-210](#frd-210) | A complete supported catalog and stock management workspace. |
| Marketplace | [FRD-211](#frd-211) | Listings, settlements and supported disputes can be inspected and resolved. |
| Inventory | [FRD-212](#frd-212) | Teachers can inspect quantities and complete supported fulfillment work. |
| World Management | [FRD-213](#frd-213) | World configuration and supported events have clear scope and consequences. |
| News & Event Monitor | [FRD-214](#frd-214) | Teachers can follow event publication, delivery, failure and outcome accurately. |
| Messages | [FRD-215](#frd-215) | Staff can perform permitted messaging policy, search and moderation workflows. |
| Progression | [FRD-216](#frd-216) | Teachers can inspect actual progress and supported corrections/reviews. |
| Settings | [FRD-217](#frd-217) | Game settings are discoverable, validated and safely saved. |
| Logs | [FRD-218](#frd-218) | Authorized staff can trace important actions through readable evidence. |

### 7.3 Global flows — required in addition to the routes

| Flow | Player owner | Admin owner / shared dependency |
| --- | --- | --- |
| Sign-in, logout, expiry, denied access, supported recovery | FRD-100 | FRD-200, including supported MFA |
| Game/class selection, context switch, stale-response disposal | FRD-100/012/014 | FRD-200/013/014 |
| First use, arrival, new-player and empty new-class states | FRD-100/101/102 | FRD-200/201/202 |
| Existing supported game/class creation, provisioning, join/share and lifecycle | FRD-100/102 as applicable | FRD-200/217/301 map the actual owner/command; selection is distinct from mutation. If provisioning is external, record that entrypoint. |
| Navigation, deep links, invalid route, detail/back, keyboard help | FRD-117 | FRD-219 |
| Notifications and real attention counts | FRD-014/031/114 | FRD-014/201/206/214; integrate existing notice owner |
| Dialogs, drawers, review, unsaved edits and focus | FRD-015 | FRD-015 with separate application ownership |
| Loading, partial, empty, stale, unavailable, denied and error | FRD-010/014 | FRD-010/013/014 |
| Network loss, reconnect, 429, late results and uncertain writes | FRD-023/312 | FRD-023/312 |
| Money, units, public identity, dates, timezones and long text | FRD-016 | FRD-016 |
| Media loading, fallback, crop and reduced motion | FRD-004/035 | FRD-004/035 and relevant media consumers |
| Story history/replay and supported active consequences | FRD-030–033 | FRD-033/034/207/214 |
| Viewport changes, keyboard/touch and accessible interaction | FRD-011/310/311 | FRD-011/310/311 |

### 7.4 Action-level inventory format

For each route/action, record: `surface`, `route`, `role`, `viewpoint`, `navigation entry`, `action`, `read model/command`, `public reference`, `scope`, `supported capability`, `required states`, `responsive pattern`, `styling/controller owner`, `affected resources`, `dependencies`, `task ID` and `evidence`.

Capability descriptions must distinguish source-supported, partially exposed, missing required contract and unverified runtime. These are descriptions of evidence, not extra task-status values. Never count a route as complete solely because its file exists or a fixture renders.

If the inventory becomes too large for this document, extract its detailed rows into a linked repository artifact while this master retains the route coverage and task/evidence authority. Do not create a competing status ledger.

## 8. Milestones, parallel ownership and task selection

### 8.1 Delivery milestones

| Milestone | Required outcome | Main work |
| --- | --- | --- |
| M0 — Reconcile and specify | One registered plan, current owners, complete capability inventory, rendered direction for both surfaces and test environment | FRD-000–006 |
| M1 — Establish foundations | Consistent components, stable application frames, data/lifecycle ownership, overlays, formatting and access | FRD-010–017, FRD-100, FRD-200 |
| M2 — Prove paired references | Player Market/story/result/Chronicle plus Admin Overview/Players/Attendance with actual Player result | FRD-020/024, FRD-030–033, FRD-101/104, FRD-201–203, FRD-300 |
| M3 — Complete live and narrative integration | Qualified update transport/recovery, authored presentation and supported teacher event/Contracts visibility | FRD-021–023, FRD-034/035 and relevant Admin Contracts/World/Event routes |
| M4 — Complete both route inventories | Every remaining Player and Admin route/global workflow meets its defined contract | Remaining FRD-100–219 tasks, by workflow family |
| M5 — Qualify complete experience | Cross-role journeys, responsive and visual review, recovery, efficiency, cleanup and full coverage closure | FRD-301–315 |
| M6 — Qualify and release | Compatible candidate, exact-source staging, authorized production path and observation | FRD-400–403 |

Milestones describe acceptance outcomes; task dependencies determine what can start. Do not wait for all Player routes before beginning Admin. Do not make pub/sub a prerequisite for solving basic rendering and layout. Do not propagate an unreviewed visual direction across all 34 routes.

Once both surfaces' visual references and relevant shared components have been rendered, reviewed and corrected under FRD-003/005, independent route implementation may proceed. FRD-300 remains open until its complete connected journeys pass. A missing Chronicle or other integration contract does not block unrelated Admin or Player route work.

### 8.2 Parallel ownership

| Lane | Typical scope | Coordination rule |
| --- | --- | --- |
| Integration owner | Master/global ledger, shared contracts, merge reconciliation, candidate identity | Sole coordinator for overlapping changes and evidence closure. |
| Shared foundation | Tokens, components, formatters, render/state boundaries, overlays | Claim exact shared files; serialize conflicts before assigning route work. |
| Player | Player route layouts and workflows using agreed primitives | May run alongside Admin after dependencies are usable. |
| Admin | Staff access, class operations, review and oversight routes | Equal delivery track; independent visual and functional acceptance. |
| Data/narrative integration | Realtime admission, delivery/history contracts, safe integration | Coordinate backend/migration owners and both frontend consumers. |
| Verification | Browser/visual review and cross-role evidence | May review completed bounded work while other disjoint tasks continue. |

Use the actual available agent capacity; these lanes do not require six simultaneous agents. One person/agent may own multiple lanes sequentially. Reuse active branches/PRs; never fork another implementation of an already-owned capability merely to gain parallelism.

### 8.3 Session execution loop

1. Read applicable `AGENTS.md`, `CONTRIBUTING.md`, current global roadmap, this master/checkpoint and the affected source/contracts.
2. Inspect working-tree changes before any checkout/reset. Fetch current main, inspect relevant PRs/branches and reconcile stale facts. Do not discard another worker's changes.
3. Continue valid active work first. Otherwise choose the highest-priority unblocked task in the next incomplete milestone, preserving balance between required Admin and Player tracks.
4. Name task IDs, dependencies, owner branch/PR and claimed files. Reuse an existing owner; create a bounded new branch only when no owner exists.
5. Implement a coherent capability with its relevant states and data paths. A large task such as Business or Contracts may need named child tasks before work; retain the parent acceptance and stable ID.
6. Verify the changed behavior with meaningful focused tests, actual browser checks and visual inspection where applicable; run required tranche/merge gates on the final candidate.
7. Update this master, evidence links, dependencies and the global parent in the same changeset. Report implementation, merge, staging and production separately.
8. If blocked, record the exact dependency/access/evidence problem and continue independent eligible work. Do not repeatedly ask for already-given permission or treat a missing optional enhancement as a universal blocker.

A dependency is ready for closure when verified complete. Development may compose implemented dependencies on the same explicitly recorded candidate/stack, provided its exact heads and eventual merge/qualification remain tracked. Never close a task based on an unqualified external branch or assume a draft dependency is deployed.

Readiness includes both FRD edges and applicable DEP records/owning PRs. A card may list additional closure dependencies: independent slices can start under its start dependencies, but the parent cannot close until the closure dependencies and all slices are satisfied. Every blocking external dependency needs current evidence or an explicit unresolved disposition.

FRD-310–314 may start incrementally when their listed dependencies are usable. They reach VERIFIED_COMPLETE only after every applicable consumer in their stated scope is qualified on the integrated candidate. Later changes invalidating evidence move the affected task and dependent closure claim to RE_AUDIT_REQUIRED.

Adding or splitting a required task must update its parent dependencies, affected route/action mapping and final closure dependency set. Recheck unique IDs, reference validity, cycles and required-scope closure after changing the graph. The initial validation does not cover future edits automatically.

### 8.4 Status meanings

Use the repository's existing vocabulary only:

| Status | Meaning |
| --- | --- |
| PLANNED | Defined, implementation not started. |
| IN_PROGRESS | Claimed and actively being implemented/qualified. |
| IMPLEMENTED_NOT_MERGED | Implementation exists on a named candidate, but not merged into main. Missing required evidence remains explicit. |
| BLOCKED | A named dependency, access rule or required condition prevents progress/closure. |
| RE_AUDIT_REQUIRED | Prior evidence/status no longer establishes the current claim. |
| VERIFIED_COMPLETE | Merged into main, required tests pass and required browser/visual/staging/runtime evidence exists for this task. |

Readiness is derived from dependencies, not another manually edited status. A split retains the original parent and adds child IDs/links; do not delete history or silently drop acceptance. Release state and evidence dimensions are recorded separately, not inferred from code status.

## 9. Master progress ledger

Rows began PLANNED when the plan was adopted. This is the canonical detailed task-status ledger. Task cards define scope/dependencies; this table records execution status. Replace the final column with owner, branch/PR, exact evidence revision and blocker/next action as work proceeds. Use the evidence record in Section 12 for detailed receipts rather than crowding this table.

| Task | Track | Outcome / task title | Status | Owner, PR, evidence or next action |
| --- | --- | --- | --- | --- |
| [FRD-000](#frd-000) | Shared | Adopt the master and register the redesign | VERIFIED_COMPLETE | Registration merged as `1eb26624f0ca4aec344905f3e6fbf2dff948c13c` through [#1132](https://github.com/kohnerbouchard-star/Student-Profile/pull/1132). Scope Intake links the adopted master and execution prompt. Exact source, owner, ID and release evidence are recorded. [Adoption receipt](../operations/evidence/frontend-redesign/frd-000/adoption.md). |
| [FRD-001](#frd-001) | Shared | Capture the real baseline and active work | IN_PROGRESS | Separate served-source and Chromium fixture evidence. [Baseline](../operations/evidence/frontend-redesign/frd-001/baseline.md). Evidence merged through [Foundations PR #1133](https://github.com/kohnerbouchard-star/Student-Profile/pull/1133). Observed classroom support policy and its representative device and engine checks remain open under DEP-14. |
| [FRD-002](#frd-002) | Shared | Complete the route, action, state and role inventory | VERIFIED_COMPLETE | Compared all 34 routes and global actions to mounted owners. [Player](../operations/evidence/frontend-redesign/frd-002/player.md) · [Admin](../operations/evidence/frontend-redesign/frd-002/admin.md). Verified on main through [Foundations PR #1133](https://github.com/kohnerbouchard-star/Student-Profile/pull/1133). |
| [FRD-003](#frd-003) | Shared | Resolve information architecture and visual compositions | VERIFIED_COMPLETE | Reviewed 24 Player captures and 18 Admin variants plus dialog, with responsive corrections. [Player](../operations/evidence/frontend-redesign/frd-003/player/README.md) · [Admin](../operations/evidence/frontend-redesign/frd-003/admin/README.md). Verified on main through [Foundations PR #1133](https://github.com/kohnerbouchard-star/Student-Profile/pull/1133). |
| [FRD-004](#frd-004) | Shared | Specify tokens, typography, icons and original assets | VERIFIED_COMPLETE | Token roles, contrast, shared SVG sources, asset provenance, original responsive Story media and tested fallback. [Manifest](../operations/evidence/frontend-redesign/frd-004/design-tokens-and-art.md). Verified on main through [Foundations PR #1133](https://github.com/kohnerbouchard-star/Student-Profile/pull/1133). |
| [FRD-005](#frd-005) | Shared | Establish usable browser and visual evidence | IN_PROGRESS | Pinned synthetic fixtures and nine repeatable captures, with a failing comparison negative control. [Browser and visual receipt](../operations/evidence/frontend-redesign/frd-005/README.md). The classroom device, engine and version matrix and representative role checks remain open. Evidence merged through [Foundations PR #1133](https://github.com/kohnerbouchard-star/Student-Profile/pull/1133). Observed classroom support policy and its representative device and engine checks remain open under DEP-14. |
| [FRD-006](#frd-006) | Shared | Map API compatibility and backend dependencies | VERIFIED_COMPLETE | Mapped all DEP records, exact owning sources, compatibility and closure proofs. [Contract evidence](../operations/evidence/frontend-redesign/frd-006/contracts.md). Verified on main through [Foundations PR #1133](https://github.com/kohnerbouchard-star/Student-Profile/pull/1133). |
| [FRD-010](#frd-010) | Shared | Build the shared control and state catalogue | VERIFIED_COMPLETE | Shared controls merged through [#1134](https://github.com/kohnerbouchard-star/Student-Profile/pull/1134) at `5a9e78e5669712430a85e9127b4d975f6d9433e4`. Preserve the established bounded catalogue/browser evidence ([Admin](../operations/evidence/frontend-redesign/frd-010/admin-controls.md), [Player](../operations/evidence/frontend-redesign/frd-010/player-controls.md), [native zoom](../operations/evidence/frontend-redesign/frd-010/native-zoom.md), [isolated catalogue](../operations/evidence/frontend-redesign/frd-010/isolated-catalogue-candidate.md)). Exact PR head `e0639544c33ce05638c57f2e880f7b675e1aa59d` passed [Admin Browser E2E](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/49058136723), [Roster Connected E2E](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/49058136830) and [Player Terminal Verify](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/49058136842). Broader route/device matrices remain under FRD-310/311; catalogue acceptance is not hosted redesign qualification. |
| [FRD-011](#frd-011) | Shared | Build responsive layout primitives and assign CSS ownership | IN_PROGRESS | Merged #1135 supplies the responsive Admin Overview/navigation slice. Broader component/CSS ownership remains on the retained frontend owner; its whole parent implementation is not merged or accepted. |
| [FRD-012](#frd-012) | Player | Separate Player shell mounting from data rendering | IN_PROGRESS | Merged #1139 narrows mounted Market updates and preserves trade review. The generic app renderer still replaces shell HTML; whole-app separation and unknown-write recovery remain open. |
| [FRD-013](#frd-013) | Admin | Strengthen Admin refresh, containment and class lifecycles | IN_PROGRESS | Merged #1118/#1135/#1145 improve notifications and Overview lifecycle. [#1153](https://github.com/kohnerbouchard-star/Student-Profile/pull/1153) merged Admin return/class access and draft recovery; its [Admin Browser E2E](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/49930661123) and [Roster](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/49930661202) passed. The [Players browser job on that head](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/49930661090) failed during runner setup before launching the browser. [#1156](https://github.com/kohnerbouchard-star/Student-Profile/pull/1156) fixed that runner and its [Players browser job](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/49934719570) passed against the integrated source. Hosted acceptance, copy review and the separate Players resource-denial finding remain open. |
| [FRD-014](#frd-014) | Shared | Reconcile resource ownership, freshness and invalidation | IN_PROGRESS | Merged #1122 covers Banking/Workforce freshness. Main still ignores per-resource Retry-After on mixed success; the retained branch already has a retryUntil correction to extract and qualify through this owner. |
| [FRD-015](#frd-015) | Shared | Coordinate overlays, drafts, focus and attention | IN_PROGRESS | Merged #1139 preserves Market review/drafts during scoped updates. Broader overlay, focus, attention and navigation acceptance remains on the retained owner. |
| [FRD-016](#frd-016) | Shared | Unify precise values, time, language and data meaning | IN_PROGRESS | Merged #1129/#1136/#1144 preserve exact Banking/Stock values. Class-date, language/copy and remaining presentation contracts are not closed by those slices; coordinate #1153 and retained attendance work. |
| [FRD-017](#frd-017) | Shared | Create contextual inspectors and entity navigation | PLANNED | Unassigned; see dependencies. |
| [FRD-020](#frd-020) | Player | Connect selected-asset history and preserve trade review | IN_PROGRESS | Merged #1139/#1144 connect selected history, quote publication and exact trade transport. Preserve remaining handover, uncertain-write and protected combined acceptance; do not infer full Market-parent closure. |
| [FRD-021](#frd-021) | Shared | Qualify the realtime transport and admission contract | PLANNED | Unassigned; see dependencies. |
| [FRD-022](#frd-022) | Shared | Implement the chosen authorized update transport | PLANNED | Unassigned; see dependencies. |
| [FRD-023](#frd-023) | Shared | Handle handover, reconnect, gaps and bounded refresh | PLANNED | Unassigned; see dependencies. |
| [FRD-024](#frd-024) | Shared | Finish truthful responsive charts and market widgets | PLANNED | Unassigned; see dependencies. |
| [FRD-030](#frd-030) | Shared | Define narrative presentation and capability ownership | PLANNED | Unassigned; see dependencies. |
| [FRD-031](#frd-031) | Player | Deliver and queue events for active Player sessions | IN_PROGRESS | Merged [#1138](https://github.com/kohnerbouchard-star/Student-Profile/pull/1138) at `73fca5f527e54a377a4e993a4e012fb46589a7fc` covers active Story arrival and saved-response recovery. Fourteen local mocked Chromium checks passed on laptop and phone. Broader connected acceptance remains open. |
| [FRD-032](#frd-032) | Player | Build illustrated briefing, decision and outcome panels | PLANNED | Unassigned; see dependencies. |
| [FRD-033](#frd-033) | Shared | Provide a durable Chronicle and active-effect detail | PLANNED | Unassigned; see dependencies. |
| [FRD-034](#frd-034) | Admin | Connect teacher event controls, delivery and review | PLANNED | Unassigned; see dependencies. |
| [FRD-035](#frd-035) | Shared | Complete authored media, copy and chapter presentation | PLANNED | Unassigned; see dependencies. |
| [FRD-100](#frd-100) | Player | Player access, game context and first-session/resume flow | PLANNED | Unassigned; see dependencies. |
| [FRD-101](#frd-101) | Player | Player Dashboard | IN_PROGRESS | Paired local Dashboard evidence. Signed-in local Admin request sample. Full route and hosted acceptance remain open. |
| [FRD-102](#frd-102) | Player | Player World | IN_PROGRESS | Paired local World comparison. Signed-in travel, arrival and durable receipt verification, full map/country acceptance and visual approval remain open. |
| [FRD-103](#frd-103) | Player | Player News | IN_PROGRESS | Paired local News comparison. Older feed access, reading position across routes, complete related records and signed-in acceptance remain open. |
| [FRD-104](#frd-104) | Player | Player Market | PLANNED | Parent start dependencies FRD-100/020/024, whole-route acceptance and current signed-in staging evidence remain open. Merged child work: #1136 exact reads, #1139 mounted Market/history/review, #1143 secure references and #1144 exact trade transport. |
| [FRD-105](#frd-105) | Player | Player Portfolio | IN_PROGRESS | Paired local Portfolio and Market Monitor evidence and mounted access-state checks. Full route and hosted acceptance remain open. |
| [FRD-106](#frd-106) | Player | Player Banking | PLANNED | Unassigned; see dependencies. |
| [FRD-107](#frd-107) | Player | Player Loans | PLANNED | Unassigned; see dependencies. |
| [FRD-108](#frd-108) | Player | Player Contracts | PLANNED | Unassigned; see dependencies. |
| [FRD-109](#frd-109) | Player | Player Business | IN_PROGRESS | Paired local Business evidence. Full route and signed-in acceptance remain open. |
| [FRD-110](#frd-110) | Player | Player Crafting | IN_PROGRESS | Paired local Crafting evidence. Full route and signed-in acceptance remain open. |
| [FRD-111](#frd-111) | Player | Player Store | IN_PROGRESS | Paired local Store evidence. Full route and signed-in acceptance remain open. |
| [FRD-112](#frd-112) | Player | Player Marketplace | IN_PROGRESS | Paired local Marketplace evidence. Local Buyer and Seller funded purchase/refund receipts passed. Full route and hosted acceptance remain open. |
| [FRD-113](#frd-113) | Player | Player Inventory | IN_PROGRESS | Paired local Inventory evidence. Inventory redemption receipt records the local fulfilled receipt and Inventory readback. Full route and hosted acceptance remain open. |
| [FRD-114](#frd-114) | Player | Player Messages | IN_PROGRESS | Paired local Messages evidence. Full route and signed-in acceptance remain open. |
| [FRD-115](#frd-115) | Player | Player Profile | IN_PROGRESS | Paired local Profile and Settings evidence. Full route and signed-in acceptance remain open. |
| [FRD-116](#frd-116) | Player | Player Progression | IN_PROGRESS | Paired local Progression evidence. Full route and signed-in acceptance remain open. |
| [FRD-117](#frd-117) | Player | Player navigation, deep links and contextual help | IN_PROGRESS | Local navigation comparison. Full contextual economic help, exact record links and signed-in acceptance remain open. |
| [FRD-200](#frd-200) | Admin | Staff access, MFA/recovery and class selection | PLANNED | Parent dependencies remain open; #1153 merged bounded class-return/access recovery. MFA interrupted-enrollment cleanup remains an audit finding. |
| [FRD-201](#frd-201) | Admin | Admin Overview | PLANNED | Parent dependencies FRD-200/017, whole-route acceptance and current signed-in staging evidence remain open. Merged child work: #1118 loan notices, #1135 responsive Overview/navigation and #1145 leaderboard stability/access clearing. |
| [FRD-202](#frd-202) | Admin | Admin Players | IN_PROGRESS | Local drawer and edit-context reflow at `788be7508` on merged `3718c626a`; seven mounted Chromium groups passed. Scoped credentials and one-time CSV results retain prior synthetic evidence. Signed-in lifecycle, Player result and owner review remain open. Public record links require FRD-219/DEP-15. |
| [FRD-203](#frd-203) | Admin | Admin Attendance | IN_PROGRESS | Paired local Attendance evidence. Parent dependencies remain open. Class-date and daily reward linkage are tested on the local candidate. The local scanner preserves an unconfirmed result and provides an explicit original-request check. Main, connected reward proof, reload recovery, and history/export remain open. Preserve physical scanner and representative browser acceptance. |
| [FRD-204](#frd-204) | Admin | Admin Market Monitor | IN_PROGRESS | Paired local Portfolio and Market Monitor evidence and mounted access-state checks. Full route and hosted acceptance remain open. |
| [FRD-205](#frd-205) | Admin | Admin Banking | PLANNED | Unassigned; see dependencies. |
| [FRD-206](#frd-206) | Admin | Admin Loans | PLANNED | Unassigned; see dependencies. |
| [FRD-207](#frd-207) | Admin | Admin Contracts | PLANNED | Unassigned; see dependencies. |
| [FRD-208](#frd-208) | Admin | Admin Business Oversight | IN_PROGRESS | Paired local Business evidence. Full route and signed-in acceptance remain open. |
| [FRD-209](#frd-209) | Admin | Admin Crafting Operations | IN_PROGRESS | Paired local Crafting evidence. Full route and signed-in acceptance remain open. |
| [FRD-210](#frd-210) | Admin | Admin Store | IN_PROGRESS | Paired local Store evidence. Full route and signed-in acceptance remain open. |
| [FRD-211](#frd-211) | Admin | Admin Marketplace | IN_PROGRESS | Paired local Marketplace evidence. Local signed-in teacher refund and replay passed. Full route and hosted acceptance remain open. |
| [FRD-212](#frd-212) | Admin | Admin Inventory | IN_PROGRESS | Paired local Inventory evidence. Inventory redemption receipt records local approval, fulfillment and replay. Full route and hosted acceptance remain open. |
| [FRD-213](#frd-213) | Admin | Admin World Management | IN_PROGRESS | Paired local World comparison. Exact-class hosted effects and Player readback, the complete Campaign support matrix and visual approval remain open. |
| [FRD-214](#frd-214) | Admin | Admin News & Event Monitor | IN_PROGRESS | Paired local News comparison. Per-player delivery and decision/outcome proof depend on FRD-031 and FRD-034. Signed-in acceptance remains open. |
| [FRD-215](#frd-215) | Admin | Admin Messages | IN_PROGRESS | Paired local Messages evidence. Full route and signed-in acceptance remain open. |
| [FRD-216](#frd-216) | Admin | Admin Progression | IN_PROGRESS | Paired local Progression evidence. Full route and signed-in acceptance remain open. |
| [FRD-217](#frd-217) | Admin | Admin Settings | IN_PROGRESS | Paired local Profile and Settings evidence. Full route and signed-in acceptance remain open. |
| [FRD-218](#frd-218) | Admin | Admin Logs | IN_PROGRESS | Local Logs comparison. Signed-in acceptance, visual approval, exact links and export remain open. Status/flagged predicates must run before pagination and count (AUDIT-20261217-08). |
| [FRD-219](#frd-219) | Admin | Admin navigation, deep links, help and operational shortcuts | IN_PROGRESS | Local navigation comparison. Record-level linking, complete operational help and signed-in keyboard/access acceptance remain open. |
| [FRD-300](#frd-300) | Cross-role | Accept the first paired Player and Admin reference | PLANNED | Unassigned; see dependencies. |
| [FRD-301](#frd-301) | Cross-role | Qualify entry, class operations and attendance across roles | IN_PROGRESS | Existing Player World, Admin class entry, and Attendance owners. Local connected two-class browser evidence covers ordinary Player entry/return, signed-in Admin scanning and switching, duplicate handling, and Player Profile/Banking readback. Physical and rapid-scan checks and hosted acceptance remain open. |
| [FRD-302](#frd-302) | Cross-role | Qualify the complete Contracts and feedback lifecycle | IN_PROGRESS | Existing Admin and Player Contracts owners. Signed-in local written revision, cash receipt, scheduled targeting, Meridian Story choice, quiz, reference materials, Inventory grant and lost-response reward retry recorded. Remaining modes and hosted acceptance pending. |
| [FRD-303](#frd-303) | Cross-role | Qualify loans, notifications and finance across roles | IN_PROGRESS | Existing Loans, Market and Portfolio owners. Local signed-in loan decision, repayment and buy with a real price tick, Portfolio and Checking readback passed. Signed-in non-reviewer, uncertain-reply replay and hosted cases remain open. |
| [FRD-304](#frd-304) | Cross-role | Qualify Store, inventory, crafting and progression across roles | IN_PROGRESS | Existing Store, Inventory, Crafting and Progression owners with #1114. Local fresh-class paid inputs, claim, Workshop unlock and benefit, replay and Admin readback passed. Signed-in local redemption, fulfillment and Player receipt now passed. Existing-class and hosted qualifications remain open. |
| [FRD-305](#frd-305) | Cross-role | Qualify business production and Marketplace oversight | IN_PROGRESS | Existing Business, Store and Marketplace owners. Local Player hiring and scheduled manufacturing passed. Local sale, separate Checking and buyer Inventory readback passed. Local funded Marketplace dispute, teacher refund, both Player receipts and replay passed. Wider cases and hosted acceptance remain open. |
| [FRD-306](#frd-306) | Cross-role | Qualify teacher events, Player decisions and Chronicle | IN_PROGRESS | Local Player Story choice copy and queue/recovery verification. The complete journey needs the scoped FRD-033 Chronicle read and FRD-034 event linkage. |
| [FRD-307](#frd-307) | Cross-role | Qualify friendship, messaging and supported staff controls | IN_PROGRESS | Local signed-in Player friendship/reply and Admin search/moderation evidence. Local signed-in Admin policy write and readback also verified. Mounted Player policy transition verified locally. Late acknowledgement after friendship removal also verified locally. Hosted acceptance remains open. |
| [FRD-310](#frd-310) | Shared | Complete responsive, keyboard and accessibility acceptance | IN_PROGRESS | Local shared overlays, Market reviews and Overview leaderboard have responsive and keyboard evidence. The paired enlarged-text label fix has its own receipt. Integrated matrix, FRD-117/219 and device/engine policy remain open. |
| [FRD-311](#frd-311) | Shared | Accept visual baselines for all route families | IN_PROGRESS | Local Market/Overview, Banking, Loans, Contracts, Marketplace, Inventory, Crafting, Store, Business, Portfolio/Market Monitor, Dashboard/Attendance, Progression, Messages, Profile/Settings, News, World, Admin Logs, navigation and Admin Players comparisons. Owner review, remaining route families and FRD-300 remain open. |
| [FRD-312](#frd-312) | Shared | Qualify failures, uncertain writes and context changes | IN_PROGRESS | Local signed-in Admin Messaging policy readback, mounted Player policy transition and Loan repayment after a lost response. Wider failure and context matrix remains open. |
| [FRD-313](#frd-313) | Shared | Measure frontend responsiveness and request budgets | IN_PROGRESS | Local signed-in Player Market and Admin Market Monitor request comparisons and duplicate-read corrections. Player cadence and chart continuity covers a read-only, single-session sample. Admin class switches and simulated return and selected-chart cadence measured separately. Native background, longer memory and hosted budgets remain open. |
| [FRD-314](#frd-314) | Shared | Retire superseded frontend code and consolidate ownership | PLANNED | Unassigned; see dependencies. |
| [FRD-315](#frd-315) | Cross-role | Audit complete scope and close the redesign acceptance matrix | PLANNED | Unassigned; see dependencies. |
| [FRD-400](#frd-400) | Release | Prepare a compatible release candidate and rollout plan | PLANNED | Unassigned; see dependencies. |
| [FRD-401](#frd-401) | Release | Qualify the exact candidate in staging | PLANNED | Unassigned; see dependencies. |
| [FRD-402](#frd-402) | Release | Promote through the existing release process when authorized | PLANNED | Unassigned; see dependencies. |
| [FRD-403](#frd-403) | Release | Observe production and record final handoff | PLANNED | Unassigned; see dependencies. |

## 10. Detailed task cards

Every card inherits the common completion, state, responsiveness, authority and evidence rules. Its specific acceptance adds to those rules. Task status lives in Section 9. Dependencies identify capability readiness; an external dependency from Section 12 must also be resolved when its behavior is exercised.

### FRD-000

**Adopt the master and register the redesign**\
**Track:** Shared · **Milestone:** M0\
**Start dependencies:** None; initial adoption task.

**Outcome.** Codex has one durable redesign reference linked to the existing product roadmap.

**Work.** Read AGENTS.md, CONTRIBUTING.md and the current beta ledger; inspect the working tree, fetch main and inspect current owner branches/PRs. Install this master and its execution prompt through the normal documentation path. Register the proposed parent FRONTEND-REDESIGN-20261210 in Scope Intake, or map to a matching existing owner; FRD IDs are new local work-breakdown IDs, not claims that those global entries already exist. Record the explicit Admin + Player scope and requested visual redesign.

**Acceptance.** The beta ledger links this master; current source and owners are recorded; prior six-task closures remain closed; the historical production-authorization header is reconciled with actual authorized release scope without granting new release authority. Neither this plan nor its adoption is called an implemented redesign.

**Required evidence.** Documentation diff, current-main/PR receipts, ID collision check, and a populated current checkpoint.

**Source anchors to inspect.** AGENTS.md; CONTRIBUTING.md; docs/roadmaps/econovaria-beta-completion-roadmap-v1.md

### FRD-001

**Capture the real baseline and active work**\
**Track:** Shared · **Milestone:** M0\
**Start dependencies:** FRD-000

**Outcome.** Both surfaces have a trustworthy starting point and ownership map.

**Work.** Inspect actual served Player/Admin entrypoints, source boundaries, current runtime evidence, protected files, supported roles, existing tests and related PRs. Record the intended browser engines/devices/input classes and version support policy from actual classroom/product use. Capture representative working screens with synthetic data where available. Separate verified defects from suspected issues and proposals.

**Acceptance.** The baseline names the source SHA, browser/environment, routes, known gaps and existing protections. Player whole-shell replacement is checked against current code; Admin receives its own render/lifecycle assessment. Unavailable browser or hosted access is recorded, with independent design work allowed to continue.

**Required evidence.** Source ownership map, representative before images if available, runtime provenance and dependency register.

**Source anchors to inspect.** player-terminal/src/app.js; admin/v2/src/app.js; vercel.json

### FRD-002

**Complete the route, action, state and role inventory**\
**Track:** Shared · **Milestone:** M0\
**Start dependencies:** FRD-001

**Outcome.** No supported Player or Admin action disappears during redesign.

**Work.** Expand the 16 Player and 18 Admin route rows in this master into action-level entries. Include all nested Business workspaces, Contract submission/reward modes, authentication, first use, deep links, context changes, overlays and unavailable states. Map each action to a real read/command, permission, public reference, invalidation owner and verification evidence.

**Acceptance.** Every visible control and required journey has an owner and contract status. Existing, proposed, unavailable and unverified capabilities are explicit. Missing required contracts are linked to dependencies rather than implemented as mock success. The role/context matrix covers Student, authorized Staff, restricted Staff and administrative permissions as actually defined.

**Required evidence.** Completed inventory and a comparison against both route registries and installed handlers.

**Source anchors to inspect.** player-terminal/src/core/route-renderer.js; admin/v2/src/core/navigation-registry.js; player-terminal/src/api/

### FRD-003

**Resolve information architecture and visual compositions**\
**Track:** Shared · **Milestone:** M0\
**Start dependencies:** FRD-002, FRD-005

**Outcome.** Player has an economic strategy-game layout and Admin has a related, efficient teacher console.

**Work.** Use the design contract in this master to compose Player Dashboard/Market/story and Admin Overview/Players/Attendance/Contract review at ordinary laptop size and narrow width. Map navigation, current context, detail/back behavior and content hierarchy. Keep existing deep links or provide explicit compatibility.

**Acceptance.** Rendered references show actual representative content, long labels and required states. Admin and Player receive separate density decisions. A visual review records concrete findings and corrections; it does not claim owner approval unless the owner provided it. Continue reversible work under the established direction without repeated blanket confirmation.

**Required evidence.** Reference compositions, navigation/role map, visual review notes and decision records.

### FRD-004

**Specify tokens, typography, icons and original assets**\
**Track:** Shared · **Milestone:** M0\
**Start dependencies:** FRD-003

**Outcome.** Both surfaces have a coherent visual language and usable art assets.

**Work.** Map existing tokens to semantic color, spacing, typography, control, panel, focus and density rules. Establish one icon family. Inventory original or properly licensed country/company/item/portrait/story art, attribution, asset key, crop, dimensions, size budget, alternative text, fallback and version. Keep long English/Korean text readable.

**Acceptance.** A small real asset pack demonstrates Player story atmosphere and Admin clarity. No required instructions are embedded only in art. Missing media and reduced-motion behavior work. Working token values are reviewed in the rendered references before broad migration; component rules have one styling owner.

**Required evidence.** Token/asset manifest, rendered samples and checked typography/contrast/fallback behavior.

**Source anchors to inspect.** player-terminal/css/player-terminal-tokens.css; admin/v2/styles/tokens.css

### FRD-005

**Establish usable browser and visual evidence**\
**Track:** Shared · **Milestone:** M0\
**Start dependencies:** FRD-001

**Outcome.** Layout and visual claims can be verified on real rendered Admin and Player screens.

**Work.** Use the repository toolchain and existing browser suites; repair environment provisioning through the supported installation path if the pinned browser is missing. Start with current screens or deterministic fixtures so this environment task can precede the new design references. Establish stable screenshot comparison. Separate fixture rendering from real connected-command acceptance.

**Acceptance.** Both surfaces render in the declared browser support matrix; representative compatibility checks are distinct from the one pinned visual-baseline environment. Fonts, clock, data, viewport and animations are controlled for image comparisons. Baselines are inspected before acceptance. Missing executable/access is a concrete evidence blocker, never a source-test pass.

**Required evidence.** Pinned environment receipt, initial baseline samples, existing browser suite mapping and a demonstrated meaningful layout/visual check; new design acceptance follows FRD-003.

**Source anchors to inspect.** player-terminal/playwright.config.mjs; scripts/admin-v2-browser-smoke.mjs

### FRD-006

**Map API compatibility and backend dependencies**\
**Track:** Shared · **Milestone:** M0\
**Start dependencies:** FRD-002

**Outcome.** The redesign has explicit data/action contracts and avoids duplicating ongoing backend work.

**Work.** Fill the dependency register for paid Crafting identity, actual Admin loan notices, FX/workforce freshness, decimal precision, supported skills, Campaign audiences, message reply availability, refund ownership, realtime admission and Chronicle reads. For any new contract, name domain owner, permission, public IDs, shape, failure semantics, compatibility and consumers.

**Acceptance.** Existing PRs remain the owners of their capabilities. A backend defect cannot be hidden behind a polished UI. Contract changes are bounded and backward-compatible where required; migration/release implications are recorded separately. Unrelated design work continues while a dependency is blocked.

**Required evidence.** Public contract/capability matrix with owning roadmap/PR links and consumer tests planned for each changed contract.

### FRD-010

**Build the shared control and state catalogue**\
**Track:** Shared · **Milestone:** M1\
**Start dependencies:** FRD-003, FRD-004

**Outcome.** Controls, forms and status states behave consistently across Admin and Player.

**Work.** Implement or consolidate buttons, icon buttons, inputs, selects, numeric controls, tabs, badges, menus, tooltips, validation summaries, pagination, skeletons, empty/error/stale/unavailable states and pending/success feedback. Reuse existing components where they meet the contract; maintain public action hooks.

**Acceptance.** Catalogue examples cover long content, keyboard, touch, disabled/pending/focus states and both density variants. Required meaning never relies only on color or hover. Validation associates errors with fields. No broad selector unintentionally changes another surface.

**Required evidence.** Rendered catalogue and focused component/browser evidence; required repository gates at tranche closure.

### FRD-011

**Build responsive layout primitives and assign CSS ownership**\
**Track:** Shared · **Milestone:** M1\
**Start dependencies:** FRD-004, FRD-010

**Outcome.** Panels, forms, tables and dialogs fit their content and available space predictably.

**Work.** Consolidate page frames, headings, action bars, cards, tables/row details, filters, drawers and local scroll regions. Migrate a component at a time from recovery overrides to a single owner. Preserve map-specific behavior and separate styling hooks from action hooks.

**Acceptance.** The responsive contract below holds at wide, laptop, constrained, narrow, short-height and enlarged-text cases. Required text/actions are reachable. No document-wide horizontal overflow is hidden to conceal a defect. No broad CSS replacement is accepted without affected-consumer checks.

**Required evidence.** Computed layout/overflow and keyboard evidence plus reviewed images for Player and Admin consumers.

**Source anchors to inspect.** player-terminal/css/; admin/v2/styles/; player-terminal/index.html

### FRD-012

**Separate Player shell mounting from data rendering**\
**Track:** Player · **Milestone:** M1\
**Start dependencies:** FRD-002, FRD-010, FRD-011, FRD-014

**Outcome.** Routine data changes preserve the mounted Player frame and unaffected work.

**Work.** Separate shell mount, route mount and component updates. Introduce bounded subscriptions using the existing state/read-model architecture. Keep filters, selected entity/range, drafts and command review outside replaceable response objects. Preserve data-player action hooks, lifecycle, focus, session epochs and the existing live-status-only optimization.

**Acceptance.** A real quote/history change does not replace shell/navigation/unrelated forms or overlays. Node identity, focus, selection, scroll and drafts survive updates. Route exit disposes listeners/subscriptions. A failed widget leaves the shell and other usable content intact.

**Required evidence.** Mounted node-identity/state-preservation test, relevant render regressions and route cleanup evidence.

**Source anchors to inspect.** player-terminal/src/app.js; player-terminal/src/core/terminal-render-subscription.js; player-terminal/src/realtime/live-status-presenter.js

### FRD-013

**Strengthen Admin refresh, containment and class lifecycles**\
**Track:** Admin · **Milestone:** M1\
**Start dependencies:** FRD-002, FRD-010, FRD-011, FRD-014

**Outcome.** Admin updates preserve operational work and cannot mix selected classes.

**Work.** Audit each Admin route controller before changing its renderer. Add local exception containment and targeted updates only where needed. Preserve injected API clients and permission boundaries. Bind query/command context to the class and entity under review; cancel or fence retired requests and subscriptions.

**Acceptance.** Notice/count updates preserve roster filters, selected player, review position and drafts. Late results from a prior class cannot appear in the new class. A failed route leaves navigation and a useful recovery action. A pending command is never retargeted by a class switch.

**Required evidence.** Mounted class-switch/late-response tests, representative form/review preservation and route-failure recovery.

**Source anchors to inspect.** admin/v2/src/app.js; admin/v2/src/app-controllers.js; admin/v2/src/components/AdminRouteBoundary.js

### FRD-014

**Reconcile resource ownership, freshness and invalidation**\
**Track:** Shared · **Milestone:** M1\
**Start dependencies:** FRD-002, FRD-006

**Outcome.** Every relevant update reaches the correct view through one controlled resource owner.

**Work.** Map route reads, commands, invalidations and specialized refresh paths for both surfaces. Reconcile bankingFx/businessWorkforce with the existing follow-up owner. Define resource keys, scope/epoch, change comparison, cancellation, in-flight deduplication and disposers. Registration alone must not put every resource on frequent polling.

**Acceptance.** A background FX/workforce change appears in the active supported view within its stated budget. Older responses cannot overwrite newer context. Empty, missing, stale and failed data remain distinct. Mutations refresh their proven dependents without global refetching; no duplicate timers/listeners are created.

**Required evidence.** Existing freshness/order/Banking ownership tests and mounted asynchronous value changes on relevant Player/Admin views.

**Source anchors to inspect.** player-terminal/src/api/resource-plan.js; player-terminal/src/api/freshness.js; player-terminal/src/realtime/player-invalidation-controller.js

### FRD-015

**Coordinate overlays, drafts, focus and attention**\
**Track:** Shared · **Milestone:** M1\
**Start dependencies:** FRD-010, FRD-011, FRD-012, FRD-013

**Outcome.** Dialogs and events never destroy unfinished Player or Admin work.

**Work.** Define per-application overlay ownership, priority, safe opening, dismissal, expiry and focus return. Coordinate story decisions, purchase reviews, Admin review/edit dialogs, drawers, menus and toasts. Preserve drafts and unsaved-change handling; shared components must not become one privileged cross-application singleton.

**Acceptance.** Only the intended blocking overlay is active. Incoming events do not replace a review or pending action. Keyboard focus remains inside a modal and returns logically. Safe close/Escape does not submit, acknowledge or select a story choice implicitly. All actions remain reachable on short screens.

**Required evidence.** Purchase-plus-event and Admin-edit-plus-notice browser scenarios, keyboard/short-height checks and draft recovery.

### FRD-016

**Unify precise values, time, language and data meaning**\
**Track:** Shared · **Milestone:** M1\
**Start dependencies:** FRD-006, FRD-010

**Outcome.** Money, dates, identifiers and unavailable values mean the same thing across both applications.

**Work.** Use explicit currency/unit/precision and posted/held/available meanings. Retain exact decimal strings or the approved exact representation. Separate stored time, class timezone and presentation. Use public player/card references, supported translation/fallback patterns and safe user-facing errors.

**Acceptance.** Unknown is not zero; valuation is not spendable cash. Large amounts and small FX values remain truthful. A decimal DTO loss is tracked with its backend owner rather than cosmetically rounded away. Deadlines and scan times agree across Admin and Player; long Korean/English names fit.

**Required evidence.** Existing formatter/DTO cases plus real screen checks for large, zero, missing and multi-currency values.

### FRD-017

**Create contextual inspectors and entity navigation**\
**Track:** Shared · **Milestone:** M1\
**Start dependencies:** FRD-010, FRD-011, FRD-012, FRD-013, FRD-016

**Outcome.** Players and teachers can inspect rich information without losing their task.

**Work.** Create reusable patterns for company, country, item, recipe, account, contract, skill, player and event details. Compose existing authorized reads. Use side panel on wide screens and drawer/detail view on narrow screens. Define public links, loading/error locality and return behavior.

**Acceptance.** Details expose summary, requirements/relationships and supported history. Important information is accessible without hover. Close/back restores route, selection and focus. Class/player permissions and hidden narrative information remain enforced. Missing fields receive honest states.

**Required evidence.** Representative Player item/company and Admin player/account inspector journeys across sizes.

### FRD-020

**Connect selected-asset history and preserve trade review**\
**Track:** Player · **Milestone:** M2\
**Start dependencies:** FRD-006, FRD-012, FRD-014, FRD-016

**Outcome.** The selected graph is current and a prepared trade remains stable during updates.

**Work.** Give asset detail/history one explicit owner for selection, range, refresh and observation merge. Keep UI range/selection outside response data. Distinguish changing displayed quote from immutable reviewed quantity, funding, price and expiry; reuse existing re-quote and authoritative reconciliation.

**Acceptance.** Selecting A then B cannot let late A data overwrite B. Quote-directory refresh is not mistaken for history refresh. Valid points merge once; invalid, duplicate, undated and gap cases remain truthful. Live updates never silently rewrite reviewed trade terms. Committed success remains success if follow-up refresh fails.

**Required evidence.** Existing history/order tests, mounted selection/range races and quote change during review.

**Source anchors to inspect.** player-terminal/src/api/market-read-model.js; player-terminal/src/features/market/price-history.js; player-terminal/src/features/market/market-order-flow.js

### FRD-021

**Qualify the realtime transport and admission contract**\
**Track:** Shared · **Milestone:** M3\
**Start dependencies:** FRD-001, FRD-006, FRD-014, FRD-020

**Outcome.** An explicit, supportable connection contract delivers only authorized updates.

**Work.** Evaluate the existing stock publisher and managed private Broadcast first. Verify Player/Staff session integration, active-game admission, public asset IDs, topic separation, expiry/revocation, event ordering scope and snapshot handover. Check hosting limits/costs. A dedicated SSE endpoint is an alternative only with a streaming-capable path; the current JSON-buffering BFF cannot relay it unchanged.

**Acceptance.** Decision record names chosen transport and measured/configured cadence, owners and compatibility. Public market events contain no private holdings, reasoning or hidden branches. Snapshot watermark/sequence semantics are defined rather than inferred from a nullable field. Any decision to retain polling must explain how it meets required freshness and request budgets; no unmeasured latency promise.

**Required evidence.** Contract review, supported-host/auth evidence and valid/invalid admission cases for any changed endpoint.

**Source anchors to inspect.** backend/src/domains/game-realtime/; backend/src/platform/supabase/supabaseRealtimeBroadcastTransport.ts; api/_player-bff-proxy.js

### FRD-022

**Implement the chosen authorized update transport**\
**Track:** Shared · **Milestone:** M3\
**Start dependencies:** FRD-021

**Outcome.** The browser receives normalized updates through a replaceable transport adapter.

**Work.** For a push decision, implement one logical authorized connection per active application/session/game context, multiplex consumers and reuse committed-event publication. For a qualified polling decision, implement one coordinated scoped-read scheduler with deduplication and visibility/route control. Both normalize and validate data through the resource owner while preserving the existing authentication boundary and private projections.

**Acceptance.** Updates cannot cross game or role boundaries. Logout, expiry, revocation and context switch retire old connections or reads. Duplicate mounts do not multiply work. Validate schema/version, scope, public identifiers and required values before publication; malformed or unsupported input cannot partially mutate the store or crash a subscriber. Any new server admission/schema work follows its bounded contract and tests.

**Required evidence.** Chosen-adapter tests plus real authorized delivery/read evidence in staging on the exact candidate; no fixture-only live claim.

### FRD-023

**Handle handover, reconnect, gaps and bounded refresh**\
**Track:** Shared · **Milestone:** M3\
**Start dependencies:** FRD-022, FRD-012, FRD-013

**Outcome.** Missed or repeated events recover without stale state or request storms.

**Work.** For push, implement race-safe snapshot/subscription handover, ordering-domain deduplication, gap reconciliation, backoff/jitter and slower fallback. For polling, prove deduplicated scoped reads, freshness budgets, backoff, visibility/route control and stale-response rejection. Both coalesce invalidations and retire old work. Repeated invalid/unsupported payloads use bounded diagnostics/reconciliation, never a refetch or reconnect storm.

**Acceptance.** Delayed, repeated, missing or older data converges to authoritative state under the chosen adapter. Push publication loss is repaired by bounded reads; polling does not imply a nonexistent event stream. Neither reconnection nor retries multiply work. Both surfaces retain interaction state; old class/session data cannot repaint a new context. Freshness/degraded status is visible and truthful.

**Required evidence.** Fault-injection integration cases and measured network traces for visible, hidden, reconnecting and idle states.

### FRD-024

**Finish truthful responsive charts and market widgets**\
**Track:** Shared · **Milestone:** M2\
**Start dependencies:** FRD-011, FRD-016, FRD-017, FRD-020

**Outcome.** Market graphs and numeric widgets are useful, readable and stable on both surfaces.

**Work.** Provide company identity, price/currency, defined comparison period, real time axis, supported ranges, cursor/observation detail and an accessible data alternative. Preserve history exploration and optional follow-latest behavior. Add news markers only with truthful time/cause semantics. Keep Admin monitoring read-only.

**Acceptance.** Resize changes geometry/labels without changing observations or resetting range. Missing history/gaps/one-point/zero/archive cases remain honest. Reconcile requested candles/OHLC, comparison, prior-close and crosshair/range features with accepted scope and retained data; required features with missing contracts become dependencies rather than silently optional. Never invent observations or volume. New ticks affect only relevant widgets; reduced motion is respected.

**Required evidence.** Shared chart model/browser checks and reviewed Player/Admin chart states with real supported history.

### FRD-030

**Define narrative presentation and capability ownership**\
**Track:** Shared · **Milestone:** M2\
**Start dependencies:** FRD-002, FRD-004, FRD-006

**Outcome.** Each event type has a real domain owner, presentation model and supported action.

**Work.** Map Story deliveries, Contracts choices/reasoning, News and Campaign effects separately. Specify context, scene/media keys, title/body, option IDs/version, requirements, deadline/no-response behavior, known/estimated/unknown effects and safe public entity links. Reuse authored content without assuming draft life/war mechanics are implemented.

**Acceptance.** Acknowledge/dismiss is distinct from choosing. Campaign unsupported kinds remain unsupported unless separately implemented. Missing media mappings and choice metadata are named dependencies. The model never discloses hidden branches or permits the browser to choose economic results.

**Required evidence.** Versioned presentation contract, event-to-owner matrix and one real supported reference event.

**Source anchors to inspect.** player-terminal/src/features/notifications/story-delivery-flow.js; backend/src/domains/campaign/contracts/campaignRuntimeContracts.ts; docs/seed-content/04-narrative-system-and-story-state.md

### FRD-031

**Deliver and queue events for active Player sessions**\
**Track:** Player · **Milestone:** M2\
**Start dependencies:** FRD-014, FRD-015, FRD-030

**Outcome.** A player already in the game receives relevant events at a safe point.

**Work.** Provide an explicit delivery/invalidation path using currently qualified transport, then integrate the chosen qualified update adapter after FRD-023. Reconcile bounded batches, backlog paging, unread/acknowledged/decided states, prerequisites and chronology. Preserve required events across reload/reconnect; avoid newest-first ordering overriding narrative dependencies.

**Acceptance.** A real delivery reaches an active session without a new login. Duplicate delivery does not create duplicate popups. A pending purchase or decision is preserved. Expired/required/optional events follow defined policy. A local popup never pretends to pause the shared simulation.

**Required evidence.** Connected active-session arrival, interruption, catch-up and chronology tests; final chosen-adapter integration recorded before program closure.

### FRD-032

**Build illustrated briefing, decision and outcome panels**\
**Track:** Player · **Milestone:** M2\
**Start dependencies:** FRD-010, FRD-011, FRD-015, FRD-016, FRD-017, FRD-030, FRD-031

**Outcome.** Story content feels like a strategy-game decision and produces an authoritative outcome.

**Work.** Build scene/context, readable narrative, two-to-four authored options where applicable, requirements, effects, deadline and choice review. Integrate the existing Contracts command, reasoning and revision path. Handle stale option versions, changed requirements, pending, rejection, uncertain response and committed results.

**Acceptance.** The submitted choice is exactly the supported choice reviewed. Required conditions are server-checked. Duplicate activation cannot repeat effects. Media failure does not block reading/choice. Teacher-requested reasoning revision does not reverse or re-execute the committed decision. The result survives reload.

**Required evidence.** Connected decision success/rejection/retry, keyboard/focus/media fallback and desktop/narrow/short-height visual evidence.

### FRD-033

**Provide a durable Chronicle and active-effect detail**\
**Track:** Shared · **Milestone:** M2\
**Start dependencies:** FRD-006, FRD-030, FRD-032

**Outcome.** Players can revisit recorded choices and consequences; staff can inspect authorized outcomes.

**Work.** Compose existing durable records through a scoped paginated history contract. Add missing read/API support only where needed. Show event, occurrence/decision time, chosen option, confirmed outcome, related entities, unresolved obligations and supported ongoing effect/expiry. Separate unread attention from history.

**Acceptance.** History survives reload and a new session/device. Bind each record to an immutable authored/presentation version or sufficient stored snapshot of reviewed options/terms; later content edits cannot rewrite an earlier decision's meaning. Missing historical media uses a safe fallback. Replay never reapplies money, items, rewards or effects. Pagination retains unresolved decisions; revisions preserve original outcomes. Staff access remains scoped.

**Required evidence.** Durable backend/read tests, two-session history/replay journey and Player/Admin record inspection.

### FRD-034

**Connect teacher event controls, delivery and review**\
**Track:** Admin · **Milestone:** M3\
**Start dependencies:** FRD-006, FRD-013, FRD-015, FRD-017, FRD-030, FRD-033, FRD-207, FRD-213, FRD-214

**Outcome.** Teachers can understand delivery, decisions and review status through supported operations.

**Work.** Connect class/player context across Contracts, World Management, News/Event Monitor and Chronicle detail. Expose actual publication, delivery, pending decision, failure, completed result and reasoning review separately. Provide authoring/publishing only through supported owners; record any minimum missing authoring contract as a backend dependency.

**Acceptance.** A delivered event is not labeled decided. Counts, detail and review state reconcile after a committed action. Class switch fences late data. Unsupported Campaign actions/audiences are rejected before activation. Teacher review never rewrites a committed economic choice.

**Required evidence.** Real teacher-to-player event/review journey and permission/class-isolation evidence; connected action availability matrix.

### FRD-035

**Complete authored media, copy and chapter presentation**\
**Track:** Shared · **Milestone:** M3\
**Start dependencies:** FRD-004, FRD-030, FRD-032, FRD-033

**Outcome.** Existing in-scope narrative content has consistent, original presentation and understandable economic language.

**Work.** Inventory approved authored events/chapters and required scene, portrait, crest and fallback assets. First finish a small representative pack, then cover the agreed executable content set. Validate text length, option clarity, labels, speaker/context and economic explanations. Preserve deferred AI NPC scope.

**Acceptance.** Every in-scope playable event resolves its assets and supported options or has a deliberate usable fallback. Content revisions preserve historical choice/presentation meaning for Chronicle records. No placeholder promise stands in for an effect. Non-executable content is tracked explicitly; new life/war/NPC systems are not silently absorbed. Long content fits both surfaces where shown.

**Required evidence.** Content/asset manifest completeness, representative chapter review and media-failure/long-content checks.

### FRD-100

**Player access, game context and first-session/resume flow**\
**Track:** Player · **Milestone:** M1\
**Start dependencies:** FRD-010, FRD-011, FRD-012, FRD-014, FRD-016

**Outcome.** New and returning players enter the correct game and recover safely from session changes.

**Work.** Redesign current login/join/credential states, required arrival/onboarding, loading and resume, logout, expiry, supported recovery and denied access. Keep game code, mutable public Player ID/card and separate Access Code meanings accurate. Preserve mobile keyboard focus and server-derived identity; do not invent unsupported self-service recovery.

**Acceptance.** First-time and returning journeys reach the correct authorized workspace. Expired/invalid credentials have usable errors. Session/game change disposes stale private state and requests. Recovery does not replay a committed command. No internal UUID or privileged credential appears in the browser UI.

**Required evidence.** Real entrypoint/session tests plus first-session, return, denied/expired and narrow-layout browser journeys.

### FRD-101

**Player Dashboard**\
**Track:** Player · **Milestone:** M2\
**Start dependencies:** FRD-100, FRD-017

**Outcome.** A command view of current resources, objectives, attention and recent outcomes.

**Work.** Use a clear primary objective/next-action area, a compact resource summary and grouped due work. Show only actually supplied financial, Simulation/Assignment or progression summaries, with their meaning and freshness. Keep optional/unconfigured panels distinct from required-core failures.

**Acceptance.** Each actionable summary opens its exact destination. New-player/empty states guide the next supported action. Unavailable optional data does not become zero or disable unrelated content; background updates preserve the workspace.

**Required evidence.** Affected mounted Player journey, applicable command/model regressions, responsive states and an exact-source visual review; use the common completion rule.

**Source anchors to inspect.** player-terminal/src/core/route-renderer.js; player-terminal/src/pages/; player-terminal/src/features/

**FRD-101 Dashboard Contracts states.** Existing Dashboard owner change `5c70dca48` reconciled as local `f07de34e0` on merged `3718c626a`. The Dashboard distinguishes loading, unavailable, disabled and an authoritative empty list using the established Contracts state. Thirty focused source checks and all 12 mounted Chromium desktop and mobile cases passed. Hosted and signed-in acceptance remain open.

### FRD-102

**Player World**\
**Track:** Player · **Milestone:** M4\
**Start dependencies:** FRD-100, FRD-015, FRD-017

**Outcome.** A navigable world with country context, supported travel and arrival decisions.

**Work.** Preserve interactive map pan/zoom/selection and use an inspector for country, current location, macro statistics, supported effects, travel quote, residency and recovery. Clearly separate world narrative from measured/current economic data. Keep real-time simulation semantics.

**Acceptance.** Location/detail/back preserve map state. Travel terms and funding are reviewed before a supported command; receipt and new location reconcile. Restricted travel/immigration/recovery and missing stats are understandable. Map controls work at narrow width and do not obstruct ordinary content.

**Required evidence.** Affected mounted Player journey, applicable command/model regressions, responsive states and an exact-source visual review; use the common completion rule.

**Source anchors to inspect.** player-terminal/src/core/route-renderer.js; player-terminal/src/pages/; player-terminal/src/features/

### FRD-103

**Player News**\
**Track:** Player · **Milestone:** M4\
**Start dependencies:** FRD-100, FRD-017

**Outcome.** Readable news connects world developments to useful entity information.

**Work.** Build a chronological/filterable list, article/briefing detail, affected country/company links and related records. Preserve reading position. Distinguish publication time, freshness and recorded causal effects; expose supported analysis without overstating certainty.

**Acceptance.** Filtering, opening and returning retain context. News links resolve to public authorized entities. Timing alone is not labeled causation. Empty, failed and unavailable feeds have different states; long article content and imagery fit.

**Required evidence.** Affected mounted Player journey, applicable command/model regressions, responsive states and an exact-source visual review; use the common completion rule.

**Source anchors to inspect.** player-terminal/src/core/route-renderer.js; player-terminal/src/pages/; player-terminal/src/features/

### FRD-104

**Player Market**\
**Track:** Player · **Milestone:** M2\
**Start dependencies:** FRD-100, FRD-020, FRD-024

**Outcome.** A complete investor workspace with real history, relevant context and safe trading.

**Work.** Compose asset search/type filters and supported watchlist, selected asset, chart, relevant holdings/news and trade entry/review. Use tabs or deliberate stacking at narrow widths. Integrate the qualified live adapter after FRD-023 without changing component contracts.

**Acceptance.** Selected asset/range, filters, inputs and scroll survive updates and resize. A live-changing sort is explicit; actionable rows do not unexpectedly move under the pointer. Trade review/re-quote/receipt are connected. Unsupported chart controls are not shown as functioning.

**Required evidence.** Affected mounted Player journey, applicable command/model regressions, responsive states and an exact-source visual review; use the common completion rule.

**Source anchors to inspect.** player-terminal/src/core/route-renderer.js; player-terminal/src/pages/; player-terminal/src/features/

### FRD-105

**Player Portfolio**\
**Track:** Player · **Milestone:** M4\
**Start dependencies:** FRD-100, FRD-016, FRD-020

**Outcome.** Holdings, valuation and supported performance information are understandable.

**Work.** Show positions and totals with their currencies, valuation basis and freshness. Provide position detail and links to instruments/transactions. Differentiate realized results, unrealized estimates and unsupported/missing cost basis. Reuse quote subscriptions for derived valuation.

**Acceptance.** Positions and cash change only after authoritative results/reads. New prices may update valuation without suggesting a completed trade or profit realization. Empty holdings and partial reads are honest. Totals identify whether they cover all or only loaded data.

**Required evidence.** Affected mounted Player journey, applicable command/model regressions, responsive states and an exact-source visual review; use the common completion rule.

**Source anchors to inspect.** player-terminal/src/core/route-renderer.js; player-terminal/src/pages/; player-terminal/src/features/

**FRD-105 merged-base Portfolio availability.** Local runtime `85485ec94` on `3718c626a` reconciles retained Portfolio owners `cc99ae420` and `cc68cff81`. Holdings stay readable when Market is unavailable. A failed holdings read shows unavailable instead of a measured zero. Five source checks and ten mounted Chromium desktop and mobile cases passed. Exact signed-in Market-to-Portfolio readback and hosted acceptance remain open.

### FRD-106

**Player Banking**\
**Track:** Player · **Milestone:** M4\
**Start dependencies:** FRD-100, FRD-014, FRD-016, FRD-017

**Outcome.** Players can understand accounts and complete supported transfer and FX flows.

**Work.** Group accounts by currency and distinguish posted/held/available funds. Build account history/export, transfer review, FX quote/order/cancellation and status detail with terms, fees and expiry. Coordinate exact-decimal DTO and FX freshness dependencies.

**Acceptance.** Source/destination/amount/currency remain clear through review. Background settlement updates relevant views without erasing inputs. Stale/expired quote and ambiguous response recover through authority. No display conversion silently loses supported precision or treats unavailable funds as zero.

**Required evidence.** Affected mounted Player journey, applicable command/model regressions, responsive states and an exact-source visual review; use the common completion rule.

**Source anchors to inspect.** player-terminal/src/core/route-renderer.js; player-terminal/src/pages/; player-terminal/src/features/

### FRD-107

**Player Loans**\
**Track:** Player · **Milestone:** M4\
**Start dependencies:** FRD-100, FRD-015, FRD-017

**Outcome.** Players can inspect loan terms, apply, follow review and manage supported repayment.

**Work.** Separate application discovery/eligibility, reviewed terms, pending decision, existing obligations and repayment history. Explain due dates, fees and status using existing contracts. Link a teacher decision to the actual application and obligation.

**Acceptance.** Application, approval/decline and repayment outcomes match authoritative state. Repeated activation or uncertain response cannot imply duplicate borrowing/payment. Empty, unavailable and restricted lending are distinct. Updating status preserves the player's current detail.

**Required evidence.** Affected mounted Player journey, applicable command/model regressions, responsive states and an exact-source visual review; use the common completion rule.

**Source anchors to inspect.** player-terminal/src/core/route-renderer.js; player-terminal/src/pages/; player-terminal/src/features/

### FRD-108

**Player Contracts**\
**Track:** Player · **Milestone:** M4\
**Start dependencies:** FRD-100, FRD-015, FRD-017

**Additional closure dependencies:** FRD-032. Independent work may start before these close; parent acceptance must include them.

**Outcome.** Assignments, narrative choices, submissions and feedback form complete workflows.

**Work.** Deliver two recorded acceptance slices: core Contract discovery/materials/submission/feedback may proceed under the start dependencies; narrative choices/reasoning integrate FRD-032 before parent closure. Inventory every actually supported text/file/form/quiz/manual mode rather than promising all from a label. Preserve terms/rewards, deadlines, drafts and canonical decision records.

**Acceptance.** Deadlines and rewards agree with Admin. Upload limits/failures, if supported, are explained. A submission is shown accepted only after authority confirms it. A reasoning revision preserves the committed choice/outcome. Materials, feedback and return navigation remain reachable on short/narrow screens.

**Required evidence.** Affected mounted Player journey, applicable command/model regressions, responsive states and an exact-source visual review; use the common completion rule.

**Source anchors to inspect.** player-terminal/src/core/route-renderer.js; player-terminal/src/pages/; player-terminal/src/features/

### FRD-109

**Player Business**\
**Track:** Player · **Milestone:** M4\
**Start dependencies:** FRD-100, FRD-014, FRD-017

**Outcome.** Business information and supported operations connect into a coherent workspace.

**Work.** Retain the merged composition owner. Cover formation/overview, procurement/stockroom, equipment/workforce, manufacturing, offers, treasury/reports and governance as supported. Split implementation into explicit child tasks before editing large independent subworkspaces; retain this parent acceptance. Show input → operation → output → sale relationships and actual constraints.

**Acceptance.** Every supported subworkspace is inventoried and reachable. A disabled operation explains its real blocker. Background workforce/period/manufacturing changes appear through correct freshness. Personal and business funds are distinct. No new duplicate router or HTML-splicing composer is introduced.

**Required evidence.** Affected mounted Player journey, applicable command/model regressions, responsive states and an exact-source visual review; use the common completion rule.

**Source anchors to inspect.** player-terminal/src/core/route-renderer.js; player-terminal/src/pages/; player-terminal/src/features/

### FRD-110

**Player Crafting**\
**Track:** Player · **Milestone:** M4\
**Start dependencies:** FRD-100, FRD-017

**Outcome.** Recipes, requirements, jobs and results are clear and connected to inventory.

**Work.** Provide recipe/ingredient inspection, shortage and paid-material context, supported start/cancel/job timing/claim controls, and resulting inventory/progression. Coordinate the existing paid-ingredient identity owner; do not repair item identity with display-name matching.

**Acceptance.** A paid canonical ingredient unlocks the intended recipe in the connected qualifying journey. Start/claim uses the existing authoritative flow; retries do not duplicate output or XP. Timers are truthful displays, and background completion does not rebuild unrelated work. Blocked/unsupported recipes are explained.

**Required evidence.** Affected mounted Player journey, applicable command/model regressions, responsive states and an exact-source visual review; use the common completion rule.

**Source anchors to inspect.** player-terminal/src/core/route-renderer.js; player-terminal/src/pages/; player-terminal/src/features/

### FRD-111

**Player Store**\
**Track:** Player · **Milestone:** M4\
**Start dependencies:** FRD-100, FRD-015, FRD-017

**Outcome.** A complete item discovery, purchase review and receipt flow.

**Work.** Build category/search/filter patterns, item imagery and detail, stock/availability, quantity, affordability, supported funding and quote review. Reuse canonical item public references. Provide an authoritative receipt and links to inventory or relevant recipes.

**Acceptance.** Price, currency, quantity, fees and funding agree throughout the flow. Price/stock changes during review produce the correct revalidation. Rejection never looks successful; committed success survives a failed follow-up refresh. A purchased item appears through the real inventory model.

**Required evidence.** Affected mounted Player journey, applicable command/model regressions, responsive states and an exact-source visual review; use the common completion rule.

**Source anchors to inspect.** player-terminal/src/core/route-renderer.js; player-terminal/src/pages/; player-terminal/src/features/

### FRD-112

**Player Marketplace**\
**Track:** Player · **Milestone:** M4\
**Start dependencies:** FRD-100, FRD-015, FRD-017

**Outcome.** Listings, seller context, supported trading and disputes are coherent.

**Work.** Cover browsing/filtering, listing detail, supported create/manage/cancel operations, purchase review, settlement/receipt and supported dispute initiation. Preserve availability/lifecycle restrictions and existing reservation/funding owners.

**Acceptance.** Stale listings and changed availability recover honestly. Supported seller and buyer actions reconcile their lists and inventories. A confirmed settlement occurs once. Dispute/refund UI does not imply an unsupported reversal policy or bypass canonical inventory ownership.

**Required evidence.** Affected mounted Player journey, applicable command/model regressions, responsive states and an exact-source visual review; use the common completion rule.

**Source anchors to inspect.** player-terminal/src/core/route-renderer.js; player-terminal/src/pages/; player-terminal/src/features/

### FRD-113

**Player Inventory**\
**Track:** Player · **Milestone:** M4\
**Start dependencies:** FRD-100, FRD-017

**Outcome.** Owned items and their supported uses are easy to inspect.

**Work.** Provide search/type filters, item detail, available/reserved quantities, acquisition/context and supported use/equip/redemption/salvage actions. Link relevant recipes, contracts and commerce views. Use one consistent item icon/name/reference mapping.

**Acceptance.** Store, Crafting, Marketplace and Contracts outcomes agree with actual quantities. Unsupported uses are explicit. A reserved amount is not presented as freely spendable. Rejected actions preserve true inventory; large collections and long labels remain usable.

**Required evidence.** Affected mounted Player journey, applicable command/model regressions, responsive states and an exact-source visual review; use the common completion rule.

**Source anchors to inspect.** player-terminal/src/core/route-renderer.js; player-terminal/src/pages/; player-terminal/src/features/

### FRD-114

**Player Messages**\
**Track:** Player · **Milestone:** M4\
**Start dependencies:** FRD-100, FRD-014, FRD-015

**Outcome.** Friendship, threads, unread state and messaging are clear and recoverable.

**Work.** Cover friend discovery/request/accept/removal, thread search/history, compose/send/reply, drafts and permitted attachments. Reconcile reply availability with current friendship/policy, preserving historical readability. Do not implement global refresh for unread changes.

**Acceptance.** Removal by either participant disables unsupported replies while keeping allowed history readable. A racing stale send is still denied by the server. Accepted messages appear once; failures retain a useful draft. Switching game/session cannot retain another context's private threads.

**Required evidence.** Affected mounted Player journey, applicable command/model regressions, responsive states and an exact-source visual review; use the common completion rule.

**Source anchors to inspect.** player-terminal/src/core/route-renderer.js; player-terminal/src/pages/; player-terminal/src/features/

### FRD-115

**Player Profile**\
**Track:** Player · **Milestone:** M4\
**Start dependencies:** FRD-100, FRD-016

**Outcome.** Player identity, preferences and supported edits are understandable.

**Work.** Present player-facing identity, game/account context and supported profile/preferences or credential actions. Distinguish editable card/Player ID from immutable internal ownership and Access Code. Explain read-only fields and relevant permissions.

**Acceptance.** Every editable control maps to an actual supported command. Validation, pending, saved and failed states are accurate. Unsaved edits survive recoverable failures. Internal UUIDs or backend diagnostics never replace user-facing identity.

**Required evidence.** Affected mounted Player journey, applicable command/model regressions, responsive states and an exact-source visual review; use the common completion rule.

**Source anchors to inspect.** player-terminal/src/core/route-renderer.js; player-terminal/src/pages/; player-terminal/src/features/

**18 December 2026 local Attendance follow-up for FRD-301.** Source tree `65fc1e63cbd128dd648c3e6e6a2f8a956b0d9f97` follows the paired candidate's scanner recovery head `85a2e9fa899bd448d19a28820b81546dafdbcc41`. Reconciled the existing Profile projection from `ce0ccf3087b513b0780c105ed26d5b20b2bb7cdb` and `a4610a6f4acbadb25ad946cd973e226e61bf1e72`. The existing Player bootstrap reads the selected class day and the authenticated Player's own attendance. Profile presents the mark and recorded time in the class timezone, separates an empty day from a failed read, and identifies a recent check-in stored against a different day. An explicit refresh uses the existing account control. No endpoint, write, RPC or migration was added.

- 23 Player bootstrap/attendance/currency cases and 26 focused Player Node checks passed. Player and Classroom Edge typechecks passed. The attendance tests include server-derived class and Player scope, invalid/expired/revoked session boundaries, read failure, and redaction of internal IDs and notes.
- Nine mounted Chromium Profile cases passed, with the duplicate desktop tablet combination skipped. The Attendance cases at 320, 768 and 1024 CSS px covered a refresh from an empty day to a recorded mark, timezone display, a mark without a timestamp, an unavailable read, cross-date check-in, 200% text, and keyboard focus. UI-COPY-AUDIT-01 covered the recorded, absent-data and unavailable wording.
- FRD-301 still requires a real staff scan to appear in the Player Profile and its reward in Banking on the same certified two-class candidate. The Player Profile fixture supplies synthetic HTTP results. Existing Profile and attendance ownership stays in place.

### FRD-116

**Player Progression**\
**Track:** Player · **Milestone:** M4\
**Start dependencies:** FRD-100, FRD-017

**Outcome.** Progress, rewards and skill benefits are truthful and connected to gameplay.

**Work.** Show XP, level, earned/unclaimed rewards, prerequisite paths, achievements and supported skill effects. Coordinate the existing skill-consumer availability work. Give each enabled benefit an inspectable description and link to the supported owning activity.

**Acceptance.** Unsupported benefits cannot consume points while promising an effect that does not exist. Earned records and committed awards are preserved. The proven Crafting/Workshop loop remains intact. Locked, available, earned and unavailable states are distinct and readable.

**Required evidence.** Affected mounted Player journey, applicable command/model regressions, responsive states and an exact-source visual review; use the common completion rule.

**Source anchors to inspect.** player-terminal/src/core/route-renderer.js; player-terminal/src/pages/; player-terminal/src/features/

### FRD-117

**Player navigation, deep links and contextual help**\
**Track:** Player · **Milestone:** M4\
**Start dependencies:** FRD-100, FRD-017

**Outcome.** Players can reach and understand every authorized area without losing context.

**Work.** Finish grouped navigation, collapsed/mobile menu, active-location cues, supported deep links, back/return and keyboard shortcuts/help. Add short economic explanations and link to details at the point of need. Preserve existing route URLs or provide compatible redirects.

**Acceptance.** All 16 route entries remain discoverable where authorized. Refresh/deep-link restores a valid context; invalid/forbidden targets explain recovery. Help uses actual actions and current screenshots/text when supplied. Mobile navigation does not trap focus or cover the active action.

**Required evidence.** All-route navigation smoke, deep-link/invalid-route cases, keyboard and mobile-menu visual review.

**18 December 2026 mobile shell checkpoint.** Local mobile navigation receipt records the before/after label clipping at 320 CSS px and 200% root text. The normal Player preview entry point retains all five buttons, active state, More focus restoration and direct access to all 16 routes. The mobile bar makes a second text row when available space is too narrow for full labels. All five buttons remain reachable within existing content clearance at 320, 390 and 768 CSS px. Browser-native 200% Chromium zoom used a 640 px window and measured 320 CSS px, with intact labels and keyboard dismissal. Eight browser cases and 137 source tests passed. Separate physical device, assistive technology and hosted acceptance remain open.

### FRD-200

**Staff access, MFA/recovery and class selection**\
**Track:** Admin · **Milestone:** M1\
**Start dependencies:** FRD-010, FRD-011, FRD-013, FRD-014, FRD-016

**Outcome.** Authorized staff can sign in, recover access and operate in the correct class.

**Work.** Redesign supported staff sign-in, MFA challenge/enrollment/recovery, password recovery, expiry, denied access, game/class selection and no-class states. Inventory supported game creation/provisioning or purchase-code entry wherever the current application exposes it. Keep teacher/admin permissions accurate. Define safe class switching while editing or reviewing; preserve existing BFF/session/CSRF/AAL requirements.

**Acceptance.** Supported recovery succeeds without bypassing authentication. The selected class is always clear around privileged actions. A switch cannot carry prior-class details or silently retarget a pending action. A revoked/expired permission has a usable next step and no fabricated success.

**Required evidence.** Real staff entrypoint/recovery cases, role/context matrix and desktop/narrow keyboard flows.

### FRD-201

**Admin Overview**\
**Track:** Admin · **Milestone:** M2\
**Start dependencies:** FRD-200, FRD-017

**Outcome.** A selected-class command view for attention and supported quick actions.

**Work.** Compose class identity/share context, market/system availability, relevant leaderboard/grade summaries, priority Contracts and real attention items. Provide Add Player, Add Contract and the single Attendance Scanner action where supported. Integrate the pending-loan notice owner rather than inventing a general inbox.

**Acceptance.** Counts, labels and deep links refer to the selected class and real records. Empty/unconfigured/unavailable remain distinct. Resolving a review updates its count and notice. Refresh never erases teacher navigation or unrelated work.

**Required evidence.** Affected mounted Admin workflow, relevant role/class/command cases, dense and narrow layouts, and an exact-source visual review; apply the common completion rule.

**Source anchors to inspect.** admin/v2/src/core/navigation-registry.js; admin/v2/src/routes/; admin/v2/src/app-controllers.js

### FRD-202

**Admin Players**\
**Track:** Admin · **Milestone:** M2\
**Start dependencies:** FRD-200, FRD-015, FRD-017

**Outcome.** A readable roster and dependable player lifecycle/detail workflow.

**Work.** Provide search/filter/sort, public identities, create/enroll/import where supported, detail/profile, credentials and authorized lifecycle actions. Explain generated Player ID/Access Code behavior and optional roster label. Separate view and edit modes and protect the selected class/player context.

**Acceptance.** A realistic 30–40-student roster, long names and repeated edits remain usable. Supported generated identities are shown after actual creation. Recovery/credential actions target the correct player without exposing internal UUIDs. Returning from detail preserves roster position and filters.

**Required evidence.** Affected mounted Admin workflow, relevant role/class/command cases, dense and narrow layouts, and an exact-source visual review; apply the common completion rule.

**Source anchors to inspect.** admin/v2/src/core/navigation-registry.js; admin/v2/src/routes/; admin/v2/src/app-controllers.js

**FRD-202 drawer reflow on merged main.** Local `788be7508` on `3718c626a` reconciles the retained drawer and edit-form layout into the existing Players route, stylesheet and browser fixture. All seven mounted Chromium Groups passed, including enlarged-text drawer and edit context. The existing drawer now keeps the selected player readable and actions reachable on short screens. Public record links remain with FRD-219 and DEP-15. FRD-202 remains IN_PROGRESS pending hosted acceptance.

### FRD-203

**Admin Attendance**\
**Track:** Admin · **Milestone:** M2\
**Start dependencies:** FRD-200, FRD-015, FRD-016, FRD-017, FRD-202

**Outcome.** Fast repeated scanning with a clear authoritative result and reward.

**Work.** Design one scanner entry with ready/listening/submitting/result/retry states, supported auto-submit, last scanned player prominently, smaller public ID, local/class time and actual reward/currency. Keep history/manual/correction workflows only where supported. Restore input focus for the next scan.

**Acceptance.** Ready → scan → committed result → ready is clear and efficient. Duplicate/rejected/failed scans are distinguishable. Automatic reset does not erase an uncertain result. The corresponding Player attendance/reward state is verified. Short-screen layout leaves close and scan controls reachable.

**Required evidence.** Affected mounted Admin workflow, relevant role/class/command cases, dense and narrow layouts, and an exact-source visual review; apply the common completion rule.

**Source anchors to inspect.** admin/v2/src/core/navigation-registry.js; admin/v2/src/routes/; admin/v2/src/app-controllers.js

**18 December 2026 local dependency tranche — AUDIT-20261217-12.** Source tree `ca2eed82f07e34361bfdd96a0ed763acfbff5e4f` on the paired candidate after `7ac646de51db2a88307cdf26f14d2c1d5ea374c0`. Reconciled the retained `918f1807f62ea9d4904a29a691d7851a07cdea65` class-date read using the existing Attendance window repository and shared timezone parser. Today and Overview use the class's configured date. The daily ledger attaches recorded staff-scan and Player clock-in rewards by class and attendance record ID. The old Seoul timestamp range and Player-only action filter could omit a recorded reward. Existing dates passed explicitly to the read remain supported. The read change stays inside the Admin Attendance owner and adds no new route, migration or write.

- `attendanceClassDate.test.ts`: two synthetic repository cases passed under the Admin Edge config. At one instant, Los Angeles and Seoul returned different class dates and the exact scoped reward records. Covered midnight around the spring daylight saving change, class-specific locks, an explicit date, and exclusion of another day's reward, another class, and a manual adjustment.
- The Admin Edge typecheck, 14 existing Attendance domain tests and 73 Admin route/API/read-model checks passed. Mounted Chromium roster coverage at 360, 390, 768 and 1280 CSS px verified the date and local check-in labels, keyboard and 200% text. UI-COPY-AUDIT-01 review inspected the displayed date and time. Scanner recovery language remains with FRD-203.
- FRD-301 connected proof remains open. The entry fixture operates on ports 65456/65457 with no Edge runtime. The guarded SQL fixture's port 54322 is held by the existing `supabase_db_econovaria` project, whose disposable status was not established. The subsequent scanner and Player Profile tranches provide local source and fixture evidence. Qualification in a certified isolated stack remains open.

**18 December 2026 local scanner recovery tranche.** Source tree `dbe8ba4b11b7cbfa1ee47aa7c32fdc4631254430` follows local class-date head `ac29618fb953973dae8d9ed7eb15fb1c63f715b4`. Reconciled the scanner and receipt-only server behavior from `eea957171c3a36bba63db846624183ea89426d36`. The scanner uses the loaded class date and timezone. An unclear result keeps the original key and credential in the current mounted controller. The read-only check uses the existing scan endpoint and returns a matching completed receipt or an unconfirmed result without entering the Attendance write path. A definitive rejection remains distinct. No new endpoint, RPC or migration is required for this tranche.

- 77 Admin API/route/read-model checks, 18 Attendance domain/parser cases, and the Admin Edge typecheck passed. The dispatch path stayed within the existing Admin credential, class and mutation boundaries.
- Mounted Admin Chromium at 320, 768 and 1024 CSS px verified original-key recovery, no duplicate submission from scanner keystrokes, an unresolved receipt, recorded reward, visible keyboard focus, rejection, and restored scanner input. Existing responsive roster/200% text checks at 360/390/768/1280 passed. The synthetic npm launcher browser also passed login, class selection and scanning through the local gateway. UI-COPY-AUDIT-01 covered scanning, a lost response, the recovery control, rejection, and confirmation.
- Reload recovery and definitive closure of a scan with no committed receipt depend on the retained durable receipt owner (`0bc2373a1b051641d85995e4a8598e91c62e55cf`, `75305842788b3b0ef5ea0d03b1a86f2ec362385a`). The connected two-class Admin-to-Player outcome and physical scanner acceptance remain open under FRD-301/203. Full Admin browser CI and hosted qualification remain open.

### FRD-204

**Admin Market Monitor**\
**Track:** Admin · **Milestone:** M4\
**Start dependencies:** FRD-200, FRD-014, FRD-017, FRD-024

**Outcome.** A stable class market monitoring workspace.

**Work.** Provide market status, asset/type filters, selected history, freshness and supported activity/context. Reuse truthful chart patterns and the qualified update transport. Preserve the current monitoring scope; do not add player trading controls to Admin.

**Acceptance.** Incoming prices/history update locally without losing filters or selected asset. Partial failure stays local to the affected panel. Class switching retires subscriptions. Insufficient history, halted/unavailable exchange and real zero values are accurate.

**Required evidence.** Affected mounted Admin workflow, relevant role/class/command cases, dense and narrow layouts, and an exact-source visual review; apply the common completion rule.

**Source anchors to inspect.** admin/v2/src/core/navigation-registry.js; admin/v2/src/routes/; admin/v2/src/app-controllers.js

**18 December 2026 local checkpoint.** The shipping Market Monitor route disables Refresh while its initial panel reads are pending and enables it when the result settles. The local signed-in sample caught an early click canceling and restarting the three reads. The mounted suite also verifies deliberate refresh, selection and asset chart focus, re-entry after leaving a pending load, partial failure and access boundaries. See the local request sample. The signed-in class-switch receipt verifies two class transitions with held chart and directory reads and includes the phone-width class heading. Hosted acceptance remains open. The Market-specific access-state correction from retained source `f8ef88efca3e4c6cdd595d2ea3df153d77895aea` was adapted in the local access-state receipt. The mounted check covers phone layout, keyboard focus, the selected class label, data retirement and absence of a retry action during denial. Source checks cover delayed results and canonical session, MFA and class-context failures. A transient outage preserves loaded data. The selected-chart cadence receipt records the scoped integration of retained scheduler and retry-window sources `ebe9f491b9e37eb229538849bfea6fc162086c18` and `db02a46482e05ac275de5c22bdef6bd2930ba320`. It verifies that the chart refresh preserves the selected drawer, directory, recorded-price disclosure and focus. The chart respects server waits across asset changes. Removed-instrument detail, actual permission-change and hosted qualification remain open.

### FRD-205

**Admin Banking**\
**Track:** Admin · **Milestone:** M4\
**Start dependencies:** FRD-200, FRD-015, FRD-016, FRD-017

**Outcome.** Teachers can inspect accounts/ledger and perform supported interventions safely.

**Work.** Provide player/account/currency selection, balances, ledger/history and supported adjustment review with reason and resulting record. Make read-only inspection distinct from a command. Coordinate exact decimal representation and preserve posted/held/available semantics.

**Acceptance.** All privileged actions target the reviewed account and class. Pending, rejected, uncertain and committed states reconcile correctly. Player-visible balances agree after an authorized result. Audit detail remains permission-scoped and does not leak secrets or technical errors.

**Required evidence.** Affected mounted Admin workflow, relevant role/class/command cases, dense and narrow layouts, and an exact-source visual review; apply the common completion rule.

**Source anchors to inspect.** admin/v2/src/core/navigation-registry.js; admin/v2/src/routes/; admin/v2/src/app-controllers.js

### FRD-206

**Admin Loans**\
**Track:** Admin · **Milestone:** M4\
**Start dependencies:** FRD-200, FRD-015, FRD-017

**Outcome.** An actionable application queue with complete review and outcome.

**Work.** Compose pending queue, relevant player context, terms, approval/decline review, existing obligations and outcome history. Integrate #1118 if still the current owner; link Overview/drawer notices to the exact public application and preserve the real queue count versus display limit.

**Acceptance.** Reviewer/non-reviewer and two-class behavior are correct. A supported decision commits once, clears only the resolved notice, updates detail/list/count and becomes visible to the Player. Stale or already-reviewed applications recover without duplicate actions.

**Required evidence.** Affected mounted Admin workflow, relevant role/class/command cases, dense and narrow layouts, and an exact-source visual review; apply the common completion rule.

**Source anchors to inspect.** admin/v2/src/core/navigation-registry.js; admin/v2/src/routes/; admin/v2/src/app-controllers.js

### FRD-207

**Admin Contracts**\
**Track:** Admin · **Milestone:** M3\
**Start dependencies:** FRD-200, FRD-015, FRD-016, FRD-017

**Outcome.** Teachers can author supported work, review submissions and confirm outcomes.

**Work.** Cover draft/create/edit, materials, supported text/file/form/quiz/manual modes, audience/location, schedule/deadline, cash/item rewards using canonical Store references, publish/close and submissions/review/revision. Treat mode labels as capabilities to verify. Preserve drafts and class timezone semantics.

**Acceptance.** Every offered submission/reward/audience mode maps to a supported contract. Schedule and deadline agree with Player. Review/reward uses existing authority and does not repeat awards. Story reasoning revisions preserve the original committed choice. Long forms and validation remain usable without clipped footer actions.

**Required evidence.** Affected mounted Admin workflow, relevant role/class/command cases, dense and narrow layouts, and an exact-source visual review; apply the common completion rule. The local teacher-reviewed quiz authoring and review receipt is recorded in [FRD-302](#frd-302).

**Source anchors to inspect.** admin/v2/src/core/navigation-registry.js; admin/v2/src/routes/; admin/v2/src/app-controllers.js

### FRD-208

**Admin Business Oversight**\
**Track:** Admin · **Milestone:** M4\
**Start dependencies:** FRD-200, FRD-014, FRD-017

**Outcome.** Teachers can inspect business health and supported operational details.

**Work.** Provide class business list, player/company inspector, workforce, inventory/production, treasury/reports and supported interventions. Make operational constraints and data freshness visible without presenting diagnostic implementation jargon as gameplay.

**Acceptance.** A teacher can trace a blocked operation to its actual supported reason. Lists and detail agree after relevant changes. Commands are offered only when supported and authorized. Personal/company finance and class context remain distinct.

**Required evidence.** Affected mounted Admin workflow, relevant role/class/command cases, dense and narrow layouts, and an exact-source visual review; apply the common completion rule.

**Source anchors to inspect.** admin/v2/src/core/navigation-registry.js; admin/v2/src/routes/; admin/v2/src/app-controllers.js

### FRD-209

**Admin Crafting Operations**\
**Track:** Admin · **Milestone:** M4\
**Start dependencies:** FRD-200, FRD-014, FRD-017

**Outcome.** Recipe/job oversight agrees with actual Player requirements and results.

**Work.** Show recipes, ingredient identity/availability, jobs, timing, shortages, blocked/failed outcomes and supported operational controls. Coordinate paid-material provisioning work and keep job execution server-owned.

**Acceptance.** Recipe and item references agree across Admin Store, Player Store, Inventory and Crafting. A claimed result/award reflects committed authority. Unsupported recipe/job edits are not exposed as functioning. Stale worker data is labeled rather than hidden by active animation.

**Required evidence.** Affected mounted Admin workflow, relevant role/class/command cases, dense and narrow layouts, and an exact-source visual review; apply the common completion rule.

**Source anchors to inspect.** admin/v2/src/core/navigation-registry.js; admin/v2/src/routes/; admin/v2/src/app-controllers.js

### FRD-210

**Admin Store**\
**Track:** Admin · **Milestone:** M4\
**Start dependencies:** FRD-200, FRD-015, FRD-017

**Outcome.** A complete supported catalog and stock management workspace.

**Work.** Provide catalog search/filter, item/media detail, supported create/edit/archive, prices/currency, stock/publication and save/revert behavior. Explain availability and preserve canonical item references across physical packs and player offers.

**Acceptance.** Valid changes persist and appear in the Player catalog under the supported publication rules. Invalid values and failed saves retain useful drafts. Archival/stock changes respect existing purchases/reservations. Missing imagery has a usable fallback; no unsupported identity repair is performed in UI.

**Required evidence.** Affected mounted Admin workflow, relevant role/class/command cases, dense and narrow layouts, and an exact-source visual review; apply the common completion rule.

**Source anchors to inspect.** admin/v2/src/core/navigation-registry.js; admin/v2/src/routes/; admin/v2/src/app-controllers.js

### FRD-211

**Admin Marketplace**\
**Track:** Admin · **Milestone:** M4\
**Start dependencies:** FRD-200, FRD-015, FRD-017

**Outcome.** Listings, settlements and supported disputes can be inspected and resolved.

**Work.** Provide listings/orders/participants/status, economic receipt detail and supported moderation/dispute decisions. Show consequences and reason before intervention. Coordinate the existing canonical refund follow-up instead of adding direct inventory writers.

**Acceptance.** The exact listing/order and class are clear. A resolution is displayed only after authoritative commitment; repeated activation is safe. Player money/inventory outcomes and audit evidence reconcile. Unsupported confiscation/reversal controls are not invented.

**Required evidence.** Affected mounted Admin workflow, relevant role/class/command cases, dense and narrow layouts, and an exact-source visual review; apply the common completion rule.

**Source anchors to inspect.** admin/v2/src/core/navigation-registry.js; admin/v2/src/routes/; admin/v2/src/app-controllers.js

### FRD-212

**Admin Inventory**\
**Track:** Admin · **Milestone:** M4\
**Start dependencies:** FRD-200, FRD-015, FRD-017

**Outcome.** Teachers can inspect quantities and complete supported fulfillment work.

**Work.** Provide player/item search, available/reserved balances, acquisition/context and supported redemption/fulfillment or adjustment queues. Show quantity, reason and destination where a command is supported.

**Acceptance.** Queue and Player inventory agree after a committed decision. An action cannot target a player from the previous selected class. Unsupported adjustments remain unavailable with a clear reason. Large inventories and detail dialogs remain readable.

**Required evidence.** Affected mounted Admin workflow, relevant role/class/command cases, dense and narrow layouts, and an exact-source visual review; apply the common completion rule.

**Source anchors to inspect.** admin/v2/src/core/navigation-registry.js; admin/v2/src/routes/; admin/v2/src/app-controllers.js

### FRD-213

**Admin World Management**\
**Track:** Admin · **Milestone:** M3\
**Start dependencies:** FRD-200, FRD-015, FRD-016, FRD-017, FRD-030

**Outcome.** World configuration and supported events have clear scope and consequences.

**Work.** Group country/world parameters, travel/arrival/recovery controls and supported Campaign configuration. Explain units, lifecycle, affected audience and current versus proposed values. Use the actual support matrix before activation; preserve real-time game operation.

**Acceptance.** Accepted settings and effects persist under the correct class/game authority. Unsupported kind/parameter/audience combinations are rejected before activation. An open local dialog does not pause the simulation. Player World and relevant status views reconcile after supported changes.

**Required evidence.** Affected mounted Admin workflow, relevant role/class/command cases, dense and narrow layouts, and an exact-source visual review; apply the common completion rule.

**Source anchors to inspect.** admin/v2/src/core/navigation-registry.js; admin/v2/src/routes/; admin/v2/src/app-controllers.js

### FRD-214

**Admin News & Event Monitor**\
**Track:** Admin · **Milestone:** M3\
**Start dependencies:** FRD-200, FRD-014, FRD-017, FRD-030

**Outcome.** Teachers can follow event publication, delivery, failure and outcome accurately.

**Work.** Provide timeline/search, event detail, audience and publication/delivery status, failure/retry information and links to supported News, Story, Campaign or Contracts owners. Keep monitoring distinct from authoring; create controls only for real APIs.

**Acceptance.** Scheduled/published/delivered/acknowledged/decided/failed are not collapsed into one success state. Counts and details match selected class and actual records. Unsupported targeted delivery is not promised. Later FRD-034 adds integrated decision/reasoning visibility.

**Required evidence.** Affected mounted Admin workflow, relevant role/class/command cases, dense and narrow layouts, and an exact-source visual review; apply the common completion rule.

**Source anchors to inspect.** admin/v2/src/core/navigation-registry.js; admin/v2/src/routes/; admin/v2/src/app-controllers.js

### FRD-215

**Admin Messages**\
**Track:** Admin · **Milestone:** M4\
**Start dependencies:** FRD-200, FRD-014, FRD-015, FRD-017

**Outcome.** Staff can perform permitted messaging policy, search and moderation workflows.

**Work.** Redesign the actual Admin messaging capabilities discovered in FRD-002: policy, recipient/audience context where applicable, history/search and moderation. Offer staff sending only if its permission and endpoint are verified; do not infer a teacher DM feature from the route name. Preserve allowed historical access and unsupported attachment behavior.

**Acceptance.** Every available action has correct class/recipient/permission context and a real result. Policy changes reconcile the Player composer where supported. Rejected/uncertain operations retain useful context; no private previous-class content leaks on switching.

**Required evidence.** Affected mounted Admin workflow, relevant role/class/command cases, dense and narrow layouts, and an exact-source visual review; apply the common completion rule.

**Source anchors to inspect.** admin/v2/src/core/navigation-registry.js; admin/v2/src/routes/; admin/v2/src/app-controllers.js

### FRD-216

**Admin Progression**\
**Track:** Admin · **Milestone:** M4\
**Start dependencies:** FRD-200, FRD-017

**Outcome.** Teachers can inspect actual progress and supported corrections/reviews.

**Work.** Provide class/player progress, XP/level, earned rewards, prerequisites and implemented skill consumers. Clearly separate earned state from currently unavailable benefit. Expose only authorized corrections/review actions and preserve append-only economic evidence.

**Acceptance.** Player and Admin agree on committed awards and supported benefits. Unsupported skills are not presented as effective merely because a definition exists. Any correction has the current authoritative receipt and does not silently erase history.

**Required evidence.** Affected mounted Admin workflow, relevant role/class/command cases, dense and narrow layouts, and an exact-source visual review; apply the common completion rule.

**Source anchors to inspect.** admin/v2/src/core/navigation-registry.js; admin/v2/src/routes/; admin/v2/src/app-controllers.js

### FRD-217

**Admin Settings**\
**Track:** Admin · **Milestone:** M4\
**Start dependencies:** FRD-200, FRD-015, FRD-016

**Outcome.** Game settings are discoverable, validated and safely saved.

**Work.** Organize actual settings into meaningful groups with dependencies, defaults and permission explanations. Preserve any supported game pause/archive/reactivation controls under their actual owner and lifecycle rules. Provide save/revert, dirty state, validation and unsaved-navigation handling. Distinguish class settings from staff/account settings.

**Acceptance.** Every control maps to a real setting and permission. A save targets the reviewed class despite later context changes; stale saves are fenced. Failed save preserves edits and committed save is confirmed. Dependent Player/Admin behavior reflects the persisted value.

**Required evidence.** Affected mounted Admin workflow, relevant role/class/command cases, dense and narrow layouts, and an exact-source visual review; apply the common completion rule.

**Source anchors to inspect.** admin/v2/src/core/navigation-registry.js; admin/v2/src/routes/; admin/v2/src/app-controllers.js

### FRD-218

**Admin Logs**\
**Track:** Admin · **Milestone:** M4\
**Start dependencies:** FRD-200, FRD-016, FRD-017

**Outcome.** Authorized staff can trace important actions through readable evidence.

**Work.** Provide efficient date/action/actor/status filters, search, readable event detail, related record links and supported export. Preserve the route's read-only authority. Keep timestamps/timezones and public identities coherent with the action being investigated.

**Acceptance.** Filters and exports represent the selected game and permission scope. Detail fits short screens and explains outcome without exposing secrets/SQL stacks. Opening and returning preserves the list position. No decorative control implies a write capability.

**Required evidence.** Affected mounted Admin workflow, relevant role/class/command cases, dense and narrow layouts, and an exact-source visual review; apply the common completion rule.

**Source anchors to inspect.** admin/v2/src/core/navigation-registry.js; admin/v2/src/routes/; admin/v2/src/app-controllers.js

### FRD-219

**Admin navigation, deep links, help and operational shortcuts**\
**Track:** Admin · **Milestone:** M4\
**Start dependencies:** FRD-200, FRD-017

**Outcome.** Teachers can reach every authorized workspace and return to unfinished work.

**Work.** Finish grouped/collapsible navigation, selected-class cues, active route, contextual detail links, supported keyboard shortcuts and task help. Keep scanner entry singular and quickly reachable. Handle no-access, invalid routes and empty new-class navigation.

**Acceptance.** All 18 routes are accounted for and discoverable under actual permissions. Deep links open the intended record in a permitted class. Keyboard/mobile menus and back/return preserve context. Help describes the actual interface and does not expose implementation detail as a user step.

**Required evidence.** All-route Admin smoke plus deep-link, keyboard, selected-class and no-access scenarios.

### FRD-300

**Accept the first paired Player and Admin reference**\
**Track:** Cross-role · **Milestone:** M2\
**Start dependencies:** FRD-005, FRD-024, FRD-032, FRD-033, FRD-101, FRD-104, FRD-201, FRD-202, FRD-203

**Outcome.** The design standard is proven in working Player gameplay and Admin operations.

**Work.** Run Player shell → Market/history → safe story decision → confirmed result → Chronicle, alongside Admin class selection → roster/player detail → attendance → actual Player reward/state. Current polling is acceptable for this reference if updates are selective; final transport qualification remains its own later obligation. Review hierarchy, atmosphere, density, spacing and interactions together.

**Acceptance.** Both reference tracks work on actual connected supported paths and at required representative sizes. The user-facing design has been visually inspected and concrete defects corrected. Fixture-only art review is labeled separately. This milestone does not mark the remaining routes complete or block independent baseline/design work.

**Required evidence.** Exact-candidate functional receipts, rendered views, state preservation and independent visual review for both surfaces.

### FRD-301

**Qualify entry, class operations and attendance across roles**\
**Track:** Cross-role · **Milestone:** M5\
**Start dependencies:** FRD-100, FRD-102, FRD-115, FRD-200, FRD-201, FRD-202, FRD-203, FRD-219

**Outcome.** A normal class and player can start and use attendance without context mistakes.

**Work.** Exercise supported class/player setup or enrollment, login/arrival, return login, staff class selection, rapid attendance and resulting Player resource/attendance state. Include a second class, rejected/duplicate scan, expired access and supported recovery.

**Acceptance.** The right player receives exactly the supported result. No prior-class data, scanner target or stale response persists after switching. Identity/card/access-code display is coherent. First-session and empty-class states provide useful next actions.

**Required evidence.** Connected two-class ordinary-entry and attendance journeys, with safe synthetic fixtures and real authoritative outcomes.

**18 December 2026 local tranche.** Tested source tree `a70542ff3b1021577d3e55b3283f758cc42788c1` on the paired local candidate based on `ef87f1ce1ad7f0f7ad54bb6f70c80cf6cd6f59e6`. Retained Player World source `63d67022dfab0c221660369a09609f07fe4ec945` and keyboard feedback from `c8dc6ad57fbb2e128c7a0fb10ccca1b768443ddf` were reconciled within the existing Arrival controller and API adapter. Required Arrival leads World, validation keeps the selected answers, and recovery uses a fresh World read before any retry of the original request. Dashboard hides the Arrival link when World is disabled. UI-COPY-AUDIT-01 review covered the Dashboard link, question form, inline rejection, uncertain result, and confirmed outcome.

- Player mounted synthetic HTTP fixture in `player-terminal/tests/browser/world-arrival-feedback.spec.mjs`. Chromium phone and laptop coverage for first-session Dashboard entry, all eight answers, retained selection and reachable focused feedback, and a checked same-key retry after a malformed success response or connection loss. The confirmed assignment survives reload. The four World map/travel browser cases passed, and 100 focused Player Node checks passed.
- The Admin class-entry script passed 108 mounted synthetic scenarios at 320, 768 and 1366 CSS px. The Attendance roster fixture passed at 360, 390, 768 and 1280 CSS px with search, status filters, keyboard focus and remount. The Attendance application/reward/HTTP domain checks passed 34 cases using synthetic ports.
- Docker runs locally. The existing loopback entry stack has database, REST and gateway containers, and lacks the required Edge runtime. The guarded Attendance acceptance script requires a certified disposable stack and its database tooling. The next step is to exercise ordinary enrollment and return across two classes, then verify exactly one accepted staff attendance result and the corresponding Player-visible result through the connected app. Hosted evidence remains open.

**18 December 2026 local Attendance-to-Banking handoff.** Source tree `70ad91e81602cab23b4878701ad96c64658604d4` follows Player Profile head `6badb05d374a30861084578799881f5bcac3146c`. `backend/tests/domains/attendance/staffScanPlayerReadback.test.ts` runs the existing Staff scan application and repository through the Player bootstrap and Banking HTTP handlers with shared in-memory persistence. It verifies one write call, a read-only replay after rollover, rejection of an unrecognized card, the matching Player mark and one exact `2.75 ECO` credit, a `12.75 ECO` Checking balance, a second class with its own date and no credit, and denial after session revocation. It runs through the existing Admin local-mutations suite. The in-memory fixture supplies the atomic RPC results. The database transaction and the full signed-in browser-to-Edge journey require separate runtime evidence.

- Banking displays posted staff-scan and Player clock-in credits as **Attendance reward** under the existing FRD-106 read model. The review covered the label, credit direction, amount, currency and posted status. The Player entry-point fixture verifies this row and the Checking balance at 320, 768 and 1024 CSS px. The three Chromium cases passed, with the duplicate desktop tablet combination skipped. The Banking Node check and 92 Admin local-mutations Deno cases passed.
- The local entry stack still lacks the Edge runtime. Obtain an isolated Edge-enabled environment with two ordinary classes and credentials tied to that build. Exercise enrollment, return and class switching, then verify the real scan and reward through the installed Admin and Player entry points. FRD-301 remains in progress.

**18 December 2026 local native readback.** The dedicated disposable Supabase project built from `6320ffd2d50e0297406eb96df66dbae03833d51d` replayed 483 tracked migrations on separate ports. Two synthetic active classes used seeded, non-joinable sessions. The actual `admin_record_attendance_v1` transaction recorded one attendance mark and one `2.75 ECO` Checking credit. The original request replayed without adding a second credit. The other class retained its own local date and had no reward. Authenticated Player Edge Profile/bootstrap and Banking reads corroborated those results and rejected the revoked session. Sanitized local runtime receipt.

- The real ledger contains the matching system balancing debit alongside the credit. The local Admin daily reward read now selects credits only so the offset cannot count as a second reward or cancel the total. Tested source tree `081064b0d738b59329894d611ebff6f74bbd6232`. The two focused Admin Attendance projection tests and the Admin Edge typecheck passed.
- The running project uses the copied local configuration with independent ports and locally generated rate-limit material. The signed-in Admin browser, ordinary enrollment/return, class switching, physical scanner and hosted evidence remain open. Existing Docker projects were preserved.

**18 December 2026 ordinary Player entry and return.** The dedicated local project passed the guarded canonical V1 provisioning acceptance and the V2 full-game two-class acceptance, including ready joinable classes, exact content inventories, durable Game Codes, replay, and the first-Arrival Story anchor. The existing Staff player-creation application command and PostgreSQL RPC created the synthetic roster entries. Chromium at 360 and 1024 CSS px used the installed sign-in form with the full V2 Game Code, authenticated through the real same-origin Player web-session service, and showed only the matching class and Player in Profile. Reload, confirmed sign-out and subsequent entry into the other class passed at both widths. Sanitized provisioning and browser receipt.

The local gateway served frontend commit `43fdf7b98030f366c5f36dffd7e911cc8a31c47d` against Edge archive `6320ffd2d50e0297406eb96df66dbae03833d51d`. The Player browser evidence covers the visible Game Code, Player ID, and Access Code fields, Profile identity, and sign-out. These same provisioned classes were used for the signed-in Admin scanner and Player readback recorded below. FRD-301 remains in progress.

**18 December 2026 connected local browser journey.** The dedicated Chromium run used the installed Admin and Player entry points against the same provisioned classes and local PostgreSQL/Edge services. The Admin completed password sign-in, TOTP enrollment and AAL2 verification, selected the first class and submitted a scan through the Attendance form. The first scan recorded attendance, the duplicate added no credit, and switching classes loaded the other roster with its own player and no previous class scanner result. The corresponding Player signed in at 390 CSS px and saw the attendance mark in Profile and one posted **Attendance reward** of `1 ECO` in Banking. The other class's Player had no attendance mark or credit. Admin ran at 1280 CSS px. Sanitized browser and scope receipt.

The executable source is the same frontend `43fdf7b98030f366c5f36dffd7e911cc8a31c47d` and Edge archive `6320ffd2d50e0297406eb96df66dbae03833d51d` with the exact Admin daily-read fix from `43fdf7b9`. The test used keyboard input in place of classroom scanner hardware. Physical scanner, high-throughput scans, and hosted qualification remain open. The next independent local journey is FRD-302.

### FRD-302

**Qualify the complete Contracts and feedback lifecycle**\
**Track:** Cross-role · **Milestone:** M5\
**Start dependencies:** FRD-108, FRD-113, FRD-207

**Outcome.** A teacher-authored task reaches the student and produces the correct review outcome.

**Work.** Exercise every in-scope supported material/submission/reward/audience mode through author → publish/schedule → Player discovery → submission → review/revision → final result. Use representative combinations rather than an unnecessary Cartesian product.

**Acceptance.** Deadlines/timezones and canonical reward items agree. Drafts recover from errors. Real accepted submissions and reviews update all relevant views. Retry/revision cannot duplicate rewards or story effects. Missing modes remain explicit dependencies, never fictional completion.

**Required evidence.** Connected Admin/Player journey evidence, authoritative receipt and mounted difficult-state checks.

**Implementation and evidence, 2026-12-18.** The existing Admin and Player Contracts owners supplied the publication and review flow. A signed-in Chromium run at 1280 CSS px Admin and 390 CSS px Player on disposable Edge/PostgreSQL covered draft creation by keyboard, explicit class-wide publication, Player acceptance and written submission, staff revision, prefilled resubmission with visible feedback, staff approval, the final Player feedback, and one posted 7.25 XAL reward. The second class could neither see the assignment nor receive the reward. The PostgreSQL aggregate independently confirmed the one matching credit in its actual class currency, XAL. The combined browser harness had assumed ECO in its final SQL assertion. The browser checks completed before that assertion. Signed-in browser and ledger receipt.

The Player [Contracts read model](../../player-terminal/src/features/contracts/contract-read-model.js) now recognizes the existing review owner’s `in_progress` response with a retained `submittedAt` as a revision. It distinguishes newly accepted work, which has no submission timestamp. [UI-COPY-AUDIT-01](econovaria-frontend-redesign-ui-text-audit-v1.md) was checked for the rendered teacher instructions, revision feedback, resubmission action and final feedback in this case. The Player Contracts workspace smoke passed alongside 32 Admin API/timezone tests, 50 Admin review tests, 21 repository and lifecycle tests, and five reward service tests. One earlier browser attempt paused on the local Staff rate limit, which was allowed to expire before the next run.

**Scheduled targeting evidence, 2026-12-18.** Signed-in Admin submitted a country-targeted schedule in the class time zone. Missing publication time produced an inline field error and could be corrected. The local database matched the intended publication time, deadline, expiration and selected country. Before the publication instant, the assignment was absent from all three Player lists. After the instant and a normal reload, it was available to the eligible Player and absent for a same-class Player in another country and for a Player in another class. The eligible Player saw the deadline in their own time zone, accepted the assignment, submitted a written response and received the teacher’s approval feedback. Scheduled browser and database receipt.

The Player Contracts read model now treats a scheduled record returned by the server-filtered public list as available when it has no Player progress. The server applies the schedule and audience, so a slow browser clock cannot keep an already available assignment closed. [UI-COPY-AUDIT-01](econovaria-frontend-redesign-ui-text-audit-v1.md) was checked for the visible schedule validation, deadline, Accept action and approval feedback in this case. The scheduled-list regression failed before the correction and passed afterward. The Player workspace smoke and 37 focused Admin and backend tests passed.

**Story choice evidence, 2026-12-18.** The existing Meridian chapter material and a sponsor relationship were installed as prerequisites in one disposable class. The signed-in Player chose a recommendation and explained it, the teacher requested a revision, and the Player revised the explanation with the original option locked. The teacher approved it and the Player saw the original choice, revised explanation and final feedback after reload. PostgreSQL confirmed one decision and one relationship adjustment of +10 across both submissions and final approval. The other class received neither the assignment nor a decision record. Signed-in Story receipt.

The Player [Story decision flow](../../player-terminal/src/features/contracts/story-decision-flow.js) now refreshes the relevant read resources after the save and returns keyboard focus to the Contracts tab when the original submit control is gone. The reply confirms the saved choice, preserves the character’s response, and tells the Player to reload Contracts if its list could not be updated. [UI-COPY-AUDIT-01](econovaria-frontend-redesign-ui-text-audit-v1.md) was checked for the saved-choice wording and the reviewed explanation. Two mounted Chromium cases covered the refresh and keyboard focus. The Player Story decision smoke and 30 focused backend checks passed. Automatic chapter unlocking and a separate Chronicle view were outside this run.

**Teacher-reviewed quiz evidence, 2026-12-18.** The existing Admin editor authors a single-choice quiz through the existing Contract metadata and manual-review path. It supports adding and removing questions and editing that material in an unpublished draft. The Player API gives students the prompts and choices, filters scoring fields, and checks selections against the quiz questions before writing progress. The Player uses stable question and choice keys when rendering, submitting and prefilling answers. Teacher review shows the selected choice labels with their prompts.

In the disposable signed-in browser run, a teacher corrected a validation error, saved and reopened a two-question draft, edited one answer, and published the quiz for the class. A different class did not receive it. The Player submitted answers, received teacher feedback, revised one prefilled answer and saw the final approval and revised choice after reload. PostgreSQL confirmed one completed progress row. At 390, 768 and 1280 CSS px the Admin quiz fields fit and the save action stayed visible. The [UI copy audit](econovaria-frontend-redesign-ui-text-audit-v1.md) was checked for the manual-review wording and field feedback. The Player focused quiz and workspace smokes, 32 Admin API/timezone tests, and eight typed backend checks passed. Signed-in quiz receipt.

**Required-link evidence, 2026-12-18.** Teachers can require a web link through the existing manual-review form. The public Contract projection exposes this choice and the submission owner rejects missing links, non-web schemes and embedded credentials for the required-link mode. Teacher review shows the submitted link and optional student context in the participant view and review dialog. The Player can see the saved link during review and gets the previous link and context back when asked to revise.

The signed-in local run confirmed draft retention, exclusion of a second class, a first submission, review with the link and context, a prefilled revision, and approval of the replacement link. PostgreSQL confirmed one completed progress row with the revised link. Admin authoring kept the save action visible at 390, 768 and 1280 CSS px. The Player view fit a long URL at 390 CSS px during review and after approval. The [UI copy audit](econovaria-frontend-redesign-ui-text-audit-v1.md) was checked for the link requirement and review labels. The Player link and workspace checks, 33 Admin tests and nine typed backend checks passed. Signed-in link receipt.

**Inventory reward evidence, 2026-12-18.** The existing Contract draft editor can select one in-stock item from the class Store catalog when the teacher has Store access. It preserves the item’s Store reference and shows its name and requested quantity. Existing rewards outside the editable draft case remain attached. The teacher approves the submission and issues the reward through the existing atomic Contract operation.

The local signed-in browser run selected two Acoustic Fiber units, rejected an excessive quantity, reopened the draft with its selected item, and published it. The eligible Player saw the named reward without the Store resource ID. Approval left stock and Inventory unchanged. Issuing created one reward receipt, reduced the class’s stock by two and added two units to that Player’s Inventory. The second class’s stock and holdings stayed unchanged. The Admin field and save action fit at 390, 768 and 1280 CSS px. The Player saw the exact owned quantity at 390 CSS px. The [UI copy audit](econovaria-frontend-redesign-ui-text-audit-v1.md) was checked for stock, quantity validation, review and issue copy. The Player workspace smoke, 33 Admin tests, two typed backend checks and 14 reward-operation and service runtime tests passed. Signed-in item reward receipt.

**Reference material evidence, 2026-12-18.** The Admin editor now lets teachers add, edit and remove reference links in an unpublished draft alongside a supported quiz. It leaves unsupported legacy materials attached. Player Contracts show the published references as labeled links. The existing Player Contract response projects only safe web URLs and reference titles, without private upload metadata. The signed-in browser case edited two references, including a PDF URL, published them with a quiz, and kept the references visible in the Player view and teacher review. The quiz completed through revision and approval. The second class did not receive the Contract. Reference fields fit at 390, 768 and 1280 CSS px and a student could focus the handout link at 390 CSS px. The [UI copy audit](econovaria-frontend-redesign-ui-text-audit-v1.md) covered the reference label, address validation and visible publication. The Player checks, 33 Admin tests and nine typed backend tests passed. Signed-in reference link receipt.

Direct file upload requires a separate capability under the existing Contracts owner. The [Admin action registry](../../backend/supabase/functions/admin-api/unsupportedOperations.ts) rejects the upload route with `contract_material_upload_not_configured`, and the [route manifest](../../scripts/admin-visible-route-manifest.json) lists both upload paths as disabled. The Player submission contract accepts JSON evidence and provides no byte-upload path. Legacy quiz conversion, automatic grading, file upload, remaining audience and reward modes, and hosted acceptance remain open.

**Lost-response reward retry, 2026-12-18.** The disposable browser test withheld the first successful item-grant reply after the existing atomic operation committed. The Admin dialog announced the unconfirmed result and focused the same-request retry button. The teacher retried by keyboard with the original idempotency key and the server reported that the reward was already issued. PostgreSQL confirmed one issuance, two fewer units in Store stock and two more units in Player Inventory. The second class’s stock and holdings stayed unchanged. The Player saw the granted quantity and the refreshed teacher panel showed the issued status. The [UI copy audit](econovaria-frontend-redesign-ui-text-audit-v1.md) was applied to the uncertain outcome and its supported retry. The Player workspace smoke, 33 Admin tests and 14 reward runtime tests passed. Signed-in reward retry receipt.

### FRD-303

**Qualify loans, notifications and finance across roles**\
**Track:** Cross-role · **Milestone:** M5\
**Start dependencies:** FRD-104, FRD-105, FRD-106, FRD-107, FRD-204, FRD-205, FRD-206

**Outcome.** Financial actions and teacher reviews stay consistent across both applications.

**Work.** Exercise Player application → real Admin notice/queue → review → Player outcome and supported repayment. Also exercise a market update during trade review and subsequent holdings/account reconciliation. Include a non-reviewer and another class.

**Acceptance.** Only the resolved review notice clears. Cash/holdings change through authority; quote updates preserve reviewed terms. Pending/uncertain responses do not create duplicate results. Notification display limits do not falsify exact counts.

**Required evidence.** Connected financial and review receipts plus UI state-preservation and scope-denial cases.

**18 December local receipt.** In the disposable signed-in app, two Players submitted applications with no Checking credit while pending. The teacher used the notice by keyboard to focus its exact queue row and approved one application. The other notice remained and the total fell by exactly one. The Player saw the approval and used the existing payment form. The canonical ledger and loan rows showed one disbursement equal to principal less the origination fee, one payment equal to the Checking debit and a lower principal. The Player saw the exact receipt after the automatic refresh. A separate signed-in control-class check after recovering the disposable Edge container returned zero loan notices while the target class had pending applications. Exact-class isolation also passed in the notification tests. Exact-source receipt. The UI text audit was reviewed for this path. The later FRD-312 verification below covers replay after an uncertain reply for one partial payment. Non-reviewer sign-in, remaining text states and hosted acceptance remain open.

**18 December local Market receipt.** At 390 CSS px, a real Stock runner tick changed the selected listing price and appeared in the chart while the original buy review retained its DOM and exact terms. Closing the review and refreshing Market made the updated price available for a new quote. The replacement quote produced one Trade complete receipt. The Player saw the new Portfolio holding, and scoped reads showed one extra share and a Checking debit equal to the posted total. The synthetic class first needed a current FX fixing, which was produced by the existing FX runner after fixture entitlement setup. Quote and receipt wording was checked in this path. Exact-source receipt.

### FRD-304

**Qualify Store, inventory, crafting and progression across roles**\
**Track:** Cross-role · **Milestone:** M5\
**Start dependencies:** FRD-110, FRD-111, FRD-113, FRD-116, FRD-209, FRD-210, FRD-212, FRD-216

**Outcome.** Catalog configuration, paid inputs and gameplay results agree end to end.

**Work.** Use a freshly provisioned ordinary supported class for Admin catalog/recipe context → Player paid purchase → correct inventory identity → crafting start/claim → output/progression → Admin inspection. Add redemption/fulfillment where supported. Coordinate #1114 and its separate existing-class impact scope.

**Acceptance.** Paid receipt, canonical item, consumed input, produced output and award agree. Replay gives one economic result. UI updates without manual page reload. A new-class fix is not claimed to backfill existing classes; any required historical repair remains with its separate owner.

**Required evidence.** Real positive-price ordinary-path evidence and corresponding Player/Admin visible values.

**18 December local receipt.** A newly provisioned ordinary class exposed four positive-price offers for Water Test Reagent Pack materials. The signed-in Player received four Store receipts. Scoped records matched the exact Checking debits, Store stock decreases and canonical owned materials. The Player saw all four quantities in Inventory, started the job and reserved those exact items. After advancing only the disposable completion timestamp, the Player claimed two reagent packs and saw 80 XP and the output without a document reload. The teacher saw Ceramic Filter Media in Store, the exact claimed Crafting job and the same Player's 80 XP in Progression. Canonical native replay returned the original claim result with two output units, one 80 XP award and four receipts. Exact-source receipt. The copy audit was reviewed for the exercised purchase, Inventory, claim and teacher readback. See the next receipt for the second claim, Workshop unlock and skill replay. Browser claim replay, full timer, existing-class and staging evidence remain open.


**18 December local Workshop receipt.** In a fresh disposable class, the same learner claimed twice from paid materials. Workshop Basics was locked at 80 XP and available to unlock at 160 XP. The unlock spent one point, exact replay spent no more, and Open Crafting led to the material plan in the same document. Admin Store showed the ingredient, Admin Crafting showed the claimed job, and Admin Progression agreed on 160 XP, one unlocked skill and the remaining points. Exact-source receipt. The skill description matched the rendered benefit. The fixture advanced two job deadlines and reauthenticated the same learner after a claim-replay harness error.

**18 December local redemption receipt.** A signed-in Player bought two units of a synthetic teacher-approval item, then requested one redemption. Approval kept one unit reserved. Fulfillment consumed it exactly once even after the same signed-in command was replayed. The previous Inventory screen showed the quantity change without an explicit outcome. Inventory now reads the existing class-scoped redemption history and shows a separate receipt with item, quantity, status and timestamps. In the mounted browser the receipt advanced from Awaiting teacher review to Fulfilled without a document reload. It was still present after signing in again. The receipt and document fit 360, 390, 768 and 1280 CSS px. Inventory redemption receipt. The local exercise used a synthetic delivery. Wider role and device coverage, declined requests in a signed-in browser and hosted acceptance remain open.

### FRD-305

**Qualify business production and Marketplace oversight**\
**Track:** Cross-role · **Milestone:** M5\
**Start dependencies:** FRD-109, FRD-112, FRD-113, FRD-208, FRD-211, FRD-212

**Outcome.** Business operations, trading and supported interventions form a coherent economic flow.

**Work.** Exercise supported business funding/procurement → workforce/equipment requirements → manufacturing queue/normal completion → output → offer/listing/sale → settlement, then a supported dispute path where applicable. Inspect matching Admin oversight and logs. Coordinate timed-service and refund dependencies.

**Acceptance.** Background outcomes become visible without erasing work. Personal/business funds and available/reserved stock remain distinct. Authority owns all results; direct test-only completion calls are not normal-path proof. A refund cannot bypass canonical custody or invent a policy.

**Required evidence.** Connected normal worker/transaction receipts with both application views and relevant replay/recovery cases.

**18 December local production receipt.** The signed-in Player capitalized a new Business, hired the scoped operator and queued a run. The active scheduled worker completed it without a test completion call or clock change. The capability registry and Hire form now pass the existing workforce read and candidate path identifier. The completed output stocked a Business Store offer and a signed-in buyer received one unit. The buyer's Checking debit matched the Business Checking credit and the seller's personal balance remained at its pre-sale value. The teacher matched the exact completed job and Store sales receipt in Admin. The positive fixture used synthetic materials and no equipment requirement. When the server reports a positive runnable maximum but its ten-unit material plan is blocked, the Player control still hides a smaller potentially runnable quantity. Role, recovery, procurement, equipment and hosted checks remain open. Exact-source receipt.

**18 December local Marketplace receipt.** Two signed-in Players used the normal listing, quote and settlement routes in a fresh disposable class. The seller reserved two paid units, and the buyer bought one for NRC 12.30. NRC 12.00 went to the seller. The buyer opened a dispute, and the teacher matched that order and refunded it. Both Checking balances returned to their exact pre-trade amounts. Canonical custody returned one purchased unit and kept the original remaining listing reservation. The same signed-in refund command was replayed with one refund and one recorded return transfer. The Buyer saw Refunded without a document reload. The Seller saw the refunded sale and restored available and reserved units. The seller receipt and document fit 360, 390, 768 and 1280 CSS px. The funding contract now recognizes the audit-approved Review your total heading. Exact-source receipt. Cross-currency browser refund, other decisions and hosted checks remain open.

### FRD-306

**Qualify teacher events, Player decisions and Chronicle**\
**Track:** Cross-role · **Milestone:** M5\
**Start dependencies:** FRD-023, FRD-031, FRD-032, FRD-033, FRD-034, FRD-035, FRD-103, FRD-108, FRD-207, FRD-213, FRD-214

**Outcome.** An event reaches an active player, produces a real choice and remains inspectable.

**Work.** Use the supported event owner to publish/deliver → queue during another action → inspect → choose/reason → confirm → reload/replay → teacher review. Exercise duplicate/missed delivery, narrative prerequisites, expired option, media failure and backlog pagination.

**Acceptance.** Delivery, acknowledgement and decision are distinct. One choice produces one committed result. Reasoning revision and presentation replay do not reapply effects. Hidden branches/other-player records stay inaccessible. World/news/market links make only supported causal claims.

**Required evidence.** Exact-source teacher-to-player connected journey, durable records and browser interruption/reconnect evidence.

**18 December 2026 checkpoint.** Compared main `febbafc4819de6f1d47f93854202a9a57201d55c` with local candidate `07bcfc236505f2501e28c3e70213d684a55f96a7`. In the Player Contracts owner, the copy audit’s final-choice language and distinct initial and revision actions appear in `player-terminal/src/pages/contracts-page.js` (blob `6ccaf0c90543072e465c2313f265287ae1832d11`). `contracts-review-history.mjs`, `story-decision-flow.mjs` and `story-delivery-flow.mjs` passed. Local mocked Chromium passed 14/14 Story arrival and response-recovery cases across laptop and phone, including queueing behind the mounted Market review, offline resume, and authoritative acknowledgement/dismissal readback after a lost response. The revised Contracts page passed 8/8 existing browser checks, including the requirements layout and keyboard focus, plus two temporary renderer checks of the exact revised wording and locked choices. Admin News & Events passed 65/65 source cases on the local candidate, including recorded-event versus publication status and recovery scope. Its existing FRD-311 browser receipt remains separate.

The prior signed-in FRD-302 Story receipt proves one choice, a revised explanation and one trust change through the existing Contracts owner. News & Events reads Campaign publication state and can recover a failed `publish_news` effect. Story delivery reads and acknowledges Player deliveries. Contracts owns the recorded choice and teacher review. The remaining dependency is [DEP-12](../operations/evidence/frontend-redesign/frd-006/contracts.md) under FRD-033, with FRD-034 identifying which supported teacher event links to the Player delivery and decision. A signed-in joined journey, sequence/backlog and new-session replay proof, remaining authored media/copy cases and hosted acceptance are open. Continue FRD-307 independently.

### FRD-307

**Qualify friendship, messaging and supported staff controls**\
**Track:** Cross-role · **Milestone:** M5\
**Start dependencies:** FRD-114, FRD-215, FRD-217

**Outcome.** Communication and staff policy behave correctly with history and changing access.

**Work.** Exercise two-player friendship request/accept → send/reply → history → removal → disabled composer. Exercise authorized Admin policy/search/moderation actually supported, plus class changes, stale sends and failed sends. Test attachments only to their real supported scope.

**Acceptance.** History remains readable where allowed, unsupported replies are blocked by both honest UI and server authority, and accepted sends appear once. Drafts recover from network failures. Staff actions do not expose another class or imply unsupported teacher chat capability.

**Required evidence.** Two-student mounted flow with applicable Admin policy/permission cases and existing friendship backend regression evidence.

**18 December 2026 checkpoint.** Local signed-in Messaging receipt records exact source and installed migrations on main comparison `febbafc4819de6f1d47f93854202a9a57201d55c`. Reused the merged [#1116](https://github.com/kohnerbouchard-star/Student-Profile/pull/1116) friendship gate and the current scoped Messaging read and mutation owners. Laptop and phone Players completed search, request, acceptance, direct send and reply. An unavailable reply left its draft intact, and resending stored one reply. After removal the acting Player lost the composer while mounted. The other Player reopened the conversation, read the same two messages and had no composer. The teacher used MFA, found both messages, disabled and re-enabled that conversation, and saw no match from a different authorized class. The Admin card now distinguishes the conversation’s reply setting from the Players’ friendship requirement. The Player read-only wording was verified where the composer disappeared. Focused checks passed including the existing 59-case backend group and 76 Admin/Player source test executions. The subsequent FRD-312 policy receipt covers the local signed-in class-wide save and readback. See the follow-up below for mounted Player policy and acknowledgement evidence. The wider device matrix and hosted verification remain open. Continue FRD-310 independently.

**18 December 2026 mounted Player follow-up.** The signed-in Player receipt records the same disposable teacher policy owner, two active Players and exact relevant source. The mounted Player verified the teacher’s class-policy change for new conversations, retained existing history and re-enabled the form after the teacher restored the policy. The signed-in late-acknowledgement case retained the one already-accepted reply and removed both reply composers after friendship removal. The Friends panel now displays the authority’s retry delay when available and retains the selected friend. The 10 Player Chromium cases and five focused Node tests passed. Hosted exercise and the broader device matrix remain open.

### FRD-310

**Complete responsive, keyboard and accessibility acceptance**\
**Track:** Shared · **Milestone:** M5\
**Start dependencies:** FRD-011, FRD-015, FRD-017

**Additional closure dependencies:** FRD-117, FRD-219. Independent work may start before these close; parent acceptance must include them.

**Outcome.** Both applications remain usable across the supported layout and input matrix.

**Work.** Apply the viewport/content-state matrix to every route family and changed shared component. Check actual browser zoom/text enlargement, keyboard-only navigation, focus, semantics, contrast, reduced motion and reachable actions. Inspect required content and controls inside modals/drawers as well as the page.

**Acceptance.** No unexplained clipping, collisions, hidden actions or ordinary document overflow remains. Wide data/map regions have intentional local scrolling or alternatives. Resize and enlargement preserve context. Findings have exact task/component owners and are resolved before their route is accepted.

**Required evidence.** Browser/layout matrix with reviewed defects and resolutions for Player and Admin; automated checks complement manual inspection.

**18 December 2026 paired reflow checkpoint.** Mounted Overview and Market comparisons used local source `2181e3f10a6bdc6b17437cd2eeb612d82f36ecb6` over fetched main `febbafc4819de6f1d47f93854202a9a57201d55c`. At 360 × 568 CSS px with 200% root text, horizontal geometry passed while visible Overview labels and Market action words split mid-word. The Overview stacks sort controls and pairs each label above its record value in the smallest container. Market stacks Cancel and Confirm in the smallest review container and preserves the keyboard-scrollable details region. Material quote terms and actions retain their existing copy and authority. The paired reflow receipt records source blobs and measured widths. Eight Overview matrix combinations, four Overview leaderboard browser profiles, ten Market Chromium cases and four native 200% workspace probes passed locally. Native zoom measured the workspaces at 512 and 720 CSS px. The Market fixture covered in-flight quote refresh, exact values, keyboard dismissal and focus restoration. Two earlier 390 px runs hit the fixture/screenshot time limit, then the isolated functional check and the final suite passed with the longer test budget. Other browser engines, assistive technology, the connected pair and the remaining route matrix retain their own gates.

**18 December 2026 roster and attendance checkpoint.** The local receipt records source and fixtures against `3811314eca3851d7676bb863b42414f46588dee7`. Before the change, the Players sort label split into individual letters at 390 CSS px with 200% text, and Presence split at 1280 CSS px in the dense grid. The narrow roster now gives sort labels their intrinsic size and the desktop table leaves more room for the remaining headers. The corrected Attendance fixture mounts under the production styling boundary. It exposed 5 px of excess width at 360 CSS px with 200% text, resolved by constraining the body grid track. Six Admin Players groups and both Admin Attendance flows passed, preserving all roster fields, correction and scan controls, sort and drawer focus. Eleven Player Contracts and Profile Attendance Chromium cases passed, with one intentional duplicate tablet skip. Two further phone captures ran. The Contracts submit action remained readable and reachable. The enlarged Profile screenshot was blank, so Profile evidence is DOM geometry and behavior. The Contracts capture also exposed truncated Finance and Trade navigation labels at enlarged text. Resolve those in the Player mobile shell owner. Native zoom, other engines, assistive technology and hosted proof for these surfaces remain open.

**18 December 2026 mobile navigation follow-up.** The Finance and Trade clipping from the class-workflow review was corrected through the existing Player shell with all original routes and labels. See the [FRD-117 checkpoint](#frd-117) and local receipt. The verified operation covers Chromium with root text enlargement and native zoom. The larger FRD-310 matrix remains open.

**Bounded follow-up — shared review-dialog reflow.** Base `febbafc4819de6f1d47f93854202a9a57201d55c`, local branch `feat/shared-review-dialog-reflow-20261217`. At 360 × 568 CSS px with 200% root text, the Admin Settings confirmation left 19 px for a before/after value and 64 px for the body. The Player buy-quote body was 324 px wide with 529 px of scrollable content. Shared [Admin confirmation](../../admin/v2/src/components/AdminConfirmDialog.js), [Admin styles](../../admin/v2/styles/components.css), and [Player overlay styles](../../player-terminal/css/routes/player-terminal-shared-overlays.css) now stack long content and wrap actions as space narrows. Details remain reachable by keyboard. Existing review/confirm ownership and quote precision were preserved.

- **Admin local proof.** [Settings browser smoke](../../scripts/admin-v2-settings-browser-smoke.mjs) used `/admin/v2.html#settings` with synthetic API responses at 360, 390, 768 and 1440 CSS px, at default and 200% root text. It verifies long preset and timezone values, fully visible Cancel/Apply, initial Cancel focus, keyboard scrolling, Escape focus restoration, retained draft and zero writes from review cancellation.
- **Player local proof.** [Market browser regression](../../player-terminal/tests/browser/market-review-realtime.spec.mjs) loads the shipped `/index.html#market` stylesheet order and mounts the real Market order flow over a synthetic API. It checks buy and sell reviews at the same widths, plus 683 × 384 landscape, with both text sizes. It verifies quote text, horizontal fit, keyboard access, visible actions, restored focus and zero settlement on cancellation. Separate deferred/in-flight refresh checks verify preserved DOM and focus during buy and sell review.
- **Check results.** 24 Admin Chromium checks, 11 Player Playwright cases and 15 focused Node checks passed. The explicit viewport matrix ran once in desktop Chromium and was skipped in the mobile emulation project. JavaScript syntax and `git diff --check` passed.
- **UI text and limits.** Reviewed the rendered labels, quote and change guidance, and confirmation/cancel semantics against [UI-COPY-AUDIT-01](econovaria-frontend-redesign-ui-text-audit-v1.md). The Admin scroll region is named “Review details”; other reviewed wording is preserved. Fixture screenshots and tests establish bounded local evidence. Native zoom, other engines, touch assistive technology, other overlay states, contrast and reduced-motion checks across consumers, integrated signed-in acceptance and required PR gates remain open.

**Bounded follow-up — Player notifications and long records.** The installed dashboard at 360 × 568 CSS px and 200% root text rendered a 264 px alert text column with 1,915 px of overflowing content. The drawer extended 4 px off the left edge and Refresh was below all 20 loaded alerts. The [notification styles](../../player-terminal/css/player-terminal-communications-v2.css) keep the panel within the viewport, wrap full text and keep Refresh and Mark read above the list. Load more remains after the last record. The [installed inbox owner](../../player-terminal/src/features/notifications/notification-inbox-flow.js) retains the existing read permissions, batching and reconciliation. “Refresh alerts” describes the existing action. The bounded and unconfirmed mark-read wording remains accurate under UI-COPY-AUDIT-01.

- **Local proof.** The [mounted Player browser spec](../../player-terminal/tests/browser/player-notification-pagination.spec.mjs) checks the installed `/index.html#dashboard` styles, synthetic long title and summary, both action hit targets, the first record in view, Page Down, Tab, Escape, restored focus and no writes from keyboard review. The four viewport widths were 360, 390, 768 and 1440 CSS px at default and 200% text. Existing pagination, permission and partial-receipt cases cover the retained inbox behavior. All 24 cases passed across desktop and mobile Chromium projects. All 89 focused Node cases, JavaScript syntax and `git diff --check` passed.
- **Remaining acceptance.** See native zoom follow-up below. Other engines, assistive technology and signed-in hosted verification remain open. No API, database or release change.

**Bounded follow-up — Admin notification drawer and loan-review handoff.** On local `feat/shared-review-dialog-reflow-20261217`, based on fetched main `febbafc4819de6f1d47f93854202a9a57201d55c`, keyboard Tab originally skipped the scrollable notice list for the last loan-review action. The drawer also slid across the viewport under reduced motion, temporarily moving Close off-screen. The existing [Admin notification drawer](../../admin/v2/src/app.js) now provides a keyboard-focusable “Class notifications” region. [Shared drawer styles](../../admin/v2/styles/components.css) disable the slide with reduced motion. The notification header, Close and long notices fit more of the narrow viewport. The handoff continues through the existing Overview notice model, permission checks and Loans route.

- **Local proof.** The [mounted lifecycle fixture](../../scripts/admin-v2-game-lifecycle-browser-smoke.mjs) opens the shell drawer from Admin Overview with 12 synthetic notices, including long Korean and unbroken text, at 360, 390, 768 and 1440 CSS px and default/200% root text. It checks complete text, horizontal fit, focus on Close, Tab to the notices, Page Down, Tab to the permitted review action, Escape return to the bell, and the 360 px keyboard handoff to the exact synthetic loan application. Loan data is fetched through the installed read route. The fixture checks that the Loans handoff sends only read requests. All 30 mounted lifecycle cases, 36 Admin shell browser checks (with eight recorded legacy exceptions) and 80 focused Node cases passed. Syntax and `git diff --check` passed.
- **UI text and limits.** Rechecked the drawer title, scoped description and named scroll region against UI-COPY-AUDIT-01. Unconfigured, empty, loading and failed notices retain distinct messages. Native zoom follow-up is below. Assistive technology, other engines and signed-in staging acceptance remain open. No API, database or release work in this tranche.

**Bounded follow-up — native browser zoom and forced colors for both notification drawers.** Local candidate on `feat/shared-review-dialog-reflow-20261217`, starting from `498dee84d3a542396d507070d16481605a411c99` over fetched main `febbafc4819de6f1d47f93854202a9a57201d55c`. Used the [FRD-010 native zoom mechanism](../operations/evidence/frontend-redesign/frd-010/native-zoom.md) in disposable Chromium profiles. Per-tab zoom reported 2, device-pixel ratio rose from 1 to 2 and the CSS viewport narrowed from 640 × 681 to 320 × 340 and from 1024 × 681 to 512 × 340 while window bounds stayed fixed. Verified light forced colors at the smaller size and dark forced colors at the larger size using the installed entry points with synthetic reads.

- **Player.** At 320 CSS px, the stacked controls pushed the first alert below view and Dashboard text showed through the translucent drawer in forced colors. The [drawer uses an opaque surface and narrower action grid tracks](../../player-terminal/css/player-terminal-communications-v2.css). At 200% native zoom the first alert title starts at 220.2 CSS px with the drawer ending at 255.5 CSS px. Refresh and Mark read are visible, focused and hit-testable, and Escape restores focus. The focused [browser regression](../../player-terminal/tests/browser/player-notification-pagination.spec.mjs) caught the translucent backdrop before the fix and verifies the short forced-colors viewport. All 26 notification browser checks passed across desktop and mobile Chromium. JavaScript syntax and `git diff --check` passed.
- **Admin.** Close, the named scrollable region and the permitted loan-review button remained in the keyboard order. Page Down scrolled the list, Tab reached a visible outlined review action and Escape restored the bell. Long records fit the drawable width in both native windows. The mounted fixture required no Admin source correction.
- **Remaining acceptance.** No viewport or root-text emulation was used for the native result. The forced-colors regression separately uses the equivalent CSS viewport. Wider route coverage, other engines, assistive technology and signed-in staging remain open. No API, database or release changes.

**Bounded follow-up — Admin class picker and Player More menu.** Local starting head `e2b81bcd51617b3cb1e66f09e21a060d01dec0f0`, based on fetched main `febbafc4819de6f1d47f93854202a9a57201d55c`. At native 200% Chromium zoom, the Admin class picker wrapped the long class name, allowed keyboard focus to the full choice and returned to the picker on Escape. Native zoom applied to the existing Admin candidate without a source change. The Player More menu kept the selected route, but reducing zoom from 200% to 100% in a 1024 px window crossed the desktop breakpoint and left focus on `BODY`. A scrolled menu also moved Close out of view and let dashboard text show through its background.

- **Player correction.** [The breakpoint handler](../../player-terminal/src/app.js) moves focus to the current main content when More closes during widening. [The menu](../../player-terminal/src/components/layout.js) has a fixed heading and Close control above its scrollable choices, and the [mobile styles](../../player-terminal/css/player-terminal-recovery-ux.css) provide an opaque surface. The heading reads “More sections.” Accessible section names, existing route permissions, the game-code button and Escape behavior are preserved.
- **Local proof.** The [responsive shell test](../../player-terminal/tests/browser/player-shell-responsive.spec.mjs) reproduced the lost focus before the fix. After the change, the test covers reverse Tab, visible Close while the game-code action has focus, Escape return, desktop focus handoff and navigation to Account. Four Chromium cases and 114 Node characterization cases passed. The Chromium mobile project intentionally skips the two desktop-only navigation boundary duplicates. Four native probes from 640 × 768 and 1024 × 768 browser windows verified both surfaces at 320 × 340 and 512 × 340 CSS px, respectively. The narrower Player probe navigated to Account. The wider Player probe reset zoom to 100% and verified focus on `player-main-content`. JavaScript syntax and `git diff --check` passed.
- **Remaining acceptance.** Native probes use the disposable browser zoom setup from FRD-010 and synthetic data. This verifies the two surfaces and does not close the route, device or connected acceptance required by FRD-117, FRD-219 or FRD-310.

### FRD-311

**Accept visual baselines for all route families**\
**Track:** Shared · **Milestone:** M5\
**Start dependencies:** FRD-003, FRD-005, FRD-010, FRD-011

**Additional closure dependencies:** FRD-300. Independent work may start before these close; parent acceptance must include them.

**Outcome.** Visual quality is judged and protected across the complete Admin and Player scope.

**Work.** Review each completed route family and global state using realistic content. Correct hierarchy, typography, density, spacing, alignment, art crops, chart clarity and button prominence. Capture baselines in a consistent environment; record reviewer and candidate revision. Execute only when the corresponding route tasks are implemented in the candidate.

**Acceptance.** Every one of the 34 route rows and the required global views links to visual/layout evidence. A baseline is not accepted merely because screenshots match. No automatic blanket baseline regeneration hides a regression. User approval is recorded only when actually given.

**Required evidence.** Approved-by-named-reviewer baseline index, image comparisons and documented intentional differences.

**Bounded follow-up — integrated Market and Overview comparison.** The FRD-311 evidence index records a detached local candidate composed from the retained Market and Overview owner commits and the shared responsive branch. The overlapping Market browser fixture now uses the installed entry point for both long exact-value observations and the shared enlarged-text dialog matrix. The integrated candidate shares the two-decimal ordinary money formatter between the Market summary and the Player header, while confirmed quotes, funding lines, execution terms and API payloads retain exact precision.

Compared both routes against fetched main in the same Chromium environment at laptop, tablet and phone widths, with no document overflow in any of the sixteen captures. Codex inspected the class and action hierarchy, the chart and its seeded gap, and the Market review and currency display. UI-COPY-AUDIT-01 remains required for all affected states. Owner approval and signed-in FRD-300 remain open.

**Bounded follow-up — integrated Player and Admin Banking.** The paired Banking evidence records the FRD-106/205 owner commits and exact candidate. Reviewed 20 matched captures against main at laptop, tablet and phone widths, including a phone exchange quote and account activity. Player account cards now fit internally, the Admin account list and ledger wrap, and the Admin phone summary brings student search higher. Market's funding choices preserve exact availability, while ordinary summaries retain two decimals. Savings, transfers and the exchange quote use the reviewed Player wording under UI-COPY-AUDIT-01. Existing request, permission and settlement owners were reused. Owner approval, exact-decimal transport follow-up, hosted correction and settlement reconciliation remain pending.

**Bounded follow-up — integrated Player and Admin Loans.** The Loans evidence records the FRD-107/206 owner commits, shared table and exact candidate. The matched captures cover laptop, tablet and phone layouts, plus the phone Admin review and Player repayment plan. Fixed the Admin summary overflow found in the integrated candidate. The Player repayment heading and dates use readable recorded context while preserving the selected loan binding and exact terms. This applies UI-COPY-AUDIT-01 to the repayment forecast. Full route copy acceptance, owner visual approval and connected cross-role outcomes remain open.

**Bounded follow-up — integrated Player and Admin Contracts.** The Contracts evidence records retained FRD-108/207 owners and exact candidate. Reviewed 20 matched captures of both installed entry points at laptop, tablet and phone widths. Admin’s class summary reflows in two phone rows and the authoring actions remain visible around the scrollable form. The Player route renders teacher requirements as text, preserves the deadline instant and shows the date with year and time zone. Existing catalog, submission, review and reward owners remain authoritative. Reviewed class language and accurate due-time and submission wording under UI-COPY-AUDIT-01. Full route copy, owner approval, FRD-032 and connected outcomes remain pending.

**Bounded follow-up — integrated Player and Admin Marketplace.** The Marketplace evidence records the retained FRD-112/211 owners and exact candidate. Compared 20 matched captures against main. Long Player listings and Admin tables wrap within their regions. Reviewed expiry and review language under UI-COPY-AUDIT-01, preserving quote precision and existing command and class authority. The local browser checks cover synthetic purchase settlement and moderation. Full seller/dispute layouts, owner visual approval and signed-in purchase, refund and inventory reconciliation remain open.

**Bounded follow-up — integrated Player and Admin Inventory.** The Inventory evidence records the retained FRD-113/212 owners and exact candidate. Compared nine matched captures against main and reviewed the new phone item inspector. The Player route preserves exact holding identity across refresh and distinguishes available, reserved and missing quantities. Admin shows a class-scoped queue with labeled records and distinct approval and fulfillment. Applied UI-COPY-AUDIT-01 to the quantity and scope wording. Local checks use intercepted writes. Owner approval, authoritative Admin balance/destination evidence, canonical recipe linkage and signed-in reconciliation remain open.

**Bounded follow-up — integrated Player and Admin Crafting.** The Crafting evidence identifies both retained owners and the exact candidate. Compared 20 matched local renders. Player recipe requirements and quantity fields stay within their panels. Admin jobs wrap and expose explicit recovery and stale states. Applied UI-COPY-AUDIT-01 to the recipe, job and recovery wording. The integrated fixtures cover existing safe commands and their outcomes. Admin ingredient/output projection, owner approval and paid acquisition through signed-in output and Inventory reconciliation remain open.

**Bounded follow-up — integrated Player and Admin Store.** The Store evidence identifies both retained owners and the tested candidate. Compared 22 matched local renders. Player search and offers fit, checkout focus remains in the review, and the quote places the total and expiry above stock details. The Admin catalog retains its fields and actions, with a stacked phone form. Applied UI-COPY-AUDIT-01 to quote, funding and receipt language. Local fixtures keep existing settlement and catalog ownership. Visual approval, signed-in publication and paid purchase through Inventory and Crafting remain open.

**Bounded follow-up — integrated Player production and Admin Business Oversight.** The Business evidence identifies both retained owners and the tested candidate. Compared 20 matched local renders. Player requirements and run controls reflow and preserve reported quantities, limits and blockers. The Admin directory and readiness detail wrap, keep amounts exact and timestamp the read-only snapshot. Applied UI-COPY-AUDIT-01 to the checked production and oversight language. Local fixture evidence covers manufacturing interaction and class-scoped readings. Owner approval, remaining Player Business subworkspaces, signed-in manufacturing results and worker freshness remain open.

**Bounded follow-up — integrated Player Portfolio and Admin Market Monitor.** The Portfolio and Market Monitor evidence identifies both retained owners and the tested candidate. Compared nine matched local renders and the new phone recorded-price list. Portfolio shows listing-currency totals and unavailable holdings clearly, with the Banking link kept separate. The Admin directory wraps and the selected asset refresh updates its records while retaining filters and focus. Applied UI-COPY-AUDIT-01 to holdings and missing financial details. Owner approval, automatic scoped updates, exchange status and signed-in trade-to-positions reconciliation remain open.

**Bounded follow-up — integrated Player Dashboard and Admin Attendance.** The Dashboard and Attendance evidence records both retained owners and the exact candidate. Compared 18 local renders. The Player Dashboard keeps long next actions readable and opens the named World item. Admin Attendance reflows its five-field roster and keeps the selected-player status legible. Applied UI-COPY-AUDIT-01 to Contracts recovery and player selection. Local browser callbacks exercised scan and correction. Physical scanner, class date/history/export, owner approval and signed-in attendance-to-reward outcome remain open.

**Bounded follow-up — integrated Player and Admin Progression.** The Progression evidence records both retained owners and the tested candidate. Compared 20 matched local renders. Player rewards and skill requirements fit their panels and distinguish available, earned and unavailable effects. Admin keeps the student, reason and proposed correction visible and retains returned history. Applied UI-COPY-AUDIT-01 to these states. Local fixtures verify reward and correction behavior. Owner approval, the signed-in Staff correction and matching Player record, and hosted benefit proof remain open.

**Bounded follow-up — integrated Player and Admin Messages.** The Messages evidence records both retained owners and the tested source. Nine matched comparisons and two new Player captures cover search and read-only history, plus Admin moderation review. Player search preserves exact pagination, ordinary Inbox state and the original recorded timestamp. Admin moderation preserves the selected public record and focus. Reviewed UI-COPY-AUDIT-01 wording and date presentation. Older history, search-result reply behavior, owner approval and signed-in class/policy and moderation result reconciliation remain open.

**Bounded follow-up — integrated Player Profile and Admin Settings.** The Profile and Settings evidence identifies both retained owners and the tested candidate. Compared 20 matched local renders. Profile wraps identity fields and keeps device actions reachable. Admin names the class in review, preserves the entered changes, and distinguishes saved values from a failed readback. Applied UI-COPY-AUDIT-01 to the Account and Settings text. The fixture intentionally intercepts sign-out and class settings writes. Owner approval, Player assigned-country projection and signed-in dependent readback remain open.

**Bounded follow-up — Player News and Admin News & Event Monitor.** The News evidence ties the retained owners to 22 local captures and the checked candidate tree. Player story text wraps, keeps category and story selection, and returns keyboard focus to the reviewed story. Admin timeline records retain their fields and publication recovery action at narrow widths. The UI-COPY-AUDIT-01 local review covered feed availability, reported estimates and publication status. Visual owner review and connected proofs remain open.

**Bounded follow-up — Player World and Admin World.** The World evidence identifies the retained owners, exact tree, local screenshots and checks. Player uses class-readable country markers, preserves viewport and travel terms through refresh, and shows the full selected destination and location names. Admin uses the selected class in review, supports keyboard access to route consequences at enlarged text, and shows the new revision after a fixture route closure. UI-COPY-AUDIT-01 review covered departure recovery, unavailable travel, missing setup versus failed reads, and Campaign impact. Hosted travel, cross-role reconciliation and visual owner approval remain open.

**Bounded follow-up — Admin Logs.** The Logs receipt identifies the retained owner and exact local tree. List records and details wrap at narrow widths. The drawer preserves keyboard focus and reading position. The synthetic two-class fixture shows the first class’s records retiring during the second read and verifies the class header on each request. UI-COPY-AUDIT-01 review covered empty results, failed refresh and safe read-only detail. The server status/flagged predicate, related record links, supported export and hosted proof remain open. The next slice covers Player and Admin navigation.

**Bounded follow-up — Player and Admin navigation.** The navigation receipt records the existing owners, exact local tree and visual comparison. Player More mounts all 16 routes in the preview fixture, with a separate restricted-route check on the authenticated fixture. The Admin finder mounts all 18 authorized route shells and preserves selected class and an unsaved Settings draft across navigation. UI-COPY-AUDIT-01 review covers the available destinations, invalid and denied links, and keyboard help. Exact record links, full contextual help, hosted proof and visual owner review remain open. The next independent slice is FRD-202.

**Bounded follow-up — Admin Players.** The Players receipt identifies the retained roster and denial patch, exact local tree, and eight matched captures. Compact records preserve filters, sorting and return focus. The fixture verified correctly scoped profile and credential edits, an explicit CSV import with one-time credentials, and removal of the displayed roster and open detail after authoritative denial. The local result advances AUDIT-20261217-09. Hosted import and sign-in, connected attendance, and visual approval remain open.

### FRD-312

**Qualify failures, uncertain writes and context changes**\
**Track:** Shared · **Milestone:** M5\
**Start dependencies:** FRD-023, FRD-015, FRD-100, FRD-200

**Outcome.** Failures do not lose work, mix classes or fabricate economic success.

**Work.** Use representative affected routes to exercise slow/failed/partial reads, offline/reconnect, 429, expiry/revocation, stale response, uncertain write, double activation and render failure. Keep valid data visible with an appropriate status. Expand only where a distinct behavior or required gate needs evidence.

**Acceptance.** Safe retries reconcile through authoritative state. Committed success survives failed follow-up reads. A failed panel does not collapse the entire application. Class/session transitions dispose old state and cannot retarget commands. Required existing auth and idempotency checks remain intact.

**Required evidence.** Focused fault cases, mounted interaction evidence and recorded pass/blocked/fail distinctions.

**18 December 2026 Admin Messaging policy checkpoint.** The signed-in local receipt records source and environment at main `7e1c24d9e1f9c8a0ed7d6063a8ba0175dae8c440`. The browser exposed a policy save rejected before dispatch by the standard Admin transport, because it lacked its request identifier. The existing Messaging controller now supplies the identifier using the same generator as moderation; the policy payload and server contracts stay intact. At 390 CSS px with 200% root text, one authenticated save returned 200 upstream before the browser lost the response. The Admin confirmation closed, focused the settings reload and blocked another review. An injected 503 on the first read retained the draft and lock. The next real selected-class GET displayed the active settings and allowed another review. Restoring the original settings through Admin returned the disposable class to its original policy while the control class was unchanged. The copy uses the UI audit’s unconfirmed-save wording. All 78 focused source test executions passed. The broader fault matrix, mounted Player policy transition and hosted proof remain open.

**18 December 2026 Loan repayment follow-up.** The signed-in local receipt records teacher approval and a Player’s ELD 1.37 partial payment. The connected fetch adapter now classifies a lost Loan payment reply through the existing recoverable network-error flow, preserving its request identifier. Player Loans explicitly says the payment could not be confirmed and directs the Player to payment history. The verification dropped the first browser reply after the upstream 200, then used the unchanged form without reloading. Both requests used the same identity. PostgreSQL recorded one payment, one ELD 1.37 Checking debit and a matching ELD 1.37 principal decrease. The Player saw the receipt on the same page. The explicit refusal path remains separately covered. Initial focused Chromium ran 18 cases and the final connected-fetch case passed on desktop and phone. The 143 focused source test executions passed. Browser restart and full payoff recovery, the rest of the fault matrix and hosted evidence remain open.

### FRD-313

**Measure frontend responsiveness and request budgets**\
**Track:** Shared · **Milestone:** M5\
**Start dependencies:** FRD-023, FRD-024, FRD-104, FRD-204

**Outcome.** Live information stays efficient at realistic classroom usage.

**Work.** Measure baseline/candidate request rate and bytes, duplicate reads/connections, update work, interaction responsiveness and memory/listener growth through repeated route/context changes. Use representative class data and realistic tick cadence. Coordinate broader mixed economic load with its existing owner rather than duplicating backend capacity work.

**Acceptance.** Market ticks do not refetch whole pages/history or redraw unrelated nodes. Idle/hidden/off-route behavior is bounded. No accumulating listeners or reconnect storm is observed. Record measured budgets and tested limits; do not invent universal latency, capacity or egress claims.

**Required evidence.** Comparable network/performance traces and results at the declared workload, with regression thresholds recorded from evidence.

**18 December 2026 Player Market checkpoint.** Signed-in local request receipt compares identical disposable class and browser workloads on `c42952bedfe13fb46067b4a768442bc911aa6654` and the corrected controller. Route changes were treated as both normal route loads and live resumes. The route lifecycle now owns the route change, while the live owner retains visibility resume, reconnect, pending invalidations, and periodic cadence. Across six route transitions the sample recorded 19 to 10 GET starts and 746,148 to 140,261 decoded response bytes. Market directory starts on three returns fell from six to one, Contracts starts from five to one, and selected chart history started once per return in both samples. Three groups of eight visible signals yielded three quote reads without replacing the chart. Simulated hidden and off-route phases yielded no Market reads and visibility resume yielded one. Four held-quote browser cases, two default composition browser cases and 38 focused source tests passed. The request counts and captured bytes describe this single local workload. Longer listener and memory budgets, native background behavior and broader hosted and multi-client acceptance remain open.


**18 December 2026 Admin Market Monitor checkpoint.** Signed-in local request sample records GET starts and decoded response bytes for the initial load, explicit directory refresh and selected asset refresh. The route-level control guard reduced initial starts from six to three under a deliberately held first load. The three canceled starts had no captured response bodies. No API, migrations or configuration changed. All 76 focused source checks and 40 mounted Chromium checks passed. Next measure longer foreground and hidden Player workloads and the Admin class-switch and background budgets. Hosted and multi-client qualification remains open.


**18 December 2026 Player cadence follow-up.** The first longer signed-in Player sample caught a Banking and FX freshness update rebuilding the workspace after about 30 seconds. The existing Market presenter now skips a repaint when only Banking read timestamps change and still renders real balance or availability changes through the existing path. On the comparable candidate the original chart stayed attached through idle and six bursts. Six bursts started six directory reads, while selected history followed its independent cadence. The candidate made zero directory or history requests during 33 seconds of simulated hidden visibility and while settled in Contracts. Resuming produced one directory read and one due history read. Chromium listener counts were 141 initially, 141–144 across the route-cycle samples and 142 at the end. Post-GC heap moved from 4.36 to 5.24 MB in that run. These renderer samples are insufficient to establish long-run heap stability. Four held or deferred trade-review cases, two history-plot checks, the new chart and funding-access regression, and 14 focused source checks passed. No API, SQL, configuration or release change. See the signed-in Admin class-switch follow-up below. Native visibility and broader workload and hosted budgets remain open.


**18 December 2026 Admin class-switch follow-up.** The signed-in local evidence covers a teacher moving between two classes with a chart refresh and a directory response still pending. The old requests were canceled in Chromium and each new class read the directory, recent trades and events once. The Market filter and open drawer were retired with the old context. Ten seconds idle, 16 seconds simulated hidden, and the checked visibility return initiated zero Market requests. The return performed one session status and one authorization refresh. The route now displays the exact selected class in its page heading at phone width. The normal class selection and Market read paths retain their existing authority. The mounted Market access-state check is recorded in FRD-204. The selected-chart cadence receipt adds one signed-in chart-only GET at the visible one-minute cadence and none after closing the drawer. The mounted suite verified an independent chart update, the class Retry-After window, and focus at recovery. Native background, transport handover and hosted class scope remain open.


### FRD-314

**Retire superseded frontend code and consolidate ownership**\
**Track:** Shared · **Milestone:** M5\
**Start dependencies:** FRD-011, FRD-012, FRD-013

**Additional closure dependencies:** FRD-300. Independent work may start before these close; parent acceptance must include them.

**Outcome.** The finished redesign has clear component, CSS and lifecycle ownership.

**Work.** After each affected consumer is qualified, remove only superseded styles/render paths/fixtures and obsolete wiring. Preserve the retained Admin source-preservation exception until its existing owner resolves it. Check imports, public entrypoints, route hooks and architecture budgets. Do not resurrect the already-merged Business composition defect.

**Acceptance.** No duplicate live owner remains for a migrated component/resource. Shared imports and normal served entrypoints remain valid. Removing a recovery layer has parity or intentional-change evidence. Existing invariants/gates are retained; cleanup does not conceal an unresolved feature.

**Required evidence.** Bounded removal diffs, affected consumer checks and current architecture/CSS/wiring ratchets.

### FRD-315

**Audit complete scope and close the redesign acceptance matrix**\
**Track:** Cross-role · **Milestone:** M5\
**Start dependencies:** FRD-000, FRD-001, FRD-002, FRD-003, FRD-004, FRD-005, FRD-006, FRD-010, FRD-011, FRD-012, FRD-013, FRD-014, FRD-015, FRD-016, FRD-017, FRD-020, FRD-021, FRD-022, FRD-023, FRD-024, FRD-030, FRD-031, FRD-032, FRD-033, FRD-034, FRD-035, FRD-100, FRD-101, FRD-102, FRD-103, FRD-104, FRD-105, FRD-106, FRD-107, FRD-108, FRD-109, FRD-110, FRD-111, FRD-112, FRD-113, FRD-114, FRD-115, FRD-116, FRD-117, FRD-200, FRD-201, FRD-202, FRD-203, FRD-204, FRD-205, FRD-206, FRD-207, FRD-208, FRD-209, FRD-210, FRD-211, FRD-212, FRD-213, FRD-214, FRD-215, FRD-216, FRD-217, FRD-218, FRD-219, FRD-300, FRD-301, FRD-302, FRD-303, FRD-304, FRD-305, FRD-306, FRD-307, FRD-310, FRD-311, FRD-312, FRD-313, FRD-314

**Outcome.** Admin, Player and cross-role completion are independently demonstrated.

**Work.** Reconcile all task rows, route/action/state entries, assets, contracts, dependencies and evidence against the final integrated candidate. Include every Player/Admin route even if it was not exercised by a single cross-role journey. Add missing required coverage before closing; separate optional suggestions from required scope.

**Acceptance.** Every required route/action has functional, responsive and visual evidence, with no unresolved required dependency. Exact source, tests, reviewer, staging applicability and limitations are recorded. Completion is not inferred from route count, a screenshot or an implementation percentage.

**Required evidence.** Final coverage audit with exact source links and explicit remaining blockers or actual authorized scope changes.

### FRD-400

**Prepare a compatible release candidate and rollout plan**\
**Track:** Release · **Milestone:** M6\
**Start dependencies:** FRD-315

**Outcome.** A bounded Admin + Player release candidate can be qualified without changing the earlier release scope.

**Work.** Coordinate the existing production-promotion owner. Identify immutable source, frontend/backend artifacts, configuration, required migrations/capabilities, safe feature exposure and rollback target. Keep the already-authorized merged release separate from later redesign commits. Use the established release path and current effective authorization.

**Acceptance.** Manifest binds both applications to compatible backend contracts. Missing hosted dependencies are resolved or remain explicit blockers. Feature flags, if used, do not create duplicate data owners. Rollback restores a compatible frontend and does not pretend to undo economic history or forward migrations.

**Required evidence.** Candidate manifest, compatibility/recovery analysis, current release-owner reconciliation and precise rollout/observation criteria.

**Source anchors to inspect.** docs/operations/production-change-control.md; docs/operations/release-promotion-runbook.md

### FRD-401

**Qualify the exact candidate in staging**\
**Track:** Release · **Milestone:** M6\
**Start dependencies:** FRD-400

**Outcome.** The exact Admin + Player candidate works against the intended integrated environment.

**Work.** Deploy/qualify through the authorized staging workflow, binding source/artifact/configuration/migration identities. Run required gates and relevant real Player/Admin/cross-role smoke. Verify the actual served entrypoints rather than an older Preview or local fixture.

**Acceptance.** Both applications and changed contracts match the qualified source. Freshness, story delivery, staff permissions, transactions and data display work in the actual environment. Passing an earlier branch is not evidence for this candidate; an unavailable gate remains blocked.

**Required evidence.** Exact-candidate staging receipts, browser/API/required CI results and environment identity without secrets.

### FRD-402

**Promote through the existing release process when authorized**\
**Track:** Release · **Milestone:** M6\
**Start dependencies:** FRD-401

**Outcome.** The qualified redesign reaches production under the existing release controls.

**Work.** Check whether current session authorization covers this precise redesign candidate; honor it without asking again. If it does not, finish the concrete release packet first and ask only for the missing final authorization with the controlling rule identified. Use the protected normal release path; do not bypass holds, change owners or run manual production schema operations.

**Acceptance.** Protected receipts identify the actual deployed source/artifacts/configuration for Admin and Player. No unmerged draft or stale candidate is promoted. Preserve existing stage/production separation, migration compatibility and rollback procedure. This planning package itself is not deployment authorization.

**Required evidence.** Actual production promotion receipts, immutable identity and recorded applicable authorization.

### FRD-403

**Observe production and record final handoff**\
**Track:** Release · **Milestone:** M6\
**Start dependencies:** FRD-402

**Outcome.** The released experience remains healthy and its operational state is documented.

**Work.** Run approved production-safe smoke for both surfaces, inspect frontend/API errors, update freshness, event backlog and relevant worker outcomes through the defined observation window. Follow rollback/forward-correction triggers if needed. Update this master, the global ledger and release record with actual deployed status and remaining work.

**Acceptance.** Critical Player/Admin journeys and observed update behavior match the qualified release. Rollback readiness and compatibility are retained. Implementation, merge, staging, deployment and production observation are reported separately. No claims exceed the tested scale or window.

**Required evidence.** Production-safe verification/observation receipts, final checkpoint and any follow-up task IDs.


## 11. Verification and release acceptance

[UI text audit addendum](econovaria-frontend-redesign-ui-text-audit-v1.md): apply its Player/Admin language and state criteria before closing affected route and release tasks. It adds acceptance to existing tasks, not new task IDs.


### 11.1 Common completion rule

For each route/component/workflow:

- Every in-scope action is discoverable, connected to the correct supported contract and permission, and mapped in the inventory.
- Loading, empty, partial, stale, unavailable, denied, pending, rejected, uncertain and successful states are handled where applicable.
- Realistic content and required controls fit the supported size/enlargement cases; keyboard, focus, scroll and resize behavior work.
- Data updates preserve unrelated nodes and UI/command state. Context changes reject retired responses/subscriptions.
- Authoritative outcomes are shown accurately; retries cannot invent or repeat economic effects.
- Cross-view and cross-role dependents reconcile correctly.
- Human or agent visual review actually inspects rendered hierarchy, typography, art, spacing, alignment and density; reviewer identity and limitations are recorded. Do not call an agent review user approval.
- Relevant regression and required repository gates pass on the exact candidate, and required staging/runtime evidence exists.
- The task has merged before VERIFIED_COMPLETE; documentation-only planning and fixture-only demos do not qualify as implemented capability.

### 11.2 Separate evidence dimensions

| Dimension | What constitutes evidence |
| --- | --- |
| Source/contract | Current code and actual public read/command/permission mapping |
| Functional | Supported action, rejection and relevant recovery produce authoritative state |
| Browser/layout | Actual rendered behavior at required sizes; focus, overlays, scrolling, resizing and node/state preservation |
| Visual | Reviewed composition, hierarchy, art, density, spacing and alignment with recorded corrections |
| Integration | Real related Player/Admin views agree after the operation |
| Staging | Exact candidate/source/artifact/configuration against the intended integrated environment |
| Production | Actual deployed identity and approved observation, only after a real release |

Record command, exit/result, revision, environment, timestamp, evidence path/URL and reviewer as applicable. Passed, failed, skipped, cancelled and unavailable are distinct. The previous 27 source-test passes remain dated baseline evidence; they are not new execution or a visual certificate for this redesign.

### 11.3 Verification tiers

During development, run the smallest meaningful checks for the changed behavior. A button spacing change needs its affected states/layouts, not a new implementation-mirroring test suite. Shared render, auth, economic contract or cross-role changes need the corresponding deeper evidence.

At tranche closure, preserve current `CONTRIBUTING.md` and applicable workflow requirements. The inspected contribution guide includes repository tests, Backend typecheck and smoke, with browser checks for UI changes and database replay/lint for SQL changes. Resolve the exact current commands/toolchain from the repository before running them. Current known commands include:

```sh
nvm use
npm test
npm --prefix backend run typecheck:all
npm --prefix backend run smoke
```

Use lockfiles and the repository's permitted installation procedure before those commands when needed. Do not update dependency versions or bypass required lifecycle/verification steps simply to make the environment run. Existing source checks worth retaining where applicable include the architecture ratchets, Player CSS foundation, Business workspace boundary, runtime interaction wiring, Player live-render/history/decision/delivery checks and current Admin browser smoke.

API/auth/admission changes require valid owner, wrong role/game/player, expired/revoked, replay and relevant concurrency cases. SQL changes require the owning forward-migration, replay/lint and transaction/compatibility evidence. Tests cannot be weakened or converted to mocks to avoid the actual failing boundary.

Do not trigger every workflow for every task. Determine required/critical checks from current repository authority and changed paths, reuse valid evidence for the same final candidate where permitted, and rerun checks invalidated by changes. Do not merge an older green revision over a newer unqualified head.

### 11.4 Visual baseline policy

Use stable synthetic data, fonts, clock, viewport, browser and rendering environment. Review the initial image for design quality before accepting it. Compare future renders with that reviewed baseline. Record intentional changes and inspect diffs; never regenerate all baselines just to silence failures. Playwright supports screenshot comparison, and its documentation explains environment-dependent rendering [W3].

A missing browser executable or protected runtime access blocks the corresponding evidence, not unrelated planning or implementation. Repair the environment through the supported route and keep the gate open until actual evidence exists.

### 11.5 Independent final acceptance

**Player acceptance** requires all Player route tasks, access/navigation/global states, applicable narrative/live work, real connected actions, responsive evidence and visual review.

**Admin acceptance** requires all 18 operational routes, staff access/recovery/class context, supported authoring/review/oversight, efficient repeated operations, responsive dense layouts and its own visual review.

**Cross-role acceptance** requires attendance/reward, Contracts/review/reward, loans/notices/decision, Store/Crafting/progression, Business/Marketplace/oversight, story/delivery/choice/history and supported messaging/policy journeys. Actual unavailable modes must remain visible as required dependencies or documented owner scope decisions.

FRD-315 cannot close merely because one reference screen looks excellent. It depends on every required pre-release task and the complete action-level inventory.

### 11.6 Release and rollback

Follow `docs/operations/production-change-control.md`, the existing promotion runbook and the current release owner. Reconcile the dated production handoff before acting. It documented publication/migration/parity/artifact/recovery constraints; this frontend plan does not waive them or certify that they remain unresolved today.

Bind the exact source, frontend and backend artifact identities, migration/configuration compatibility, environment, staging receipts, rollback target and observation window. If the actual mechanism rebuilds per environment, resolve that against the repository's artifact-promotion contract through its reviewed adapter; do not call different bytes the same promoted artifact.

Authorization already given for a release remains effective within its actual scope. Do not request it again. Future redesign commits are not silently added to the earlier merged-release candidate. If a final authorization or enforced review is genuinely missing, complete the concrete reviewable packet first, then identify the exact action, source and reason for the remaining request.

Frontend rollback restores a compatible prior UI; it does not reverse a committed purchase, choice, reward or migration. Preserve API compatibility or a coordinated rollout where necessary. Observe both Player and Admin after promotion, including update freshness and relevant economic outcomes, not only HTTP availability.

## 12. Dependency, decision, evidence and handoff records

### 12.1 Initial dependency register — reconcile before implementation

| ID | Required issue / owner | Affected tasks | Initial disposition |
| --- | --- | --- | --- |
| DEP-01 | Paid canonical Store ingredient identity; existing #1114 | FRD-110/111/209/210/304 | New-class identity fix #1114 merged at `986f99f65`. Existing classes and signed-in acquisition through output still require qualification. |
| DEP-02 | Actual pending-loan notices; existing #1118 | FRD-201/206/303 | Reuse authoritative queue, exact count and bounded list; not a generic inbox. |
| DEP-03 | Generic FX/workforce freshness; existing queue B3 | FRD-014/106/109/208 | One owner; reconcile and reuse any merged correction. |
| DEP-04 | Exact Banking DTO decimals; existing queue C2 | FRD-016/106/205/303 | Formatting alone cannot repair already-lost precision. |
| DEP-05 | Skill benefit availability/consumers; existing queue B7 | FRD-116/216/304 | Skill spending guard #1125 merged at `1e4f54d67`. Preserve earned history and qualify signed-in Crafting and other supported consumers. |
| DEP-06 | Campaign audience support; existing queue B6 | FRD-030/034/213/214/306 | Validate supported combinations before activation; targeted delivery must actually work. |
| DEP-07 | Timed services/callers and outcome observability; queue B2/B4 | FRD-109/208/209/305/313 | UI states follow real worker outcomes; do not add duplicate timers. |
| DEP-08 | Historical thread reply availability; queue C3 | FRD-114/215/307 | Preserve history, reflect current friendship/policy and retain server denial. |
| DEP-09 | Canonical funded-dispute refund; queue B8 | FRD-112/211/305 | Reuse correction owner; no frontend inventory writer. |
| DEP-10 | Existing production release, exact-source gates and recovery | FRD-400–403 | Separate existing candidate from future redesign; refresh live evidence. |
| DEP-11 | Authorized update admission/public IDs/handover | FRD-021–023 | Qualify current publisher/session architecture; implement minimum missing contract. |
| DEP-12 | Durable Chronicle/history/effect reads | FRD-033/034/306 | Reuse records; add scoped pagination/read support where absent. |
| DEP-13 | Active Story delivery and presentation/choice metadata | FRD-030–035/306 | Explicit real delivery and owner mapping; no Campaign capability by implication. |
| DEP-14 | Usable browser and visual execution environment | FRD-005/300/310/311/401 | Pinned Chromium captures and comparison have local evidence. The classroom device, browser and version policy and representative coverage of that matrix remain open. [Browser baseline](../operations/evidence/frontend-redesign/frd-005/README.md). |
| DEP-15 | Legacy Admin persistence IDs in installed class, roster, Market, Store and Contracts adapters | FRD-013/016/200/202/204/207/209/210/219/300/301/304/306 where affected | Introduce compatible public references through the scoped source owners before expanding deep links. [Admin compatibility review](../operations/evidence/frontend-redesign/frd-006/admin-compatibility.md#existing-browser-reference-boundaries). |

Queue labels identify the saved audit execution list, not necessarily existing repository task IDs. FRD-000/006 must map them to current ledger IDs and active owners. A dependency is closed only by linked evidence, not by copying its label into this document.

### 12.2 Decision log — append, do not erase history

| Decision | Date | Current decision | Basis / revisit trigger |
| --- | --- | --- | --- |
| DEC-01 | 2026-12-10 | Both Admin and Player are mandatory, parallel tracks after foundations. | Explicit owner clarification. |
| DEC-02 | 2026-12-10 | Preserve modular existing applications and server authority; redesign presentation incrementally. | Existing API/controller boundaries and current scope. Revisit only for a demonstrated need. |
| DEC-03 | 2026-12-10 | Selective rendering precedes transport change. | Existing Player broad data-render path; a socket alone does not fix it. |
| DEC-04 | 2026-12-10 | Evaluate existing private Broadcast foundation first; final transport follows admission/hosting evidence. | Existing committed-tick publisher; current session and proxy constraints. |
| DEC-05 | 2026-12-10 | Unified narrative presentation preserves separate Story/Contracts/Campaign authorities. | Current supported capability contracts. |
| DEC-06 | 2026-12-10 | Chronicle must be durable and replay-safe. | Required revisit/aftermath experience. |
| DEC-07 | 2026-12-10 | Keep one master status ledger and link the global roadmap. | Prevent competing progress records across sessions. |
| DEC-08 | 2026-12-10 | Paired reference proves Player gameplay and Admin operations before broad visual propagation. | Equal role coverage and early design verification. |

For later decisions record alternatives considered, evidence, affected task IDs and whether the decision changes required scope. Record genuine owner scope changes explicitly; do not convert a blocker into a silent deferral.

### 12.3 Per-task evidence record template

```text
Task ID(s):
Outcome actually implemented:
Owner / branch / PR:
Baseline SHA / candidate SHA / merge SHA:
Changed files and public contracts:
Backend dependencies / migrations / routes / RPCs:
Functional commands, results and evidence links:
Browser / viewport / content-state results:
Visual reviewer, findings, corrections and baseline links:
Cross-role authoritative receipts:
Staging source/artifact/configuration identity and evidence:
Production identity/observation (only if actually deployed):
Known limitations / blocker / controlling rule:
Status change and justification:
Next exact task:
```

Store detailed evidence under a consistent repository path such as `docs/operations/evidence/frontend-redesign/<task-id>/`, or the existing approved artifact system. This is a proposed evidence destination, not a claim that it already exists. Keep secrets, raw student data and credentials out of files, screenshots and logs.

### 12.4 End-of-session handoff template

```text
Current source and working tree:
Completed / implemented-not-merged task IDs:
Player progress:
Admin progress:
Cross-role progress:
Current owner branches/PRs and claimed shared files:
Evidence added and checks still pending:
Backend/release dependencies:
Design decisions or scope changes:
Exact next task(s), dependency readiness and next command/action:
Master/global roadmap updates:
```

Update this checkpoint before a session ends or context is handed off. Leave sufficient state for the next Codex session to continue from the actual repository rather than ask the owner to reconstruct prior work.

### 12.5 Suggested global Scope Intake entry

Use only after confirming no existing item already owns this request; adapt the ID if needed without losing FRD references.

> **FRONTEND-REDESIGN-20261210 — complete Admin and Player frontend redesign:** PLANNED. Owner requests a comprehensive, polished redesign of both applications, including all current routes/global flows, responsive consistent components, rich game information, selective market/chart updates, strategy-style narrative decisions/outcomes/Chronicle, teacher operations and cross-role acceptance. Detailed scope, task IDs, dependencies and evidence live in `docs/roadmaps/econovaria-frontend-redesign-master-v1.md`. Coordinate existing #1114/#1118/#1119 and current follow-up owners. Preserve prior six-task closures, server authority and existing release controls. Documentation is not implementation or deployment completion. Next: FRD-000/001 current-source adoption and baseline reconciliation.

## 13. Source references

Repository source links are pinned to the inspected source anchor. They are evidence and navigation aids, not instructions to work on an obsolete checkout. Refresh current main and owners before implementation.

- [S1] — Player route registry.
- [S2] — Admin navigation registry.
- [S3] — Served application entrypoints.
- [S4] — Player application composition/rendering.
- [S5] — Player render subscription.
- [S6] — Player stylesheet composition.
- [S7] — Freshness policy and resource registration anchor.
- [S8] — Market normalization/history retention anchor.
- [S9] — Committed stock runner and publication anchor.
- [S10] — Story delivery flow.
- [S11] — Campaign supported effect contract.
- [S12] — Existing Admin browser smoke.
- [S13] — Authoritative beta completion ledger.
- [S14] — Repository agent instructions.
- [S15] — Contribution and verification requirements.
- [S16] — Production change control.
- [W1] — W3C reflow guidance, checked 10 December 2026.
- [W2] — W3C modal dialog interaction guidance, checked 10 December 2026.
- [W3] — Playwright visual comparison guidance, checked 10 December 2026.

Additional planning inputs: [Frontend blueprint, current saved version](https://chatgpt.com/library?file_id=libfile_fde3_f-34d400146fa88191a5d1ed6047c24ac7_ae56e4022338819186e17cdd17ebe1c9&account_id=personal); [Codex audit execution list](https://chatgpt.com/library?file_id=libfile_fde3_f-22ea4c12ead88191a3222746028c46cb_ae56e4022338819186e17cdd17ebe1c9&account_id=personal); [production promotion handoff](https://chatgpt.com/library?file_id=libfile_fde3_f-e2aaf63aa21481919b45efb261b543db_ae56e4022338819186e17cdd17ebe1c9&account_id=personal). Their relevant requirements are incorporated in this master; repository authority and fresh implementation evidence prevail over dated status claims.

[S1]: https://github.com/kohnerbouchard-star/Student-Profile/blob/c4caaef8150196cf58f1c044bfff34b9c06e4b64/player-terminal/src/core/route-renderer.js
[S2]: https://github.com/kohnerbouchard-star/Student-Profile/blob/c4caaef8150196cf58f1c044bfff34b9c06e4b64/admin/v2/src/core/navigation-registry.js
[S3]: https://github.com/kohnerbouchard-star/Student-Profile/blob/c4caaef8150196cf58f1c044bfff34b9c06e4b64/vercel.json
[S4]: https://github.com/kohnerbouchard-star/Student-Profile/blob/c4caaef8150196cf58f1c044bfff34b9c06e4b64/player-terminal/src/app.js
[S5]: https://github.com/kohnerbouchard-star/Student-Profile/blob/c4caaef8150196cf58f1c044bfff34b9c06e4b64/player-terminal/src/core/terminal-render-subscription.js
[S6]: https://github.com/kohnerbouchard-star/Student-Profile/blob/c4caaef8150196cf58f1c044bfff34b9c06e4b64/player-terminal/index.html
[S7]: https://github.com/kohnerbouchard-star/Student-Profile/blob/c4caaef8150196cf58f1c044bfff34b9c06e4b64/player-terminal/src/api/freshness.js
[S8]: https://github.com/kohnerbouchard-star/Student-Profile/blob/c4caaef8150196cf58f1c044bfff34b9c06e4b64/player-terminal/src/api/market-read-model.js
[S9]: https://github.com/kohnerbouchard-star/Student-Profile/blob/c4caaef8150196cf58f1c044bfff34b9c06e4b64/backend/src/domains/stocks/application/runStockMarketRunner.ts
[S10]: https://github.com/kohnerbouchard-star/Student-Profile/blob/c4caaef8150196cf58f1c044bfff34b9c06e4b64/player-terminal/src/features/notifications/story-delivery-flow.js
[S11]: https://github.com/kohnerbouchard-star/Student-Profile/blob/c4caaef8150196cf58f1c044bfff34b9c06e4b64/backend/src/domains/campaign/contracts/campaignRuntimeContracts.ts
[S12]: https://github.com/kohnerbouchard-star/Student-Profile/blob/c4caaef8150196cf58f1c044bfff34b9c06e4b64/scripts/admin-v2-browser-smoke.mjs
[S13]: https://github.com/kohnerbouchard-star/Student-Profile/blob/c4caaef8150196cf58f1c044bfff34b9c06e4b64/docs/roadmaps/econovaria-beta-completion-roadmap-v1.md
[S14]: https://github.com/kohnerbouchard-star/Student-Profile/blob/c4caaef8150196cf58f1c044bfff34b9c06e4b64/AGENTS.md
[S15]: https://github.com/kohnerbouchard-star/Student-Profile/blob/c4caaef8150196cf58f1c044bfff34b9c06e4b64/CONTRIBUTING.md
[S16]: https://github.com/kohnerbouchard-star/Student-Profile/blob/c4caaef8150196cf58f1c044bfff34b9c06e4b64/docs/operations/production-change-control.md
[W1]: https://www.w3.org/WAI/WCAG22/Understanding/reflow.html
[W2]: https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/
[W3]: https://playwright.dev/docs/test-snapshots

**FRD-104/201/300 connected follow-up.** Exact paired source `b8292eb59` passed local installed Player Market on WebKit tablet after 484 migration files replayed. Tick 43 at ELD 8.2500 refreshed without replacing the quote under review. Stale confirmation settled nothing. One fresh two-share trade debited ELD 16.50 from Checking, leaving ELD 983.50, with matching Portfolio readback. The isolated database shut down cleanly. Next verify the paired Admin action against the same source. Hosted acceptance remains open.

On the same paired source, an isolated WebKit 768 × 1024 fixture with 484 replayed migrations verified the Admin Overview action and its Player result. Staff opened the scoped loan notice by keyboard and approved 200.00 ECO. Alerts moved from two to one while the other notice stayed visible. Player loaded the approved facility and repaid 20 ECO, with one posting and 180 ECO outstanding. The older fixture was aligned with current headings, metric placement and receipt copy. App source was unchanged. Hosted acceptance remains open.

Connected FRD-300 now also passes both journeys on phone and laptop Chromium at the same source. The Overview profiles used touch emulation and keyboard notice activation. Each run replayed 484 migrations and shut down cleanly. Ordinary hosted sign-in and protected staging remain open.

**FRD-204/313 owner reconciliation.** The current-main Market Monitor review branch already includes authoritative instrument retirement at `cd03350f0` on `58de5e2d9`. Exact clean owner passed 91 source checks, 46 Chromium fixture checks and Roster equivalence. Retirement restores heading focus and keeps detail through transient directory failures. No duplicate patch needed. Next review this owner for inclusion in the paired candidate and qualify the installed hosted source.

**FRD-300 local qualification.** Base `58de5e2d9`, paired review runtime `6e73c7683`, and inventory-only successor `c3bb970ac`. The exact successor passed root `npm test`, backend typecheck of 28 Edge entry points, backend smoke, and Roster runtime equivalence. The runtime passed 60 Player Market Chromium cases with two project-specific skips and 36 Admin Chromium smoke checks with eight expected legacy-contract exceptions and zero failures. The earlier synthetic connected proof belongs to `5a0ca918`. Review the paired candidate, then qualify the approved exact build with signed-in Player Market and Staff Overview on staging. FRD-300 remains IN_PROGRESS.

**FRD-204/313 integration.** Runtime `d4f0fff7f` integrates the 15 owner paths from `cd03350f0` into paired source `b8292eb59` on main `58de5e2d9`. Roster metadata is refreshed separately for the combined runtime. Prior connected Market and Overview receipts apply to their recorded source. Qualify this combined candidate before publication and staging.

**FRD-204/312 copy audit.** Runtime `90f3bac0d` uses plain language for an active Market refresh and for retained data when refresh fails without a service message. Existing service messages and retry behavior remain intact. All 91 source checks and 46 installed Chromium checks passed, including rendered refresh feedback and retained rows. Hosted acceptance remains open.

**FRD-201/312 notification copy.** Runtime `695863f96` labels explicit unconfigured notification data “Notifications aren’t set up” in Overview and the drawer. The wording works for class and global reads. Configured empty still shows zero and the existing empty messages. Four notification source cases passed. The existing panel and drawer assertions passed in four focused Chromium scenarios at 390 and 1280 CSS px. The full Admin browser sweep and hosted validation remain open.
