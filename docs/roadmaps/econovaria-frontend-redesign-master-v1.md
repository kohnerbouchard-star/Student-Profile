# Econovaria Frontend Redesign Master Plan — Admin + Player

**Document ID:** ECON-FRONTEND-REDESIGN-V1\
**Prepared:** 10 December 2026, Asia/Seoul\
**Version:** 1.0 — implementation plan and initial task ledger\
**Repository:** `kohnerbouchard-star/Student-Profile`\
**Canonical repository destination:** `docs/roadmaps/econovaria-frontend-redesign-master-v1.md`\
**Scope:** complete Player frontend, complete Admin frontend, shared components and integration, relevant minimum backend contracts, and qualified release.\
**Implementation status:** IN_PROGRESS. The scope intake and source reconciliation are implemented on the local documentation candidate.\
**Source anchor:** `c4caaef8150196cf58f1c044bfff34b9c06e4b64`, freshly confirmed on current `main` when this plan was prepared.

## Start here

This is the single detailed execution reference for the Econovaria frontend redesign. It contains the design direction, complete screen coverage, immutable task IDs, dependencies, acceptance criteria, progress ledger, verification requirements and session handoff rules. **Admin and Player are both required deliverables.** Admin is not a later optional polish exercise.

The repository-wide authority remains `docs/roadmaps/econovaria-beta-completion-roadmap-v1.md`. Register this redesign there and link this master; do not replace that roadmap or reopen its already verified corrective work. This master owns detailed redesign scope and execution evidence. Use the [execution handoff](../prompts/econovaria-frontend-redesign-execution-v1.md) when resuming. Keep global parent status synchronized in the same changeset. Do not maintain a second independent task-status spreadsheet.

The [UI text audit](econovaria-frontend-redesign-ui-text-audit-v1.md) is required acceptance for affected Player and Admin tasks. Use the source locations and proposed wording to guide review of the current code and the actual rendered states.

Codex must read the current checkpoint and progress ledger at the beginning of every session, select actual unblocked work, and update them after each meaningful implementation tranche. Do not regenerate the plan from scratch or treat a previous chat summary as current completion evidence.

The owner's request explicitly permits redesign of the existing visual systems. Preserve working capabilities, authority and supported public contracts while changing presentation. The request to draft this plan is not a claim that implementation has started or a new authorization to deploy future redesign commits.

### Current checkpoint — update this block every session

| Field | Current value |
| --- | --- |
| Last reconciled | 15 December 2026, Asia/Seoul |
| Main source | Current `main` is `1394ff410d912152dcf5cf3dbc50b865a51c5dcb`, tree `77200b06efca93e5b62314386d1b64c219d29536`. It includes the Stock precision merge `fcd2edf8`, Player Market merge `08d4184b` and Admin Overview merge `6821a18b`. [Merged Market and Overview](../operations/evidence/frontend-redesign/frd-401/market-and-overview-staging-checkpoint.md#market-and-overview-merged-into-main). |
| Current task | FRD-020 and FRD-201/303. Local combined build `3569b7ec` passed 84 browser cases plus nine database-backed journeys across laptop, tablet and phone. Stock #1144 and Overview #1145 finished with 32 and 34 successful checks respectively and 11 skips each. Both remain drafts. A tablet capture identified an overlapping update badge on Overview. [Joined classroom evidence](../operations/evidence/frontend-redesign/frd-401/paired-review-dec15.md#joined-classroom-runs-on-december-15). |
| Next exact task | FRD-201 ready Overview status. Keep a single overview refresh action, stop the ready badge covering leaderboard rows, preserve stale and unavailable recovery and check keyboard reachability. For FRD-401 coordinate a protected sealed Preview and rollback with the existing release owner while keeping the Stock trigger. [Joined classroom evidence](../operations/evidence/frontend-redesign/frd-401/paired-review-dec15.md#joined-classroom-runs-on-december-15). |
| Next eligible sequence | Continue FRD-021/DEP-11 with the existing committed stock publisher. The exact local private connection proved delivery, isolation and the provider’s renewal and expiry boundary. Qualify the managed receiving role and trusted role-specific issuer, then certify the scoped snapshot bracket and bounded reconnect through real admitted browser sessions. Keep the private preview disabled and measure protected costs and cadence before enabling it. [Local private Market connection](../operations/evidence/frontend-redesign/frd-021/local-market-socket.md). Under DEP-22, qualify the implemented finalizer on the matching protected two-role Market candidate and retain the standard lint finding with its existing #1128 owner. Keep verified same-role Market and paired evidence and continue full replay and protected Attendance when available. FRD-031 has authored expiry and prerequisite proof. The final adapter and protected checks remain. FRD-301 protected ordinary entry, physical scanning and protected role checks remain open. FRD-214 passed actual local AAL2 retry and same-tab reload. Qualify the same receipt path through the matching protected role. [Authenticated saved News recovery](../operations/evidence/frontend-redesign/frd-214/authenticated-saved-recovery.md). Funded disputes, Campaign audience and travel progression remain with #1126, #1124 and #1130. [Full-document scan recovery](../operations/evidence/frontend-redesign/frd-203/full-document-recovery-handoff.md) · [Active Market history](../operations/evidence/frontend-redesign/frd-020/active-market-history.md) · [Connected Player reference](../operations/evidence/frontend-redesign/frd-300/paired-player-local.md). [Full-reload Attendance receipt](../operations/evidence/frontend-redesign/frd-203/full-document-recovery.md) · [Player Market observation access](../operations/evidence/frontend-redesign/frd-024/market-observation-access.md). Under DEP-23, verify exact eligibility correction, recorded-response precedence and prerequisite release on the protected current candidate. Retain the verified Attendance class day and reward as the local baseline and qualify protected ordinary entry and the physical scanner. Retain the confirmed same-session Chronicle prerequisite as its protected acceptance baseline. [Previous trading-session close](../operations/evidence/frontend-redesign/frd-024/market-previous-session-close.md). The native FRD-100/301 and FRD-112/113 continuations now verify the real ordinary session and settlement owners. Retain those exact receipts for the protected candidate and clean the earlier named projects when the Docker engine is reachable. [Installed Marketplace checkout follow-up](../operations/evidence/frontend-redesign/frd-113/mounted-marketplace-checkout.md) · [Ordinary Player entry and Account](../operations/evidence/frontend-redesign/frd-301/ordinary-player-entry.md) · [Player sign-in recovery](../operations/evidence/frontend-redesign/frd-301/player-sign-in-recovery.md). |
| Player state | 16 routes inventoried. Market, Marketplace, World, Contracts, Banking FX, Loans, Inventory, Business production, Messages, Profile and Progression have compact layout evidence. Progression retains skill focus and refreshes its point balance and license after unlock. A held Portfolio refresh is retired on session handoff. Dashboard keeps long action text and opens the named News story. Portfolio preserves exact listing-currency positions and directs available cash to Banking. Profile has compact refresh, recovery and sign-out evidence. Editable preferences require a supported FRD-115 command. Routine Market quote and independent selected-chart publication keep the active ticket, selected range and focus. A late observation read retires with its selected instrument. A Story briefing waits for the active Store review or receipt to close. The existing Market and Store flows distinguish confirmed results from unconfirmed outcomes. Story briefings and choices now offer read-only checks when their outcomes are unconfirmed. Mounted cases verify queue order, retained drafts, focus and confirmed success through a failed Contracts refresh. Exact Business quote and receipt amounts stay bound to the scoped funding and survive a failed receipt read. World shows the latest selected Campaign history and distinguishes location targeting from established outcomes. First Story submission uses the reviewed version. A changed Story preserves the explanation and requires a new selection. Staff-requested revisions show the recorded wording where available. Chronicle gives saved choices, original wording where available, existing Staff feedback and confirmed outcome records independently of the active Contracts list. Chronicle shows its own Story delivery journal with independently recoverable reads and a required-acknowledgement filter. Story delivery history opens exact posted cash in its own recoverable disclosure. Delivery detail shows recorded class route terms and the last checked effect state independently of cash and choices. Pending Story choices opens the exact accepted Contract after a fresh eligibility read. Related Story choices preserves the saved wording and review, or checks the same pending Contract in a fresh Contracts read before opening its form. Class FX effects shows recorded queued or included fixing evidence on its delivery and keeps the original receipt when a later fixing is read. Story deliveries show the recorded location availability and exact time alongside the latest scoped verification of its state. Dashboard and World News share one public bulletin reference. News shows the recorded publication time, and Chronicle reads the exact scoped Market bulletin from its delivery. Player News loads older pages and locally verifies the exact Dashboard bulletin beyond the first feed. [Reading evidence](../operations/evidence/frontend-redesign/frd-103/news-feed-and-dashboard-link.md). Player News opens exact related country and ticker details outside loaded lists and keeps the selected article and reading position. [Entity evidence](../operations/evidence/frontend-redesign/frd-103/related-entity-inspectors.md). Player Inventory opens exact owned item details while preserving category, reading position and redemption history. [Inventory evidence](../operations/evidence/frontend-redesign/frd-113/item-inspection.md). The Inventory inspector opens exact authorized Crafting recipes, restores the item on return, and displays bounded Store acquisition context. [Inventory relationships](../operations/evidence/frontend-redesign/frd-113/item-relationships.md). The Inventory Store handoff verifies the fresh catalog and exact owned holding before showing the listing. The backed-out view preserves focus and reading position. [Exact Store handoff](../operations/evidence/frontend-redesign/frd-113/store-catalog-handoff.md). The Inventory inspector opens a currently visible Contract from an exact typed listed reward and restores its original category, reading position and focus. [Contract reward links](../operations/evidence/frontend-redesign/frd-113/contract-reward-links.md). The same inspector can read retained grants to the held Store item with recorded quantity and time. [Issued Contract rewards](../operations/evidence/frontend-redesign/frd-113/issued-contract-rewards.md). Player Contracts show the exact manually authored submission requirements. [Staff-authored requirements](../operations/evidence/frontend-redesign/frd-108/staff-authored-requirements.md). World now checks the original active trip after a lost acknowledgment and shows the same live Campaign as Staff. [Travel recovery](../operations/evidence/frontend-redesign/frd-102/checked-travel-departure.md) · [Current Campaign review](../operations/evidence/frontend-redesign/frd-213/current-campaign-review.md). The original trip receipt can be checked after same-tab reload or arrival. A failed World refresh leaves the confirmed receipt readable. [Durable travel receipt](../operations/evidence/frontend-redesign/frd-102/durable-travel-receipt.md). Contracts renders listed item requirements and preserves written instructions. Inventory opens the exact authorized Contract after rechecking its item relationship. [Staff-listed Contract items](../operations/evidence/frontend-redesign/frd-113/staff-listed-item-requirements.md). Written Contract submission keeps the original draft and offers a read-only check after an uncertain response. Inventory shows recorded Crafting quantities and times for the exact owned item. [Written Contract review](../operations/evidence/frontend-redesign/frd-108/connected-written-contract-review.md) · [Recorded Crafting outputs](../operations/evidence/frontend-redesign/frd-113/recorded-crafting-acquisitions.md). The isolated written flow has 24 mounted recovery and related review cases. Marketplace purchase history now uses recorded funded credits without changing the holding totals. [Written Contract evidence](../operations/evidence/frontend-redesign/frd-108/connected-written-contract-review.md#written-workflow-on-the-current-main-baseline) · [Recorded Marketplace purchases](../operations/evidence/frontend-redesign/frd-113/recorded-marketplace-purchases.md). The uncertain departure offers an explicit close of the exact expired quote. New travel is available after durable expiry, and a paid winning checkout restores the original journey. [Expired travel quote](../operations/evidence/frontend-redesign/frd-102/expired-travel-quote.md). Player World retains the map viewport, exact country focus and travel choices through inspection and refresh. The country map remains usable when the travel read fails. [World country map](../operations/evidence/frontend-redesign/frd-102/country-map-and-travel-draft.md). World identifies an in-flight or failed refresh and shows the last accepted read time. It preserves the reviewed quote and checks it again against returned current routes. The original trip receipt remains independently available. [Retained World conditions](../operations/evidence/frontend-redesign/frd-102/retained-world-conditions.md). The Campaign panel displays recorded phases and readable UTC time while retaining the original exact instant and server order. Unavailable history and malformed rows leave the rest of World usable. [Recorded Campaign history](../operations/evidence/frontend-redesign/frd-102/recorded-campaign-history.md). World shows exact recorded route factors, reasons and empty or unavailable routes independently of the reviewed travel quote. A current closure disables confirmation. [Recorded route terms](../operations/evidence/frontend-redesign/frd-102/recorded-route-terms.md). World distinguishes empty and unavailable location data, shows the scoped residency timestamp and keeps the original fare and times on a retained trip receipt. [Location, residency and arrival](../operations/evidence/frontend-redesign/frd-102/location-residency-and-arrival.md). The World country inspector displays recorded economic rates and indexes with their exact effective instant. Missing indicators stay unavailable. An explicit scoped refresh preserves the country selection, related actions and map. [World country economic facts](../operations/evidence/frontend-redesign/frd-102/country-economic-facts.md). The first paired reference has a compact installed Market to Story result and Chronicle reload witness. Stored history independently returned the exact original response after the current Contract text changed and the Contract was archived. Player World verified a scoped economy refresh, one pending residency request and the original paid trip after its lost response and reload. The trip stays in progress until the recorded arrival time. [Market and recorded Story outcome](../operations/evidence/frontend-redesign/frd-032/market-story-recorded-outcome.md) · [Connected residency and arrival](../operations/evidence/frontend-redesign/frd-102/connected-residency-and-arrival.md). An already-open Player now receives a newly published immediate briefing through the existing scoped delivery read. The tested queue respects Store review, an in-progress Story decision and next-login eligibility. [Active Story arrival](../operations/evidence/frontend-redesign/frd-031/active-story-arrival.md). Independent active Market history, the selected range through Story acknowledgement, the original reviewed trade terms and the unfinished Market draft are qualified in the connected reference. The stored Story choice returns in Chronicle after reload and author edits. The sale review uses an opaque surface, names the exact currency’s Checking account, and places the account reference in a keyboard-accessible support disclosure. [Active Market history](../operations/evidence/frontend-redesign/frd-020/active-market-history.md) · [Connected Player reference](../operations/evidence/frontend-redesign/frd-300/paired-player-local.md). The Market observation table and native picker preserve exact chart records, selected range and selection through scoped refresh and Story. [Player Market observation access](../operations/evidence/frontend-redesign/frd-024/market-observation-access.md). The chart guide selects the exact recorded value through pointer, touch and keyboard and keeps it through a stored tick and Story. [Player chart inspection](../operations/evidence/frontend-redesign/frd-024/player-chart-inspection.md). Market compares exact recorded endpoints, distinguishes the listing reference from a trading period, and labels real archive values. The selected history cadence preserves focus and respects the active Player retry window. [Market comparison and archive provenance](../operations/evidence/frontend-redesign/frd-024/market-comparison-provenance.md) · [Market history refresh and recovery](../operations/evidence/frontend-redesign/frd-024/market-history-refresh-recovery.md). Admitted Player Story batches now survive a full next batch while waiting through an existing purchase or choice. DEP-23 covers older required records outside the server window. [Active Player Story queue](../operations/evidence/frontend-redesign/frd-031/admitted-story-backlog.md). Older pending briefings reach the same stored session in authored order, and the announced read checks an exact acknowledgement or dismissal without another command. Future next-login deliveries remain deferred across reload. [Authoritative Story backlog](../operations/evidence/frontend-redesign/frd-031/authoritative-story-batches.md). The authored briefing deadline and exact response eligibility are shown when available. Same-player acknowledgement opens the following briefing. A committed acknowledgement remains visible after the deadline and modal expiry submits no command. [Authored briefing response policy](../operations/evidence/frontend-redesign/frd-031/authored-briefing-policy.md). Chronicle corrects exact expired and prerequisite-blocked briefings in both loaded filters without losing the earlier record or its focus. [Chronicle eligibility refresh](../operations/evidence/frontend-redesign/frd-031/chronicle-eligibility-refresh.md). Selected Market history displays the prior-session close in the listing currency. Trade review retains its terms and draft. [Previous trading-session close](../operations/evidence/frontend-redesign/frd-024/market-previous-session-close.md). The same stored Player session takes an exact briefing from prerequisite rejection through acknowledgement of its predecessor, ordinary Chronicle refresh, and one durable response. [Connected briefing prerequisite and Chronicle](../operations/evidence/frontend-redesign/frd-031/chronicle-eligibility-refresh.md#connected-release-of-a-blocked-briefing). The installed written Contract recovers the original submission and feedback, and the installed Buyer Inventory reads the original fresh Marketplace acquisition. [Connected written submission recovery](../operations/evidence/frontend-redesign/frd-108/connected-written-submission-recovery.md) · [Connected Marketplace settlement and Inventory](../operations/evidence/frontend-redesign/frd-113/settled-marketplace-inventory.md). Installed sign-in distinguishes incorrect credentials, a timed pause, a lost connection, unconfirmed session setup and an ended session. The installed Player also receives the real Staff revision and approval on the same written Contract. [Player sign-in recovery](../operations/evidence/frontend-redesign/frd-301/player-sign-in-recovery.md) · [Installed Staff and Player Contract review](../operations/evidence/frontend-redesign/frd-302/paired-written-contract-review.md). Ordinary two-class Player entry and the Account assignment now have mounted handler evidence. A committed Marketplace reply loss retains the original reviewed key. An authoritatively opened scheduled assignment is actionable at its publication time. [Ordinary Player entry and Account](../operations/evidence/frontend-redesign/frd-301/ordinary-player-entry.md) · [Connected Marketplace settlement and original retry](../operations/evidence/frontend-redesign/frd-113/mounted-marketplace-checkout.md) · [Installed Contract scheduling and reward](../operations/evidence/frontend-redesign/frd-302/installed-authoring-and-reward.md). Required first-session Arrival now confirms the recorded result and refreshes its Dashboard, Banking and Progression effects. Two adjacent WebKit baseline failures were reproduced and remain open. [Required first-session Arrival](../operations/evidence/frontend-redesign/frd-301/required-first-session-arrival.md). The country dialog now focuses Close before the first Escape and returns to the exact map region. The compact World destination input keeps a 44 px hit target and fits without horizontal overflow. At 320 px the collapsed input shortens long selected labels, while the native option list and quote retain the full destination. [Dashboard country dialog first Escape](../operations/evidence/frontend-redesign/frd-101/first-escape-country-dialog.md) · [Compact World travel control](../operations/evidence/frontend-redesign/frd-102/webkit-travel-panel-width.md). Completed Contracts can load older saved written and typed multiple-choice receipts. A failed continuation keeps the current selection and offers a retry. [Older completed Contract receipts](../operations/evidence/frontend-redesign/frd-108/older-completed-receipts.md). Messages now checks the class policy and keeps unread and retained history while guarding stale sends and their drafts. [Class messaging policy and retained replies](../operations/evidence/frontend-redesign/frd-307/scoped-policy-and-replies.md). The WebKit phone messaging policy check retains focus, and a held response preserves a newer reply draft and navigation. [Scoped moderation and messaging focus](../operations/evidence/frontend-redesign/frd-307/scoped-moderation-and-check-focus.md). The Player search finds older scoped conversations through exact microsecond continuation. Fresh detail, Back, request retirement and preserved Inbox counts passed locally. [Player conversation search](../operations/evidence/frontend-redesign/frd-114/conversation-search.md). On the joined local search source, a 105-message conversation returned a match while its exact history displayed only the newest 100. Both compact browser profiles reproduced the boundary. The contract deliberately supports plain text and links with attachments disabled. [Player conversation search](../operations/evidence/frontend-redesign/frd-114/conversation-search.md). Both Player entry points now reach earlier authorized messages. The native fixture proves 105 rows, exact ordering, Story and moderation evidence, and denied outsiders. Compact browser checks preserve focus and drafts. Broader WebKit Friends compatibility is still under review. [Older Player conversation history](../operations/evidence/frontend-redesign/frd-114/older-conversation-history.md). |
| Admin state | 18 routes inventoried. World and News recovery, Messages moderation, Contract review, Loans decisions and Marketplace moderation and the Settings and Store reviews keep context and controls reachable. News, Banking, Contracts and Attendance retire held reads across class switches. Banking activity stays in view when the heading receives focus. Attendance, Players, Messages, Progression, Inventory, Business, Crafting, Marketplace, Settings, Banking and Store retire interrupted reads. The Settings draft survives scoped notice refresh and an authorized Logs render failure can be retried locally. Notice publication leaves the filtered roster, selected student and active loan decision in place. An uncertain loan decision offers read-only status reconciliation. Failed and pending reads keep the decision guarded. The existing Contracts review displays recorded Story reasoning and sends feedback without a second choice. News keeps class publication distinct from a player's delivery or response. Native and mounted Staff Business sales retain exact adjacent values and signed margins in the existing read. Staff Contracts displays the original stored Story scene, question and option when available. An auxiliary read failure preserves authorization and feedback review. The authorized roster drawer can open a Player’s saved Story choices. History has independent recovery and pagination and retires on drawer close or scope change. The authorized roster drawer reads Story delivery history and required acknowledgement separately from saved choices and retains its selected Player during recovery. The authorized roster drawer opens exact posted cash inside each delivery without releasing its selected Player. The authorized roster independently refreshes recorded class route effects and retains their historical terms after a superseding change. The authorized roster shows accepted pending Story choices in a separate read-only disclosure. Related Story choices in the selected Player’s delivery shows the pending status or the saved outcome and review without changing acknowledgement. Class FX effects shows the selected Player’s delivery and the class-local fixing date in the authorized roster drawer. The selected Player’s delivery shows exact class location effects separately from route and FX detail, with scope-aware retry and focus. The selected Player’s Chronicle shows the exact posted public Market bulletin, including its headline, explanation and posting time. Admin News recovery targets the reviewed effect after a timeline reorder and stops if that effect disappears. [Admin recovery evidence](../operations/evidence/frontend-redesign/frd-214/recovery-target.md). Admin News keeps searchable records and reports **Unavailable** for counts that depend on a failed feed. [Partial feed evidence](../operations/evidence/frontend-redesign/frd-214/partial-feed-availability.md). Admin Banking retains the exact Student and account after roster reorder. Admin News reads the original completed Campaign bulletin. [Banking evidence](../operations/evidence/frontend-redesign/frd-017/admin-banking-account-inspection.md) · [Publication evidence](../operations/evidence/frontend-redesign/frd-214/recorded-campaign-publication.md). Selected Banking history keeps exact signed ledger amounts and stored time. Mixed history labels currency groups, and a failed refresh retains the same account. [Staff ledger values](../operations/evidence/frontend-redesign/frd-016/staff-banking-ledger-values.md). The mounted Banking review retains exact correction terms and the original key, even through roster reorder and denied retry. [Mounted correction recovery](../operations/evidence/frontend-redesign/frd-205/correction-recovery.md). A reload in the same authenticated tab and class can check the original Banking receipt through a scoped read and preserve the pending account lock until confirmation. [Banking receipt after reload](../operations/evidence/frontend-redesign/frd-205/reload-recovery.md). An authorized Staff member can explicitly cancel an unconfirmed Banking correction or see the original signed posting if it won. [Banking cancellation](../operations/evidence/frontend-redesign/frd-205/correction-cancellation.md). World Management selects the live Campaign and confirms its exact class and revision before using emergency disable. [Current Campaign review](../operations/evidence/frontend-redesign/frd-213/current-campaign-review.md). Pause keeps the recorded checkpoint. Resume restores eligibility at the original instant. The review makes a historical missing checkpoint explicit. [Reversible Campaign checkpoint](../operations/evidence/frontend-redesign/frd-213/reversible-campaign-checkpoint.md). Staff can write or explicitly clear typed manual-review item requirements and set a reviewed future time for a paused Campaign whose checkpoint is missing. [Staff-listed Contract items](../operations/evidence/frontend-redesign/frd-113/staff-listed-item-requirements.md) · [Set a missing Campaign checkpoint](../operations/evidence/frontend-redesign/frd-213/missing-campaign-checkpoint.md). The compact Staff Contract review shows written requirements and exact submitted evidence at the reviewed progress version. A conflict offers an explicit reload and preserves typed feedback. [Written Contract review](../operations/evidence/frontend-redesign/frd-108/connected-written-contract-review.md). The isolated Staff candidate can reload exact current written evidence inside the review, preserve typed feedback, and confirm a new decision against its microsecond version. [Written Contract evidence](../operations/evidence/frontend-redesign/frd-108/connected-written-contract-review.md#written-workflow-on-the-current-main-baseline). Current Campaign and execution history each display their own availability. A failed current read keeps genuine history visible and omits unverified checkpoint figures. [Campaign read availability](../operations/evidence/frontend-redesign/frd-213/campaign-read-availability.md). Admin News keeps the selected scope during failed and omitted feed results and restores the matching publication after recovery. [News event scope](../operations/evidence/frontend-redesign/frd-214/retained-event-scope.md). The mounted News class handoff preserves exact same-class opener context and prevents an outgoing publication response from displaying in the next class. [News publication class handoff](../operations/evidence/frontend-redesign/frd-214/publication-class-handoff.md). News keeps the submitted retry reason, scope and key after a lost response. A current matching attempt enables the same-request resend, and queued recovery stays distinct from publication and delivery. [Failed publication retry](../operations/evidence/frontend-redesign/frd-214/failed-publication-retry.md). News can reopen a saved request in the same tab and check its exact recovery receipt. A matching current failed attempt can resend the same identity after exact receipt absence and re-entry of the original reason. [Reopened publication retry](../operations/evidence/frontend-redesign/frd-214/reopened-publication-retry.md). News uses readable record labels and keeps exact diagnostic references in the search and drawer. The selected effect separates unavailable headline and story text, failed reads and retained recorded content. [Publication headline availability](../operations/evidence/frontend-redesign/frd-214/publication-headline-availability.md). News keeps the publication queue independent of due and future Campaign checkpoints. Paused records display their saved UTC time or the absence of a recorded time. Compact Chromium and WebKit verified counts, partial failure and staleness. [Server checkpoint timing](../operations/evidence/frontend-redesign/frd-214/server-checkpoint-timing.md). The class chooser opens the selected roster and exact Player detail. Staff metadata feedback stays inside that detail during a successful or failed readback. Escape restores focus to the matching filtered and sorted row at both compact sizes. The scanner keeps the original card locked during an uncertain reply and restores focus after checking the same saved result. The roster preserves all six fractional digits of the check-in. [Original scan recovery](../operations/evidence/frontend-redesign/frd-203/original-scan-recovery.md) · [Connected paired Attendance](../operations/evidence/frontend-redesign/frd-300/paired-attendance-local.md). [Retained Admin Player detail](../operations/evidence/frontend-redesign/frd-202/retained-player-detail.md) · [Connected Attendance authority](../operations/evidence/frontend-redesign/frd-016/attendance-time.md#two-class-local-postgrest-and-date-boundary). Scanner reset updates the scanner surface in place after the roster read. The existing correction Player, reason, status and editing focus and a partial next scan remain in place. [Attendance correction continuity](../operations/evidence/frontend-redesign/frd-203/scanner-reset-retains-correction.md) · [Full-document scan recovery](../operations/evidence/frontend-redesign/frd-203/full-document-recovery-handoff.md). Attendance keeps the original receipt reference through a full reload and recovers one saved result. Fresh scanning stays locked while the outcome is unconfirmed. [Full-reload Attendance receipt](../operations/evidence/frontend-redesign/frd-203/full-document-recovery.md). Staff can confirm an unresolved original scan without risking a later record or duplicate reward. Market Monitor restores the selected observation and focus during scoped refresh and shows exact tick and archive data. [Ending an unconfirmed Attendance scan](../operations/evidence/frontend-redesign/frd-203/ending-an-unconfirmed-scan.md) · [Admin Market observations](../operations/evidence/frontend-redesign/frd-024/admin-market-observations.md). The open instrument drawer can refresh the chart alone after a bounded delay while holding the underlying selection, quote, and financial panels. It pauses off-route, hidden and offline. [Market history refresh and recovery](../operations/evidence/frontend-redesign/frd-024/market-history-refresh-recovery.md). Market compares the listing reference and labels separately stored values with exact amounts at both compact sizes. [Admin Market reference prices](../operations/evidence/frontend-redesign/frd-024/admin-market-reference.md). The Market drawer now compares all loaded points or the last 24, retains the selected observation and names archive endpoints. The current calendar has no durable trading-period close evidence. [Admin recorded range](../operations/evidence/frontend-redesign/frd-024/admin-recorded-range.md). The class runtime retains exact observations with their stored calendar windows. The Admin comparison continues to use the verified recorded range while period finalization remains open. [Committed trading-window observations](../operations/evidence/frontend-redesign/frd-024/market-period-observations.md). The selected instrument shows a verified prior-session close or a defined empty, incomplete, missing or unavailable state. Its chart-only cadence retains the selected range and focused observation. [Previous trading-session close](../operations/evidence/frontend-redesign/frd-024/market-previous-session-close.md). A failed or reordered Staff Attendance refresh retains the exact Player, draft and keyboard focus. A changed target clears the draft. [Attendance correction continuity](../operations/evidence/frontend-redesign/frd-203/concurrent-roster-refresh.md). Mounted Attendance uses the selected class day and shows the linked posted credit. The actual Contracts review handler returned the original submission, stale version rejection and later reviewed revision. [Connected class-date Attendance](../operations/evidence/frontend-redesign/frd-203/connected-class-day-correction.md) · [Connected written submission recovery](../operations/evidence/frontend-redesign/frd-108/connected-written-submission-recovery.md). The installed Staff Contracts dialog reviews the original stored version, sends the exact version-bound decision and reads back the recorded feedback. Saved News recovery remains reachable through a retained search or filter. [Installed Staff and Player Contract review](../operations/evidence/frontend-redesign/frd-302/paired-written-contract-review.md) · [Saved News recovery with timeline filters](../operations/evidence/frontend-redesign/frd-214/filtered-saved-recovery.md). Installed Staff selects the intended class, creates a new Player through Overview and opens the exact new roster detail with its Close action unobstructed. Staff also authors, schedules and reviews the same written Contract, then issues one original cash reward. [Installed Staff enrollment and roster](../operations/evidence/frontend-redesign/frd-202/connected-roster-creation.md) · [Installed Contract scheduling and reward](../operations/evidence/frontend-redesign/frd-302/installed-authoring-and-reward.md). The installed News journal reconciles a real AAL2 retry after full reload while preserving the timeline filter. The receipt renders exact UTC and keeps its original timestamp. The local installed item reward picker now passes through the Contracts owner. [Mounted Staff and Player reward journey](../operations/evidence/frontend-redesign/frd-302/mounted-item-reward-authoring.md). [Authenticated saved News recovery](../operations/evidence/frontend-redesign/frd-214/authenticated-saved-recovery.md) · [Installed item reward and Inventory](../operations/evidence/frontend-redesign/frd-302/installed-item-reward.md). The installed Contracts editor authors item-only and mixed rewards and restores the selected items on edit. The class picker retires pending catalog requests from the earlier class. [Mounted Staff and Player reward journey](../operations/evidence/frontend-redesign/frd-302/mounted-item-reward-authoring.md). The Messages policy checks current class terms before a new save after an unconfirmed response. The existing gateway admits the action using the same request-key header as class moderation. [Messaging policy save recovery](../operations/evidence/frontend-redesign/frd-215/policy-save-recovery.md). Messages describes disabled, closed and expired reply availability and retains the existing moderation controls and history. [Class messaging policy and retained replies](../operations/evidence/frontend-redesign/frd-307/scoped-policy-and-replies.md). A missing moderation target retires the review and blocks its affected controls until a fresh class read. [Scoped moderation and messaging focus](../operations/evidence/frontend-redesign/frd-307/scoped-moderation-and-check-focus.md). Admin searches the selected class before paging. Older moderation-visible text, class switches and adjacent matched pages passed locally. [Admin search before paging](../operations/evidence/frontend-redesign/frd-215/search-before-paging.md). Admin Messages now names the terms attached to the last successful results, suspends mismatched paging and returns keyboard focus through Retry. Chromium and WebKit passed. Older retained Staff history remains in progress. [Admin filter recovery](../operations/evidence/frontend-redesign/frd-215/filter-recovery.md). Staff can read older retained pages and moderate the selected old message through the established commands. Native Chromium and WebKit passed. Finding body text in the older pages remains open. [Older retained Staff history](../operations/evidence/frontend-redesign/frd-215/older-staff-history.md). |
| Cross-role state | Market, Stockroom and Portfolio preserve exact values through local PostgreSQL and PostgREST. The two-class Attendance run verified Staff and Player instants, one-time rewards and class isolation. Store usage uses completed purchases and recorded currencies. Negotiated Player Store receipts preserve the persisted microsecond UTC instant. Exact Business checkout and Staff sales have separate local receipts. A fresh same-currency settlement now ties the Buyer receipt, Buyer Inventory and scoped Staff Sales to the same committed posts. Protected role parity, full Portfolio migration replay, and FRD-300 and durable Chronicle remain open. Local Staff and Player Story cases use separate installed fixtures. Connected teacher-to-player effects, immutable outcome detail and durable Chronicle remain open. Native PostgreSQL and PostgREST confirm atomic version capture, unchanged recorded wording after edits and one trust adjustment. Mounted Player and Staff evidence uses separate installed fixtures. The native Story Chronicle proves stable scope, exact cursor pagination and read-only replay. Installed role fixtures independently verify the new pages. Local PostgreSQL and PostgREST preserve the exact Story delivery cursor and older required records. Both installed role views show stored delivery state independently of choices. Native scoped journal inspection and independent mounted Player and Staff fixtures confirm exact posted cash display. Native PostgreSQL and PostgREST confirm actual World apply, replay and later overwrite. Local production role handlers read the same scoped route history. Exact native rollback, concurrency and handler evidence preserves saved choices for both roles. Their independent pending-choice views follow the existing Contracts authority. Isolated PostgreSQL and PostgREST through the actual handler ports verified shared Story origin, scoped empty responses and matching pending references. Actual scoped handler reads returned the same FX receipt and stable cursor before and after the canonical fixing consumed two Story authorizations. Isolated PostgreSQL verified that a refreshed class-deletion review and actual scoped batch and finalizer remove the selected class’s route receipts while retaining another class’s same-key records. Two Player sessions and authorized Staff read the same four exact location receipts in the isolated PostgreSQL and PostgREST fixture. The 463-edge deletion guard verified scoped retention and erasure. The actual Player and Staff Chronicle handlers returned the same two posted bulletins and opaque references as World News from the pinned local PostgreSQL and PostgREST fixture. The actual Campaign writer and scoped Staff and Player readers agreed on the stored bulletin and microsecond posting time in two local classes. Protected scheduling and individual delivery remain open. [Native Campaign evidence](../operations/evidence/frontend-redesign/frd-214/recorded-campaign-publication.md#connected-local-evidence). Independent native scoped Inventory and Banking reads preserve recorded identity and values across two local classes. [Inventory relationships](../operations/evidence/frontend-redesign/frd-113/item-relationships.md) · [Staff ledger values](../operations/evidence/frontend-redesign/frd-016/staff-banking-ledger-values.md). A native Staff correction and Player Banking read observed the same posted instant after a lost acknowledgement. Same-key replay returned the original transaction. [Connected correction](../operations/evidence/frontend-redesign/frd-016/staff-banking-ledger-values.md#connected-staff-correction-and-player-banking). The prior native correction receipt is paired with the local mounted Staff recovery, and Inventory and Store now share the exact public pair across two native classes. [Mounted correction recovery](../operations/evidence/frontend-redesign/frd-205/correction-recovery.md) · [Exact Store handoff](../operations/evidence/frontend-redesign/frd-113/store-catalog-handoff.md). Native scoped Contracts and Banking evidence both qualify the new reads. The Banking receipt resolves one balanced posting after a lost acknowledgement, and the browser qualifies read-only recovery after reload. [Contract reward links](../operations/evidence/frontend-redesign/frd-113/contract-reward-links.md) · [Banking receipt after reload](../operations/evidence/frontend-redesign/frd-205/reload-recovery.md). Native role-scoped World reads preserve the one committed travel fare and the original Campaign checkpoint. Protected Staff scheduling through Player News remains open. [Durable travel receipt](../operations/evidence/frontend-redesign/frd-102/durable-travel-receipt.md) · [Reversible Campaign checkpoint](../operations/evidence/frontend-redesign/frd-213/reversible-campaign-checkpoint.md). The native Staff publish and Player scoped reads agree on the exact class item name and quantity. A second class with the same public Contract and canonical item keys resolves to its own records, and a targeted assignment stays with its intended Player. [Staff-listed Contract items](../operations/evidence/frontend-redesign/frd-113/staff-listed-item-requirements.md). The connected local Contract publishes, accepts, submits, revises and approves before issuing one HWC 5.25 checking credit. The issuance replay returns the original receipt. [Written Contract review](../operations/evidence/frontend-redesign/frd-108/connected-written-contract-review.md). The isolated current-main written candidate also passed the connected targeted journey with one original reward across replay. [Written Contract evidence](../operations/evidence/frontend-redesign/frd-108/connected-written-contract-review.md#written-workflow-on-the-current-main-baseline). Local protected-role fixtures still need deployment evidence. The connected World fixture additionally proves original checkout versus expiry under shared locks. [Expired travel quote](../operations/evidence/frontend-redesign/frd-102/expired-travel-quote.md). Native Campaign recovery retains the original public effect, exact audit time and one audit row through worker processing and completion. The Admin monitor verifies that request separately from actual Player publication and delivery. [Failed publication retry](../operations/evidence/frontend-redesign/frd-214/failed-publication-retry.md). Native PostgreSQL confirms one Campaign recovery audit and the original receipt through worker advancement. It rejects a stale attempt inside the worker lock. Protected Staff scheduling through actual Player publication and individual delivery remain open. [Reopened publication retry](../operations/evidence/frontend-redesign/frd-214/reopened-publication-retry.md). The exact Admin retry passed the World operation through PostgREST and migrated SQL, including original receipt identity, role and scope checks, and a single audit. The authenticated local gateway denied a pre-MFA write. The successful AAL2 browser retry and protected Player publication remain open. [Retry verification](../operations/evidence/frontend-redesign/frd-214/reopened-publication-retry.md#actual-world-operation-through-postgrest) · [Authenticated gateway attempt](../operations/evidence/frontend-redesign/frd-214/reopened-publication-retry.md#local-authenticated-admin-gateway). The actual local scheduler and publication worker held the Campaign before its due time and while paused. Resume produced one event, one matching Staff and Player bulletin and two separate active Player delivery records. The next run created no duplicate. Hosted trigger, protected role paths, Player acknowledgement and decisions remain open. [Connected local scheduler and publication](../operations/evidence/frontend-redesign/frd-213/scheduled-publication-loopback.md). The selected-class roster slice and Player Market-to-Chronicle browser slice passed separately. The scoped Story database fixture confirmed one decision and one trust adjustment, with review pending. Chromium and WebKit now connect Staff class selection and the exact roster Player to the same Player Profile time and one Checking credit. Active Story arrival also passed with the real local publisher and a stored synthetic Player session. The connected Player reference now brings actual active-session Market updates, the illustrated Story choice, the confirmed outcome and the reloaded Chronicle into one browser session. Both local references passed on `b6fc7bac62a174afddcf0aefbb2e1f02c8801fd9`. The all-role protected release path needs its own evidence. [Connected Player reference](../operations/evidence/frontend-redesign/frd-300/paired-player-local.md). [Active Story arrival](../operations/evidence/frontend-redesign/frd-031/active-story-arrival.md) · [Connected paired Attendance](../operations/evidence/frontend-redesign/frd-300/paired-attendance-local.md). [Retained Admin Player detail](../operations/evidence/frontend-redesign/frd-202/retained-player-detail.md) · [Market and recorded Story outcome](../operations/evidence/frontend-redesign/frd-032/market-story-recorded-outcome.md) · [Connected Attendance authority](../operations/evidence/frontend-redesign/frd-016/attendance-time.md#two-class-local-postgrest-and-date-boundary). On the latest combined source both connected references passed in Chromium and WebKit. Attendance returned the same Player Profile instant and one Checking credit. Player Market preserved the selected historic price through a new tick and real Story acknowledgement, and Chronicle reread the original decision after reload. [Full-reload Attendance receipt](../operations/evidence/frontend-redesign/frd-203/full-document-recovery.md) · [Player Market observation access](../operations/evidence/frontend-redesign/frd-024/market-observation-access.md). In the latest Attendance pairing, ending the original first produced no Player effect. If the scan had already posted, the exact original timestamp and one credit were reproduced in the Player Profile and Checking views. [Ending an unconfirmed Attendance scan](../operations/evidence/frontend-redesign/frd-203/ending-an-unconfirmed-scan.md). Existing independently scoped role reads agree with the native Market chart data while maintaining their own update boundaries. No Market settlement is involved in the new views. [Market comparison and archive provenance](../operations/evidence/frontend-redesign/frd-024/market-comparison-provenance.md) · [Market history refresh and recovery](../operations/evidence/frontend-redesign/frd-024/market-history-refresh-recovery.md). The shared service RPC uses the admitted active class and returns an opaque class reference and precise revision. The local browser keeps the existing scoped reads while private delivery and actual handover remain open. [Committed Market checkpoint](../operations/evidence/frontend-redesign/frd-021/stock-observation-checkpoint.md). The committed stock runner has a class-configured private preview with checked public tickers and revision. Local wire evidence preserves request privacy and established public publication. Protected admission and snapshot handover remain open. [Private Market preview](../operations/evidence/frontend-redesign/frd-021/private-stock-preview.md). Player and Staff checkpoint and chart reads bracketed a real commit to the same exact new revision. The tested isolated receiving role can read its Broadcast and has no Data API scope in the local gateway. [Scoped snapshots and receiving policy](../operations/evidence/frontend-redesign/frd-021/private-market-admission-prerequisite.md). Mounted and selected native evidence verifies the same exact authorized prior-session close in Staff and Player Market. [Previous trading-session close](../operations/evidence/frontend-redesign/frd-024/market-previous-session-close.md). The native same-currency Business Store checkout proves one posted sale with matching Buyer and Staff receipt and one exact Inventory transfer. [Paired Business Store checkout](../operations/evidence/frontend-redesign/frd-304/paired-business-store-checkout.md). A same-class Staff correction and Player Profile agree at the UTC/Seoul day boundary, and the local Market provider delivers one exact private payload to both authorized roles. [Connected class-date Attendance](../operations/evidence/frontend-redesign/frd-203/connected-class-day-correction.md) · [Local private Market connection](../operations/evidence/frontend-redesign/frd-021/local-market-socket.md). Both installed terminals share one authoritative written Contract in Chromium and WebKit at both compact sizes. Recovery reads the original write once, stale review is rejected and the ledger stays unchanged during this review. [Installed Staff and Player Contract review](../operations/evidence/frontend-redesign/frd-302/paired-written-contract-review.md). The Staff-created Player credential passes through the real scoped Player login. The installed Contract journey ties the original cash issuance to one Player Checking credit and an unchanged same-key replay. The Marketplace review, receipt and canonical acquired record agree exactly. [Installed Staff enrollment and roster](../operations/evidence/frontend-redesign/frd-202/connected-roster-creation.md) · [Installed Contract scheduling and reward](../operations/evidence/frontend-redesign/frd-302/installed-authoring-and-reward.md) · [Connected Marketplace settlement and original retry](../operations/evidence/frontend-redesign/frd-113/mounted-marketplace-checkout.md). The configured Store item reward grants two units once and retains the original Inventory receipt. The Staff authoring API configured the plan in the local run. The mounted native authoring and issue passed subsequently. The protected paired journey remains open. [Mounted Staff and Player reward journey](../operations/evidence/frontend-redesign/frd-302/mounted-item-reward-authoring.md). [Installed item reward and Inventory](../operations/evidence/frontend-redesign/frd-302/installed-item-reward.md). The mounted Staff draft, edit, publish, review and exact issuance reached Player Inventory and Checking. Stock and exact postings changed only after issuance. [Mounted Staff and Player reward journey](../operations/evidence/frontend-redesign/frd-302/mounted-item-reward-authoring.md). Older Contract receipt pages are carried by the actual persisted review result and scoped to the active Player session. Staff policy and Player conversation admission remain the next paired Messages check. [Older completed Contract receipts](../operations/evidence/frontend-redesign/frd-108/older-completed-receipts.md). The installed Staff save and two Players prove new-conversation admission, allowed existing replies, stale denials and class handoff through the native owners. [Class messaging policy and retained replies](../operations/evidence/frontend-redesign/frd-307/scoped-policy-and-replies.md). The existing Staff and Player Messaging authorities are now joined for mounted hide, restore and missing-target qualification. [Scoped moderation and messaging focus](../operations/evidence/frontend-redesign/frd-307/scoped-moderation-and-check-focus.md). Staff searched the same saved hidden message that both participating Players could only see as moderated in their exact history. [Shared search and moderation visibility](../operations/evidence/frontend-redesign/frd-307/shared-conversation-search.md). The 509-migration joined database returned the same older messages in the same order for Staff and both Players. Both Players saw the moderated placeholder and the exact restored body under the same public reference. [Paired older conversation history](../operations/evidence/frontend-redesign/frd-307/paired-older-history.md). |
| Active implementation owner/branch | Local `feat/econovaria-frontend-redesign-freshness-20261210` stacked on `docs/econovaria-frontend-redesign-20261210` at `9dc2c4c14dd0e6cf455d14dcb241e0eeea2a892e`. Capability drafts stay with their existing owners. |
| Latest tested local source | Joined application `b15bec9b0c668c5c56d982a742dd3b06a9f40cbc` (tree `b411e75dce3b44760ff7329cfb9fd27617134a5d`) passed repository, Admin, Player, Backend and exact archive checks. The 510-file tree `0fa8ac6b5feb9afef49107ccaf896c5e326c4b1c` passed native Staff search. Both roles have the exact paired mounted finance witness. [Joined search and Market candidate](../operations/evidence/frontend-redesign/frd-400/search-market-recovery-candidate.md) · [Paired loan notice and repayment](../operations/evidence/frontend-redesign/frd-303/paired-loan-notice-and-repayment.md). The focused Overview and Market application is `f0858a056c85992b3e48ab790b42a8945b3523d3` (tree `57ff78a34fe1c4ffd991f22f35db8e7bf320fbbe`). The exact joined repository and Admin suites passed, Player source verification covered unchanged Player application bytes, and both final native Admin samples repeated the exact two-role workflow. [Two-screen staging checkpoint](../operations/evidence/frontend-redesign/frd-401/market-and-overview-staging-checkpoint.md). Two local builds reproduced the exact 29 archives on that application source. The joined copy and reflow application is `8f94ca21d78bedeb1e7c3b85231c8a8f7a8b1c0a`, tree `78415e0d862934956aa6aa250ad7ac1714277c73`. The repository, Admin and Player gates passed. Native scope and true Chromium zoom are pinned in [Two-screen staging checkpoint](../operations/evidence/frontend-redesign/frd-401/market-and-overview-staging-checkpoint.md). The exact joined clean build reproduced 29 archives and matched 84 independently extracted browser files. The current payment-label application is `6168531fd159b3d443499b2907d4b4f250f38a7e`, tree `aa8d87b25aea10ab1fc27d024b38562674f07488`. The exact repository test, four connected Market profiles, native 200% review, and duplicated 29 local archives passed. The current joined keyboard source is `437e1f3bdcaa3064ea627fc427e2d55661b9ace1`, tree `f6e49cfef196bcd125a3f786241a7fb76a415874`. Chromium, installed WebKit and Player source verification passed. [Short-window Market keyboard containment](../operations/evidence/frontend-redesign/frd-303/connected-market-trade-and-checking.md#short-window-keyboard-containment). The bounded Market and Overview milestone is pinned at `ac57dc5dfa2ea9677a4b52fea76f0dc7f23dc622` with the 479-file prior-session migration set and repeatable immutable local archives. [Exact prior-session and paired source](../operations/evidence/frontend-redesign/frd-401/market-and-overview-staging-checkpoint.md#paired-source-with-prior-session-close). The copy-qualified paired source is `422435a4ccc8936c21a2f688d5e78a9fe6b70f59` with exact application bytes from `9b04092a3a05e23c99bb21d86420aad1643c317a`. [Copy-qualified paired milestone](../operations/evidence/frontend-redesign/frd-401/market-and-overview-staging-checkpoint.md#copy-qualified-paired-milestone). The compact Market continuation is `92521f10e31a1ec5242bf2e87600820ea3a08fd5` with exact 479-file native phone and laptop receipts and a verified repeatable archive. [Compact Market entry evidence](../operations/evidence/frontend-redesign/frd-401/market-and-overview-staging-checkpoint.md#compact-market-entry). Exact Story application `db251c88fe436e90703c4b010f63a2627b37b7ee` passed the native Player and Classroom replacement checks. [Exact Story submission](../operations/evidence/frontend-redesign/frd-033/story-delivery-contract-links.md#exact-story-assignment-at-submission). The separately assembled 476 source `89ba5173da6ced34a98f09ee1fd715c5815e7f3d` passed installed Player exact split funding on Chromium phone through the real local API and ledger. [Exact split purchase](../operations/evidence/frontend-redesign/frd-020/active-market-history.md#exact-sale-and-split-funding). Current paired proof `3569b7ec18250119908bef40210fa9c3da34748a`, tree `b940453684e28e4f792bd74ed6a3b1428ec64c9b`, uses the distinct 476-migration authority. [Joined classroom evidence](../operations/evidence/frontend-redesign/frd-401/paired-review-dec15.md#joined-classroom-runs-on-december-15). |
| Relevant existing owners | #1114 paid Crafting, #1118 pending loans, merged #1119 CI, #1120 release preflight, #1121 timed services, #1122 FX/workforce, #1123 worker outcomes, #1124 Campaign audiences, #1126 funded Marketplace disputes, #1128 routine-context lint, #1129 exact Player Banking balances, #1131 Task 9 test ownership. [Current exact refs](../operations/evidence/frontend-redesign/frd-000/adoption.md#messages-inventory-world-and-market-integration). |
| Known evidence limit | The merged Market and Overview exist on main. The combined merge and current main still have zero matching clean Vercel deployments. Exact sale, split funding, provider-format packaging and the reanchored leaderboard are verified only on their recorded local sources. Protected classroom journeys require approved synthetic staging with matching frontend, Edge and migration identities. Local Docker applied 496 migrations. Standard lint still reports the existing missing temporary-relation context error. The pinned #1128 contextual check covered 557 routines and both negative controls. [Reopened publication retry](../operations/evidence/frontend-redesign/frd-214/reopened-publication-retry.md) · [Staging preflight](../operations/staging-readiness-preflight.md#required-capture-order). Docker became unreachable during the local rendered MFA step. At that point the local gateway receipt check and cleanup verification for the named disposable project were pending. The native PostgREST fixture shut down. [Authenticated gateway attempt](../operations/evidence/frontend-redesign/frd-214/reopened-publication-retry.md#local-authenticated-admin-gateway). The Docker API probe during that earlier attempt could not reach its Unix socket. The scheduled publication proof passed in a separate loopback database and the fixture shut down. [Connected local scheduler and publication](../operations/evidence/frontend-redesign/frd-213/scheduled-publication-loopback.md). The linked World and Story fixtures use disposable native PostgreSQL and the existing handlers. The World browser bootstrap and Admin roster API fixture use synthetic local scopes. The Attendance pairing uses a synthetic Staff bootstrap and stored synthetic Player sessions. The local Docker API remained unreachable. Protected authentication on the matching candidate, the physical scanner and the prior gateway cleanup still need exact evidence. [Connected residency and arrival](../operations/evidence/frontend-redesign/frd-102/connected-residency-and-arrival.md) · [Market and recorded Story outcome](../operations/evidence/frontend-redesign/frd-032/market-story-recorded-outcome.md) · [Retained Admin Player detail](../operations/evidence/frontend-redesign/frd-202/retained-player-detail.md). A later historical Docker Desktop probe reported stopped, with neither local context listening. The launch command returned without restoring the socket, so the qualified native references were verified with synthetic local role bootstraps and selected migrations. The previous 497-migration candidate has selected native replay evidence. The full replay and lint remain pending because the current Docker probe still failed. [Full-reload Attendance receipt](../operations/evidence/frontend-redesign/frd-203/full-document-recovery.md). The new candidate adds the Attendance end migration, bringing the full replay to 498 versions. Native transaction-race and synthetic paired-role proof passed. The Docker socket, full replay and lint, physical scanner and protected identities remain pending. [Ending an unconfirmed Attendance scan](../operations/evidence/frontend-redesign/frd-203/ending-an-unconfirmed-scan.md). Current Market cadence and comparison are local. Hosted private transport, classroom coverage and explicit listing-period close still need qualification under DEP-11 and DEP-22. [Market comparison and archive provenance](../operations/evidence/frontend-redesign/frd-024/market-comparison-provenance.md) · [Market history refresh and recovery](../operations/evidence/frontend-redesign/frd-024/market-history-refresh-recovery.md). The 499-migration candidate still needs the full Docker replay and lint. The Docker Desktop API remains unreachable. Local native tests covered the committed checkpoint and separate HTTP scope fixtures. [Committed Market checkpoint](../operations/evidence/frontend-redesign/frd-021/stock-observation-checkpoint.md). The Story migration is the 500th version. Its selected native replay passed. Complete Docker replay and lint, exact hosted private admission and protected role acceptance remain pending. The new finalizer brings the static count to 503. Selected native runs passed. Full Docker replay and lint remain pending and the managed Realtime credential boundary still requires protected provider evidence. Docker recovered. Two clean local replays reproduced all 503 migrations and identical schema and runtime catalogs. Standard lint still reports the existing temporary-relation error, and the pinned contextual check passed. Protected release journeys remain pending. [Two clean local database replays](../operations/evidence/frontend-redesign/frd-400/local-database-replay.md). The fresh Marketplace and Realtime projects applied the same 503-version migration tree and were removed. Local connected runs used synthetic session admission. Managed Realtime grants and admission, ordinary protected journeys, physical scanning and the existing #1128 lint context remain open. [Local private Market connection](../operations/evidence/frontend-redesign/frd-021/local-market-socket.md) · [Connected Marketplace settlement and Inventory](../operations/evidence/frontend-redesign/frd-113/settled-marketplace-inventory.md) · [Connected class-date Attendance](../operations/evidence/frontend-redesign/frd-203/connected-class-day-correction.md). The named local Player entry, Marketplace and Staff AAL2 attempts applied 503 migrations before Docker lost its engine socket. Paired Contracts passed against an independent native local PostgreSQL and PostgREST instance. The independent native continuation verified ordinary Player entry, installed Staff roster creation, scheduled Contract review and reward, and a fresh Marketplace purchase. Authenticated Staff News retry, protected qualification and cleanup of the earlier named Docker projects remain pending. [Ordinary Player entry and Account](../operations/evidence/frontend-redesign/frd-301/ordinary-player-entry.md) · [Installed Staff enrollment and roster](../operations/evidence/frontend-redesign/frd-202/connected-roster-creation.md) · [Installed Contract scheduling and reward](../operations/evidence/frontend-redesign/frd-302/installed-authoring-and-reward.md) · [Player sign-in recovery](../operations/evidence/frontend-redesign/frd-301/player-sign-in-recovery.md) · [Installed Staff and Player Contract review](../operations/evidence/frontend-redesign/frd-302/paired-written-contract-review.md) · [Installed Marketplace checkout follow-up](../operations/evidence/frontend-redesign/frd-113/mounted-marketplace-checkout.md) · [Saved News recovery with timeline filters](../operations/evidence/frontend-redesign/frd-214/filtered-saved-recovery.md). Staff News ran with native GoTrue 2.199.0 because the 2.190.0 macOS release asset could not run on this host. Both installed browser profiles used genuine local MFA. Protected role admission and release identity remain open. The configured Contract used a local Staff API request to set its item plan. [Authenticated saved News recovery](../operations/evidence/frontend-redesign/frd-214/authenticated-saved-recovery.md) · [Installed item reward and Inventory](../operations/evidence/frontend-redesign/frd-302/installed-item-reward.md). The four mounted item authoring profiles use disposable local browser sessions and the real scoped handlers. The separate native database replay applied 504 files with five provider declarations omitted. The required Docker replay and lint for the new file remain pending, as do protected role acceptance and physical scanning. [Mounted Staff and Player reward journey](../operations/evidence/frontend-redesign/frd-302/mounted-item-reward-authoring.md) · [Joined compact Player and Staff rewards candidate](../operations/evidence/frontend-redesign/frd-400/compact-player-and-staff-rewards.md). The owner authorized publishing the foundations. [Foundations PR #1133](https://github.com/kohnerbouchard-star/Student-Profile/pull/1133) merged the exact head `48edd101e3602e1b9a7e7d24fbc720d027945ac3` as `31ef4b79c948ec154c39a0fa4a7f835a7cc2645b` after required source checks, including CodeQL and Player Chromium. The corrected Player reference matched the original 24 captures in pixels and layout. Protected GitHub staging has required reviewers and branch restrictions. The joined artifact and classroom identities still need qualification. |
| Production | `release/production` remains `196b88e6dec9fc951ae0e690fe96057d67bf7bf5`. The separately held December release scope is documented in #1120 and #1141. The existing Stock scheduler release trigger remains in place. The redesign stays outside the frozen application candidate. |
| UI text acceptance source | Merged [#1132](https://github.com/kohnerbouchard-star/Student-Profile/pull/1132), tested head `da9220efaf7221ca34db11ad8a77ba7491a56339`, supplies the [audit](econovaria-frontend-redesign-ui-text-audit-v1.md) and base acceptance. The active branch incorporates its planning requirements and retains the existing 82 task IDs, dependency graph and progress. [Reconciliation evidence](../operations/evidence/frontend-redesign/frd-000/adoption.md#ui-text-acceptance-reconciliation). |
| Decisions awaiting implementation evidence | Production component adoption, minimum browser and OS versions and assistive requirements for laptops, tablets and phones, private publisher admission, durable Chronicle history and linked effects, fresh hosted exact Business Store checkout |
| Files currently claimed | FRD-010 is verified through [Shared-controls PR #1134](https://github.com/kohnerbouchard-star/Student-Profile/pull/1134). FRD-020/104 use the existing Player Market review and chart owners. FRD-201/303 preserve the selected-class Overview and #1118 Loan owners. FRD-215 retains the existing Admin Messages history owner. FRD-201 integration owns only the ready Overview status in admin/v2/src/app.js and admin/v2/styles/routes/overview.css with scripts/admin-v2-game-lifecycle-browser-smoke.mjs for regression coverage. [Joined classroom evidence](../operations/evidence/frontend-redesign/frd-401/paired-review-dec15.md#joined-classroom-runs-on-december-15). |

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
| #1118, `feat/admin-loan-review-notifications` | Authoritative pending-loan queue notices on Overview/drawer. Reuse its model and exact count/limited list; do not call it a general unread/dismiss inbox. |
| #1119, `ci/cancel-superseded-pr-checks` | Small CI throughput lane. Do not rewrite all workflows or bypass checks as part of visual work. |
| Existing Codex queue B3/C2/C3/B6/B7/B8 | FX/workforce freshness; precise Banking decimals; historical message reply availability; Campaign audience validation; supported skills; canonical refund ownership. Map actual current roadmap IDs and owners at adoption. |
| Existing operations queue B2/B4/B9 | Timed-service fairness, economic outcome observability/persistent callers, mixed activity and restore qualification. UI should report honest state; it does not replace those operating capabilities. |
| Existing production-promotion Task 0 | Keep its source candidate, migrations, publication holds, parity and recovery evidence separate. Refresh current state rather than treating the dated handoff as a current deployment certificate. |

At adoption on 2026-12-10, #1114, #1118 and #1119 were open drafts targeting main. Three other open PRs were dependency updates. See the [FRD-000 adoption receipt](../operations/evidence/frontend-redesign/frd-000/adoption.md) for exact heads, follow-up mappings and release provenance. Refresh ownership before starting overlapping work.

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
| Tablets | 768 × 1024 portrait and 1024 × 768 landscape as representative local profiles, with touch activation on key workflows |
| Short available height | 1024×540 and a short dialog within the laptop cases |
| Wide display | 1920×1080 for stretch, density and line-length behavior |
| Phone and narrow layouts | 768px and 390px widths; applicable ordinary content reflows at 320 CSS px |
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

FRD-002 maps installed handlers and required actions in the [Player inventory](../operations/evidence/frontend-redesign/frd-002/player.md) and [Admin inventory](../operations/evidence/frontend-redesign/frd-002/admin.md). The FRD-006 matrix owns contract gaps and migration sequencing.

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

**Merge and qualification order.** Land evidence and shared components in bounded reviews. Continue the two role tracks and the authorized transport and narrative owners in parallel. Reuse the paired local references for classroom entry, attendance, financial operations and Story. Finish the complete route and operational acceptance matrix on the exact joined candidate, then qualify it in the existing protected release process.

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

All rows begin PLANNED. This is the only detailed task-status ledger. Task cards define scope/dependencies; this table records execution status. Replace the final column with owner, branch/PR, exact evidence revision and blocker/next action as work proceeds. Use the evidence record in Section 12 for detailed receipts rather than crowding this table.

| Task | Track | Outcome / task title | Status | Owner, PR, evidence or next action |
| --- | --- | --- | --- | --- |
| [FRD-000](#frd-000) | Shared | Adopt the master and register the redesign | VERIFIED_COMPLETE | Registration merged as `1eb26624f0ca4aec344905f3e6fbf2dff948c13c` through [#1132](https://github.com/kohnerbouchard-star/Student-Profile/pull/1132). Scope Intake links the adopted master and execution prompt. Exact source, owner, ID and release evidence are recorded. [Adoption receipt](../operations/evidence/frontend-redesign/frd-000/adoption.md). |
| [FRD-001](#frd-001) | Shared | Capture the real baseline and active work | IN_PROGRESS | Separate served-source and Chromium fixture evidence. [Baseline](../operations/evidence/frontend-redesign/frd-001/baseline.md). Evidence merged through [Foundations PR #1133](https://github.com/kohnerbouchard-star/Student-Profile/pull/1133). Observed classroom support policy and its representative device and engine checks remain open under DEP-14. |
| [FRD-002](#frd-002) | Shared | Complete the route, action, state and role inventory | VERIFIED_COMPLETE | Compared all 34 routes and global actions to mounted owners. [Player](../operations/evidence/frontend-redesign/frd-002/player.md) · [Admin](../operations/evidence/frontend-redesign/frd-002/admin.md). Verified on main through [Foundations PR #1133](https://github.com/kohnerbouchard-star/Student-Profile/pull/1133). |
| [FRD-003](#frd-003) | Shared | Resolve information architecture and visual compositions | VERIFIED_COMPLETE | Reviewed 24 Player captures and 18 Admin variants plus dialog, with responsive corrections. [Player](../operations/evidence/frontend-redesign/frd-003/player/README.md) · [Admin](../operations/evidence/frontend-redesign/frd-003/admin/README.md). Verified on main through [Foundations PR #1133](https://github.com/kohnerbouchard-star/Student-Profile/pull/1133). |
| [FRD-004](#frd-004) | Shared | Specify tokens, typography, icons and original assets | VERIFIED_COMPLETE | Token roles, contrast, shared SVG sources, asset provenance, original responsive Story media and tested fallback. [Manifest](../operations/evidence/frontend-redesign/frd-004/design-tokens-and-art.md). Verified on main through [Foundations PR #1133](https://github.com/kohnerbouchard-star/Student-Profile/pull/1133). |
| [FRD-005](#frd-005) | Shared | Establish usable browser and visual evidence | IN_PROGRESS | Pinned synthetic fixtures and nine repeatable captures, with a failing comparison negative control. [Browser and visual receipt](../operations/evidence/frontend-redesign/frd-005/README.md). Evidence merged through [Foundations PR #1133](https://github.com/kohnerbouchard-star/Student-Profile/pull/1133). Observed classroom support policy and its representative device and engine checks remain open under DEP-14. The owner confirmed laptops, tablets and phones as supported form factors, including portrait and landscape tablet checks for the paired milestone. [Two-screen staging checkpoint](../operations/evidence/frontend-redesign/frd-401/market-and-overview-staging-checkpoint.md). |
| [FRD-006](#frd-006) | Shared | Map API compatibility and backend dependencies | VERIFIED_COMPLETE | Mapped all DEP records, exact owning sources, compatibility and closure proofs. [Contract evidence](../operations/evidence/frontend-redesign/frd-006/contracts.md). Verified on main through [Foundations PR #1133](https://github.com/kohnerbouchard-star/Student-Profile/pull/1133). |
| [FRD-010](#frd-010) | Shared | Build the shared control and state catalogue | VERIFIED_COMPLETE | Implemented and mounted across both tracks on the local candidate. [Initial freshness](../operations/evidence/frontend-redesign/frd-010/freshness.md) · [Admin catalogue](../operations/evidence/frontend-redesign/frd-010/admin-controls.md) · [Player catalogue](../operations/evidence/frontend-redesign/frd-010/player-controls.md) · [Native page zoom](../operations/evidence/frontend-redesign/frd-010/native-zoom.md). The standalone 51-path candidate on current main isolates the shared Admin and Player controls. Responsive catalogue, installed Player checks, true 200% zoom and the busy-label fix passed locally. [Isolated shared-controls candidate](../operations/evidence/frontend-redesign/frd-010/isolated-catalogue-candidate.md). [Shared-controls PR #1134](https://github.com/kohnerbouchard-star/Student-Profile/pull/1134) was verified at `e0639544c33ce05638c57f2e880f7b675e1aa59d`. Local exact runtime equivalence and 38 authority and staging contracts passed. Independent WebKit catalogue, Market and Attendance sample checks passed. The pending Market focus gap reproduced on the previous source and is tracked under FRD-104. The whole-share source check was corrected to verify numeric type, step, minimum and mobile input mode on the actual two controls independently of attribute order. The exact corrected GitHub source rerun passed. All 101 applicable GitHub checks passed. Main merged the exact head as `5a9e78e5669712430a85e9127b4d975f6d9433e4`. |
| [FRD-011](#frd-011) | Shared | Build responsive layout primitives and assign CSS ownership | IMPLEMENTED_NOT_MERGED | Admin Banking and Player Contracts have compact and native 200% evidence. The paired Admin Contract review and Player Banking FX review also pass compact reachability checks. [Banking and Contracts](../operations/evidence/frontend-redesign/frd-011/banking-and-contracts.md) · [Contract review and FX](../operations/evidence/frontend-redesign/frd-011/admin-contracts-and-player-banking-fx.md). Admin World and Player Loans also pass compact recovery and repayment review. [World and Loans](../operations/evidence/frontend-redesign/frd-011/admin-world-and-player-loans.md). Broader route and device qualification remains. FRD-012/102 retain the World quote focus and destination draft follow-up. [Attendance and Marketplace](../operations/evidence/frontend-redesign/frd-011/admin-attendance-and-player-marketplace.md) · [Players and World](../operations/evidence/frontend-redesign/frd-011/admin-players-and-player-world.md) · [Logs and Market](../operations/evidence/frontend-redesign/frd-011/admin-logs-and-player-market.md) · [Compact item layouts](../operations/evidence/frontend-redesign/frd-011/player-item-layout.md) · [Inventory](../operations/evidence/frontend-redesign/frd-011/admin-inventory-reflow.md) · [Player inbox](../operations/evidence/frontend-redesign/frd-011/player-notification-drawer.md) · [Admin navigation](../operations/evidence/frontend-redesign/frd-011/admin-navigation.md) · [Player Store dialog](../operations/evidence/frontend-redesign/frd-011/player-store-dialog.md). Admin Messages moderation and Player Inventory redemption now pass compact focus, reachability and scoped review checks. [Messages and Inventory](../operations/evidence/frontend-redesign/frd-011/admin-messages-and-player-inventory.md). Admin News recovery and Player Business production pass compact local layout and action checks. [News and Business](../operations/evidence/frontend-redesign/frd-011/admin-news-and-player-business.md). Admin Loans decision review and Player Messages pass compact fixture checks. [Loans and Messages](../operations/evidence/frontend-redesign/frd-011/admin-loans-and-player-messages.md). Admin Marketplace moderation and Player Profile session controls pass compact checks. [Marketplace and Profile](../operations/evidence/frontend-redesign/frd-011/admin-marketplace-and-player-profile.md). [Settings and Progression](../operations/evidence/frontend-redesign/frd-011/admin-settings-and-player-progression.md). [Store review and Dashboard actions](../operations/evidence/frontend-redesign/frd-011/admin-store-and-player-dashboard.md). The nine-path Admin rail and Player Store focus slice passed isolated checks on the shared-controls candidate. [Isolated responsive slice](../operations/evidence/frontend-redesign/frd-011/admin-navigation.md#isolated-admin-rail-and-player-store-slice). Bounded detached candidate `694110ae85d4294271cd267558be2a58b0b00af8` covers the Admin rail and Player review with compact/short screens and true 200% evidence. Later selectable Market chart plot layout still needs the FRD-020/024 markup. [Two-screen staging checkpoint](../operations/evidence/frontend-redesign/frd-401/market-and-overview-staging-checkpoint.md). The Admin-only rehearsal `a1673ed3` also passed on the expected #1118 input. Proven installed compact rail and true Chromium 200% checks are ready for a scoped PR after the actual parent merges. [Two-screen staging checkpoint](../operations/evidence/frontend-redesign/frd-401/market-and-overview-staging-checkpoint.md). The standalone Admin owner is in draft [#1135](https://github.com/kohnerbouchard-star/Student-Profile/pull/1135) at `0c24f35fb4d898d3a49babcfd7e2a2032b91ba7c` with exact source gates and local 200% evidence. [Two-screen staging checkpoint](../operations/evidence/frontend-redesign/frd-401/market-and-overview-staging-checkpoint.md#standalone-admin-review-and-presentation-follow-up). |
| [FRD-012](#frd-012) | Player | Separate Player shell mounting from data rendering | IN_PROGRESS | Quote and selected observation updates keep the mounted shell, chart range, drafts and immutable trade review on `38bc4b66191fe0d4c39c47e06cf9de5450a24944`. Broader route-level publication and cleanup remain open. [Installed receipt](../operations/evidence/frontend-redesign/frd-012/market-publication.md#selected-price-history-and-an-active-trade-review). WebKit controlled reproduction proves that replacing a pressed Messages control during the accepted Inbox read loses its click on both previously tested revisions. The narrow presentation guard now preserves the pressed control through a safe same-scope update and retires obsolete context immediately in the focused matrix. [Older Player conversation history](../operations/evidence/frontend-redesign/frd-114/older-conversation-history.md). [Inbox pointer activation](../operations/evidence/frontend-redesign/frd-114/inbox-pointer-activation.md). |
| [FRD-013](#frd-013) | Admin | Strengthen Admin refresh, containment and class lifecycles | IMPLEMENTED_NOT_MERGED | The existing notice owner preserves Settings, filtered student detail and the operational loan review. Class scope, interrupted notices, pending save and local Retry have mounted evidence on the local stack at `38bc4b66191fe0d4c39c47e06cf9de5450a24944`. Protected #1118 and the corresponding Player outcome remain open with the proper owners. [Installed receipt](../operations/evidence/frontend-redesign/frd-013/workspace-recovery.md). |
| [FRD-014](#frd-014) | Shared | Reconcile resource ownership, freshness and invalidation | IMPLEMENTED_NOT_MERGED | Existing #1122 runtime and #1118 notice handoff have local mounted evidence. Admin Attendance, Players, Messages and Progression now retire earlier results through route return. The World adapter fences retired batches and rereads the scoped effects queue after committed recovery. [World recovery](../operations/evidence/frontend-redesign/frd-014/admin.md#world-effect-recovery-queue-reconciliation). Player Store and session bootstrap reject retired results. Story commands refresh the invalidated Contracts resources. Admin News aborts all three held reads when switching classes. [Selected-class News evidence](../operations/evidence/frontend-redesign/frd-014/admin.md#news-read-retirement-across-a-selected-class-switch). Banking retires held activity during class switches and keeps its focused heading in view. [Banking class-switch evidence](../operations/evidence/frontend-redesign/frd-014/admin.md#banking-activity-retirement-across-a-selected-class-switch). Contracts aborts a held submissions read across a selected-class switch and the current drawer fits at both compact sizes. [Contracts class-switch evidence](../operations/evidence/frontend-redesign/frd-014/admin.md#contracts-submission-retirement-across-a-selected-class-switch). Attendance aborts a held roster read on a selected-class switch. Player Portfolio discards held success and authorization failure responses after session handoff. [Attendance](../operations/evidence/frontend-redesign/frd-014/admin.md#attendance-roster-retirement-across-a-selected-class-switch) · [Portfolio](../operations/evidence/frontend-redesign/frd-014/player.md#portfolio-refresh-during-a-player-session-handoff). The integrated Banking FX and Workforce owner passed all 18 local cases. Wider triggers and connected class acceptance remain open. [Player](../operations/evidence/frontend-redesign/frd-014/player.md) · [Admin](../operations/evidence/frontend-redesign/frd-014/admin.md) · [Marketplace re-entry](../operations/evidence/frontend-redesign/frd-014/admin.md#admin-marketplace-moderation-re-entry) · [Settings route return](../operations/evidence/frontend-redesign/frd-014/admin.md#admin-settings-route-re-entry) · [Banking route return](../operations/evidence/frontend-redesign/frd-014/admin.md#admin-banking-route-re-entry) · [Roster and engagement route return](../operations/evidence/frontend-redesign/frd-014/admin.md#admin-attendance-players-messages-and-progression-route-return). Overview loan actions now reference their exact recorded submission time. The original scoped alert and Loading/Retry owners were retained. [Connected Overview alert and Player repayment](../operations/evidence/frontend-redesign/frd-201/connected-overview-loan-alert.md). The independent FX and Workforce child merged through #1122 with exact browser and source gates. Broader cross-role resource ownership still has open acceptance. [Current staging prerequisites](../operations/evidence/frontend-redesign/frd-401/market-and-overview-staging-checkpoint.md#merged-fx-baseline-and-protected-staging-prerequisites). |
| [FRD-015](#frd-015) | Shared | Coordinate overlays, drafts, focus and attention | IN_PROGRESS | Installed Store and Story coexistence, delivery and separate choice recovery cover known rejection, unconfirmed outcomes and keyboard return. Admin notice and loan review evidence stands. Broader overlay acceptance remains. [Story recovery](../operations/evidence/frontend-redesign/frd-032/story-response-recovery.md). The baseline WebKit tab-order failure is reproduced and fixed. [Compact WebKit and Chromium focus evidence](../operations/evidence/frontend-redesign/frd-032/story-response-recovery.md#story-briefing-keyboard-order-in-webkit). The exact paired Market trade retained the open review through live updates. Short WebKit capture exposed legacy transparency on the modal surface, which needs the owned visual correction before release qualification. [Exact paired evidence](../operations/evidence/frontend-redesign/frd-401/market-and-overview-staging-checkpoint.md#paired-source-with-prior-session-close). The existing opaque Market surface is verified on one-line bounded successor `bf86c8b2a82012b563236d5bb92de4003f4e5d9d` in both installed engines. [Two-screen staging checkpoint](../operations/evidence/frontend-redesign/frd-401/market-and-overview-staging-checkpoint.md#standalone-admin-review-and-presentation-follow-up). |
| [FRD-016](#frd-016) | Shared | Unify precise values, time, language and data meaning | IN_PROGRESS | Market views distinguish confirmed zero and unavailable cap and preserve supplied fractional prices. DEP-18 preserves full-range price, capital and history through scoped local PostgREST and both role presentations. Player trade review and receipts preserve sub-cent prices. [Market transport and presentation](../operations/evidence/frontend-redesign/frd-016/market-values.md#additive-exact-reads-and-local-postgrest-verification). Local two-class Staff and Player Attendance preserves exact instants and one-time rewards. Player Profile shows a separate check-in if the stored date differs. Both Stockroom contracts preserve the stored maximum through local PostgREST. Player Portfolio separates missing and zero, and links to Banking for available cash. DEP-19 preserves exact Portfolio positions and per-currency valuation through local PostgreSQL/PostgREST. [Portfolio exact receipt](../operations/evidence/frontend-redesign/frd-016/portfolio-values.md#exact-scoped-positions-and-per-currency-valuations). Paired Loans receipts preserve recorded and applied UTC instants and show unavailable values explicitly. [Repayment receipt evidence](../operations/evidence/frontend-redesign/frd-016/loan-repayment-receipts.md). Admin Store groups verified completed activity by recorded currency and renders partial coverage unavailable. Player Store retains supplied fractional unit prices and received UTC receipt time. [Store amounts and completion](../operations/evidence/frontend-redesign/frd-016/store-receipts.md). DEP-20 locally preserves the persisted completion instant on the negotiated compatible contract. DEP-20 exact Business amounts and compatible media preferences now pass local native replay and Buyer read, with mounted Player review and Admin sales checks. Fresh exact settlement and protected acceptance remain open. [Exact Business transport](../operations/evidence/frontend-redesign/frd-016/store-receipts.md#exact-business-store-transport-and-compact-checkout). [Stockroom](../operations/evidence/frontend-redesign/frd-016/stockroom-unit-cost.md#local-postgrest-transport) · [Attendance](../operations/evidence/frontend-redesign/frd-016/attendance-time.md#two-class-local-postgrest-and-date-boundary) · [Contracts timing](../operations/evidence/frontend-redesign/frd-016/contracts-timing.md) · [Player balances](../operations/evidence/frontend-redesign/frd-016/player-balances.md) · [Player FX history](../operations/evidence/frontend-redesign/frd-016/player-fx-history.md) · [Admin Banking](../operations/evidence/frontend-redesign/frd-016/admin-banking.md). The existing Staff Banking read and mounted inspector retain full signed ledger precision and the recorded UTC time. [Staff ledger values](../operations/evidence/frontend-redesign/frd-016/staff-banking-ledger-values.md). Staff now keeps the reviewed correction and its recorded UTC receipt through recovery in the current mount. [Mounted correction recovery](../operations/evidence/frontend-redesign/frd-205/correction-recovery.md). Staff Banking after reload shows the persisted amount and exact time from the original receipt. [Banking receipt after reload](../operations/evidence/frontend-redesign/frd-205/reload-recovery.md). A clean 494-version Docker replay passed the exact Portfolio read through the real local gateway and PostgREST. [494-version Docker evidence](../operations/evidence/frontend-redesign/frd-016/portfolio-values.md#clean-494-version-docker-replay-and-connected-portfolio). Admin Market now distinguishes a stored reference price and stored extrema from recorded history. [Admin Market reference prices](../operations/evidence/frontend-redesign/frd-024/admin-market-reference.md). Market Buy quotes and receipts preserve exact funding values and use authoritative Checking labels. The scoped reference and price observation are reachable through Support details. [Market payment and support details](../operations/evidence/frontend-redesign/frd-303/connected-market-trade-and-checking.md#payment-labels-and-trade-references). |
| [FRD-017](#frd-017) | Shared | Create contextual inspectors and entity navigation | IN_PROGRESS | Player News opens exact related country and ticker records through scoped existing reads and restores the article and link focus at both viewport sizes. Player Inventory and Admin Banking qualify exact item and account selection, focus and return locally. Additional inspector types and protected role journeys remain open. [Player item](../operations/evidence/frontend-redesign/frd-113/item-inspection.md) · [Admin account](../operations/evidence/frontend-redesign/frd-017/admin-banking-account-inspection.md). [First related entity evidence](../operations/evidence/frontend-redesign/frd-103/related-entity-inspectors.md). Player Inventory opens the exact related Crafting recipe and restores context on return. [Inventory relationships](../operations/evidence/frontend-redesign/frd-113/item-relationships.md). The exact Store catalog handoff and return also have connected and mounted evidence. [Exact Store handoff](../operations/evidence/frontend-redesign/frd-113/store-catalog-handoff.md). Inventory links typed listed rewards to the exact current Contracts detail and returns to the same holding. [Contract reward links](../operations/evidence/frontend-redesign/frd-113/contract-reward-links.md). |
| [FRD-020](#frd-020) | Player | Connect selected-asset history and preserve trade review | IN_PROGRESS | The existing scoped detail GET loads selected history independently on `38bc4b66191fe0d4c39c47e06cf9de5450a24944`. Mounted selection and route-exit races, explicit refresh, range and immutable review evidence preserve exact values and authority. The active selected chart now checks on its own without changing the quote, reviewed terms, focus or draft. The range survives the Story overlay in the connected reference. Hosted cadence and the chosen update adapter remain open. [Active Market history](../operations/evidence/frontend-redesign/frd-020/active-market-history.md) · [Connected Player reference](../operations/evidence/frontend-redesign/frd-300/paired-player-local.md). [Installed history and trade proof](../operations/evidence/frontend-redesign/frd-012/market-publication.md#selected-price-history-and-an-active-trade-review). The crosshair and picker retain the exact selected observation through a new stored tick and Story without changing the quote or draft. [Player chart inspection](../operations/evidence/frontend-redesign/frd-024/player-chart-inspection.md). Reconnect, the absence of a changed shell payload, and HTTP 429/503 waiting windows have mounted evidence on the selected history owner. [Market history refresh and recovery](../operations/evidence/frontend-redesign/frd-024/market-history-refresh-recovery.md). An actual new stored observation advanced the chart through the open quote in local Chromium and WebKit. [Connected Market trade](../operations/evidence/frontend-redesign/frd-303/connected-market-trade-and-checking.md). Both engines keep focus inside the pending review and show the actionable decline before scrolling. Laptop, tablet and phone native runs confirm no implicit trade or funding change. [Connected Market trade and review](../operations/evidence/frontend-redesign/frd-303/connected-market-trade-and-checking.md). The known stale-price response stays in the active confirm review. Support reference and plain same-route refresh remain available. The existing uncertain operation continues its separate owner. [Market stale-price recovery](../operations/evidence/frontend-redesign/frd-303/connected-market-trade-and-checking.md#known-stale-price-result-and-support-details). The bounded existing-history owner retains the selected observation, chart/range, and unchanged reviewed quote across a real update. The Player-only DEP-18 read projection passed native exact extreme decimals. Prior-session finalization is still separate. [Two-screen staging checkpoint](../operations/evidence/frontend-redesign/frd-401/market-and-overview-staging-checkpoint.md). A provisional 476-file source review is pinned at `bfc95553ab4b101ca071b74230d9dc2378b8f774` with both exact published owners, selected chart, safe quote, exact directory values and responsive Find asset. Move it into source review after the two actual owner merges. [Provisional Market review](../operations/evidence/frontend-redesign/frd-401/market-and-overview-staging-checkpoint.md#player-market-source-package). The 476 paired build repeated the intact reviewed quote, selected chart and new stored observation at all three device widths. [476 local paired milestone](../operations/evidence/frontend-redesign/frd-401/market-and-overview-staging-checkpoint.md#local-paired-market-and-overview-on-the-476-baseline). The 33-path Market continuation rehearses cleanly on exact Stock and retains the reviewed Player tree. Review transport still coerces admitted high-precision quote prices to Number. Preserve exact price and funding through the existing Player and Stock API owners before full-range acceptance. [Overview and staging readiness](../operations/evidence/frontend-redesign/frd-401/market-and-overview-staging-checkpoint.md#overview-reanchor-and-local-staging-record). The separate exact-price backend child passed 20 parent-pinned Stock boundary cases and three entrypoint typechecks. Native settlement and Player transport remain open. [Exact trade owner](../operations/evidence/frontend-redesign/frd-020/active-market-history.md#exact-price-through-trade-review). The same-currency native buy now proves exact adjacent prices, one posted amount and safe replay after a later tick. Player exact request transport passed source checks. Mounted exact buy passed locally. Exact sale and split funding passed local native settlement and replay. The local 476 assembly also passed a mounted split purchase at phone width. [Exact sale and split funding](../operations/evidence/frontend-redesign/frd-020/active-market-history.md#exact-sale-and-split-funding). The local Stock server child reanchored with byte-identical native inputs. The Player review shows exact gross and unit price with the phone confirmation. [Current-main trade proof](../operations/evidence/frontend-redesign/frd-020/active-market-history.md#current-main-exact-trade-owners). Protected staging and hosted publication cadence remain open. [Exact trade proof](../operations/evidence/frontend-redesign/frd-020/active-market-history.md#exact-price-through-trade-review). Draft #1144 preserves exact Stock trade transport. Local phone sale replay after tick 43 preserved the original receipt and balance. [Paired review and exact evidence](../operations/evidence/frontend-redesign/frd-401/paired-review-dec15.md). At all three sizes the 33rd stored chart observation retained quote, funding and focus. The stale quote produced 409 with no debit. A new reviewed trade settled once, and both receipt counts and destination wording matched. [Joined classroom evidence](../operations/evidence/frontend-redesign/frd-401/paired-review-dec15.md#joined-classroom-runs-on-december-15). |
| [FRD-021](#frd-021) | Shared | Qualify the realtime transport and admission contract | IN_PROGRESS | Compact Market cadence and targeted scope are locally verified. The committed stock-only revision and scoped role checkpoint have local evidence. DEP-11 still requires private admission, public ticker publication, certified snapshot handover, hosted cost and reconnect evidence. [Cadence and admission](../operations/evidence/frontend-redesign/frd-021/market-admission-and-cadence.md). Admin chart-only polling at a 60-second completion cadence has mounted and selected-native evidence. Provider admission and hosted contract remain open. [Market history refresh and recovery](../operations/evidence/frontend-redesign/frd-024/market-history-refresh-recovery.md). [Committed Market checkpoint](../operations/evidence/frontend-redesign/frd-021/stock-observation-checkpoint.md). The one-class opt-in sender and its exact private wire envelope passed local native and handler checks. The setting is unset. [Private Market preview](../operations/evidence/frontend-redesign/frd-021/private-stock-preview.md). The isolated PostgreSQL receiving policy and Data API denial passed. Managed provider admission remains open. [Scoped snapshots and receiving policy](../operations/evidence/frontend-redesign/frd-021/private-market-admission-prerequisite.md). The local provider delivered to both authorized roles and proved scope denial, read-only admission, revocation at renewal and expiry. Managed issuer, provider role access, client handover, and hosted costs remain open. [Local private Market connection](../operations/evidence/frontend-redesign/frd-021/local-market-socket.md). |
| [FRD-022](#frd-022) | Shared | Implement the chosen authorized update transport | PLANNED | Await the chosen authorized transport. The scoped checkpoint is available on the local candidate, with private admission and publication still under FRD-021/DEP-11. A server preview path is available for eventual qualification. Protect admission and verify expiry and provider delivery before implementing a browser connection. [Private Market preview](../operations/evidence/frontend-redesign/frd-021/private-stock-preview.md). |
| [FRD-023](#frd-023) | Shared | Handle handover, reconnect, gaps and bounded refresh | PLANNED | Unassigned; see dependencies. A bounded local child confirms selected Market history retries, 429/503 server waits, visibility and scope. The parent still needs the chosen hosted adapter under FRD-022 and DEP-11. [Market history refresh and recovery](../operations/evidence/frontend-redesign/frd-024/market-history-refresh-recovery.md). The stock checkpoint defines the class and revision needed to certify a handover. The chosen adapter still needs the actual before-and-after and failure proofs. [Committed Market checkpoint](../operations/evidence/frontend-redesign/frd-021/stock-observation-checkpoint.md). The producer suppresses uncertifiable hints after concurrent commits. The future client still needs scoped snapshot and omission recovery. [Private Market preview](../operations/evidence/frontend-redesign/frd-021/private-stock-preview.md). The existing Player and Staff chart and checkpoint reads agree across stable before and after snapshots and detect a stitched read. Browser handover remains with the chosen transport. [Scoped snapshots and receiving policy](../operations/evidence/frontend-redesign/frd-021/private-market-admission-prerequisite.md). |
| [FRD-024](#frd-024) | Shared | Finish truthful responsive charts and market widgets | PLANNED | The bounded active Player chart child has native scope and mounted evidence. Latest prices, the chosen range and explicit retained-history state passed while the trade review was open. Player data access and crosshair and Staff archived observation inspection have bounded local evidence. Comparison period semantics, any remaining chart controls and protected qualification remain open. [Active Market history](../operations/evidence/frontend-redesign/frd-020/active-market-history.md). [Player chart inspection](../operations/evidence/frontend-redesign/frd-024/player-chart-inspection.md) · [Admin Market observations](../operations/evidence/frontend-redesign/frd-024/admin-market-observations.md). Recorded-range comparison and Player archive values now have local evidence. A genuine earlier session close requires DEP-22. [Market comparison and archive provenance](../operations/evidence/frontend-redesign/frd-024/market-comparison-provenance.md). Admin board and instrument detail identify stored listing comparisons at exact precision. [Admin Market reference prices](../operations/evidence/frontend-redesign/frd-024/admin-market-reference.md). Admin compares exact recorded range endpoints and retains its observation inspector. The scope-specific prior session remains DEP-22. [Admin recorded range](../operations/evidence/frontend-redesign/frd-024/admin-recorded-range.md). The private runtime preserves recorded window identity and exact listing observations. DEP-22 now seals the window in the existing Stock Runtime. [Committed trading-window observations](../operations/evidence/frontend-redesign/frd-024/market-period-observations.md). The scheduler-owned finalizer and both close panels carry local evidence for finalized coverage and exact listing-currency results. [Previous trading-session close](../operations/evidence/frontend-redesign/frd-024/market-previous-session-close.md). |
| [FRD-030](#frd-030) | Shared | Define narrative presentation and capability ownership | IN_PROGRESS | The existing capture locks the authored definition and stores the exact reviewed public presentation. Native PostgreSQL/PostgREST verifies atomic stale rejection and one trust adjustment. Full replay and connected reference are open. [Versioned capture](../operations/evidence/frontend-redesign/frd-033/reviewed-story-presentation.md). |
| [FRD-031](#frd-031) | Player | Deliver and queue events for active Player sessions | IN_PROGRESS | Mounted briefing acknowledgement and dismissal distinguish rejection from an unconfirmed response. The existing scoped read confirms only an exact recorded response. Both compact engines now retain the active Story action in keyboard order. A newly published immediate briefing reaches the mounted session on the existing bounded read. Native publication and persisted acknowledgement passed. Backlog, expiry and final adapter remain open. [Active Story arrival](../operations/evidence/frontend-redesign/frd-031/active-story-arrival.md) · [Briefing recovery](../operations/evidence/frontend-redesign/frd-032/story-response-recovery.md). Admitted briefings stay queued through competing reads and protected work. DEP-23 tracks older required eligibility beyond the active read window. [Active Player Story queue](../operations/evidence/frontend-redesign/frd-031/admitted-story-backlog.md). Older required records now remain eligible through active-session continuation and reload in the scoped read. Expiry, prerequisites, exact protected acceptance and final transport remain open. [Authoritative Story backlog](../operations/evidence/frontend-redesign/frd-031/authoritative-story-batches.md). The publisher now binds authored deadline and prerequisite facts. Both local engines passed real expiry and same-session prerequisite release. [Authored briefing response policy](../operations/evidence/frontend-redesign/frd-031/authored-briefing-policy.md). The exact expiry or prerequisite signal also keeps Chronicle's Required filter current. [Chronicle eligibility refresh](../operations/evidence/frontend-redesign/frd-031/chronicle-eligibility-refresh.md). The connected ordinary journey and separate mounted stale-view checks verify exact prerequisite release under the same stored session. [Connected briefing prerequisite and Chronicle](../operations/evidence/frontend-redesign/frd-031/chronicle-eligibility-refresh.md#connected-release-of-a-blocked-briefing). An independent zero-migration child `1133b807a` discovers immediate briefings on the older supported API and keeps an open Market sale review in place. The older server batch and protected native admission are still release boundaries. [Independent 476 active arrival](../operations/evidence/frontend-redesign/frd-031/active-story-arrival.md#independent-active-arrival-on-the-476-baseline). Source-only draft [#1138](https://github.com/kohnerbouchard-star/Student-Profile/pull/1138) at `ddf4df2d` verifies active delivery and a safe status check after an unconfirmed acknowledgement or dismissal. All 28 installed checks passed at compact phone and laptop widths. [Exact reviewed Story evidence](../operations/evidence/frontend-redesign/frd-031/active-story-arrival.md#source-review-for-active-arrival-and-recorded-response-checks). CodeQL passed on the exact #1138 browser-only fix and Roster pin. The remaining exact review checks still apply. [Story review repair](../operations/evidence/frontend-redesign/frd-031/active-story-arrival.md#source-review-for-active-arrival-and-recorded-response-checks). Four exact full browser jobs reproduced the fitting-briefing Tab regression. Local original and overflow acceptance passed after the correction. Published `8e4d2234` finished with 87 passing checks and 11 skips on its prior base and the draft reanchor `85e4e39a` passed 42 joined local browser cases. Fresh hosted checks are required for this exact new head. [Exact hosted failure and correction](../operations/evidence/frontend-redesign/frd-031/active-story-arrival.md#source-review-for-active-arrival-and-recorded-response-checks). Story #1138 on `85e4e39a` finished 87 checks successfully with 12 skipped and remains a draft. [Paired review and exact evidence](../operations/evidence/frontend-redesign/frd-401/paired-review-dec15.md). |
| [FRD-032](#frd-032) | Player | Build illustrated briefing, decision and outcome panels | IN_PROGRESS | Compact Chromium and WebKit verify fresh choice after author edits, draft preservation, the real persisted revision state, unavailable history and scoped recovery. Authored-media breadth, protected sessions and durable effects remain open. [Player evidence](../operations/evidence/frontend-redesign/frd-033/reviewed-story-presentation.md). The installed Market-to-Story journey retains the exact recorded Contract after direct save or read-only reconciliation and restores focus. Scoped native submission and history confirm one decision and its original wording. [Market and recorded Story outcome](../operations/evidence/frontend-redesign/frd-032/market-story-recorded-outcome.md). An exact status GET can confirm a saved older briefing response. The illustrated dialog now owns and clears the response status. [Authoritative Story backlog](../operations/evidence/frontend-redesign/frd-031/authoritative-story-batches.md). The Player shows verified expiry and blocked status, continues locally with no command and prioritizes an exact saved response. [Authored briefing response policy](../operations/evidence/frontend-redesign/frd-031/authored-briefing-policy.md). A confirmed response restriction publishes its own exact eligibility change for Chronicle. [Chronicle eligibility refresh](../operations/evidence/frontend-redesign/frd-031/chronicle-eligibility-refresh.md). Both connected browsers verify the guarded rejection and eventual committed response without changing the saved choice. [Connected briefing prerequisite and Chronicle](../operations/evidence/frontend-redesign/frd-031/chronicle-eligibility-refresh.md#connected-release-of-a-blocked-briefing). Older Story first-choice forms get an accurate refresh instruction on a typed presentation conflict. Existing explanation revisions remain supported. [Reviewed Story cutover](../operations/evidence/frontend-redesign/frd-031/active-story-arrival.md#older-story-forms-at-the-reviewed-choice-cutover). The exact native Player and Classroom routes proved stale-client refresh, one current choice and trust adjustment, cross-class denial and a versionless explanation revision. [Older Story forms at cutover](../operations/evidence/frontend-redesign/frd-031/active-story-arrival.md#older-story-forms-at-the-reviewed-choice-cutover). Same-wording assignment replacement now binds the exact public reference. Native stale cases wrote nothing. The exact current choice wrote one decision and one trust adjustment. [Exact Story submission](../operations/evidence/frontend-redesign/frd-033/story-delivery-contract-links.md#exact-story-assignment-at-submission). The latest phone and laptop browser checks proved the replacement question and notice are both fully visible. [Visible Story review](../operations/evidence/frontend-redesign/frd-033/story-delivery-contract-links.md#exact-story-assignment-at-submission). |
| [FRD-033](#frd-033) | Shared | Provide a durable Chronicle and active-effect detail | IN_PROGRESS | Scoped views cover saved choices, pending accepted Story choices, deliveries, posted cash and route effects. Seed rollback preserves recorded Story choices. Exact delivery-to-Contract provenance and pending handoff are verified locally. Canonical queued and included FX fixing receipts passed local role and native checks. The class-deletion graph is reconciled and locally qualified. Location receipts are locally qualified in both roles. Exact Market bulletin linkage is locally qualified in both roles. Protected role and Market calculation inclusion evidence remain open. [Market bulletins](../operations/evidence/frontend-redesign/frd-033/story-market-bulletins.md). [Location receipts](../operations/evidence/frontend-redesign/frd-033/story-world-location-chronicle.md). [Exact class deletion](../operations/evidence/frontend-redesign/frd-033/story-route-purge-qualification.md). [FX evidence](../operations/evidence/frontend-redesign/frd-033/story-fx-chronicle.md). [Related Story choices](../operations/evidence/frontend-redesign/frd-033/story-delivery-contract-links.md). [Retention](../operations/evidence/frontend-redesign/frd-033/story-choice-retention.md) · [Pending choices](../operations/evidence/frontend-redesign/frd-033/story-pending-choices.md) · [Route effects](../operations/evidence/frontend-redesign/frd-033/story-world-route-chronicle.md). Reloaded Chronicle shows the originally recorded choice and exact time after the active Contract is omitted. A stored decision from another origin with the same visible key is rejected. [Market and recorded Story outcome](../operations/evidence/frontend-redesign/frd-032/market-story-recorded-outcome.md). The Required delivery query honors current author policy and history retains committed receipts. [Authored briefing response policy](../operations/evidence/frontend-redesign/frd-031/authored-briefing-policy.md). The locally verified correction preserves All history, Required pagination and focus. [Chronicle eligibility refresh](../operations/evidence/frontend-redesign/frd-031/chronicle-eligibility-refresh.md). The same-session Required refresh re-admits the still-unanswered briefing and retains the original recorded choice and delivery. [Connected briefing prerequisite and Chronicle](../operations/evidence/frontend-redesign/frd-031/chronicle-eligibility-refresh.md#connected-release-of-a-blocked-briefing). Direct and read-only confirmation use the exact assignment reference, including when a public key is reused. Scoped roleplay was verified through both actual entry handlers. [Exact Story submission](../operations/evidence/frontend-redesign/frd-033/story-delivery-contract-links.md#exact-story-assignment-at-submission). |
| [FRD-034](#frd-034) | Admin | Connect teacher event controls, delivery and review | IN_PROGRESS | Admin shows the original recorded wording and latest explanation and uses the existing feedback-only command. News continues to distinguish class publication from per-player status. DEP-12/13 and the connected joint journey remain open. [Admin review](../operations/evidence/frontend-redesign/frd-033/reviewed-story-presentation.md). Staff can also inspect recorded outcomes from the selected roster Player. [Chronicle detail](../operations/evidence/frontend-redesign/frd-033/recorded-story-chronicle.md). Staff can inspect recorded delivery state and outstanding acknowledgements in the same selected Player drawer. [Delivery history](../operations/evidence/frontend-redesign/frd-033/story-delivery-chronicle.md). Staff can read related pending or saved choices in the exact delivery for the selected Player. [Linked choices](../operations/evidence/frontend-redesign/frd-033/story-delivery-contract-links.md). Staff can inspect the exact recorded location consequences and their last checked state in the selected Player’s delivery. [Location receipts](../operations/evidence/frontend-redesign/frd-033/story-world-location-chronicle.md). Staff can inspect the public Market bulletin posted by the selected Player’s Story delivery. [Posted bulletin](../operations/evidence/frontend-redesign/frd-033/story-market-bulletins.md). |
| [FRD-035](#frd-035) | Shared | Complete authored media, copy and chapter presentation | PLANNED | Unassigned; see dependencies. |
| [FRD-100](#frd-100) | Player | Player access, game context and first-session/resume flow | PLANNED | The bounded local login child passed five mounted failure and recovery states in both browser profiles. Ordinary sign-in, return, expiry and class handoff pass locally through the actual session handlers. Required first-session Arrival passes locally. Protected qualification remains. [Required first-session Arrival](../operations/evidence/frontend-redesign/frd-301/required-first-session-arrival.md). [Ordinary Player entry and Account](../operations/evidence/frontend-redesign/frd-301/ordinary-player-entry.md). [Player sign-in recovery](../operations/evidence/frontend-redesign/frd-301/player-sign-in-recovery.md). Definitive Arrival rejection and all selected answers remain reachable on both engines at phone and short desktop widths. [Arrival answer rejection](../operations/evidence/frontend-redesign/frd-301/arrival-answer-rejection.md). |
| [FRD-101](#frd-101) | Player | Player Dashboard | IN_PROGRESS | The existing Dashboard reads public, active class news and opens the exact bulletin even beyond the first 50 World stories. The bounded connected and mounted handoff passed locally. Protected classroom qualification remains open. [Exact handoff](../operations/evidence/frontend-redesign/frd-103/news-feed-and-dashboard-link.md). Confirmed Arrival clears the required Dashboard action. The earlier WebKit Escape failure in the country drawer was reproduced. [Required first-session Arrival](../operations/evidence/frontend-redesign/frd-301/required-first-session-arrival.md). The first Escape now dismisses the exact country dialog before deferred browser frames, and keyboard focus returns to the originating region. [Dashboard country dialog first Escape](../operations/evidence/frontend-redesign/frd-101/first-escape-country-dialog.md). |
| [FRD-102](#frd-102) | Player | Player World | IN_PROGRESS | The latest 50 selected Campaign executions are scoped to the read watermark. The mounted Player wording identifies targeting without claiming a confirmed effect. [Local World Campaign proof](../operations/evidence/frontend-redesign/frd-033/chronicle-source-contract.md#player-world-campaign-history-window). A lost departure acknowledgment now reconciles the exact active trip. Native checkout, recovery, one fare and arrival are locally verified. Both role reads choose the same live Campaign. The same-tab scoped quote now recovers the active or completed durable receipt locally. A null receipt remains unresolved and the protected journey remains open. [Durable travel receipt](../operations/evidence/frontend-redesign/frd-102/durable-travel-receipt.md). [Travel recovery](../operations/evidence/frontend-redesign/frd-102/checked-travel-departure.md) · [Current Campaign review](../operations/evidence/frontend-redesign/frd-213/current-campaign-review.md). The mounted travel quote and trip show recorded place names and localized UTC times. [Travel recovery](../operations/evidence/frontend-redesign/frd-102/checked-travel-departure.md). Explicit expired-quote closure has both native lock race outcomes, mounted recovery and a clean 495-version local replay. Protected classroom proof remains open. [Expired travel quote](../operations/evidence/frontend-redesign/frd-102/expired-travel-quote.md). The locally mounted country map preserves exact opener focus, map position, travel choices and disclosures. [World country map](../operations/evidence/frontend-redesign/frd-102/country-map-and-travel-draft.md). A failed refresh labels retained conditions and keeps the last accepted check time, reviewed terms and original receipt. [Retained World conditions](../operations/evidence/frontend-redesign/frd-102/retained-world-conditions.md). Local Campaign history now preserves the exact occurrence time and sequence while explaining recorded and unavailable data separately. [Recorded Campaign history](../operations/evidence/frontend-redesign/frd-102/recorded-campaign-history.md). Exact route reasons, factors and empty, unavailable and stale lists passed the installed quote-preservation matrix. [Recorded route terms](../operations/evidence/frontend-redesign/frd-102/recorded-route-terms.md). Installed World verifies scoped location and residency availability, valid exact time labels and an independent retained trip receipt at both compact sizes. [Location, residency and arrival](../operations/evidence/frontend-redesign/frd-102/location-residency-and-arrival.md). The selected country economic snapshot distinguishes reported zeros from missing values. Local mounted and scoped database proofs preserve the original effective time, permitted detail and the retained map state. Protected World acceptance remains open. [World country economic facts](../operations/evidence/frontend-redesign/frd-102/country-economic-facts.md). Connected Chromium reads the current residency, submits its original revision and retains the exact paid trip through reload and World read failure. The existing completion command rejects the same trip before its recorded time and accepts it when due. [Connected residency and arrival](../operations/evidence/frontend-redesign/frd-102/connected-residency-and-arrival.md). The local first-session Arrival and original lost reply passed. The earlier narrow WebKit travel quote overflow was reproduced. [Required first-session Arrival](../operations/evidence/frontend-redesign/frd-301/required-first-session-arrival.md). The 16 px compact WebKit overflow is corrected. Chromium and WebKit show the complete selected Korean and English destination label at 320 × 568 and 1024 × 540, with a 44 px selector, retained map and draft, and the original reviewed fare. Protected World qualification remains open. [Compact World travel control](../operations/evidence/frontend-redesign/frd-102/webkit-travel-panel-width.md) · [Full selected World destination](../operations/evidence/frontend-redesign/frd-102/full-selected-destination.md). The Arrival form places definitive answer rejection above Submit and reveals the focused alert, while retaining the response for correction. [Arrival answer rejection](../operations/evidence/frontend-redesign/frd-301/arrival-answer-rejection.md). |
| [FRD-103](#frd-103) | Player | Player News | IN_PROGRESS | The scoped feed issues opaque v2 continuation with v1 input support. The Player route loads older stories, keeps reading context, opens and retries the exact named bulletin separately, and clears former class reads on handoff. Related country and ticker details outside loaded lists now resolve exactly and retain reading context. Protected qualification remains open. [Related entity evidence](../operations/evidence/frontend-redesign/frd-103/related-entity-inspectors.md). [Page and exact-story evidence](../operations/evidence/frontend-redesign/frd-103/news-feed-and-dashboard-link.md). |
| [FRD-104](#frd-104) | Player | Player Market | PLANNED | Bounded wording and recovery acceptance verified on the existing workspace, including current versus unavailable checking data and a safely retained order retry. The full route awaits its start dependencies. [Market wording and recovery](../operations/evidence/frontend-redesign/frd-015/purchase-story-and-safe-review.md#player-market-order-and-checking-messages). Player Market keeps the chart range and reference-price meaning separate from an active quote or settlement. [Market comparison and archive provenance](../operations/evidence/frontend-redesign/frd-024/market-comparison-provenance.md) · [Market history refresh and recovery](../operations/evidence/frontend-redesign/frd-024/market-history-refresh-recovery.md). The Player prior-session card preserves selected history and active trade review. [Previous trading-session close](../operations/evidence/frontend-redesign/frd-024/market-previous-session-close.md). The local paired trade verified explicit stale decline, fresh consent and exact Checking and Portfolio. The short review now presents and focuses the decline cause, and held confirmation keeps focus inside. The known stale-price reason now uses plain wording at tablet width and keeps the bound request under Support details. The ordinary Buy quote and receipt now show readable Checking labels with exact amounts. Quote, account and numeric price observation references are available in Support details. [Market stale-price recovery](../operations/evidence/frontend-redesign/frd-303/connected-market-trade-and-checking.md#known-stale-price-result-and-support-details). [Connected Market trade](../operations/evidence/frontend-redesign/frd-303/connected-market-trade-and-checking.md). [Market payment and support details](../operations/evidence/frontend-redesign/frd-303/connected-market-trade-and-checking.md#payment-labels-and-trade-references). Short-window WebKit keyboard scrolling stays within the focused review and retains the background offset and Escape return. [Short-window Market keyboard containment](../operations/evidence/frontend-redesign/frd-303/connected-market-trade-and-checking.md#short-window-keyboard-containment). The bounded Player lane now carries the exact Stock close projection and its three ordered source migrations. Native installed evidence distinguishes verified close, no receipt, and unavailable without losing chart state. [Exact prior-session and paired source](../operations/evidence/frontend-redesign/frd-401/market-and-overview-staging-checkpoint.md#paired-source-with-prior-session-close). On the exact paired source both tablet orientations covered the actual range touch, unavailable copy and exact close recovery. [Exact paired evidence](../operations/evidence/frontend-redesign/frd-401/market-and-overview-staging-checkpoint.md#paired-source-with-prior-session-close). The bounded compact entry child now leads with the selected asset and chart and brings Find asset to the heading. Installed responsive, keyboard and held-review evidence passed. [Compact Market entry evidence](../operations/evidence/frontend-redesign/frd-401/market-and-overview-staging-checkpoint.md#compact-market-entry). Installed local tests covered phone, tablet and laptop and verified an opaque receipt on `6c61234f`. Approved staging and full route acceptance remain required. [476 local paired milestone](../operations/evidence/frontend-redesign/frd-401/market-and-overview-staging-checkpoint.md#local-paired-market-and-overview-on-the-476-baseline). The staged Market branch is ready to reconcile after Stock. The full-range trade review still needs exact decimals preserved from asset detail through quote, funding and receipt. [Overview and staging readiness](../operations/evidence/frontend-redesign/frd-401/market-and-overview-staging-checkpoint.md#overview-reanchor-and-local-staging-record). Market #1139 merged to main as `08d4184b`. [Market security draft #1143](https://github.com/kohnerbouchard-star/Student-Profile/pull/1143) addresses the three remaining scan findings on the merged tree. Local mounted exact split purchase and separate native exact sale have proof. Current protected Market acceptance remains open. [Stock merge and Market draft](../operations/evidence/frontend-redesign/frd-401/market-and-overview-staging-checkpoint.md#stock-read-merge-and-separate-market-review). |
| [FRD-105](#frd-105) | Player | Player Portfolio | PLANNED | FRD-016/DEP-19 supply exact scoped valuations and compact presentation evidence. The full route task awaits its start dependencies. [Portfolio evidence](../operations/evidence/frontend-redesign/frd-016/portfolio-values.md). The connected Portfolio HTTP read also passed on the clean 494-version candidate. [494-version Docker evidence](../operations/evidence/frontend-redesign/frd-016/portfolio-values.md#clean-494-version-docker-replay-and-connected-portfolio). |
| [FRD-106](#frd-106) | Player | Player Banking | PLANNED | Unassigned; see dependencies. |
| [FRD-107](#frd-107) | Player | Player Loans | PLANNED | Unassigned; see dependencies. The bounded tablet loan receipt still displays raw public references and recorded instants. Carry the existing exact formatter and put optional references in Support details under the copy audit. [Exact paired evidence](../operations/evidence/frontend-redesign/frd-401/market-and-overview-staging-checkpoint.md#paired-source-with-prior-session-close). Active source now shows optional public receipt references through Support details and keeps the accepted exact UTC receipt. Exact bounded staging integration remains open. [Two-screen staging checkpoint](../operations/evidence/frontend-redesign/frd-401/market-and-overview-staging-checkpoint.md#standalone-admin-review-and-presentation-follow-up). The exact bounded receipt now passed local mounted compact checks and a native tablet approval and repayment. Hosted role acceptance remains open. [Copy-qualified paired milestone](../operations/evidence/frontend-redesign/frd-401/market-and-overview-staging-checkpoint.md#copy-qualified-paired-milestone). |
| [FRD-108](#frd-108) | Player | Player Contracts | IN_PROGRESS | The existing scoped read now preserves Staff-authored manual submission requirements in both Player models and keeps separate instructions and the existing command. Mounted compact verification passed. Protected authoring, submission and review and full parent dependencies remain open. [Staff-authored requirements](../operations/evidence/frontend-redesign/frd-108/staff-authored-requirements.md). The FRD-113/017 link uses the existing scoped list. [Issued Contract rewards](../operations/evidence/frontend-redesign/frd-113/issued-contract-rewards.md). The mounted Player Contract distinguishes listed items and quantities from written submission requirements. The scoped native read matches the original Staff publication. [Staff-listed Contract items](../operations/evidence/frontend-redesign/frd-113/staff-listed-item-requirements.md). Written submission recovers the exact recorded outcome and Staff feedback through a scoped read. Mounted Player and connected native journeys passed locally. Protected classroom use remains open. [Written Contract review](../operations/evidence/frontend-redesign/frd-108/connected-written-contract-review.md). The current-main isolated written recovery includes a mounted source-bound Player run and connected receipt with original feedback. [Written Contract evidence](../operations/evidence/frontend-redesign/frd-108/connected-written-contract-review.md#written-workflow-on-the-current-main-baseline). After the installed Player lost a write acknowledgement, the status check recovered the exact submission. The confirmed acceptance notice stays distinct from submission state. [Connected written submission recovery](../operations/evidence/frontend-redesign/frd-108/connected-written-submission-recovery.md). Both installed roles now use the same original and revised written submission in four local browser profiles. Record protected entry and remaining submission modes separately. [Installed Staff and Player Contract review](../operations/evidence/frontend-redesign/frd-302/paired-written-contract-review.md). The installed Player can accept a scheduled assignment once the scoped server list confirms its publication. The same written submission, feedback and posted reward were verified locally. Protected and wider modes remain open. [Installed Contract scheduling and reward](../operations/evidence/frontend-redesign/frd-302/installed-authoring-and-reward.md). Visible same-class Store reward names pass installed Player review and the exact item result reaches Inventory. [Installed item reward and Inventory](../operations/evidence/frontend-redesign/frd-302/installed-item-reward.md). The mounted Staff authoring proof shows the exact listed item before acceptance and retains the original approved record. [Mounted Staff and Player reward journey](../operations/evidence/frontend-redesign/frd-302/mounted-item-reward-authoring.md). Mounted choices now keep exact answer keys and the optional note through a lost reply, a read-only status check and a Staff revision. [Player choice submission recovery](../operations/evidence/frontend-redesign/frd-108/manual-choice-submission-recovery.md). Written assignments with older stored modes now use exact receipt recovery and show the recorded Staff revision. Both installed browser profiles passed on scoped fixtures. Automatic completion remains under DEP-24. [Written review for older Contract settings](../operations/evidence/frontend-redesign/frd-108/saved-mode-written-review.md). Guarded native evidence reproduced the disappearance of a completed response at exact expiry. A scoped read-only history path for its original receipt remains open. [Completed Player response at expiry](../operations/evidence/frontend-redesign/frd-302/attendance-completion-scope.md#frd-108302-completed-response-after-expiry). The read-only completed written response now survives the exact availability cutoff with saved evidence, feedback and date precision. Broader receipt coverage and protected qualification remain open. [Completed written receipt after expiry](../operations/evidence/frontend-redesign/frd-108/completed-written-receipt-after-expiry.md). The bounded continuation child adds older written and typed-choice receipts with selected-record retention and page retry. [Older completed Contract receipts](../operations/evidence/frontend-redesign/frd-108/older-completed-receipts.md). |
| [FRD-109](#frd-109) | Player | Player Business | PLANNED | Unassigned; see dependencies. |
| [FRD-110](#frd-110) | Player | Player Crafting | PLANNED | A bounded Inventory-to-recipe handoff has local evidence through FRD-017/113. The full route and protected paid-material acceptance retain their existing dependencies. [Inventory relationships](../operations/evidence/frontend-redesign/frd-113/item-relationships.md). |
| [FRD-111](#frd-111) | Player | Player Store | IN_PROGRESS | Local exact Business checkout preserves quote and funded total, immutable receipt meaning and compact support disclosure. Older DTOs remain compatible. Fresh economic and protected verification remain open. [Exact checkout](../operations/evidence/frontend-redesign/frd-016/store-receipts.md#exact-business-store-transport-and-compact-checkout). The Inventory link opens the exact current Store listing and keeps catalog browsing and the existing checkout available. [Exact Store handoff](../operations/evidence/frontend-redesign/frd-113/store-catalog-handoff.md). |
| [FRD-112](#frd-112) | Player | Player Marketplace | PLANNED | The bounded local settlement and receipt child has actual scoped settlement, mounted Inventory and focused exact Order History evidence. The installed native fresh checkout and post-commit lost-response replay now pass. Qualify the matching protected cookie proxy and remaining lifecycle and dispute dependencies. [Connected Marketplace settlement and original retry](../operations/evidence/frontend-redesign/frd-113/mounted-marketplace-checkout.md). [Connected Marketplace settlement and Inventory](../operations/evidence/frontend-redesign/frd-113/settled-marketplace-inventory.md). The exact joined baseline passed installed funding review, receipt precision and explicit retry in both engines with controlled responses. The live checkout is assembled and requires a healthy disposable backend. [Installed Marketplace checkout follow-up](../operations/evidence/frontend-redesign/frd-113/mounted-marketplace-checkout.md). |
| [FRD-113](#frd-113) | Player | Player Inventory | IN_PROGRESS | The exact owned-item inspector preserves category, scroll and focus and keeps existing redemption review and receipt behavior. Known and missing quantities remain distinct. Exact Crafting and the bounded recent completed Store read have local evidence. Wider acquisition coverage and protected qualification remain open. [Inventory relationships](../operations/evidence/frontend-redesign/frd-113/item-relationships.md) · [Inventory evidence](../operations/evidence/frontend-redesign/frd-113/item-inspection.md). Exact Store catalog browsing has local evidence. Typed Contract references and complete acquisition history remain open. [Exact Store handoff](../operations/evidence/frontend-redesign/frd-113/store-catalog-handoff.md). Listed Contract reward links have local native and mounted evidence. Bounded retained issued history has local native and mounted evidence. Protected verification remains open. [Issued Contract rewards](../operations/evidence/frontend-redesign/frd-113/issued-contract-rewards.md). [Contract reward links](../operations/evidence/frontend-redesign/frd-113/contract-reward-links.md). Typed listed requirements now open the exact visible Contract through a verified active item relationship. Wider retained acquisition and protected use remain open. [Staff-listed Contract items](../operations/evidence/frontend-redesign/frd-113/staff-listed-item-requirements.md). The exact owned holding now opens recorded Crafting output history with original quantities and times. Native claim and scoped read plus eight mounted cases passed locally. Funded Marketplace credits and protected qualification remain open. [Recorded Crafting outputs](../operations/evidence/frontend-redesign/frd-113/recorded-crafting-acquisitions.md). The exact holding reads original funded Marketplace purchases through a native scoped PostgREST fixture and mounted compact checks. A new settled purchase through the protected path remains open. [Recorded Marketplace purchases](../operations/evidence/frontend-redesign/frd-113/recorded-marketplace-purchases.md). A freshly settled local purchase matched the installed Buyer’s canonical holding, exact acquisition and original credited quantity. Run the complete installed checkout and read together on the updated source and protected candidate. [Connected Marketplace settlement and Inventory](../operations/evidence/frontend-redesign/frd-113/settled-marketplace-inventory.md). The earlier connected acquisition remains valid. The newer mounted checkout and acquired-item handoff still need one real joined settlement. [Installed Marketplace checkout follow-up](../operations/evidence/frontend-redesign/frd-113/mounted-marketplace-checkout.md). Real installed quote and payment now produce the canonical Buyer acquisition in both browsers, matching the same recorded six-digit settlement time. The original replay leaves economic rows untouched. [Connected Marketplace settlement and original retry](../operations/evidence/frontend-redesign/frd-113/mounted-marketplace-checkout.md). A scoped Contract reward retains its exact two-unit Inventory posting, time and existing historical visibility after reload. [Installed item reward and Inventory](../operations/evidence/frontend-redesign/frd-302/installed-item-reward.md). The mounted item-only and mixed plans each deliver the exact two units and retained receipt. [Mounted Staff and Player reward journey](../operations/evidence/frontend-redesign/frd-302/mounted-item-reward-authoring.md). |
| [FRD-114](#frd-114) | Player | Player Messages | IN_PROGRESS | The local scoped-policy and retained reply child proves Player composer, drafts, history and stale denial. Protected scope and complete search and recovery qualification remain open. [Class messaging policy and retained replies](../operations/evidence/frontend-redesign/frd-307/scoped-policy-and-replies.md). All 16 compact cases and three additional WebKit phone repeats passed the policy-check focus follow-up. Player conversation search remains open. [Scoped moderation and messaging focus](../operations/evidence/frontend-redesign/frd-307/scoped-moderation-and-check-focus.md). Scoped search returned all 27 authorized native matches across microseconds and exact ties. Compact browsers checked retry, exact detail, draft and Inbox preservation. Protected acceptance, large histories and supported attachments remain open. [Player conversation search](../operations/evidence/frontend-redesign/frd-114/conversation-search.md). In Chromium and WebKit, a known match in a 105-message history exposed the existing newest-100 boundary. Bounded continuation now uses the existing exact thread owner. The policy and command contract keep attachments disabled. [Player conversation search](../operations/evidence/frontend-redesign/frd-114/conversation-search.md). The local Player child passed both entry points, real scope guards and compact WebKit and Chromium history. A controlled WebKit test reproduced the same-scope Inbox repaint interrupting native pointer activation. The controlled reproduction passes through the scoped FRD-012 render correction. Protected acceptance remains open. [Older Player conversation history](../operations/evidence/frontend-redesign/frd-114/older-conversation-history.md). [Inbox pointer activation](../operations/evidence/frontend-redesign/frd-114/inbox-pointer-activation.md). |
| [FRD-115](#frd-115) | Player | Player Profile | PLANNED | The local Account child shows the signed-in class and the public assignment and distinguishes unavailable country data. Compact refresh, attendance and expiry evidence retained. Protected qualification and supported preference behavior remain. [Ordinary Player entry and Account](../operations/evidence/frontend-redesign/frd-301/ordinary-player-entry.md). The local first-session Arrival retains the matching Account country and capital. [Required first-session Arrival](../operations/evidence/frontend-redesign/frd-301/required-first-session-arrival.md). |
| [FRD-116](#frd-116) | Player | Player Progression | PLANNED | Unassigned; see dependencies. |
| [FRD-117](#frd-117) | Player | Player navigation, deep links and contextual help | PLANNED | Unassigned; see dependencies. |
| [FRD-200](#frd-200) | Admin | Staff access, MFA/recovery and class selection | PLANNED | Parent dependencies remain open. The native paired child covers the installed Staff class picker with synthetic Staff admission. Ordinary Staff sign-in, real MFA and recovery remain open. [Installed Staff enrollment and roster](../operations/evidence/frontend-redesign/frd-202/connected-roster-creation.md). |
| [FRD-201](#frd-201) | Admin | Admin Overview | PLANNED | Parent dependencies remain open. The installed Overview shows the current selected class roster count, including a genuine empty class, and opens the existing Add Player path. Broader Overview requirements remain. [Installed Staff enrollment and roster](../operations/evidence/frontend-redesign/frd-202/connected-roster-creation.md). The installed laptop and phone child now shows the selected class card immediately and opens the exact keyboard-focused pending loan. Approval removes only its alert and the Player can post the exact Checking repayment. The card now renders the authoritative recorded time in UTC, with the exact instant in semantic time metadata. [Recorded class time](../operations/evidence/frontend-redesign/frd-201/connected-overview-loan-alert.md#recorded-class-time). [Connected Overview alert and Player repayment](../operations/evidence/frontend-redesign/frd-201/connected-overview-loan-alert.md). [Two-screen staging checkpoint](../operations/evidence/frontend-redesign/frd-401/market-and-overview-staging-checkpoint.md). The bounded owner-based entry `5c455b51` passed actual phone and laptop notices, exact Loan review and a paired Checking repayment. The combined native witness on `03f61fa7` retained the exact review. [Two-screen staging checkpoint](../operations/evidence/frontend-redesign/frd-401/market-and-overview-staging-checkpoint.md). The bounded entry has the same reviewed owner tree as merged #1118, and its local Admin phone/laptop proof remains pinned. [Loan-notice PR #1118](https://github.com/kohnerbouchard-star/Student-Profile/pull/1118). On the exact bounded source, the connected Overview and Player loan flow also passed touch tablet portrait and landscape, with one approval and one Checking repayment in each isolated database. [Exact paired evidence](../operations/evidence/frontend-redesign/frd-401/market-and-overview-staging-checkpoint.md#paired-source-with-prior-session-close). The standalone Admin owner is in draft [#1135](https://github.com/kohnerbouchard-star/Student-Profile/pull/1135) at `0c24f35fb4d898d3a49babcfd7e2a2032b91ba7c` with exact source gates and local 200% evidence. [Two-screen staging checkpoint](../operations/evidence/frontend-redesign/frd-401/market-and-overview-staging-checkpoint.md#standalone-admin-review-and-presentation-follow-up). The corrected Admin browser and roster gates passed on the earlier head. `268687d180fd577318d3fb44b8cd9f213051252d` reconciles merged Checking while preserving the accepted Admin bytes, with exact CI pending. [Current source and release checks](../operations/evidence/frontend-redesign/frd-401/market-and-overview-staging-checkpoint.md#admin-reconciliation-and-disposable-lint). The combined local source verified overview notices, the exact approval and one Player repayment on phone, tablet and laptop. The connected phone follow-up `76c731b6` distinguished same-time applicants by name and roster label and preserved the same scoped approval and player receipt. The child remains outside the published Overview review. [Concurrent loan notices](../operations/evidence/frontend-redesign/frd-401/market-and-overview-staging-checkpoint.md#distinguishing-concurrent-loan-notices). [476 local paired milestone](../operations/evidence/frontend-redesign/frd-401/market-and-overview-staging-checkpoint.md#local-paired-market-and-overview-on-the-476-baseline). Existing draft #1135 fast-forwarded to `a9b69af51679078652c722a6dcad5154f65aeab6`. Local Admin, metadata, privacy and exact Roster checks passed. Fresh exact review is required. [Overview and staging readiness](../operations/evidence/frontend-redesign/frd-401/market-and-overview-staging-checkpoint.md#overview-reanchor-and-local-staging-record). The exact lifecycle test retry passed after the earlier harness timing failure. [Overview review evidence](../operations/evidence/frontend-redesign/frd-401/market-and-overview-staging-checkpoint.md#overview-reanchor-and-local-staging-record). The exact Overview draft has moved to `d32acb03` on merged Stock. Its Admin sources and tests match the earlier review. [Latest exact Overview](../operations/evidence/frontend-redesign/frd-401/market-and-overview-staging-checkpoint.md#stock-read-merge-and-separate-market-review). Admin Overview #1135 merged as `6821a18b` with 87 passing checks and 12 skips after reanchoring to merged Market. The separate `bec90dc0` leaderboard child passed mounted refresh and retry on phone, laptop and tablet touch profiles. The exact paired `89ba5173` mounted Staff and Player loan journey passed locally. Current protected staff approval remains open. [Merged Market and Overview](../operations/evidence/frontend-redesign/frd-401/market-and-overview-staging-checkpoint.md#market-and-overview-merged-into-main). [Exact hosted setup failure](../operations/evidence/frontend-redesign/frd-401/market-and-overview-staging-checkpoint.md#stock-read-merge-and-separate-market-review). Bounded draft #1145 keeps leaderboard search and sort through a refresh and clears prior rows after access denial. Parent prerequisites still apply. [Paired review and exact evidence](../operations/evidence/frontend-redesign/frd-401/paired-review-dec15.md). Class access, revision disclosure and teacher consequences verified locally on the joined app. The ready status overlap is a bounded follow-up. [Joined classroom evidence](../operations/evidence/frontend-redesign/frd-401/paired-review-dec15.md#joined-classroom-runs-on-december-15). |
| [FRD-202](#frd-202) | Admin | Admin Players | PLANNED | Parent dependencies remain open. The authorized roster drawer links the Player’s saved Story decisions with independent pagination and retry. [Chronicle detail](../operations/evidence/frontend-redesign/frd-033/recorded-story-chronicle.md). The independently eligible focus and readback slice stays with the existing class-scoped roster controller. Compact installed checks restore the matching deep row after a saved or stale readback. Full route dependencies and protected use remain open. [Retained Admin Player detail](../operations/evidence/frontend-redesign/frd-202/retained-player-detail.md). The installed Staff route creates and reads the exact new class Player. Inline confirmation preserves the open detail and its Close hit target. Verify protected class admission and remaining roster operations. [Installed Staff enrollment and roster](../operations/evidence/frontend-redesign/frd-202/connected-roster-creation.md). The credential review now shows the exact Player, class and existing roster label before submission. Local installed phone and short laptop cases cover blank validation, dismissal, class handoff, rejection and exact resubmission. [Connected reference and release boundaries](../operations/evidence/frontend-redesign/frd-401/market-and-overview-staging-checkpoint.md#connected-reference-and-release-boundaries). The blank-field instructions now fit the 320 px credential dialog and the exact two-class flow passed again. [Current reviews and compact credential copy](../operations/evidence/frontend-redesign/frd-401/market-and-overview-staging-checkpoint.md#current-reviews-and-compact-credential-copy). The main-based scoped credential copy is retained as `43c4d37e` and the 479 pair as `09bcc3c8`. Reconcile the two Admin wiring files after the existing Overview review. [476 local paired milestone](../operations/evidence/frontend-redesign/frd-401/market-and-overview-staging-checkpoint.md#local-paired-market-and-overview-on-the-476-baseline). |
| [FRD-203](#frd-203) | Admin | Admin Attendance | PLANNED | Parent start dependencies remain open. The existing two-class database proof records one attendance credit and the same Player time. The local paired child passed in both browser engines, including exact receipt recovery after a lost reply. Full-document recovery and definitive end have bounded local evidence. Physical scanner, full replay and protected release evidence remain open. [Original scan recovery](../operations/evidence/frontend-redesign/frd-203/original-scan-recovery.md) · [Connected paired Attendance](../operations/evidence/frontend-redesign/frd-300/paired-attendance-local.md). [Connected Attendance authority](../operations/evidence/frontend-redesign/frd-016/attendance-time.md#two-class-local-postgrest-and-date-boundary). Scanner reset now preserves the active correction and unsent next scan. The existing private receipt lacks a browser-safe full-document recovery contract. [Attendance correction continuity](../operations/evidence/frontend-redesign/frd-203/scanner-reset-retains-correction.md) · [Full-document scan recovery](../operations/evidence/frontend-redesign/frd-203/full-document-recovery-handoff.md). [Full-reload Attendance receipt](../operations/evidence/frontend-redesign/frd-203/full-document-recovery.md) · [Ending an unconfirmed Attendance scan](../operations/evidence/frontend-redesign/frd-203/ending-an-unconfirmed-scan.md). Same-day roster reorder and stale retry preserve the correction draft and keyboard focus. A changed day, class or exact Player retires it. [Attendance correction continuity](../operations/evidence/frontend-redesign/frd-203/concurrent-roster-refresh.md). The installed UTC class correction and Profile agree across the Seoul date change. The existing reward read returns the one linked Checking credit. Protected ordinary entry and the physical scanner remain open. [Connected class-date Attendance](../operations/evidence/frontend-redesign/frd-203/connected-class-day-correction.md). |
| [FRD-204](#frd-204) | Admin | Admin Market Monitor | PLANNED | Parent start dependencies remain open. The scoped Market observation inspector is locally verified. It gives exact reported times and archive values and keeps selected focus within the same authorized resource. Qualified cadence and remaining route acceptance stay open. [Admin Market observations](../operations/evidence/frontend-redesign/frd-024/admin-market-observations.md). Local chart-only reads use a 60-second completion cadence on the open drawer and retain the original detail panels. The chosen protected transport still needs evidence. [Market history refresh and recovery](../operations/evidence/frontend-redesign/frd-024/market-history-refresh-recovery.md). Exact amounts and truthful comparison labels passed the compact directory and drawer checks. [Admin Market reference prices](../operations/evidence/frontend-redesign/frd-024/admin-market-reference.md). All loaded and last 24 observation comparisons passed compact and actual 200% checks. [Admin recorded range](../operations/evidence/frontend-redesign/frd-024/admin-recorded-range.md). Trading-window observations are recorded by the current stock owner. The scoped finalized close now has local evidence. [Committed trading-window observations](../operations/evidence/frontend-redesign/frd-024/market-period-observations.md). The Staff prior-session panel shows the exact scoped close and continues to refresh with the chart only. [Previous trading-session close](../operations/evidence/frontend-redesign/frd-024/market-previous-session-close.md). Financial recovery now distinguishes an unavailable request from a successful empty result, retains keyboard focus and shows a genuine zero. Chromium and WebKit passed. [Market financial recovery](../operations/evidence/frontend-redesign/frd-204/financial-recovery-states.md). |
| [FRD-205](#frd-205) | Admin | Admin Banking | IN_PROGRESS | Exact Student and account selection persists through roster refresh and route return. The local inspector shows the posted balance and exact recent ledger entries. The native correction and same-key retry retained one posted result in Staff and Player reads. Protected qualification remains open. [Account evidence](../operations/evidence/frontend-redesign/frd-017/admin-banking-account-inspection.md). [Staff ledger values](../operations/evidence/frontend-redesign/frd-016/staff-banking-ledger-values.md). Mounted Staff correction recovery is qualified locally for the current class mount. [Mounted correction recovery](../operations/evidence/frontend-redesign/frd-205/correction-recovery.md). Durable same-tab receipt reads have local native and mounted evidence. Explicit cancellation and original posting each have local concurrency and mounted evidence. Full migrated and protected qualification remain open. [Banking cancellation](../operations/evidence/frontend-redesign/frd-205/correction-cancellation.md). [Banking receipt after reload](../operations/evidence/frontend-redesign/frd-205/reload-recovery.md). |
| [FRD-206](#frd-206) | Admin | Admin Loans | PLANNED | Bounded loan review wording and read-only recovery are implemented locally. A pending or failed check does not re-enable an uncertain decision. Full route and connected Player outcomes await their acceptance. [Admin loan review](../operations/evidence/frontend-redesign/frd-015/purchase-story-and-safe-review.md#admin-selected-class-loan-decision-and-notice-messages). |
| [FRD-207](#frd-207) | Admin | Admin Contracts | IN_PROGRESS | The compact mounted Staff workflow preserves the recorded wording and keeps feedback review scoped across class changes. Broader Contract modes and connected acceptance remain open. [Review evidence](../operations/evidence/frontend-redesign/frd-033/reviewed-story-presentation.md). The existing manual-review editor authors and clears class-scoped item requirements with local protected-mutation and paired Player read evidence. [Staff-listed Contract items](../operations/evidence/frontend-redesign/frd-113/staff-listed-item-requirements.md). Staff review uses the exact progress revision for the displayed submission and retains feedback across conflict recovery. Local mounted and connected one-time reward evidence passed. Protected classroom use remains open. [Written Contract review](../operations/evidence/frontend-redesign/frd-108/connected-written-contract-review.md). The current-main isolated Staff review reloads written evidence in place and confirms a new decision with retained feedback and the new exact revision. [Written Contract evidence](../operations/evidence/frontend-redesign/frd-108/connected-written-contract-review.md#written-workflow-on-the-current-main-baseline). Actual Staff reads and guarded review verify the recovered Player submission, reject a stale version, and record a later revision and approval. Mounted Staff against that same connected flow remains open. [Connected written submission recovery](../operations/evidence/frontend-redesign/frd-108/connected-written-submission-recovery.md). The mounted Staff review now verifies the same connected Player submission and sends the exact version it displayed. Installed authoring and scheduling, reward issuance, other modes and protected entry remain open. [Installed Staff and Player Contract review](../operations/evidence/frontend-redesign/frd-302/paired-written-contract-review.md). Installed Staff authoring, scheduling, exact review and separate one-time cash issuance pass against the same local scoped Contract. Listed country currency matches the existing reward rule. [Installed Contract scheduling and reward](../operations/evidence/frontend-redesign/frd-302/installed-authoring-and-reward.md). Installed review issued the exact native Store item plan. The Staff API configured it. The installed item-only and mixed reward controls passed the connected authoring and issuance child. [Mounted Staff and Player reward journey](../operations/evidence/frontend-redesign/frd-302/mounted-item-reward-authoring.md). [Installed item reward and Inventory](../operations/evidence/frontend-redesign/frd-302/installed-item-reward.md). The mounted form creates, edits, clears and publishes both types of reward plan. Other completion modes and protected acceptance remain open. [Mounted Staff and Player reward journey](../operations/evidence/frontend-redesign/frd-302/mounted-item-reward-authoring.md). The installed manual multiple-choice editor and exact saved-answer review passed in both local roles. DEP-24 tracks automatic completion authority. [Mounted Staff and Player multiple-choice Contracts](../operations/evidence/frontend-redesign/frd-302/mounted-manual-choice-authoring.md). A failed or successful submission reread preserves typed feedback. Exact current evidence replaces the prior one inside the same dialog, and a separate confirmation carries its reviewed version. [Reload a changed submission without losing feedback](../operations/evidence/frontend-redesign/frd-207/reload-submission-preserves-feedback.md). The guarded native phone run verified one inline notice, focus on current evidence, one explicit confirmed write and preserved class scope. |
| [FRD-208](#frd-208) | Admin | Admin Business Oversight | IN_PROGRESS | Existing SQL already serializes precise scoped Sales amounts to text. Native Staff authorization and both compact Sales fixtures passed, including signed margins and adjacent values. Broader Business and protected qualification remain open. [Sales evidence](../operations/evidence/frontend-redesign/frd-016/store-receipts.md#exact-business-store-transport-and-compact-checkout). |
| [FRD-209](#frd-209) | Admin | Admin Crafting Operations | PLANNED | Unassigned; see dependencies. |
| [FRD-210](#frd-210) | Admin | Admin Store | PLANNED | FRD-011 and FRD-016 supply compact review, focus and completed usage evidence. The full route awaits its start dependencies. [Store review evidence](../operations/evidence/frontend-redesign/frd-011/admin-store-and-player-dashboard.md#admin-store-review-and-focus). |
| [FRD-211](#frd-211) | Admin | Admin Marketplace | PLANNED | Unassigned; see dependencies. |
| [FRD-212](#frd-212) | Admin | Admin Inventory | PLANNED | Unassigned; see dependencies. |
| [FRD-213](#frd-213) | Admin | Admin World Management | IN_PROGRESS | The existing Campaign writer and Staff and Player readers agree on the exact stored public bulletin in local fixture classes. Protected scheduling, audience and downstream qualification remain open with the existing Campaign owner. [Publication evidence](../operations/evidence/frontend-redesign/frd-214/recorded-campaign-publication.md). The live successor and exact reviewed emergency action have local evidence. Pause and Resume retain the existing checkpoint. Staff can save a reviewed future checkpoint for a paused Campaign with a missing historical time. [Set a missing Campaign checkpoint](../operations/evidence/frontend-redesign/frd-213/missing-campaign-checkpoint.md). [Reversible Campaign checkpoint](../operations/evidence/frontend-redesign/frd-213/reversible-campaign-checkpoint.md). [Current Campaign review](../operations/evidence/frontend-redesign/frd-213/current-campaign-review.md). Admin Campaign current and history failures have distinct mounted outcomes. Available history and exact scheduler values survive failure of the other read. Protected scheduling and publication remain open. [Campaign read availability](../operations/evidence/frontend-redesign/frd-213/campaign-read-availability.md). The loopback scheduler held the checkpoint while future or paused and completed the two recorded Arrival effects once after resume. Hosted scheduling remains open. [Connected local scheduler and publication](../operations/evidence/frontend-redesign/frd-213/scheduled-publication-loopback.md). |
| [FRD-214](#frd-214) | Admin | Admin News & Event Monitor | IN_PROGRESS | Compact drawers keep publication distinct from unavailable Player delivery, acknowledgement and decision evidence. Recovery after refresh preserves the reviewed publication identity. Partial counts retain successful feed data and show unavailable counts accurately. The drawer reads the exact original headline, body and posting instant and reports whether the bulletin is in the active Player News feed. Protected teacher-to-Player scheduling and individual delivery remain open. [Exact publication evidence](../operations/evidence/frontend-redesign/frd-214/recorded-campaign-publication.md). [Partial count evidence](../operations/evidence/frontend-redesign/frd-214/partial-feed-availability.md). [Recovery evidence](../operations/evidence/frontend-redesign/frd-214/recovery-target.md). [Publication evidence](../operations/evidence/frontend-redesign/frd-034/admin-story-review-and-publication.md). The shared Staff read now prioritizes the live class Campaign. Explicit archived history remains available. [Current Campaign review](../operations/evidence/frontend-redesign/frd-213/current-campaign-review.md). The selected timeline scope survives failed, omitted and recovered effect records in both installed engines. [News event scope](../operations/evidence/frontend-redesign/frd-214/retained-event-scope.md). A deep timeline restores the exact same-class opener. An outgoing publication read retires during authorized navigation into another class. [News publication class handoff](../operations/evidence/frontend-redesign/frd-214/publication-class-handoff.md). A lost acknowledgement keeps the original retry scope, reason and key. Rechecks distinguish unavailable or advanced attempts from a matching attempt, and confirmed recovery remains separate from publication. [Failed publication retry](../operations/evidence/frontend-redesign/frd-214/failed-publication-retry.md). A scoped read checks the original retry after reload. The reviewed attempt is compared under the worker lock, and an exact replay returns the recorded time and attempt. The protected publication and delivery journey remains open. [Reopened publication retry](../operations/evidence/frontend-redesign/frd-214/reopened-publication-retry.md). The selected News detail uses an original stored headline when available, separates read failure from absent text and keeps searchable exact support references. [Publication headline availability](../operations/evidence/frontend-redesign/frd-214/publication-headline-availability.md). The actual World handler and PostgREST passed one original receipt through worker advancement and scoped recovery. Real pre-MFA denial passed through the local gateway. The AAL2 and protected checks remain open. [Retry verification](../operations/evidence/frontend-redesign/frd-214/reopened-publication-retry.md#actual-world-operation-through-postgrest) · [Authenticated gateway attempt](../operations/evidence/frontend-redesign/frd-214/reopened-publication-retry.md#local-authenticated-admin-gateway). Queued publication stays readable when the Campaign read fails. The monitor shows server due and future counts independently and distinguishes a paused missing time. Staff and Player locally read the same exact bulletin emitted by the real scheduler. [Server checkpoint timing](../operations/evidence/frontend-redesign/frd-214/server-checkpoint-timing.md) · [Connected local scheduler and publication](../operations/evidence/frontend-redesign/frd-213/scheduled-publication-loopback.md). The named prior local Docker fixture was removed and verified absent. The successful protected AAL2 browser receipt remains open. [Two clean local database replays](../operations/evidence/frontend-redesign/frd-400/local-database-replay.md). A saved unconfirmed request stays reachable while timeline filters hide its original bulletin. The follow-up reads only the existing request identity and preserves filter and focus. Actual AAL2 retry and same-tab reload remain open. [Saved News recovery with timeline filters](../operations/evidence/frontend-redesign/frd-214/filtered-saved-recovery.md). Real local password and MFA admission qualified the same-tab reload, filtered exact recovery and UTC receipt. Protected qualification remains. [Authenticated saved News recovery](../operations/evidence/frontend-redesign/frd-214/authenticated-saved-recovery.md). |
| [FRD-215](#frd-215) | Admin | Admin Messages | IN_PROGRESS | The baseline installed policy owner permitted a second POST after a committed save reply is lost, both in the current confirmation and after cancel and reopen. The bounded recovery work reads the class policy before permitting another review and keeps the draft through a failed check. Exact local synthetic triage `work/frd215-policy-uncertainty-triage/repro.json` SHA-256 `11e8b56e6da0770ec416839cde0f8f925a5f098a93a768af8fb85752a7ea257b`. [Messages policy save owner](../../admin/v2/src/routes/messages/MessagesPolicyPanel.js#L78). The local policy recovery child requires a scoped check and preserves the attempted terms for a fresh review. The linked Player composer and protected role acceptance remain open. [Messaging policy save recovery](../operations/evidence/frontend-redesign/frd-215/policy-save-recovery.md). The Admin route now states the actual closed, disabled and expired reply availability. The native Staff save and policy effect passed a paired browser run. [Class messaging policy and retained replies](../operations/evidence/frontend-redesign/frd-307/scoped-policy-and-replies.md). The selected-class moderation read now owns recovery after a definitive missing-target response. [Scoped moderation and messaging focus](../operations/evidence/frontend-redesign/frd-307/scoped-moderation-and-check-focus.md). Filter-before-page search finds older matches and preserves scope and ordinary browse. The mounted local child passed. Standard Docker replay and lint remain open. [Admin search before paging](../operations/evidence/frontend-redesign/frd-215/search-before-paging.md). Mounted filter recovery now labels retained terms, blocks mismatched paging and retries the exact request while preserving the open conversation and keyboard focus. Protected acceptance remains open. [Admin filter recovery](../operations/evidence/frontend-redesign/frd-215/filter-recovery.md). The older Staff history child passed native paging and installed hide and restore with the exact scoped records. An older-body match opens the exact retained message through the existing Staff read under DEP-26. [Older retained Staff history](../operations/evidence/frontend-redesign/frd-215/older-staff-history.md). [Exact retained Staff search](../operations/evidence/frontend-redesign/frd-215/open-retained-search-match.md). An unavailable older exact target now remains retired across a failed search refresh and can be reopened only after a fresh verified result. [Unavailable Staff match recovery](../operations/evidence/frontend-redesign/frd-215/open-retained-search-match.md#unavailable-match-recovery). |
| [FRD-216](#frd-216) | Admin | Admin Progression | PLANNED | Unassigned; see dependencies. |
| [FRD-217](#frd-217) | Admin | Admin Settings | PLANNED | Unassigned; see dependencies. Bounded current-source finding. On `86a4ec82b576d5d4adb6e6628888d9b69300164d`, the scoped save acknowledged Present reward 8 and settings update time 07:35 UTC after prior values 5 and 07:30 UTC. A subsequent read failure left the pre-save values visible under the save confirmation. Reuse the acknowledged Settings snapshot and qualify the failed-read recovery, then retry the scoped read without another write. Local receipt `work/frd217-settings-save-readback-triage/repro.json`, SHA-256 `fbb1cc65b03a94f2b66d1877ab46cb13cc1eea9d11841347d31aa1641a626f80`. [Settings save response](../../admin/v2/src/routes/settings/SettingsController.js#L307). The bounded save readback child now retains the acknowledged values and time, keeps editing locked while the read is unavailable, and recovers with one read. Guarded native and compact browser checks passed. The parent’s full acceptance remains open. [Confirmed Settings save and readback](../operations/evidence/frontend-redesign/frd-217/confirmed-save-readback.md). |
| [FRD-218](#frd-218) | Admin | Admin Logs | PLANNED | Unassigned; see dependencies. |
| [FRD-219](#frd-219) | Admin | Admin navigation, deep links, help and operational shortcuts | PLANNED | Unassigned; see dependencies. |
| [FRD-300](#frd-300) | Cross-role | Accept the first paired Player and Admin reference | PLANNED | Parent start dependencies remain open. Local Player Market-to-recorded-Story and durable Chronicle evidence and local Admin class-chooser-to-Player-detail evidence passed. The connected Attendance child passed in Chromium and WebKit on the same local application used for the connected Player reference. One connected Player session now combines active chart updates, a recorded Story briefing, an illustrated choice, the authoritative outcome and the reloaded Chronicle. Protected paired acceptance, representative zoom and classroom controls remain to be qualified. [Connected Player reference](../operations/evidence/frontend-redesign/frd-300/paired-player-local.md). [Connected paired Attendance](../operations/evidence/frontend-redesign/frd-300/paired-attendance-local.md) · [Active Story arrival](../operations/evidence/frontend-redesign/frd-031/active-story-arrival.md). [Market and recorded Story outcome](../operations/evidence/frontend-redesign/frd-032/market-story-recorded-outcome.md) · [Retained Admin Player detail](../operations/evidence/frontend-redesign/frd-202/retained-player-detail.md) · [Connected Attendance authority](../operations/evidence/frontend-redesign/frd-016/attendance-time.md#two-class-local-postgrest-and-date-boundary). The resolved Attendance original and Player chart selection have matching connected local reference evidence. [Ending an unconfirmed Attendance scan](../operations/evidence/frontend-redesign/frd-203/ending-an-unconfirmed-scan.md) · [Player chart inspection](../operations/evidence/frontend-redesign/frd-024/player-chart-inspection.md). The latest exact active Player source `555cb677f1d13489afeff64c6e35b71ea5455609` repeated the native Market, Story choice and durable Chronicle sequence on both engines and the 510-file ledger. It complements the earlier native Attendance proof. [Connected reference and release boundaries](../operations/evidence/frontend-redesign/frd-401/market-and-overview-staging-checkpoint.md#connected-reference-and-release-boundaries). The active 510-file Staff source repeated the native phone journey with one ELD 12.34 reward. [Active native Attendance](../operations/evidence/frontend-redesign/frd-300/paired-attendance-local.md#attendance-on-the-active-510-migration-source). The exact native Player and Classroom routes proved stale-client refresh, one current choice and trust adjustment, cross-class denial and a versionless explanation revision. [Older Story forms at cutover](../operations/evidence/frontend-redesign/frd-031/active-story-arrival.md#older-story-forms-at-the-reviewed-choice-cutover). The exact local Story assignment child now proves one recorded choice through Player and Classroom despite key reuse. Protected paired acceptance is open. [Exact Story submission](../operations/evidence/frontend-redesign/frd-033/story-delivery-contract-links.md#exact-story-assignment-at-submission). |
| [FRD-301](#frd-301) | Cross-role | Qualify entry, class operations and attendance across roles | PLANNED | Parent dependencies remain open. The FRD-300 local two-class Staff and Player Attendance child is available. Ordinary local Player entry, return and expiry are verified. Staff roster creation and the exact new credential were separately tested in the same native fixture. Required Arrival passes locally. Protected expiry, Arrival and physical scanning remain open. [Required first-session Arrival](../operations/evidence/frontend-redesign/frd-301/required-first-session-arrival.md). [Ordinary Player entry and Account](../operations/evidence/frontend-redesign/frd-301/ordinary-player-entry.md) · [Installed Staff enrollment and roster](../operations/evidence/frontend-redesign/frd-202/connected-roster-creation.md). [Connected paired Attendance](../operations/evidence/frontend-redesign/frd-300/paired-attendance-local.md). The local child verifies one credit when the original wins and no posted result when an end blocks the original. [Ending an unconfirmed Attendance scan](../operations/evidence/frontend-redesign/frd-203/ending-an-unconfirmed-scan.md). Local browser recovery and confirmation use the existing verified project and same-origin authority without baked-in hosted IDs. [Environment-neutral account recovery](../operations/evidence/frontend-redesign/frd-301/environment-neutral-recovery.md). Mounted Player sign-in rejection, timed retry and interrupted-session cleanup passed. The local required Arrival and return passed. Protected classroom entry and return remain open. [Player sign-in recovery](../operations/evidence/frontend-redesign/frd-301/player-sign-in-recovery.md). The bounded local answer rejection child passed on four Chromium and WebKit phone and short desktop profiles. Protected entry remains open. [Arrival answer rejection](../operations/evidence/frontend-redesign/frd-301/arrival-answer-rejection.md). Joined current-main `de9d44366` passed the signed synthetic clean Preview recovery and MFA at phone and laptop widths. [Joined recovery proof](../operations/evidence/frontend-redesign/frd-301/environment-neutral-recovery.md#joined-current-main-recovery-verification). Protected email, reset, MFA and fresh sign-in remain open. [Ordinary clean recovery](../operations/evidence/frontend-redesign/frd-301/environment-neutral-recovery.md#ordinary-account-recovery-on-the-clean-preview). The private recovery verification extraction retained the signed results and passed the handler size gate and 38 host-closure checks. |
| [FRD-302](#frd-302) | Cross-role | Qualify the complete Contracts and feedback lifecycle | IN_PROGRESS | Both installed roles now qualify the same local written record after lost acknowledgement, revision and approval. The original submission and feedback survive reload. Installed authoring, scheduled publication and the original separately issued cash reward pass locally. Protected entry, supported item awards and other modes stay open. [Installed Contract scheduling and reward](../operations/evidence/frontend-redesign/frd-302/installed-authoring-and-reward.md). [Installed Staff and Player Contract review](../operations/evidence/frontend-redesign/frd-302/paired-written-contract-review.md). [Connected written submission recovery](../operations/evidence/frontend-redesign/frd-108/connected-written-submission-recovery.md). The installed paired written and item grant path passed on the existing writer. The installed editor now configures the Store reward. Protected coverage and the remaining modes still need acceptance. [Installed item reward and Inventory](../operations/evidence/frontend-redesign/frd-302/installed-item-reward.md). Both installed roles now prove item authoring, review, one exact issuance and its Inventory or Checking effects. [Mounted Staff and Player reward journey](../operations/evidence/frontend-redesign/frd-302/mounted-item-reward-authoring.md). The bounded local multiple-choice journey passed both installed roles through final approval. Remaining protected and mode acceptance stays open. [Mounted Staff and Player multiple-choice Contracts](../operations/evidence/frontend-redesign/frd-302/mounted-manual-choice-authoring.md). A stored attendance mode passed real written review and exact approval from both roles. Player receipt retention at strict expiry remains open, and automatic qualification is a separate DEP-24 dependency. [Native Attendance Contract compatibility and expiry](../operations/evidence/frontend-redesign/frd-302/attendance-completion-scope.md). Local Staff approval to Player expiry now retains the same terminal written receipt across reload. Availability and lookup failure remain distinct. [Completed written receipt after expiry](../operations/evidence/frontend-redesign/frd-108/completed-written-receipt-after-expiry.md). The older receipt child continues real written and typed-choice records. Other review and reward modes, DEP-24 and protected qualification stay open. [Older completed Contract receipts](../operations/evidence/frontend-redesign/frd-108/older-completed-receipts.md). |
| [FRD-303](#frd-303) | Cross-role | Qualify loans, notifications and finance across roles | IN_PROGRESS | Both the local paired loan approval and repayment and the mounted executed Market trade and Checking reconciliation passed role and class denial and replay. The installed Overview flow now verifies the real in-page notice and the selected count. Market review recovery passed in all four local profiles. Loan uncertainty, protected role access and remaining copy remain open. [Connected Overview alert and Player repayment](../operations/evidence/frontend-redesign/frd-201/connected-overview-loan-alert.md). [Paired loan notice and repayment](../operations/evidence/frontend-redesign/frd-303/paired-loan-notice-and-repayment.md) · [Connected Market trade](../operations/evidence/frontend-redesign/frd-303/connected-market-trade-and-checking.md). The local Market and Overview copy children retained the paired finance results, and the local notice-owner rehearsal passed its focused source, Edge and installed Admin gates. [Two-screen staging checkpoint](../operations/evidence/frontend-redesign/frd-401/market-and-overview-staging-checkpoint.md). Market payment copy and expansion have exact native phone, tablet and laptop witness, including no write on stale confirmation and one fresh settlement. [Market payment and support details](../operations/evidence/frontend-redesign/frd-303/connected-market-trade-and-checking.md#payment-labels-and-trade-references). On the exact bounded source, the connected Overview and Player loan flow also passed touch tablet portrait and landscape, with one approval and one Checking repayment in each isolated database. [Exact paired evidence](../operations/evidence/frontend-redesign/frd-401/market-and-overview-staging-checkpoint.md#paired-source-with-prior-session-close). The exact paired phone and short-laptop Market runs advanced the chart and price without changing the open quote. A stale confirmation wrote nothing, and one fresh confirmation settled the recorded trade. [Exact paired evidence](../operations/evidence/frontend-redesign/frd-401/market-and-overview-staging-checkpoint.md#paired-source-with-prior-session-close). Three native profiles repeated the exact provisional 476 Market settlement and selected-class loan approval and repayment. [476 local paired milestone](../operations/evidence/frontend-redesign/frd-401/market-and-overview-staging-checkpoint.md#local-paired-market-and-overview-on-the-476-baseline). The native Overview applicant follow-up `76c731b6` verified the keyboard-selected same-time application and one exact Player repayment. [Concurrent loan notices](../operations/evidence/frontend-redesign/frd-401/market-and-overview-staging-checkpoint.md#distinguishing-concurrent-loan-notices). Admitted near-cap adjacent Market prices collapse to one browser Number. Qualify exact review and funding transport on the existing owner before closing finance precision. [Overview and staging readiness](../operations/evidence/frontend-redesign/frd-401/market-and-overview-staging-checkpoint.md#overview-reanchor-and-local-staging-record). The adjacent-price native buy and sale, and exact split purchase, passed settlement and replay. The mounted exact split purchase now uses the existing connected 476 fixture and proves the Checking effect at phone width. [Exact settlement evidence](../operations/evidence/frontend-redesign/frd-020/active-market-history.md#exact-sale-and-split-funding). On the same assembly a separate installed Staff and Player run approved only the selected loan and repaid ECO 20 once. Protected paired finance remains open. [Exact trade proof](../operations/evidence/frontend-redesign/frd-020/active-market-history.md#exact-price-through-trade-review). On `d362d17b` the teacher approval, same Player repayment and persisted ECO records matched on laptop, tablet and phone. [Paired review and exact evidence](../operations/evidence/frontend-redesign/frd-401/paired-review-dec15.md). The exact paired build shows the ECO account, posted count, separate receipt times and support-only references. All three approval-to-repayment runs matched one payment and ECO 180 principal. [Joined classroom evidence](../operations/evidence/frontend-redesign/frd-401/paired-review-dec15.md#joined-classroom-runs-on-december-15). |
| [FRD-304](#frd-304) | Cross-role | Qualify Store, inventory, crafting and progression across roles | PLANNED | A fresh same-currency connected checkout ties the Player receipt, seller stock, Buyer Inventory and scoped Staff sales to one bank and inventory posting. Protected, ordinary class provisioning, paid Crafting and progression qualification remain. [Paired Business Store checkout](../operations/evidence/frontend-redesign/frd-304/paired-business-store-checkout.md). [Paired scope](../operations/evidence/frontend-redesign/frd-016/store-receipts.md#exact-business-store-transport-and-compact-checkout). |
| [FRD-305](#frd-305) | Cross-role | Qualify business production and Marketplace oversight | PLANNED | Unassigned; see dependencies. |
| [FRD-306](#frd-306) | Cross-role | Qualify teacher events, Player decisions and Chronicle | PLANNED | Unassigned; see dependencies. |
| [FRD-307](#frd-307) | Cross-role | Qualify friendship, messaging and supported staff controls | IN_PROGRESS | The first two-Player and Staff policy pair is verified locally, with native replay, stale-denial and class-isolation receipts. Installed moderation parity and protected scope remain open. [Class messaging policy and retained replies](../operations/evidence/frontend-redesign/frd-307/scoped-policy-and-replies.md). The bounded Staff hide and restore child verifies both Player histories and the shared scoped moderation denial. [Scoped moderation and messaging focus](../operations/evidence/frontend-redesign/frd-307/scoped-moderation-and-check-focus.md). A same-database shared search child passed Staff and the two independently authorized Players, with class and participant denials. Protected search remains open. [Shared search and moderation visibility](../operations/evidence/frontend-redesign/frd-307/shared-conversation-search.md). The paired older-history verification passed 32 guarded local calls on the exact 509-file migration tree. Staff hide and restore followed the same public older message through both Players’ reads. Protected acceptance remains open. [Paired older conversation history](../operations/evidence/frontend-redesign/frd-307/paired-older-history.md). An unavailable exact older Staff target requires a successful scoped search before reopening. [Unavailable Staff match recovery](../operations/evidence/frontend-redesign/frd-215/open-retained-search-match.md#unavailable-match-recovery). |
| [FRD-310](#frd-310) | Shared | Complete responsive, keyboard and accessibility acceptance | PLANNED | Unassigned; see dependencies. |
| [FRD-311](#frd-311) | Shared | Accept visual baselines for all route families | PLANNED | Unassigned; see dependencies. |
| [FRD-312](#frd-312) | Shared | Qualify failures, uncertain writes and context changes | IN_PROGRESS | Bounded Market, Store, Story and Admin loan cases verify safe recovery. Continue travel, other economic paths and protected role evidence. [Story recovery](../operations/evidence/frontend-redesign/frd-032/story-response-recovery.md) · [Prior review and recovery](../operations/evidence/frontend-redesign/frd-015/purchase-story-and-safe-review.md). |
| [FRD-313](#frd-313) | Shared | Measure frontend responsiveness and request budgets | PLANNED | Unassigned; see dependencies. |
| [FRD-314](#frd-314) | Shared | Retire superseded frontend code and consolidate ownership | PLANNED | Unassigned; see dependencies. |
| [FRD-315](#frd-315) | Cross-role | Audit complete scope and close the redesign acceptance matrix | PLANNED | Unassigned; see dependencies. |
| [FRD-400](#frd-400) | Release | Prepare a compatible release candidate and rollout plan | PLANNED | Local archive precondition has exact browser and Edge receipts. Complete the integrated coverage and protected artifact path before release. [Local release archive verification](../operations/evidence/frontend-redesign/frd-400/local-release-archives.md) · [Two clean local database replays](../operations/evidence/frontend-redesign/frd-400/local-database-replay.md). The joined local candidate has integrated source and extracted release archive evidence. The protected build identity and complete acceptance matrix remain required. [Integrated local candidate checks](../operations/evidence/frontend-redesign/frd-400/integrated-connected-candidate.md). The joined Player entry and Admin News candidate passed the local release archive rehearsal. Open protected deployment identities and classroom acceptance still gate release. [Joined Player entry and Admin News release checks](../operations/evidence/frontend-redesign/frd-400/entry-contract-news-candidate.md). The current joined source passed the local integrated and extracted archive checks. Protected source and deployment identities still gate release. [Joined native journeys candidate](../operations/evidence/frontend-redesign/frd-400/ordinary-journeys-candidate.md). The joined local source passed application gates and reproduced 29 archives. Protected release identity and full journey acceptance remain open. [Joined Arrival, News and item reward candidate](../operations/evidence/frontend-redesign/frd-400/arrival-news-item-candidate.md). Two matching local builds and an exact native 504-file migration replay passed. Required Docker replay and lint for the new file and protected release identity remain open. [Joined compact Player and Staff rewards candidate](../operations/evidence/frontend-redesign/frd-400/compact-player-and-staff-rewards.md). The current joined candidate passed all local application gates, reproduced 29 archives and checked 28 separate Edge roots. The 505-file native replay passed with provider exclusions. Docker replay and lint remain open. [Joined World and Contract choices candidate](../operations/evidence/frontend-redesign/frd-400/world-destination-and-contract-choices.md). The Arrival feedback and Contract review candidate passes both local role suites, archive reproducibility and all 28 extracted Edge checks. [Joined Arrival and review recovery](../operations/evidence/frontend-redesign/frd-400/arrival-and-review-recovery.md). Completed receipts and Settings readback have exact local application gates, 29 reproducible archives and 28 separately checked Edge roots. Docker and protected qualification stay open. [Joined completed receipts and Settings readback](../operations/evidence/frontend-redesign/frd-400/expired-receipts-and-settings-readback.md). The joined Messaging search candidate passed all local application gates, 29 reproducible archives and 28 extracted Edge roots. Native replay reached 507 application migrations. Protected release, standard Docker replay and lint remain open. [Joined Messaging search candidate](../operations/evidence/frontend-redesign/frd-400/messaging-search-candidate.md). Joined Admin filter recovery and shared control feedback pass the local application and archive gates. [Joined Admin filter recovery and control checks](../operations/evidence/frontend-redesign/frd-400/admin-message-filter-recovery-candidate.md). Joined older history passed all local application gates, 29 reproducible archives, 28 extracted Edge roots and seven exact messaging source comparisons. [Joined older history release rehearsal](../operations/evidence/frontend-redesign/frd-400/paired-older-history-candidate.md). The joined search and Market candidate passed local application checks, the 510-file native replay, and exact comparisons in 29 reproducible archives. [Joined search and Market candidate](../operations/evidence/frontend-redesign/frd-400/search-market-recovery-candidate.md). The bounded 479-migration candidate `ac57dc5dfa2ea9677a4b52fea76f0dc7f23dc622` passed unmodified environment neutrality, 29-archive determinism and all 28 independently extracted Edge checks. [Exact prior-session and paired source](../operations/evidence/frontend-redesign/frd-401/market-and-overview-staging-checkpoint.md#paired-source-with-prior-session-close). The final copy-qualified local source passed repository, both role suites, roster and a repeated 29-archive build. [Copy-qualified paired milestone](../operations/evidence/frontend-redesign/frd-401/market-and-overview-staging-checkpoint.md#copy-qualified-paired-milestone). The exact compact paired candidate repeated its archive build and verified all 28 Edge entrypoints. [Compact Market entry evidence](../operations/evidence/frontend-redesign/frd-401/market-and-overview-staging-checkpoint.md#compact-market-entry). The provisional 476 local package `76c731b6` builds on the existing neutral recovery and Edge archive owners and includes the connected applicant copy. All 29 archives were reproducible and all 28 extracted Edge entrypoints typechecked. [Updated local package](../operations/evidence/frontend-redesign/frd-401/market-and-overview-staging-checkpoint.md#distinguishing-concurrent-loan-notices). [476 local paired milestone](../operations/evidence/frontend-redesign/frd-401/market-and-overview-staging-checkpoint.md#local-paired-market-and-overview-on-the-476-baseline). The `e48d13586` local current-main rehearsal passed neutrality and two identical builds of 29 archives, with all 28 extracted Edge entrypoints checked. Normal Roster and workflow provenance are pending. [Current-main local package](../operations/evidence/frontend-redesign/frd-401/market-and-overview-staging-checkpoint.md#current-main-local-archive-rehearsal). The newer `74aeb64f` full local pack also passed both builds and all 28 extracted functions. The private recovery owner cleared the measured size failure on `d362d17b`. Its final metadata descendant `1781e0e4` passed full architecture and exact Roster equivalence. The package remains local and lacks authenticated workflow provenance. [Joined local release rehearsal](../operations/evidence/frontend-redesign/frd-401/market-and-overview-staging-checkpoint.md#joined-local-release-rehearsal-on-the-current-review-base). |
| [FRD-401](#frd-401) | Release | Qualify the exact candidate in staging | PLANNED | The protected staging environment and ready existing Vercel targets were checked. The updated Player Market and Admin Overview have no exact matching deployment. Complete FRD-400 for the bounded source and artifact before seeking staging approval. [Two-screen staging checkpoint](../operations/evidence/frontend-redesign/frd-401/market-and-overview-staging-checkpoint.md). Current protected workflow seals an artifact, and deployment requires a separately approved adapter on the approved frontend/database pair. The Phase 15 apply and exercise jobs remain held. [Two-screen staging checkpoint](../operations/evidence/frontend-redesign/frd-401/market-and-overview-staging-checkpoint.md). The bounded `a985ad90` sources pass both apps’ repositories locally. Static recovery-page production bindings triggered the required archive neutrality guard. Carry the existing recovery owner before repeating the protected gate. [Two-screen staging checkpoint](../operations/evidence/frontend-redesign/frd-401/market-and-overview-staging-checkpoint.md). The recovery and packaging owners repaired the bounded release rehearsal. Exact local archive and Edge checks now pass. Hosted exact-source and approved target evidence are still required. [Two-screen staging checkpoint](../operations/evidence/frontend-redesign/frd-401/market-and-overview-staging-checkpoint.md). The current approved workflow expects matching main ancestry and a single protected frontend, Edge and 479-file ledger pairing. No premerge adapter accepts the paired milestone. [Copy-qualified paired milestone](../operations/evidence/frontend-redesign/frd-401/market-and-overview-staging-checkpoint.md#copy-qualified-paired-milestone). The two redesign screens passed local native journeys at all three supported device classes. The owner reviews and exact authorized hosted artifact remain pending. [476 local paired milestone](../operations/evidence/frontend-redesign/frd-401/market-and-overview-staging-checkpoint.md#local-paired-market-and-overview-on-the-476-baseline). The exact clean-staging preflight identified the repository main-ancestry gate, the v2 template/v1 validator mismatch and the missing approved staging-only artifact adapter. [Current staging prerequisites](../operations/evidence/frontend-redesign/frd-401/market-and-overview-staging-checkpoint.md#merged-fx-baseline-and-protected-staging-prerequisites). A reviewed local v1 record validates against both current main and the paired source. Clean staging still needs the approved artifact adapter and scoped `FRONTEND_DEPLOY_TOKEN`. Existing hosted checks and authorization apply. [Overview and staging readiness](../operations/evidence/frontend-redesign/frd-401/market-and-overview-staging-checkpoint.md#overview-reanchor-and-local-staging-record). Local `362996cc` separates the 22 authorized staging targets from the other six archived sources and passed 45 focused tests. The adapter remains subject to protected review, access and rollback authorization. [Staging inventory check](../operations/evidence/frontend-redesign/frd-401/market-and-overview-staging-checkpoint.md#match-staging-readiness-to-the-release-inventory). The reconstructed archive and hosting entrypoint inventory verified locally. The exact sealed recovery handler rejects the verified clean project, and the provider adapter remains subject to protected approval. [Clean recovery prerequisite](../operations/evidence/frontend-redesign/frd-401/market-and-overview-staging-checkpoint.md#reproduced-browser-archive-and-clean-authentication-blocker). The isolated clean recovery correction `4983739f` now passes the local server envelope. The physical Build Output v3 package passed local byte and routing checks. Current main and the Overview merge had no matching clean staging deployment on December 15. The protected adapter, scoped deployment access and live role proof remain required. [Merged Market and Overview](../operations/evidence/frontend-redesign/frd-401/market-and-overview-staging-checkpoint.md#market-and-overview-merged-into-main). [Ordinary clean recovery](../operations/evidence/frontend-redesign/frd-301/environment-neutral-recovery.md#ordinary-account-recovery-on-the-clean-preview). Release draft #1142 requires a compatible staging-only path that consumes the sealed bytes, supplies the clean Preview identity and preserves the current Stock scheduler. [Existing release owner compatibility](../operations/evidence/frontend-redesign/frd-401/market-and-overview-staging-checkpoint.md#existing-release-owner-compatibility). The local Preview identity rehearsal passed 149 offline cases. The existing release owner still needs the approved sealed-artifact Preview path. [Paired review and exact evidence](../operations/evidence/frontend-redesign/frd-401/paired-review-dec15.md). Main and `3569b7ec` still have no matching clean staging deployment. The rebased Preview inspection passed 317 offline checks against #1142 at `608960e0`. [Joined classroom evidence](../operations/evidence/frontend-redesign/frd-401/paired-review-dec15.md#joined-classroom-runs-on-december-15). |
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

**Player pressed messaging control child.** Keep trusted pointer activation usable when a same-session Inbox refresh completes during the gesture. Preserve immediate class, capability and session retirement, and verify disclosure and scoped Friends activation in WebKit and Chromium. [Older Player conversation history](../operations/evidence/frontend-redesign/frd-114/older-conversation-history.md).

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

**Store review and queued Story briefing.** Preserve active quote, purchase or receipt review, keyboard focus and acknowledgement order when the existing Story delivery arrives. [Mounted evidence](../operations/evidence/frontend-redesign/frd-015/purchase-story-and-safe-review.md#player-store-review-with-a-queued-story).

**Unconfirmed Story response.** Keep the existing acknowledgement, dismissal or choice guarded. Use a read-only status check and preserve the active review, draft and focus. [Compact evidence](../operations/evidence/frontend-redesign/frd-032/story-response-recovery.md).

**Required evidence.** Purchase-plus-event and Admin-edit-plus-notice browser scenarios, keyboard/short-height checks and draft recovery.

### FRD-016

**Unify precise values, time, language and data meaning**\
**Track:** Shared · **Milestone:** M1\
**Start dependencies:** FRD-006, FRD-010

**Outcome.** Money, dates, identifiers and unavailable values mean the same thing across both applications.

**Work.** Use explicit currency/unit/precision and posted/held/available meanings. Retain exact decimal strings or the approved exact representation. Separate stored time, class timezone and presentation. Use public player/card references, supported translation/fallback patterns and safe user-facing errors.

**Acceptance.** Unknown is not zero; valuation is not spendable cash. Large amounts and small FX values remain truthful. A decimal DTO loss is tracked with its backend owner rather than cosmetically rounded away. Deadlines and scan times agree across Admin and Player; long Korean/English names fit.

**Exact Business Store amounts.** Preserve the recorded commercial and funding units before the SDK rounds them. Leave older response shapes compatible and verify the selected class and role. [Local native and mounted evidence](../operations/evidence/frontend-redesign/frd-016/store-receipts.md#exact-business-store-transport-and-compact-checkout).

**Exact Staff Banking history.** Keep signed entries, their original currency and the recorded instant through the existing scoped ledger owner. [Staff ledger values](../operations/evidence/frontend-redesign/frd-016/staff-banking-ledger-values.md).

**Terminal Banking correction evidence.** Preserve the original signed posting and recorded instant when posting wins, or show a confirmed cancellation with no monetary outcome. [Banking cancellation](../operations/evidence/frontend-redesign/frd-205/correction-cancellation.md).

**Admin stored listing values child, locally verified.** Directory and instrument comparison name the stored reference and separately label the opening price, high and low. Exact amounts and the zero-reference state passed mounted checks. [Admin Market reference prices](../operations/evidence/frontend-redesign/frd-024/admin-market-reference.md).

**Required evidence.** Existing formatter/DTO cases plus real screen checks for large, zero, missing and multi-currency values.

### FRD-017

**Create contextual inspectors and entity navigation**\
**Track:** Shared · **Milestone:** M1\
**Start dependencies:** FRD-010, FRD-011, FRD-012, FRD-013, FRD-016

**Outcome.** Players and teachers can inspect rich information without losing their task.

**Work.** Create reusable patterns for company, country, item, recipe, account, contract, skill, player and event details. Compose existing authorized reads. Use side panel on wide screens and drawer/detail view on narrow screens. Define public links, loading/error locality and return behavior.

**Acceptance.** Details expose summary, requirements/relationships and supported history. Important information is accessible without hover. Close/back restores route, selection and focus. Class/player permissions and hidden narrative information remain enforced. Missing fields receive honest states.

**Repeated inspector handoff.** Exact Inventory-to-Crafting navigation restores the scoped item and focus on return. The Staff account inspector separately retains exact activity and selection. [Inventory relationships](../operations/evidence/frontend-redesign/frd-113/item-relationships.md) · [Staff ledger values](../operations/evidence/frontend-redesign/frd-016/staff-banking-ledger-values.md).

**Required evidence.** Representative Player item/company and Admin player/account inspector journeys across sizes.

### FRD-020

**Connect selected-asset history and preserve trade review**\
**Track:** Player · **Milestone:** M2\
**Start dependencies:** FRD-006, FRD-012, FRD-014, FRD-016

**Outcome.** The selected graph is current and a prepared trade remains stable during updates.

**Work.** Give asset detail/history one explicit owner for selection, range, refresh and observation merge. Keep UI range/selection outside response data. Distinguish changing displayed quote from immutable reviewed quantity, funding, price and expiry; reuse existing re-quote and authoritative reconciliation.

**Acceptance.** Selecting A then B cannot let late A data overwrite B. Quote-directory refresh is not mistaken for history refresh. Valid points merge once; invalid, duplicate, undated and gap cases remain truthful. Live updates never silently rewrite reviewed trade terms. Committed success remains success if follow-up refresh fails.

**Active selected-chart child, locally verified.** The existing scoped detail read advances the chart at a bounded cadence, preserves the reviewed terms and selected range during the Story briefing and stops starting reads when hidden or offline. The connected fixture applies one new stored observation without changing the quote. [Active Market history](../operations/evidence/frontend-redesign/frd-020/active-market-history.md) · [Connected Player reference](../operations/evidence/frontend-redesign/frd-300/paired-player-local.md).

**Recorded observations child, locally verified.** The mounted data alternative uses the same loaded range as the chart. A new native observation leaves the inspected earlier value, active quote and resulting draft intact. [Player Market observation access](../operations/evidence/frontend-redesign/frd-024/market-observation-access.md).

**Plot inspection child, locally verified.** Pointer or touch and the keyboard picker select the same observed record and guide. Live history can reproject the guide without changing the selected record or an open trade review. [Player chart inspection](../operations/evidence/frontend-redesign/frd-024/player-chart-inspection.md).

**Selected history reconnection child, locally verified.** A server wait follows the existing authenticated Player selected-history route across ticker changes and repeated manual clicks. A due resume preserves the chart and an unchanged Market workspace, with actual HTTP 429 and 503 fault injections. [Market history refresh and recovery](../operations/evidence/frontend-redesign/frd-024/market-history-refresh-recovery.md).

**Full-range trade transport child, open.** Preserve the reviewed fixed-scale price and funding from the scoped asset through the existing quote and sale commands. Exercise adjacent admitted decimal prices that collapse to one browser Number. Verify held terms, matching tick, exact receipt, one settlement and unchanged class isolation. Keep the existing PostgreSQL numeric authority and scheduler trigger. [Overview and staging readiness](../operations/evidence/frontend-redesign/frd-401/market-and-overview-staging-checkpoint.md#overview-reanchor-and-local-staging-record).

**Required evidence.** Existing history/order tests, mounted selection/range races and quote change during review.

**Source anchors to inspect.** player-terminal/src/api/market-read-model.js; player-terminal/src/features/market/price-history.js; player-terminal/src/features/market/market-order-flow.js

### FRD-021

**Qualify the realtime transport and admission contract**\
**Track:** Shared · **Milestone:** M3\
**Start dependencies:** FRD-001, FRD-006, FRD-014, FRD-020

**Outcome.** An explicit, supportable connection contract delivers only authorized updates.

**Work.** Evaluate the existing stock publisher and managed private Broadcast first. Verify Player/Staff session integration, active-game admission, public asset IDs, topic separation, expiry/revocation, event ordering scope and snapshot handover. Check hosting limits/costs. A dedicated SSE endpoint is an alternative only with a streaming-capable path; the current JSON-buffering BFF cannot relay it unchanged.

**Acceptance.** Decision record names chosen transport and measured/configured cadence, owners and compatibility. Public market events contain no private holdings, reasoning or hidden branches. Snapshot watermark/sequence semantics are defined rather than inferred from a nullable field. Any decision to retain polling must explain how it meets required freshness and request budgets; no unmeasured latency promise.

**Local cadence.** The current visible Market refresh is measured at both compact sizes. The existing publisher still needs private role/class admission, a public stock identifier and a snapshot cursor with explicit reconnect and expiry. [Cadence and admission evidence](../operations/evidence/frontend-redesign/frd-021/market-admission-and-cadence.md).

**Admin selected-read budget child, locally verified.** The open visible instrument drawer refreshes its chart after 60 seconds. The scheduler retires hidden, offline and stale-class work and has local browser and native scope evidence. The final authorized transport still needs DEP-11. [Market history refresh and recovery](../operations/evidence/frontend-redesign/frd-024/market-history-refresh-recovery.md).

**Committed observation revision child, locally verified.** The existing observation writers advance a per-class revision once per commit. An authorized Player or Staff read returns the class reference and exact revision string. The verified archive and retention race passes with deferred publication. Local proof covers the exact migration, service API and separate role HTTP cases. Private admission, public event payload and browser handover remain with DEP-11. [Committed Market checkpoint](../operations/evidence/frontend-redesign/frd-021/stock-observation-checkpoint.md).

**Guarded private publication child, locally verified.** A configured class can emit the minimal public-ticker event after its attributable committed revision. The guarded REST path passed isolated wire checks. Its setting is unset pending protected admission, provider and handover evidence. [Private Market preview](../operations/evidence/frontend-redesign/frd-021/private-stock-preview.md).

**Scoped receiving policy prerequisite, locally verified.** PostgreSQL admitted the scoped Broadcast under the isolated read-only role, and actual local PostgREST denied that role’s data access. Managed provider role and issuer qualification remain open. [Scoped snapshots and receiving policy](../operations/evidence/frontend-redesign/frd-021/private-market-admission-prerequisite.md).

**Local private connection child.** Actual same-class Player and Staff sockets receive the exact private revision. The provider rejects writes, unauthorized admissions and renewed access after revocation. A short token also expires without renewal. Confirm managed grants and the real issuer, followed by browser checkpoint handover. [Local private Market connection](../operations/evidence/frontend-redesign/frd-021/local-market-socket.md).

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

**Local selected-history recovery child.** Observed requests show the server wait respected across explicit and due refresh, standalone chart errors, route retirement and connection recovery. This child does not qualify the hosted update adapter. [Market history refresh and recovery](../operations/evidence/frontend-redesign/frd-024/market-history-refresh-recovery.md).

**Scoped snapshot consistency child, locally verified.** The actual Player and Staff reads detect a checkpoint change across the committed selected chart read. Hosted handover, ordered updates and reconnect remain open. [Scoped snapshots and receiving policy](../operations/evidence/frontend-redesign/frd-021/private-market-admission-prerequisite.md).

**Required evidence.** Fault-injection integration cases and measured network traces for visible, hidden, reconnecting and idle states.

### FRD-024

**Finish truthful responsive charts and market widgets**\
**Track:** Shared · **Milestone:** M2\
**Start dependencies:** FRD-011, FRD-016, FRD-017, FRD-020

**Outcome.** Market graphs and numeric widgets are useful, readable and stable on both surfaces.

**Work.** Provide company identity, price/currency, defined comparison period, real time axis, supported ranges, cursor/observation detail and an accessible data alternative. Preserve history exploration and optional follow-latest behavior. Add news markers only with truthful time/cause semantics. Keep Admin monitoring read-only.

**Acceptance.** Resize changes geometry/labels without changing observations or resetting range. Missing history/gaps/one-point/zero/archive cases remain honest. Reconcile requested candles/OHLC, comparison, prior-close and crosshair/range features with accepted scope and retained data; required features with missing contracts become dependencies rather than silently optional. Never invent observations or volume. New ticks affect only relevant widgets; reduced motion is respected.

**Player observation inspection child, locally verified.** The keyboard-accessible data table and picker describe recorded prices, gaps and archive intervals for the exact selected range. The chosen observation and focus survive eligible updates and the Story overlay. Both representative connected profiles and actual Chromium 200% passed. The Admin observation child below carries the in-scope detail evidence. [Player Market observation access](../operations/evidence/frontend-redesign/frd-024/market-observation-access.md).

**Player crosshair and Admin observation inspection children, locally verified.** Player inspection snaps to recorded values, uses the existing accessible data and preserves selection while history or Story updates. Admin shows the exact point or five-minute archive and its OHLC fields, preserves in-scope selection and keeps the route read-only. Continue reconciliation of comparison semantics and follow-latest contracts. [Player chart inspection](../operations/evidence/frontend-redesign/frd-024/player-chart-inspection.md) · [Admin Market observations](../operations/evidence/frontend-redesign/frd-024/admin-market-observations.md).

**Recorded comparison and archive child, locally verified.** Player sees the exact first and latest prices over the chosen recorded range and real five-minute archive fields. A stored listing reference is identified independently of recorded-range change. DEP-22 requires authoritative period and timestamp evidence before exposing a previous-session close. [Market comparison and archive provenance](../operations/evidence/frontend-redesign/frd-024/market-comparison-provenance.md).

**Admin listing reference child, locally verified.** The instrument separates stored listing reference values, the plotted range and actual archived observations. DEP-22 still owns the prior-session close. [Admin Market reference prices](../operations/evidence/frontend-redesign/frd-024/admin-market-reference.md).

**Admin recorded range child, locally verified.** All loaded or the last 24 observations drive the same plot, exact prices and observation picker. The user sees five-minute archive endpoints separately from latest recorded ticks. [Admin recorded range](../operations/evidence/frontend-redesign/frd-024/admin-recorded-range.md).

**Recorded trading-window prerequisite, locally verified.** The existing runner captures exact committed observation candidates with the class calendar without depending on raw retention. The subsequent finalizer child supplies verified close and incomplete-period outcomes. [Committed trading-window observations](../operations/evidence/frontend-redesign/frd-024/market-period-observations.md).

**Previous trading-session close child, locally verified.** The scheduler seals the class-local ended window through the existing Stock Runtime. Both charts publish a scoped close or an explicit status while retaining recorded-range comparison. [Previous trading-session close](../operations/evidence/frontend-redesign/frd-024/market-previous-session-close.md).

**Required evidence.** Shared chart model/browser checks and reviewed Player/Admin chart states with real supported history.

### FRD-030

**Define narrative presentation and capability ownership**\
**Track:** Shared · **Milestone:** M2\
**Start dependencies:** FRD-002, FRD-004, FRD-006

**Outcome.** Each event type has a real domain owner, presentation model and supported action.

**Work.** Map Story deliveries, Contracts choices/reasoning, News and Campaign effects separately. Specify context, scene/media keys, title/body, option IDs/version, requirements, deadline/no-response behavior, known/estimated/unknown effects and safe public entity links. Reuse authored content without assuming draft life/war mechanics are implemented.

**Acceptance.** Acknowledge/dismiss is distinct from choosing. Campaign unsupported kinds remain unsupported unless separately implemented. Missing media mappings and choice metadata are named dependencies. The model never discloses hidden branches or permits the browser to choose economic results.

**Versioned first capture.** The existing Storylines owner binds current public wording atomically. Historical revisions preserve the chosen option and recorded snapshot. [Implementation and evidence](../operations/evidence/frontend-redesign/frd-033/reviewed-story-presentation.md).

**Required evidence.** Versioned presentation contract, event-to-owner matrix and one real supported reference event.

**Source anchors to inspect.** player-terminal/src/features/notifications/story-delivery-flow.js; backend/src/domains/campaign/contracts/campaignRuntimeContracts.ts; docs/seed-content/04-narrative-system-and-story-state.md

### FRD-031

**Deliver and queue events for active Player sessions**\
**Track:** Player · **Milestone:** M2\
**Start dependencies:** FRD-014, FRD-015, FRD-030

**Outcome.** A player already in the game receives relevant events at a safe point.

**Work.** Provide an explicit delivery/invalidation path using currently qualified transport, then integrate the chosen qualified update adapter after FRD-023. Reconcile bounded batches, backlog paging, unread/acknowledged/decided states, prerequisites and chronology. Preserve required events across reload/reconnect; avoid newest-first ordering overriding narrative dependencies.

**Acceptance.** A real delivery reaches an active session without a new login. Duplicate delivery does not create duplicate popups. A pending purchase or decision is preserved. Expired/required/optional events follow defined policy. A local popup never pretends to pause the shared simulation.

**Local queue recovery.** Read the existing scoped notifications for the exact delivery and response timestamp. No result in a bounded read leaves the briefing unconfirmed. [Mounted evidence](../operations/evidence/frontend-redesign/frd-032/story-response-recovery.md).

**Active scoped delivery child, locally verified.** The prior active session missed newly published items. Reuse its scoped list at the existing visible and connected cadence. The existing publisher and actual stored Player session verified arrival, persisted acknowledgement, next-login policy and other-class isolation. The mounted matrix verified authored ordering and preserved Store and Story work. Backlog, expiry policy and the final adapter remain open. [Active Story arrival](../operations/evidence/frontend-redesign/frd-031/active-story-arrival.md).

**Admitted backlog child, locally verified.** An active document retains queued briefings and reconciles confirmed seen stamps through competing full batches, while preserving the open review or choice. DEP-23 covers older eligible deliveries and reload admission. [Active Player Story queue](../operations/evidence/frontend-redesign/frd-031/admitted-story-backlog.md).

**Authoritative continuation child, locally verified.** The trusted Player and session scope is applied before limiting results. Older pending briefings drain in authored order, past next-login deliveries stay eligible through reload, and newer deferred deliveries require a new session. [Authoritative Story backlog](../operations/evidence/frontend-redesign/frd-031/authoritative-story-batches.md).

**Authored response eligibility child, locally verified.** Deadline and earlier acknowledgement fields are bound at publication. The active queue and response writer use the same eligibility rule for the scoped Player. Real browser and database journeys verified expiry, same-session release and recorded-stamp recovery. [Authored briefing response policy](../operations/evidence/frontend-redesign/frd-031/authored-briefing-policy.md).

**Chronicle eligibility refresh child, locally verified.** The exact unavailable delivery leaves the Required stream. All history keeps its timestamps and the existing overlay restores focus before the scoped change. [Chronicle eligibility refresh](../operations/evidence/frontend-redesign/frd-031/chronicle-eligibility-refresh.md).

**Required evidence.** Connected active-session arrival, interruption, catch-up and chronology tests; final chosen-adapter integration recorded before program closure.

### FRD-032

**Build illustrated briefing, decision and outcome panels**\
**Track:** Player · **Milestone:** M2\
**Start dependencies:** FRD-010, FRD-011, FRD-015, FRD-016, FRD-017, FRD-030, FRD-031

**Outcome.** Story content feels like a strategy-game decision and produces an authoritative outcome.

**Work.** Build scene/context, readable narrative, two-to-four authored options where applicable, requirements, effects, deadline and choice review. Integrate the existing Contracts command, reasoning and revision path. Handle stale option versions, changed requirements, pending, rejection, uncertain response and committed results.

**Acceptance.** The submitted choice is exactly the supported choice reviewed. Required conditions are server-checked. Duplicate activation cannot repeat effects. Media failure does not block reading/choice. Teacher-requested reasoning revision does not reverse or re-execute the committed decision. The result survives reload.

**Local decision recovery.** Direct confirmation requires matching recorded Contract evidence. A lost reply offers a scoped GET. A revision needs a newer record before read-back can confirm it. [Mounted and source evidence](../operations/evidence/frontend-redesign/frd-032/story-response-recovery.md#story-choice-and-explanation). A changed presentation keeps the explanation and clears the old selection. Revisions use saved wording and the recorded choice. [Version and revision proof](../operations/evidence/frontend-redesign/frd-033/reviewed-story-presentation.md).

**Recorded result child.** Keep the exact selected Story through direct save or read-only reconciliation and display the saved choice and reviewed wording on that Contract. Bind the modern public Story reference when available. Confirm the same saved record after Chronicle reload. [Market and recorded Story outcome](../operations/evidence/frontend-redesign/frd-032/market-story-recorded-outcome.md).

**Exact briefing response child, locally verified.** The active illustrated dialog uses the announced scoped read and clears its uncertainty from a matching recorded acknowledgement or dismissal. [Authoritative Story backlog](../operations/evidence/frontend-redesign/frd-031/authoritative-story-batches.md).

**Deadline and unavailable response child, locally verified.** The illustrated dialog names the authoritative deadline and restriction, offers a local Continue, and gives exact recorded response evidence precedence. [Authored briefing response policy](../operations/evidence/frontend-redesign/frd-031/authored-briefing-policy.md).

**Exact restriction propagation, locally verified.** The scoped response and read-only recovery distinguish eligibility change from acknowledging or dismissing the briefing. [Chronicle eligibility refresh](../operations/evidence/frontend-redesign/frd-031/chronicle-eligibility-refresh.md).

**Same-key replacement child, native locally verified.** Send the public Story assignment reference with the reviewed choice. Reject a stale or foreign reference before recording progress or trust. Require a fresh answer after replacement while preserving the explanation. [Exact Story submission](../operations/evidence/frontend-redesign/frd-033/story-delivery-contract-links.md#exact-story-assignment-at-submission).

**Required evidence.** Connected decision success/rejection/retry, keyboard/focus/media fallback and desktop/narrow/short-height visual evidence.

### FRD-033

**Provide a durable Chronicle and active-effect detail**\
**Track:** Shared · **Milestone:** M2\
**Start dependencies:** FRD-006, FRD-030, FRD-032

**Outcome.** Players can revisit recorded choices and consequences; staff can inspect authorized outcomes.

**Work.** Compose existing durable records through a scoped paginated history contract. Add missing read/API support only where needed. Show event, occurrence/decision time, chosen option, confirmed outcome, related entities, unresolved obligations and supported ongoing effect/expiry. Separate unread attention from history.

**Acceptance.** History survives reload and a new session/device. Bind each record to an immutable authored/presentation version or sufficient stored snapshot of reviewed options/terms; later content edits cannot rewrite an earlier decision's meaning. Missing historical media uses a safe fallback. Replay never reapplies money, items, rewards or effects. Pagination retains unresolved decisions; revisions preserve original outcomes. Staff access remains scoped.

**Existing owners.** Storylines supplies saved choices, posted cash and frozen effect authority. Notifications supplies delivery and required acknowledgement. Banking proves the journal posting. World owns route receipts. Contracts owns pending eligibility and navigation. Seed rollback owns retention of released Contract history. [Retention](../operations/evidence/frontend-redesign/frd-033/story-choice-retention.md) · [Pending choices](../operations/evidence/frontend-redesign/frd-033/story-pending-choices.md) · [Routes](../operations/evidence/frontend-redesign/frd-033/story-world-route-chronicle.md).

**Route-effect receipt tranche.** World records the update and route-local revision inside the existing command. Read its effect only after validating the completed frozen Story claim and delivery scope. Check replay, newer writes on the affected and unrelated routes, and unavailable source rows in both roles.

**Choice retention and pending-choice tranches.** Exercise normal archive, strict and soft Seed rollback, concurrency and scoped erasure. Render pending and unavailable states independently on both roles and route Players through a fresh exact Contracts read. [Retention](../operations/evidence/frontend-redesign/frd-033/story-choice-retention.md) · [Pending views](../operations/evidence/frontend-redesign/frd-033/story-pending-choices.md).

**Delivery–Contract linkage tranche.** Verify the delivery’s exact stored Story origin, saved wording after archival and author edits, and accepted pending eligibility on the same Contract. Exercise class and Player boundaries, stale same-key handoff and independent read recovery. [Evidence](../operations/evidence/frontend-redesign/frd-033/story-delivery-contract-links.md).

**Canonical FX fixing tranche.** Bind the exact authorization and fixing inclusion to the completed Story execution plan. Test first and later FX input, replay, scope retirement, stable history paging and exact class-local fixing labels. [Evidence](../operations/evidence/frontend-redesign/frd-033/story-fx-chronicle.md).

**Class location effects tranche.** Capture the exact applied location receipt with the existing World command, then qualify the recorded status and current-state check independently. Keep the class-deletion graph and existing direct writer behavior. [Evidence](../operations/evidence/frontend-redesign/frd-033/story-world-location-chronicle.md).

**Public Market bulletin tranche.** Use the stored public bulletin and its original time for exact delivery history. Match the frozen effect to the canonical writer identity, preserve class/Player isolation and same-time paging, and require a committed stock tick for a calculation claim. [Evidence](../operations/evidence/frontend-redesign/frd-033/story-market-bulletins.md).

**Required and All history correction, locally verified.** A late existing read cannot reintroduce an ineligible prompt. A later authoritative read can return the exact temporarily blocked delivery after the prerequisite is satisfied. [Chronicle eligibility refresh](../operations/evidence/frontend-redesign/frd-031/chronicle-eligibility-refresh.md).

**Required evidence.** Durable backend/read tests, two-session history/replay journey and Player/Admin record inspection.

### FRD-034

**Connect teacher event controls, delivery and review**\
**Track:** Admin · **Milestone:** M3\
**Start dependencies:** FRD-006, FRD-013, FRD-015, FRD-017, FRD-030, FRD-033, FRD-207, FRD-213, FRD-214

**Outcome.** Teachers can understand delivery, decisions and review status through supported operations.

**Work.** Connect class/player context across Contracts, World Management, News/Event Monitor and Chronicle detail. Expose actual publication, delivery, pending decision, failure, completed result and reasoning review separately. Provide authoring/publishing only through supported owners; record any minimum missing authoring contract as a backend dependency.

**Acceptance.** A delivered event is not labeled decided. Counts, detail and review state reconcile after a committed action. Class switch fences late data. Unsupported Campaign actions/audiences are rejected before activation. Teacher review never rewrites a committed economic choice.

**Local existing-owner evidence.** Staff review shows the submitted explanation and requests a revision with feedback. News identifies publication separately from per-player status, which the current publication response does not report. [Admin evidence](../operations/evidence/frontend-redesign/frd-034/admin-story-review-and-publication.md). The scoped view also shows the recorded scene, question and choice label, and distinguishes a temporary read failure. [Recorded wording](../operations/evidence/frontend-redesign/frd-033/reviewed-story-presentation.md).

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

**Sign-in feedback and retry child.** Keep the three credential fields distinct. Explain invalid credentials, a timed pause, a connection failure, interrupted session setup and an inactive session with usable next steps. Keep the outcome and retry visible at compact size. [Player sign-in recovery](../operations/evidence/frontend-redesign/frd-301/player-sign-in-recovery.md).

**Ordinary entry and expiry child.** Two installed browser profiles use real class-scoped credentials and the existing web session authority. A fresh return, expiry and second class preserve the intended Player and assignment. Protected first-session Arrival and Attendance remain open. [Required first-session Arrival](../operations/evidence/frontend-redesign/frd-301/required-first-session-arrival.md) · [Ordinary Player entry and Account](../operations/evidence/frontend-redesign/frd-301/ordinary-player-entry.md).

**Required first-session Arrival child.** Follow the Dashboard action after ordinary sign-in. The exact World assignment and grant resolve one time, including a lost reply and a fresh read. Account identity and scope persist across return. [Required first-session Arrival](../operations/evidence/frontend-redesign/frd-301/required-first-session-arrival.md).

**Required evidence.** Real entrypoint/session tests plus first-session, return, denied/expired and narrow-layout browser journeys.

### FRD-101

**Player Dashboard**\
**Track:** Player · **Milestone:** M2\
**Start dependencies:** FRD-100, FRD-017

**Outcome.** A command view of current resources, objectives, attention and recent outcomes.

**Work.** Use a clear primary objective/next-action area, a compact resource summary and grouped due work. Show only actually supplied financial, Simulation/Assignment or progression summaries, with their meaning and freshness. Keep optional/unconfigured panels distinct from required-core failures.

**Acceptance.** Each actionable summary opens its exact destination. New-player/empty states guide the next supported action. Unavailable optional data does not become zero or disable unrelated content; background updates preserve the workspace.

**Country dialog focus child.** Focus the exact current Close control as the shell goes inert. Press Escape before the next scheduled frame and return to the originating map region. [Dashboard country dialog first Escape](../operations/evidence/frontend-redesign/frd-101/first-escape-country-dialog.md).

**Required evidence.** Affected mounted Player journey, applicable command/model regressions, responsive states and an exact-source visual review; use the common completion rule.

**Source anchors to inspect.** player-terminal/src/core/route-renderer.js; player-terminal/src/pages/; player-terminal/src/features/

### FRD-102

**Player World**\
**Track:** Player · **Milestone:** M4\
**Start dependencies:** FRD-100, FRD-015, FRD-017

**Outcome.** A navigable world with country context, supported travel and arrival decisions.

**Work.** Preserve interactive map pan/zoom/selection and use an inspector for country, current location, macro statistics, supported effects, travel quote, residency and recovery. Clearly separate world narrative from measured/current economic data. Keep real-time simulation semantics.

**Acceptance.** Location/detail/back preserve map state. Travel terms and funding are reviewed before a supported command; receipt and new location reconcile. Restricted travel/immigration/recovery and missing stats are understandable. Map controls work at narrow width and do not obstruct ordinary content.

**Unconfirmed departure recovery child.** A transport failure retains the original reviewed quote and write key. A fresh scoped read may confirm the same active trip without an extra command. An unavailable or unrelated trip keeps recovery explicit on earlier capability manifests. [Travel recovery](../operations/evidence/frontend-redesign/frd-102/checked-travel-departure.md).

**Durable travel receipt child.** Use the original same-tab scoped quote to read the exact active or completed trip after reload, preserve the recorded fare and times, and refresh World independently. Keep a missing outcome unresolved and stop offering arrival for the same completed trip. [Durable travel receipt](../operations/evidence/frontend-redesign/frd-102/durable-travel-receipt.md).

**Expired travel quote child.** Resolve the original uncertain departure through an explicit close of the exact expired quote. Use the checkout owner's lock order and database clock to confirm either the winning original journey or durable expiry. Preserve the reviewed quote and receipt checks until an authoritative outcome arrives. Require connected evidence for both race orders and their ledger effects. [Existing checkout evidence](../operations/evidence/frontend-redesign/frd-102/durable-travel-receipt.md#authority-for-an-expired-unconfirmed-quote).

**Country map and travel draft child.** Reuse the existing country map and scoped inspector on World. Preserve the selected country, map viewport, reading position, eligible travel inputs and disclosure state through inspection and refresh within the current class. Verify keyboard and touch use and selection return at compact and desktop sizes. [Local map and travel draft evidence](../operations/evidence/frontend-redesign/frd-102/country-map-and-travel-draft.md).

**Retained World conditions child.** Identify when a refresh is pending or has failed. Keep the last accepted World view and its check time visible. Preserve the exact reviewed quote, travel draft and independently recorded receipt. A successful current read must recheck the quote against the returned routes. [Retained World conditions](../operations/evidence/frontend-redesign/frd-102/retained-world-conditions.md).

**Recorded Campaign history child.** Render the recorded phase and occurrence time without exposing technical event keys. Preserve the original instant and scoped sequence order. Distinguish a recorded time, missing history and a confirmed empty list. Keep travel and map usable when an individual Campaign row is malformed. [Recorded Campaign history](../operations/evidence/frontend-redesign/frd-102/recorded-campaign-history.md).

**Recorded route terms child.** Keep exact recorded factors and known restrictions separate from missing values. Distinguish an empty route list, a travel runtime outage and a stale prior snapshot. Preserve reviewed quote terms and recheck confirmation when the exact route closes. [Recorded route terms](../operations/evidence/frontend-redesign/frd-102/recorded-route-terms.md).

**Location, residency and arrival child.** Distinguish a confirmed empty location list from an unavailable World read. Show the recorded current residency, exact update time and available eligibility. Keep an independently recorded trip receipt available through missing geography and suppress a stale arrival time from the current-state card. [Location, residency and arrival](../operations/evidence/frontend-redesign/frd-102/location-residency-and-arrival.md).

**Country economic facts child.** Use the verified World country directory and the existing exact country read. Preserve zeros, effective time and appropriate units. Keep a valid prior observation visible when refresh is temporarily unavailable. Retire results after the selected country, route or session changes. [World country economic facts](../operations/evidence/frontend-redesign/frd-102/country-economic-facts.md).

**Connected residency and arrival child.** Read and refresh country data through the scoped handler, submit the reviewed residency and recover the original trip after a lost departure response. Use the actual arrival time to give explicit guidance on an early attempt. Preserve the real receipt independently of later World availability. [Connected residency and arrival](../operations/evidence/frontend-redesign/frd-102/connected-residency-and-arrival.md).

**Required arrival questionnaire child.** The managed World result refreshes the Checking grant, starting location, residency and Progression. Retain an unconfirmed attempt until a fresh check. The original write identity is preserved for a deliberate retry. [Required first-session Arrival](../operations/evidence/frontend-redesign/frd-301/required-first-session-arrival.md).

**Compact travel control child.** Keep the native Destination selection inside the travel pane and preserve the quote, keyboard access and a usable target at 320 px. Verify the full selected caption in the next pass. [Compact World travel control](../operations/evidence/frontend-redesign/frd-102/webkit-travel-panel-width.md).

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

**Market payment and confirmation wording.** Distinguish an estimate, a quote, a completed trade and an unconfirmed response. Show a safe next action only within the existing request boundary. [Rendered states](../operations/evidence/frontend-redesign/frd-015/purchase-story-and-safe-review.md#player-market-order-and-checking-messages).

**Recorded chart comparison child, locally verified.** The active chart range shows exact endpoint times, prices and signed change while the trade works through the same quote and review. Listing percentage uses the stored reference. [Market comparison and archive provenance](../operations/evidence/frontend-redesign/frd-024/market-comparison-provenance.md) · [Market history refresh and recovery](../operations/evidence/frontend-redesign/frd-024/market-history-refresh-recovery.md).

**Previous trading-session close child, locally verified.** The selected chart shows the class-local session's exact price and recorded time. History updates leave the active trade terms and draft in place. [Previous trading-session close](../operations/evidence/frontend-redesign/frd-024/market-previous-session-close.md).

**Compact Market entry child, locally verified.** Stack the selected asset and chart before the directory on narrow layouts. Find asset moves to the existing search. Selecting an asset reveals its chart heading at compact widths. Retain the same filters, chart range, mounted review and desktop directory order. [Compact Market entry evidence](../operations/evidence/frontend-redesign/frd-401/market-and-overview-staging-checkpoint.md#compact-market-entry).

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

**Staff-authored submission requirements child.** Preserve the published manual text and line breaks alongside existing structured requirements. When separate instructions are absent, explain that no requirements were listed. [Staff-authored requirements](../operations/evidence/frontend-redesign/frd-108/staff-authored-requirements.md).

**Connected written submission and review child.** Pair a published typed assignment with its scoped Player submission, Staff revision and approval, and separately recorded reward. Keep the exact recorded revision through overlapping changes and show confirmed feedback through the mounted flow. [Connected written Contract review](../operations/evidence/frontend-redesign/frd-108/connected-written-contract-review.md).

**Connected written submission recovery child.** When the original response disappears after persistence, a read-only check recovers the exact submitted text and link. Staff feedback and the later result come from the same scoped owner. [Connected written submission recovery](../operations/evidence/frontend-redesign/frd-108/connected-written-submission-recovery.md).

**Paired installed review child.** A native stored submission matches the ordinary Player read and the installed Staff review. The Player receives the recorded feedback and later approval over the same scope. [Installed Staff and Player Contract review](../operations/evidence/frontend-redesign/frd-302/paired-written-contract-review.md).

**Staff-reviewed multiple-choice child.** Preserve the exact authored options, confirm the same persisted submission after a lost reply, and show the saved selection while a revision is drafted. [Player choice submission recovery](../operations/evidence/frontend-redesign/frd-108/manual-choice-submission-recovery.md) · [Mounted Staff and Player multiple-choice Contracts](../operations/evidence/frontend-redesign/frd-302/mounted-manual-choice-authoring.md).

**Written review for older completion settings child.** Keep submitted written work recoverable through the original receipt and the Staff-requested revision. A saved automatic label does not establish automatic evaluation. [Written review for older Contract settings](../operations/evidence/frontend-redesign/frd-108/saved-mode-written-review.md).

**Completed written receipt after expiry child.** Use the original scoped terminal record, keep the same selection at expiry, and distinguish read failure from a confirmed empty history. [Completed written receipt after expiry](../operations/evidence/frontend-redesign/frd-108/completed-written-receipt-after-expiry.md).

**Older completed receipts child.** Load bounded earlier completed records through the same scoped read. Preserve saved written and typed multiple-choice evidence, retry a failed page in place, and retire a page on route or session change. [Older completed Contract receipts](../operations/evidence/frontend-redesign/frd-108/older-completed-receipts.md).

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

**Store checkout and receipt wording.** Distinguish explicit refusal, unconfirmed purchase and a recorded receipt. Keep the original request key for supported retry and keep details refresh read-only. [Rendered states](../operations/evidence/frontend-redesign/frd-015/purchase-story-and-safe-review.md#player-store-wording-and-uncertain-purchases).

**Funded Business checkout.** Check the exact quote and immutable receipt in their recorded currency. Keep a confirmed result through a failed or discrepant reread and put reference details behind a disclosure. [Local receipt](../operations/evidence/frontend-redesign/frd-016/store-receipts.md#exact-business-store-transport-and-compact-checkout).

**Required evidence.** Affected mounted Player journey, applicable command/model regressions, responsive states and an exact-source visual review; use the common completion rule.

**Source anchors to inspect.** player-terminal/src/core/route-renderer.js; player-terminal/src/pages/; player-terminal/src/features/

### FRD-112

**Player Marketplace**\
**Track:** Player · **Milestone:** M4\
**Start dependencies:** FRD-100, FRD-015, FRD-017

**Outcome.** Listings, seller context, supported trading and disputes are coherent.

**Work.** Cover browsing/filtering, listing detail, supported create/manage/cancel operations, purchase review, settlement/receipt and supported dispute initiation. Preserve availability/lifecycle restrictions and existing reservation/funding owners.

**Acceptance.** Stale listings and changed availability recover honestly. Supported seller and buyer actions reconcile their lists and inventories. A confirmed settlement occurs once. Dispute/refund UI does not imply an unsupported reversal policy or bypass canonical inventory ownership.

**Local funded settlement and receipt child.** One actual same-currency order posts its debit and delivery once. Exact completion evidence supplements the compatible settlement time, and installed Order History preserves the original zoned value. The mounted full checkout on this joined source still needs verification. [Connected Marketplace settlement and Inventory](../operations/evidence/frontend-redesign/frd-113/settled-marketplace-inventory.md).

**Connected mounted checkout and original replay child.** The installed Player completes one actual funded purchase. If the connection drops after persistence, the same reviewed key can recover the original receipt. Inventory and Order History tie to its original settlement. [Connected Marketplace settlement and original retry](../operations/evidence/frontend-redesign/frd-113/mounted-marketplace-checkout.md).

**Required evidence.** Affected mounted Player journey, applicable command/model regressions, responsive states and an exact-source visual review; use the common completion rule.

**Source anchors to inspect.** player-terminal/src/core/route-renderer.js; player-terminal/src/pages/; player-terminal/src/features/

### FRD-113

**Player Inventory**\
**Track:** Player · **Milestone:** M4\
**Start dependencies:** FRD-100, FRD-017

**Outcome.** Owned items and their supported uses are easy to inspect.

**Work.** Provide search/type filters, item detail, available/reserved quantities, acquisition/context and supported use/equip/redemption/salvage actions. Link relevant recipes, contracts and commerce views. Use one consistent item icon/name/reference mapping.

**Acceptance.** Store, Crafting, Marketplace and Contracts outcomes agree with actual quantities. Unsupported uses are explicit. A reserved amount is not presented as freely spendable. Rejected actions preserve true inventory; large collections and long labels remain usable.

**Inventory relationship child.** Connect the item by canonical Crafting key and display bounded recent purchases by its recorded Store key. Recheck the selected recipe on entry. Acquisition-lot evidence and scoped Contract identity remain open. [Inventory relationships](../operations/evidence/frontend-redesign/frd-113/item-relationships.md).

**Store catalog handoff child.** Use the recorded Store alias, the canonical key for grouped products and the same current scoped holding. Separate partial catalog evidence from a confirmed current listing. [Exact Store handoff](../operations/evidence/frontend-redesign/frd-113/store-catalog-handoff.md).

**Contract reward link child.** Match typed canonical item references established by the scoped Contracts list, recheck the exact Contract on entry and preserve the existing action. Keep listed rewards distinct from actual acquisition. [Contract reward links](../operations/evidence/frontend-redesign/frd-113/contract-reward-links.md).

**Issued Contract reward history child.** Read retained bounded grants by the exact Store-linked holding, preserve the original issuance time and distinguish a capped list, empty evidence and failed reads. A typed requirement needs validated class-local authoring of a canonical item reference. [Issued Contract rewards](../operations/evidence/frontend-redesign/frd-113/issued-contract-rewards.md).

**Typed Contract requirement child.** The existing Staff form saves free text and the generic payload cannot establish canonical item identity. Use the existing Contract mutation to validate a class-local public item reference and a positive whole quantity for a manual-review declaration. Use a protected typed write and explicit keep or clear behavior. Project the authorized listed requirement through the existing Player item-reference reader. Possession and consumption require separate command authority. [Existing Staff mutation](../../backend/src/domains/contracts/application/adminContractMutation.ts) · [Current Player item-reference read](../../backend/src/domains/contracts/infrastructure/supabasePlayerContractItemReferences.ts).

**Recorded Marketplace purchase child.** The existing same-class funded credit scoped one newly settled purchase to the installed Buyer’s personal holding. Original quantity and time remain available after later changes. Verify the installed checkout and Inventory together on the updated candidate and repeat in protected staging. [Connected Marketplace settlement and Inventory](../operations/evidence/frontend-redesign/frd-113/settled-marketplace-inventory.md). [Recorded Marketplace purchases](../operations/evidence/frontend-redesign/frd-113/recorded-marketplace-purchases.md).

**Required evidence.** Affected mounted Player journey, applicable command/model regressions, responsive states and an exact-source visual review; use the common completion rule.

**Source anchors to inspect.** player-terminal/src/core/route-renderer.js; player-terminal/src/pages/; player-terminal/src/features/

### FRD-114

**Player Messages**\
**Track:** Player · **Milestone:** M4\
**Start dependencies:** FRD-100, FRD-014, FRD-015

**Outcome.** Friendship, threads, unread state and messaging are clear and recoverable.

**Work.** Cover friend discovery/request/accept/removal, thread search/history, compose/send/reply, drafts and permitted attachments. Reconcile reply availability with current friendship/policy, preserving historical readability. Do not implement global refresh for unread changes.

**Acceptance.** Removal by either participant disables unsupported replies while keeping allowed history readable. A racing stale send is still denied by the server. Accepted messages appear once; failures retain a useful draft. Switching game/session cannot retain another context's private threads.

**Scoped policy and retained composer child.** Check the existing class policy for new conversations. Recognize definitive stale denials, keep unsent text scoped to its conversation, and read the current reply eligibility while retaining history. [Class messaging policy and retained replies](../operations/evidence/frontend-redesign/frd-307/scoped-policy-and-replies.md).

**Focus after a policy check child.** Keep the current check control focused through an admitted response. If the Player switches conversations or leaves the route, respect the newer focus, draft and scope. [Scoped moderation and messaging focus](../operations/evidence/frontend-redesign/frd-307/scoped-moderation-and-check-focus.md).

**Scoped conversation search child.** Use the scoped Player search and exact detail reads. Preserve the Inbox, unread actions and drafts. Qualify exact microsecond continuation, retry, return focus and route/session retirement. [Player conversation search](../operations/evidence/frontend-redesign/frd-114/conversation-search.md).

**Older authorized Player history child.** Continue beyond the initial message window in both Inbox and search. Keep stored order, moderation state, draft and participant privacy. Verify exact tied times and control recovery across inconsistent reads. [Player conversation search](../operations/evidence/frontend-redesign/frd-114/conversation-search.md). [Older Player conversation history](../operations/evidence/frontend-redesign/frd-114/older-conversation-history.md).

**Required evidence.** Affected mounted Player journey, applicable command/model regressions, responsive states and an exact-source visual review; use the common completion rule.

**Source anchors to inspect.** player-terminal/src/core/route-renderer.js; player-terminal/src/pages/; player-terminal/src/features/

### FRD-115

**Player Profile**\
**Track:** Player · **Milestone:** M4\
**Start dependencies:** FRD-100, FRD-016

**Outcome.** Player identity, preferences and supported edits are understandable.

**Work.** Present player-facing identity, game/account context and supported profile/preferences or credential actions. Distinguish editable card/Player ID from immutable internal ownership and Access Code. Explain read-only fields and relevant permissions.

**Acceptance.** Every editable control maps to an actual supported command. Validation, pending, saved and failed states are accurate. Unsaved edits survive recoverable failures. Internal UUIDs or backend diagnostics never replace user-facing identity.

**Public assigned country child.** Read the existing scoped assignment through the Player session owner. Show the known class, ID and assigned country in Your account. Distinguish confirmed absence from unavailable data and retain the Attendance source. [Ordinary Player entry and Account](../operations/evidence/frontend-redesign/frd-301/ordinary-player-entry.md).

**Required evidence.** Affected mounted Player journey, applicable command/model regressions, responsive states and an exact-source visual review; use the common completion rule.

**Source anchors to inspect.** player-terminal/src/core/route-renderer.js; player-terminal/src/pages/; player-terminal/src/features/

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

**Selected Player detail continuity child.** Keep the exact roster detail open during authoritative readback after a metadata save. Label retained data after failure and restore the matching visible opener or Search Players. Preserve sort and filters. [Retained Admin Player detail](../operations/evidence/frontend-redesign/frd-202/retained-player-detail.md).

**Credential destination review child, locally verified.** Put the exact Player name, selected class and existing public roster label in the dialog's accessible description. Keep fields blank until staff enters a change. Explain that changing an access code signs the Player out. The scoped class and Player command owns submission. [Connected reference and release boundaries](../operations/evidence/frontend-redesign/frd-401/market-and-overview-staging-checkpoint.md#connected-reference-and-release-boundaries).

**Class selection and native roster creation child.** Staff selects the empty class through the mounted picker, creates a new scoped Player and opens their exact roster detail. Keep the creation confirmation inline so the compact Close control stays reachable. The actual new credential resolves only the target class. [Installed Staff enrollment and roster](../operations/evidence/frontend-redesign/frd-202/connected-roster-creation.md).

**Required evidence.** Affected mounted Admin workflow, relevant role/class/command cases, dense and narrow layouts, and an exact-source visual review; apply the common completion rule.

**Source anchors to inspect.** admin/v2/src/core/navigation-registry.js; admin/v2/src/routes/; admin/v2/src/app-controllers.js

### FRD-203

**Admin Attendance**\
**Track:** Admin · **Milestone:** M2\
**Start dependencies:** FRD-200, FRD-015, FRD-016, FRD-017, FRD-202

**Outcome.** Fast repeated scanning with a clear authoritative result and reward.

**Work.** Design one scanner entry with ready/listening/submitting/result/retry states, supported auto-submit, last scanned player prominently, smaller public ID, local/class time and actual reward/currency. Keep history/manual/correction workflows only where supported. Restore input focus for the next scan.

**Acceptance.** Ready → scan → committed result → ready is clear and efficient. Duplicate/rejected/failed scans are distinguishable. Automatic reset does not erase an uncertain result. The corresponding Player attendance/reward state is verified. Short-screen layout leaves close and scan controls reachable.

**Original attendance result child, locally verified.** The exact selected class and roster Player connect to the original scan, the same recorded Profile timestamp and one Checking credit. The Staff scanner holds the original request through an unconfirmed reply, and **Check original scan** reads the original receipt before input rearms. This local proof covers keyboard emulation and the mounted session. See the full-reload child below. Physical qualification remains open. [Original scan recovery](../operations/evidence/frontend-redesign/frd-203/original-scan-recovery.md) · [Connected paired Attendance](../operations/evidence/frontend-redesign/frd-300/paired-attendance-local.md).

**Correction editing during scanner reset child, locally verified.** The scanner rearm and reset leave the teacher’s exact correction fields and editing focus intact after the roster read. The browser kept an unsent next card and performed one explicit correction for the reviewed Player and day. Full-document protection needs DEP-21. [Attendance correction continuity](../operations/evidence/frontend-redesign/frd-203/scanner-reset-retains-correction.md) · [Full-document scan recovery](../operations/evidence/frontend-redesign/frd-203/full-document-recovery-handoff.md).

**Original receipt after full reload child, locally verified.** The scoped tab reference allows a read-only check before rearming. A committed scan returns the original instant and single reward. A held request stays unconfirmed with zero new posts until the original commits. The physical scanner remains pending. [Full-reload Attendance receipt](../operations/evidence/frontend-redesign/frd-203/full-document-recovery.md).

**End unresolved original child, locally verified.** A deliberate Staff confirmation serializes with the original writer for its one scoped reference. The scanner resumes on one saved original receipt or a durable end. A missing reply stays unresolved until the check confirms the receipt or end. [Ending an unconfirmed Attendance scan](../operations/evidence/frontend-redesign/frd-203/ending-an-unconfirmed-scan.md).

**Concurrent roster refresh child, locally verified.** During stale or reordered reads, the existing actions retain the exact reviewed Player and attendance date. A changed scope retires the draft and directs Staff to select a Player again. [Attendance correction continuity](../operations/evidence/frontend-redesign/frd-203/concurrent-roster-refresh.md).

**Configured class day and posted credit child.** Mounted Staff and Profile agree on the same UTC class date across the Seoul date boundary. Late and Excused receipts retain their correct times, and staff see the linked credit from a real Player clock-in. [Connected class-date Attendance](../operations/evidence/frontend-redesign/frd-203/connected-class-day-correction.md).

**Required evidence.** Affected mounted Admin workflow, relevant role/class/command cases, dense and narrow layouts, and an exact-source visual review; apply the common completion rule.

**Source anchors to inspect.** admin/v2/src/core/navigation-registry.js; admin/v2/src/routes/; admin/v2/src/app-controllers.js

### FRD-204

**Admin Market Monitor**\
**Track:** Admin · **Milestone:** M4\
**Start dependencies:** FRD-200, FRD-014, FRD-017, FRD-024

**Outcome.** A stable class market monitoring workspace.

**Work.** Provide market status, asset/type filters, selected history, freshness and supported activity/context. Reuse truthful chart patterns and the qualified update transport. Preserve the current monitoring scope; do not add player trading controls to Admin.

**Acceptance.** Incoming prices/history update locally without losing filters or selected asset. Partial failure stays local to the affected panel. Class switching retires subscriptions. Insufficient history, halted/unavailable exchange and real zero values are accurate.

**Recorded Staff Market observations child, locally verified.** The scoped chart and keyboard picker show exact tick time and archive close, open, high and low. A refresh retains the selected record and focus in the same resource, and a class change retires the prior lookup. Qualified transport cadence and remaining protected route acceptance stay open. [Admin Market observations](../operations/evidence/frontend-redesign/frd-024/admin-market-observations.md).

**Selected chart cadence child, locally verified.** One completion-based poll refreshes only the open chart. A server wait, hidden or offline state, route closure and a changed class delay or prevent further scheduled reads. Chart data recovers locally through existing authorization and retains focus. [Market history refresh and recovery](../operations/evidence/frontend-redesign/frd-024/market-history-refresh-recovery.md).

**Stored reference labels child, locally verified.** The compact directory and drawer present precise amounts and accessible comparison labels through existing reads, including a zero reference. [Admin Market reference prices](../operations/evidence/frontend-redesign/frd-024/admin-market-reference.md).

**Financial recovery and wording child, locally verified.** Keep retryable failure distinct from genuine empty financial details. Retain keyboard focus in the drawer and show an exact zero after recovery. [Market financial recovery](../operations/evidence/frontend-redesign/frd-204/financial-recovery-states.md).

**Recorded range controls child, locally verified.** The drawer compares all loaded or the latest 24 prices without additional requests. Due chart reads retain the selected range and focused inspection. [Admin recorded range](../operations/evidence/frontend-redesign/frd-024/admin-recorded-range.md).

**Previous trading-session close child, locally verified.** The chart panel shows the exact same-class close and can compare a later recorded price. The existing chart cadence retains the focused inspection. [Previous trading-session close](../operations/evidence/frontend-redesign/frd-024/market-previous-session-close.md).

**Required evidence.** Affected mounted Admin workflow, relevant role/class/command cases, dense and narrow layouts, and an exact-source visual review; apply the common completion rule.

**Source anchors to inspect.** admin/v2/src/core/navigation-registry.js; admin/v2/src/routes/; admin/v2/src/app-controllers.js

### FRD-205

**Admin Banking**\
**Track:** Admin · **Milestone:** M4\
**Start dependencies:** FRD-200, FRD-015, FRD-016, FRD-017

**Outcome.** Teachers can inspect accounts/ledger and perform supported interventions safely.

**Work.** Provide player/account/currency selection, balances, ledger/history and supported adjustment review with reason and resulting record. Make read-only inspection distinct from a command. Coordinate exact decimal representation and preserve posted/held/available semantics.

**Acceptance.** All privileged actions target the reviewed account and class. Pending, rejected, uncertain and committed states reconcile correctly. Player-visible balances agree after an authorized result. Audit detail remains permission-scoped and does not leak secrets or technical errors.

**Exact history child.** The posted signed amount and currency are available through the current Staff history owner. The native correction returns the corresponding Player result and keeps the original posting on retry. Continue with mounted unconfirmed-outcome recovery. [Staff ledger values](../operations/evidence/frontend-redesign/frd-016/staff-banking-ledger-values.md).

**Correction recovery child.** Preserve the exact Student and account, reviewed correction and existing key across an unconfirmed response. The supported retry and valid receipt have mounted evidence for the current authenticated class. [Mounted correction recovery](../operations/evidence/frontend-redesign/frd-205/correction-recovery.md).

**Reload receipt child.** Persist an opaque marker for the authenticated tab and check the existing scoped Staff receipt. Keep the selected account unavailable for a new correction until receipt confirmation. [Banking receipt after reload](../operations/evidence/frontend-redesign/frd-205/reload-recovery.md).

**Authorized cancellation child.** Give the reviewed Staff actor explicit cancellation for a current marked correction. The canonical writer and cancellation contend on the same key. Release the account when the original posting or cancellation is confirmed. Older references retain receipt checks. [Banking cancellation](../operations/evidence/frontend-redesign/frd-205/correction-cancellation.md).

**Required evidence.** Affected mounted Admin workflow, relevant role/class/command cases, dense and narrow layouts, and an exact-source visual review; apply the common completion rule.

**Source anchors to inspect.** admin/v2/src/core/navigation-registry.js; admin/v2/src/routes/; admin/v2/src/app-controllers.js

### FRD-206

**Admin Loans**\
**Track:** Admin · **Milestone:** M4\
**Start dependencies:** FRD-200, FRD-015, FRD-017

**Outcome.** An actionable application queue with complete review and outcome.

**Work.** Compose pending queue, relevant player context, terms, approval/decline review, existing obligations and outcome history. Integrate #1118 if still the current owner; link Overview/drawer notices to the exact public application and preserve the real queue count versus display limit.

**Acceptance.** Reviewer/non-reviewer and two-class behavior are correct. A supported decision commits once, clears only the resolved notice, updates detail/list/count and becomes visible to the Player. Stale or already-reviewed applications recover without duplicate actions.

**Loan decision and notice wording.** Preserve selected class and application context while a read-only check resolves an uncertain decision. [Rendered states](../operations/evidence/frontend-redesign/frd-015/purchase-story-and-safe-review.md#admin-selected-class-loan-decision-and-notice-messages).

**Required evidence.** Affected mounted Admin workflow, relevant role/class/command cases, dense and narrow layouts, and an exact-source visual review; apply the common completion rule.

**Source anchors to inspect.** admin/v2/src/core/navigation-registry.js; admin/v2/src/routes/; admin/v2/src/app-controllers.js

### FRD-207

**Admin Contracts**\
**Track:** Admin · **Milestone:** M3\
**Start dependencies:** FRD-200, FRD-015, FRD-016, FRD-017

**Outcome.** Teachers can author supported work, review submissions and confirm outcomes.

**Work.** Cover draft/create/edit, materials, supported text/file/form/quiz/manual modes, audience/location, schedule/deadline, cash/item rewards using canonical Store references, publish/close and submissions/review/revision. Treat mode labels as capabilities to verify. Preserve drafts and class timezone semantics.

**Acceptance.** Every offered submission/reward/audience mode maps to a supported contract. Schedule and deadline agree with Player. Review/reward uses existing authority and does not repeat awards. Story reasoning revisions preserve the original committed choice. Long forms and validation remain usable without clipped footer actions.

**Story review.** The existing Staff review shows the submitted reasoning. A revision request records feedback and returns the explanation for review while preserving the original choice and recorded effects. [Admin evidence](../operations/evidence/frontend-redesign/frd-034/admin-story-review-and-publication.md). The scoped view also shows the recorded scene, question and choice label, and distinguishes a temporary read failure. [Recorded wording](../operations/evidence/frontend-redesign/frd-033/reviewed-story-presentation.md).

**Connected lost submission response child.** Actual guarded Staff reads and writes verify the Player’s original written content, reject a stale review version and confirm the later revision and decision. Pair the installed Staff review with that exact connected Player exercise. [Connected written submission recovery](../operations/evidence/frontend-redesign/frd-108/connected-written-submission-recovery.md).

**Installed review of the connected Player record.** The Staff dialog displays the submitted note and link, then sends the shown microsecond version and original browser request key. The Player sees the returned feedback after an ordinary refresh and reload. [Installed Staff and Player Contract review](../operations/evidence/frontend-redesign/frd-302/paired-written-contract-review.md).

**Staff-reviewed multiple-choice authoring child.** Create exact ordered questions in an eligible draft and show the recorded prompt and selected answer during review. Keep existing modes readable and require an authoritative evaluator before offering new automatic modes. [Mounted Staff and Player multiple-choice Contracts](../operations/evidence/frontend-redesign/frd-302/mounted-manual-choice-authoring.md).

**Changed submission recovery child.** Reload the exact participant evidence in the open review, retain the draft on failure and require the teacher to confirm an action on the latest reviewed version. [Reload a changed submission without losing feedback](../operations/evidence/frontend-redesign/frd-207/reload-submission-preserves-feedback.md).

**Required evidence.** Affected mounted Admin workflow, relevant role/class/command cases, dense and narrow layouts, and an exact-source visual review; apply the common completion rule.

**Source anchors to inspect.** admin/v2/src/core/navigation-registry.js; admin/v2/src/routes/; admin/v2/src/app-controllers.js

### FRD-208

**Admin Business Oversight**\
**Track:** Admin · **Milestone:** M4\
**Start dependencies:** FRD-200, FRD-014, FRD-017

**Outcome.** Teachers can inspect business health and supported operational details.

**Work.** Provide class business list, player/company inspector, workforce, inventory/production, treasury/reports and supported interventions. Make operational constraints and data freshness visible without presenting diagnostic implementation jargon as gameplay.

**Acceptance.** A teacher can trace a blocked operation to its actual supported reason. Lists and detail agree after relevant changes. Commands are offered only when supported and authorized. Personal/company finance and class context remain distinct.

**Store sales.** The existing sales projection transmits decimal strings through the authorized class/business read. The local native SDK and mounted fixture verify adjacent amounts, signed margin and separate currencies. [Scoped Sales evidence](../operations/evidence/frontend-redesign/frd-016/store-receipts.md#exact-business-store-transport-and-compact-checkout).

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

**Current Campaign and emergency review child.** Rank the live class Campaign ahead of optional completed history. Bind emergency disable to the reviewed class, instance and revision, show what stops and keep queued effects distinct. [Current Campaign review](../operations/evidence/frontend-redesign/frd-213/current-campaign-review.md).

**Reversible checkpoint child.** Keep the recorded instant through Pause and Resume. Prevent execution while paused and restore eligibility at the original instant. Show a previously missing time explicitly. [Reversible Campaign checkpoint](../operations/evidence/frontend-redesign/frd-213/reversible-campaign-checkpoint.md).

**Missing checkpoint child.** Review the selected paused Campaign, a future UTC checkpoint and the reason. Persist one audited schedule under the reviewed revision. Keep Resume separate and qualify the resulting protected scheduler and publication journey. [Set a missing Campaign checkpoint](../operations/evidence/frontend-redesign/frd-213/missing-campaign-checkpoint.md).

**Scheduled publication child.** Run the existing scheduler at the saved time through the existing effect worker and verify the same exact bulletin in Staff and Player reads. Record delivery separately. Qualify the corresponding hosted trigger and protected role paths. [Connected local scheduler and publication](../operations/evidence/frontend-redesign/frd-213/scheduled-publication-loopback.md).

**Required evidence.** Affected mounted Admin workflow, relevant role/class/command cases, dense and narrow layouts, and an exact-source visual review; apply the common completion rule.

**Source anchors to inspect.** admin/v2/src/core/navigation-registry.js; admin/v2/src/routes/; admin/v2/src/app-controllers.js

### FRD-214

**Admin News & Event Monitor**\
**Track:** Admin · **Milestone:** M3\
**Start dependencies:** FRD-200, FRD-014, FRD-017, FRD-030

**Outcome.** Teachers can follow event publication, delivery, failure and outcome accurately.

**Work.** Provide timeline/search, event detail, audience and publication/delivery status, failure/retry information and links to supported News, Story, Campaign or Contracts owners. Keep monitoring distinct from authoring; create controls only for real APIs.

**Acceptance.** Scheduled/published/delivered/acknowledged/decided/failed are not collapsed into one success state. Counts and details match selected class and actual records. Unsupported targeted delivery is not promised. Later FRD-034 adds integrated decision/reasoning visibility.

**Class publication.** The current event read establishes publication and does not supply individual delivery, acknowledgement or decision status. [Admin evidence](../operations/evidence/frontend-redesign/frd-034/admin-story-review-and-publication.md).

**Retained event scope child.** Keep the teacher’s selected scope through failed, omitted and restored records. An explicit filter change controls when other loaded records appear. [Local Admin News evidence](../operations/evidence/frontend-redesign/frd-214/retained-event-scope.md).

**Publication review across class changes child.** Preserve the exact opener and reading position in a dense timeline. Retire an outgoing publication read when the selected class changes, including when the new class has a similar visible event. [News publication class handoff](../operations/evidence/frontend-redesign/frd-214/publication-class-handoff.md).

**Failed publication retry child.** Review the exact class and failed publication with the existing reason limits. Distinguish a queued retry from a confirmed publication and an unconfirmed request. Keep the same reviewed request identity during supported recovery and preserve class ownership throughout. [Failed publication retry](../operations/evidence/frontend-redesign/frd-214/failed-publication-retry.md).

**Reopened publication retry child.** Read the original Campaign recovery record by exact actor, class, public effect and request after same-tab reload. Retry only after exact receipt absence, a matching failed attempt and matching reason. Compare the reviewed attempt under the existing worker lock. Verify concurrent recovery, stale generations and a read-only original receipt separately from eventual Player publication. [Reopened publication retry](../operations/evidence/frontend-redesign/frd-214/reopened-publication-retry.md).

**Publication headline availability child.** Use readable descriptions for class News and World events until the exact stored headline can be read. Keep diagnostic keys searchable and in the optional details. Preserve unavailable and stale status, original opener and the existing exact retry. [Publication headline availability](../operations/evidence/frontend-redesign/frd-214/publication-headline-availability.md).

**Server checkpoint timing child.** Show the selected class publication queue, server due and future checkpoint counts, a paused checkpoint and a missing timestamp with their independent read states. Preserve the recorded UTC time. [Server checkpoint timing](../operations/evidence/frontend-redesign/frd-214/server-checkpoint-timing.md).

**Prior disposable gateway cleanup, verified.** The named local fixture was stopped and its containers, volumes and networks are absent. [Two clean local database replays](../operations/evidence/frontend-redesign/frd-400/local-database-replay.md).

**Saved request under a timeline filter child.** Keep the exact unresolved publication request reachable while the timeline hides its bulletin. Check the original receipt and retain the teacher’s filter and focus while the request resolves. [Saved News recovery with timeline filters](../operations/evidence/frontend-redesign/frd-214/filtered-saved-recovery.md).

**Authenticated saved request child.** Reauthenticate locally with the existing MFA flow. Check the original request once after full reload under the retained search. Show the exact UTC instant and retain the source timestamp. [Authenticated saved News recovery](../operations/evidence/frontend-redesign/frd-214/authenticated-saved-recovery.md).

**Required evidence.** Affected mounted Admin workflow, relevant role/class/command cases, dense and narrow layouts, and an exact-source visual review; apply the common completion rule.

**Source anchors to inspect.** admin/v2/src/core/navigation-registry.js; admin/v2/src/routes/; admin/v2/src/app-controllers.js

### FRD-215

**Admin Messages**\
**Track:** Admin · **Milestone:** M4\
**Start dependencies:** FRD-200, FRD-014, FRD-015, FRD-017

**Outcome.** Staff can perform permitted messaging policy, search and moderation workflows.

**Work.** Redesign the actual Admin messaging capabilities discovered in FRD-002: policy, recipient/audience context where applicable, history/search and moderation. Offer staff sending only if its permission and endpoint are verified; do not infer a teacher DM feature from the route name. Preserve allowed historical access and unsupported attachment behavior.

**Acceptance.** Every available action has correct class/recipient/permission context and a real result. Policy changes reconcile the Player composer where supported. Rejected/uncertain operations retain useful context; no private previous-class content leaks on switching.

**Messaging policy save recovery child.** Retain the attempted policy after an unconfirmed reply and check the current class policy with a read. Clear the draft when the current terms match. When they differ, show both and require explicit review against the current terms. [Messaging policy save recovery](../operations/evidence/frontend-redesign/frd-215/policy-save-recovery.md).

**Conversation reply status child.** Use the stored reply setting with the actual disabled, closed and expired conversation states. Preserve authorized review and moderation controls. [Class messaging policy and retained replies](../operations/evidence/frontend-redesign/frd-307/scoped-policy-and-replies.md).

**Unavailable moderation target child.** Retire a rejected review and require a fresh scoped read for the affected controls. Keep the existing class filters and review position, and keep unrelated moderation actions available. [Scoped moderation and messaging focus](../operations/evidence/frontend-redesign/frd-307/scoped-moderation-and-check-focus.md).

**Search before paging child.** Apply the selected class, status and literal authorized terms before looking up the next page. Preserve the existing Staff authority and ordinary browse. Qualify a real match beyond the former window and two distinct, reachable pages. [Admin search before paging](../operations/evidence/frontend-redesign/frd-215/search-before-paging.md).

**Requested filter recovery child.** Keep the accepted query, state and page attached to displayed results. Label older context, prevent mixed offsets and keep exact Retry and focus reachable. [Admin filter recovery](../operations/evidence/frontend-redesign/frd-215/filter-recovery.md).

**Older authorized Staff history child.** Continue retained history beyond the current 100-message window through the existing class and permission owner. Keep search bounded, retain public references and qualify existing moderation controls against an admitted older message. [Older retained Staff history](../operations/evidence/frontend-redesign/frd-215/older-staff-history.md).

**Older search result context child.** Continue the existing Admin search across retained authorized message bodies. A result should open and focus the exact matching public message through the established first or earlier history view. DEP-26 records the required pointer and scope contract.

**Exact retained match child, locally verified.** A Staff body result can open its exact embedded or older message. A missing match leaves the existing conversation available and asks Staff to refresh the search. [Exact retained Staff search](../operations/evidence/frontend-redesign/frd-215/open-retained-search-match.md).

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

**Confirmed save and failed readback child.** Keep exact values confirmed by the current class receipt, retain the latest known save time and fence editing until the existing refresh succeeds. [Confirmed Settings save and readback](../operations/evidence/frontend-redesign/frd-217/confirmed-save-readback.md).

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

**Local Admin reference child, locally verified.** Chromium at 320×568 and WebKit at 1024×540 exercised class selection, exact Player detail, a real Attendance write, the same Player Profile timestamp and one Checking credit. Lost reply, duplicate and foreign-class checks passed. Protected qualification remains open. [Connected paired Attendance](../operations/evidence/frontend-redesign/frd-300/paired-attendance-local.md) · [Active Story arrival](../operations/evidence/frontend-redesign/frd-031/active-story-arrival.md).

**Local Player reference child, locally verified.** Mounted Chromium and WebKit follow the actual selected Market observation into the open review context, receive the real published Story in the same session, open its exact linked choice, save once and reread the original outcome in Chronicle after a full reload. [Connected Player reference](../operations/evidence/frontend-redesign/frd-300/paired-player-local.md).

**Paired exact-source refresh, locally verified.** Chromium and WebKit covered both journeys on `a03ce2b306090a21d67d99620c69c7953a170434`. Staff recovered the original check-in across a full reload. Player inspected the exact chart records through a new tick and an acknowledged Story. Protected qualification remains open. [Full-reload Attendance receipt](../operations/evidence/frontend-redesign/frd-203/full-document-recovery.md) · [Player Market observation access](../operations/evidence/frontend-redesign/frd-024/market-observation-access.md).

**Paired recovery and inspection refresh, locally verified.** The original Attendance and a concurrent end returned the exact winning result in the connected fixtures. Player charts used the exact selected observation through a real price tick and Story. [Ending an unconfirmed Attendance scan](../operations/evidence/frontend-redesign/frd-203/ending-an-unconfirmed-scan.md) · [Player chart inspection](../operations/evidence/frontend-redesign/frd-024/player-chart-inspection.md).

**Required evidence.** Exact-candidate functional receipts, rendered views, state preservation and independent visual review for both surfaces.

### FRD-301

**Qualify entry, class operations and attendance across roles**\
**Track:** Cross-role · **Milestone:** M5\
**Start dependencies:** FRD-100, FRD-102, FRD-115, FRD-200, FRD-201, FRD-202, FRD-203, FRD-219

**Outcome.** A normal class and player can start and use attendance without context mistakes.

**Work.** Exercise supported class/player setup or enrollment, login/arrival, return login, staff class selection, rapid attendance and resulting Player resource/attendance state. Include a second class, rejected/duplicate scan, expired access and supported recovery.

**Acceptance.** The right player receives exactly the supported result. No prior-class data, scanner target or stale response persists after switching. Identity/card/access-code display is coherent. First-session and empty-class states provide useful next actions.

**Two-class full-reload Attendance child, locally verified.** Two synthetic local scopes proved exact attendance, the same Player Profile instant and a single Checking credit. Physical scanning and protected entry still need combined Attendance evidence with enrollment, sign-in and expiry. [Full-reload Attendance receipt](../operations/evidence/frontend-redesign/frd-203/full-document-recovery.md).

**Confirmed end and safe resume child, locally verified.** The accepted Staff end blocked a delayed original and produced zero Student records or credits. A later deliberate new scan posted once and the other class stayed isolated. [Ending an unconfirmed Attendance scan](../operations/evidence/frontend-redesign/frd-203/ending-an-unconfirmed-scan.md).

**Environment-neutral recovery child, locally verified.** The browser uses the existing same-origin authority or its approved direct runtime target. Verification and completion messages report only the confirmed outcome. [Environment-neutral account recovery](../operations/evidence/frontend-redesign/frd-301/environment-neutral-recovery.md).

**Local sign-in response child.** The installed Player can understand and retry a denied or interrupted sign-in. The server’s existing session cleanup remains the authority. Ordinary local credentials, return and class handoff passed separately. Required Arrival passes locally. Protected entry and Arrival still need acceptance. [Required first-session Arrival](../operations/evidence/frontend-redesign/frd-301/required-first-session-arrival.md). [Ordinary Player entry and Account](../operations/evidence/frontend-redesign/frd-301/ordinary-player-entry.md) · [Player sign-in recovery](../operations/evidence/frontend-redesign/frd-301/player-sign-in-recovery.md).

**Required evidence.** Connected two-class ordinary-entry and attendance journeys, with safe synthetic fixtures and real authoritative outcomes.

### FRD-302

**Qualify the complete Contracts and feedback lifecycle**\
**Track:** Cross-role · **Milestone:** M5\
**Start dependencies:** FRD-108, FRD-113, FRD-207

**Outcome.** A teacher-authored task reaches the student and produces the correct review outcome.

**Work.** Exercise every in-scope supported material/submission/reward/audience mode through author → publish/schedule → Player discovery → submission → review/revision → final result. Use representative combinations rather than an unnecessary Cartesian product.

**Acceptance.** Deadlines/timezones and canonical reward items agree. Drafts recover from errors. Real accepted submissions and reviews update all relevant views. Retry/revision cannot duplicate rewards or story effects. Missing modes remain explicit dependencies, never fictional completion.

**Written submission recovery child.** The installed Player recovers the recorded submission without repeating it. Installed Staff requests a revision and approves the final version against that exact submitted record. Wider supported modes and protected entry remain required. [Installed Staff and Player Contract review](../operations/evidence/frontend-redesign/frd-302/paired-written-contract-review.md). [Connected written submission recovery](../operations/evidence/frontend-redesign/frd-108/connected-written-submission-recovery.md).

**Installed scheduling and original reward child.** Staff schedules the same assignment the Player can accept after its scheduled publication. The reviewed submission completes and a separately confirmed cash issuance posts once to the correct Checking account. The original issuance replay retains the same ledger and hold. [Installed Contract scheduling and reward](../operations/evidence/frontend-redesign/frd-302/installed-authoring-and-reward.md).

**Installed configured Store reward child.** Use the existing item issuance for a reviewed written assignment and link the exact receipt to Player Inventory. The mounted follow-up qualifies the item-only and mixed authoring path through the same owner. [Mounted Staff and Player reward journey](../operations/evidence/frontend-redesign/frd-302/mounted-item-reward-authoring.md). [Installed item reward and Inventory](../operations/evidence/frontend-redesign/frd-302/installed-item-reward.md).

**Mounted Staff item reward authoring child.** Create, edit and publish item-only and mixed plans from exact scoped Store choices. Retain untouched terms and support deliberate clearing. Require one item grant and the exact optional Checking credit after written approval. [Mounted Staff and Player reward journey](../operations/evidence/frontend-redesign/frd-302/mounted-item-reward-authoring.md).

**Mounted multiple-choice child.** Pair Staff draft and publication, exact Player answers and optional context, Staff revision and approval, and the reloaded Player receipt with the scoped native owner. [Mounted Staff and Player multiple-choice Contracts](../operations/evidence/frontend-redesign/frd-302/mounted-manual-choice-authoring.md).

**Completed written receipt retention child.** One canonical Staff approval remains readable on Player at and after expiry through the same authorized response and feedback. Eligibility and kept records have separate read semantics. [Completed written receipt after expiry](../operations/evidence/frontend-redesign/frd-108/completed-written-receipt-after-expiry.md).

**Older written and typed-choice receipt child.** Qualify the actual completed records through the existing scoped read, including exact stored wording and stable ordering across a page boundary. [Older completed Contract receipts](../operations/evidence/frontend-redesign/frd-108/older-completed-receipts.md).

**Required evidence.** Connected Admin/Player journey evidence, authoritative receipt and mounted difficult-state checks.

### FRD-303

**Qualify loans, notifications and finance across roles**\
**Track:** Cross-role · **Milestone:** M5\
**Start dependencies:** FRD-104, FRD-105, FRD-106, FRD-107, FRD-204, FRD-205, FRD-206

**Outcome.** Financial actions and teacher reviews stay consistent across both applications.

**Work.** Exercise Player application → real Admin notice/queue → review → Player outcome and supported repayment. Also exercise a market update during trade review and subsequent holdings/account reconciliation. Include a non-reviewer and another class.

**Acceptance.** Only the resolved review notice clears. Cash/holdings change through authority; quote updates preserve reviewed terms. Pending/uncertain responses do not create duplicate results. Notification display limits do not falsify exact counts.

**Paired loan notice and repayment child, locally verified.** The Student applies, Staff opens and decides the same pending application, and the original Student posts one scoped repayment and reads its stored receipt. [Paired loan notice and repayment](../operations/evidence/frontend-redesign/frd-303/paired-loan-notice-and-repayment.md).

**Required evidence.** Connected financial and review receipts plus UI state-preservation and scope-denial cases.

### FRD-304

**Qualify Store, inventory, crafting and progression across roles**\
**Track:** Cross-role · **Milestone:** M5\
**Start dependencies:** FRD-110, FRD-111, FRD-113, FRD-116, FRD-209, FRD-210, FRD-212, FRD-216

**Outcome.** Catalog configuration, paid inputs and gameplay results agree end to end.

**Work.** Use a freshly provisioned ordinary supported class for Admin catalog/recipe context → Player paid purchase → correct inventory identity → crafting start/claim → output/progression → Admin inspection. Add redemption/fulfillment where supported. Coordinate #1114 and its separate existing-class impact scope.

**Acceptance.** Paid receipt, canonical item, consumed input, produced output and award agree. Replay gives one economic result. UI updates without manual page reload. A new-class fix is not claimed to backfill existing classes; any required historical repair remains with its separate owner.

**Exact same-settlement child, locally verified.** One real same-currency checkout reconciles Buyer holdings and Staff Sales. A same-key replay leaves the original posting unchanged. [Paired Business Store checkout](../operations/evidence/frontend-redesign/frd-304/paired-business-store-checkout.md).

**Required evidence.** Real positive-price ordinary-path evidence and corresponding Player/Admin visible values.

### FRD-305

**Qualify business production and Marketplace oversight**\
**Track:** Cross-role · **Milestone:** M5\
**Start dependencies:** FRD-109, FRD-112, FRD-113, FRD-208, FRD-211, FRD-212

**Outcome.** Business operations, trading and supported interventions form a coherent economic flow.

**Work.** Exercise supported business funding/procurement → workforce/equipment requirements → manufacturing queue/normal completion → output → offer/listing/sale → settlement, then a supported dispute path where applicable. Inspect matching Admin oversight and logs. Coordinate timed-service and refund dependencies.

**Acceptance.** Background outcomes become visible without erasing work. Personal/business funds and available/reserved stock remain distinct. Authority owns all results; direct test-only completion calls are not normal-path proof. A refund cannot bypass canonical custody or invent a policy.

**Required evidence.** Connected normal worker/transaction receipts with both application views and relevant replay/recovery cases.

### FRD-306

**Qualify teacher events, Player decisions and Chronicle**\
**Track:** Cross-role · **Milestone:** M5\
**Start dependencies:** FRD-023, FRD-031, FRD-032, FRD-033, FRD-034, FRD-035, FRD-103, FRD-108, FRD-207, FRD-213, FRD-214

**Outcome.** An event reaches an active player, produces a real choice and remains inspectable.

**Work.** Use the supported event owner to publish/deliver → queue during another action → inspect → choose/reason → confirm → reload/replay → teacher review. Exercise duplicate/missed delivery, narrative prerequisites, expired option, media failure and backlog pagination.

**Acceptance.** Delivery, acknowledgement and decision are distinct. One choice produces one committed result. Reasoning revision and presentation replay do not reapply effects. Hidden branches/other-player records stay inaccessible. World/news/market links make only supported causal claims.

**Required evidence.** Exact-source teacher-to-player connected journey, durable records and browser interruption/reconnect evidence.

### FRD-307

**Qualify friendship, messaging and supported staff controls**\
**Track:** Cross-role · **Milestone:** M5\
**Start dependencies:** FRD-114, FRD-215, FRD-217

**Outcome.** Communication and staff policy behave correctly with history and changing access.

**Work.** Exercise two-player friendship request/accept → send/reply → history → removal → disabled composer. Exercise authorized Admin policy/search/moderation actually supported, plus class changes, stale sends and failed sends. Test attachments only to their real supported scope.

**Acceptance.** History remains readable where allowed, unsupported replies are blocked by both honest UI and server authority, and accepted sends appear once. Drafts recover from network failures. Staff actions do not expose another class or imply unsupported teacher chat capability.

**Two-Player messaging policy child.** Pair a permitted Staff save with two Players’ native friendship, admitted or denied sends, retained history and class handoff. [Class messaging policy and retained replies](../operations/evidence/frontend-redesign/frd-307/scoped-policy-and-replies.md).

**Mounted moderation and retained histories child.** Hide and restore the same saved message through the existing Staff review and verify each Player’s independently read history. Qualify stale and foreign target denials and the retained moderation action receipt. [Scoped moderation and messaging focus](../operations/evidence/frontend-redesign/frd-307/scoped-moderation-and-check-focus.md).

**Shared conversation search child.** Find the exact stored message in the owning Staff search and require both Players’ searches to exclude its hidden text. Verify the same moderated public record in both Players’ exact authorized histories and deny nonparticipants. [Shared search and moderation visibility](../operations/evidence/frontend-redesign/frd-307/shared-conversation-search.md).

**Paired older conversation history child.** Read the same retained earlier message from both Players and the owning Staff member. Use the existing hide and restore action and verify each participant’s exact moderated and restored older history. [Paired older conversation history](../operations/evidence/frontend-redesign/frd-307/paired-older-history.md).

**Required evidence.** Two-student mounted flow with applicable Admin policy/permission cases and existing friendship backend regression evidence.

### FRD-310

**Complete responsive, keyboard and accessibility acceptance**\
**Track:** Shared · **Milestone:** M5\
**Start dependencies:** FRD-011, FRD-015, FRD-017

**Additional closure dependencies:** FRD-117, FRD-219. Independent work may start before these close; parent acceptance must include them.

**Outcome.** Both applications remain usable across the supported layout and input matrix.

**Work.** Apply the viewport/content-state matrix to every route family and changed shared component. Check actual browser zoom/text enlargement, keyboard-only navigation, focus, semantics, contrast, reduced motion and reachable actions. Inspect required content and controls inside modals/drawers as well as the page.

**Acceptance.** No unexplained clipping, collisions, hidden actions or ordinary document overflow remains. Wide data/map regions have intentional local scrolling or alternatives. Resize and enlargement preserve context. Findings have exact task/component owners and are resolved before their route is accepted.

**Required evidence.** Browser/layout matrix with reviewed defects and resolutions for Player and Admin; automated checks complement manual inspection.

### FRD-311

**Accept visual baselines for all route families**\
**Track:** Shared · **Milestone:** M5\
**Start dependencies:** FRD-003, FRD-005, FRD-010, FRD-011

**Additional closure dependencies:** FRD-300. Independent work may start before these close; parent acceptance must include them.

**Outcome.** Visual quality is judged and protected across the complete Admin and Player scope.

**Work.** Review each completed route family and global state using realistic content. Correct hierarchy, typography, density, spacing, alignment, art crops, chart clarity and button prominence. Capture baselines in a consistent environment; record reviewer and candidate revision. Execute only when the corresponding route tasks are implemented in the candidate.

**Acceptance.** Every one of the 34 route rows and the required global views links to visual/layout evidence. A baseline is not accepted merely because screenshots match. No automatic blanket baseline regeneration hides a regression. User approval is recorded only when actually given.

**Required evidence.** Approved-by-named-reviewer baseline index, image comparisons and documented intentional differences.

### FRD-312

**Qualify failures, uncertain writes and context changes**\
**Track:** Shared · **Milestone:** M5\
**Start dependencies:** FRD-023, FRD-015, FRD-100, FRD-200

**Outcome.** Failures do not lose work, mix classes or fabricate economic success.

**Work.** Use representative affected routes to exercise slow/failed/partial reads, offline/reconnect, 429, expiry/revocation, stale response, uncertain write, double activation and render failure. Keep valid data visible with an appropriate status. Expand only where a distinct behavior or required gate needs evidence.

**Acceptance.** Safe retries reconcile through authoritative state. Committed success survives failed follow-up reads. A failed panel does not collapse the entire application. Class/session transitions dispose old state and cannot retarget commands. Required existing auth and idempotency checks remain intact.

**Required evidence.** Focused fault cases, mounted interaction evidence and recorded pass/blocked/fail distinctions.

### FRD-313

**Measure frontend responsiveness and request budgets**\
**Track:** Shared · **Milestone:** M5\
**Start dependencies:** FRD-023, FRD-024, FRD-104, FRD-204

**Outcome.** Live information stays efficient at realistic classroom usage.

**Work.** Measure baseline/candidate request rate and bytes, duplicate reads/connections, update work, interaction responsiveness and memory/listener growth through repeated route/context changes. Use representative class data and realistic tick cadence. Coordinate broader mixed economic load with its existing owner rather than duplicating backend capacity work.

**Acceptance.** Market ticks do not refetch whole pages/history or redraw unrelated nodes. Idle/hidden/off-route behavior is bounded. No accumulating listeners or reconnect storm is observed. Record measured budgets and tested limits; do not invent universal latency, capacity or egress claims.

**Required evidence.** Comparable network/performance traces and results at the declared workload, with regression thresholds recorded from evidence.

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

**Local archive and replay preconditions.** Both browser apps and all extracted Edge roots are checked from the same local source. Two clean local database resets match the exact migration ledger and runtime catalog. [Local release archive verification](../operations/evidence/frontend-redesign/frd-400/local-release-archives.md) · [Two clean local database replays](../operations/evidence/frontend-redesign/frd-400/local-database-replay.md).

**Joined local candidate rehearsal.** The current Admin, Player and Edge sources share one verified candidate and its extracted archive suite. Protected artifact identity and rollback qualification remain part of release acceptance. [Integrated local candidate checks](../operations/evidence/frontend-redesign/frd-400/integrated-connected-candidate.md).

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

### UI text acceptance for existing tasks

Apply the [UI text audit](econovaria-frontend-redesign-ui-text-audit-v1.md) before closing affected route, shared-component and release tasks. It covers all 16 Player routes, all 18 Admin routes and shared entry, recovery, MFA, class selection, first use, navigation, help, dialogs, notices and session transitions. Reconcile each finding against the current presentation owner and review applicable states that the source audit did not capture.

- FRD-002 and FRD-016 map wording to route, role, state and source. Use familiar in-game actions for Player and clear class, affected player and consequences for Admin. Keep accurate economics terms, amounts, currencies and timing.
- FRD-010, FRD-015 and FRD-312 cover supported controls and feedback, including pending, completed, rejected and unconfirmed writes, loaded-empty and unavailable reads, permission and setup differences, and last-loaded values. Recovery text must point to a supported safe action and must never encourage repeating an uncertain economic effect.
- FRD-030–035 and FRD-306 verify Story briefing, choice, confirmed result and Chronicle wording together. The copy must match actual consequences, costs, rewards and revision permissions.
- FRD-100–117 and FRD-200–219 apply the same review to all rendered headings, navigation, controls, hints, validation, confirmations, chart units, tooltips, notices, dialogs, accessible names and announcements, and relevant empty, unavailable and recovery states.
- FRD-300, FRD-310–312 and FRD-315 verify the exact rendered wording with a mounted route and consequential workflow per role, responsive and enlarged text, keyboard, focus and accessible names. Retain valid existing evidence. Record confirmed gaps under the owning task and prevent unresolved high-risk wording from closing the applicable task.
- FRD-401 verifies the reviewed wording in the exact protected candidate with a signed-in Player flow and a signed-in Admin flow. A misleading action, outcome, permission, charge or class scope is a release acceptance failure.

Record the audit revision, current source and task, before-and-after wording, rendered states and test or visual evidence. Keep internal IDs, event bindings, contracts and safe diagnostic references intact as presentation changes.

### 11.1 Common completion rule

For each route/component/workflow:

- Every in-scope action is discoverable, connected to the correct supported contract and permission, and mapped in the inventory.
- Loading, empty, partial, stale, unavailable, denied, pending, rejected, uncertain and successful states are handled where applicable.
- Realistic content and required controls fit the supported size/enlargement cases; keyboard, focus, scroll and resize behavior work.
- Data updates preserve unrelated nodes and UI/command state. Context changes reject retired responses/subscriptions.
- Authoritative outcomes are shown accurately. Retries cannot invent or repeat economic effects. Affected frontend text passes the rendered checks above.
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
| Visual and wording | Reviewed composition, hierarchy, art, density, spacing, precise copy and accessibility labels with recorded corrections |
| Integration | Real related Player/Admin views agree after the operation |
| Staging | Exact candidate/source/artifact/configuration against the intended integrated environment |
| Production | `release/production` remains `196b88e6dec9fc951ae0e690fe96057d67bf7bf5`. The separately held December release scope is documented in #1120 and #1141. The existing Stock scheduler release trigger remains in place. The redesign stays outside the frozen application candidate. |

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
| DEP-01 | Paid canonical Store ingredient identity; existing #1114 | FRD-110/111/209/210/304 | Open draft #1114 at `807386bfe810fe13884a420386e5ec55f569fa52`. Coordinate its new-class fix; assess existing classes separately. |
| DEP-02 | Actual pending-loan notices; existing #1118 | FRD-201/206/303 | [Loan-notice PR #1118](https://github.com/kohnerbouchard-star/Student-Profile/pull/1118) merged as `e4ec18b02278c61793ad27fa85031db2d5ce89e9` from exact `96c80435efded35eb26304091740f9c913c00524` after 106 checks. Its authoritative count, bounded list and exact Loans action are on main. Independent Overview notice refresh and hosted acceptance remain in their subsequent scopes. [Two-screen staging checkpoint](../operations/evidence/frontend-redesign/frd-401/market-and-overview-staging-checkpoint.md). |
| DEP-03 | Generic FX/workforce freshness; existing queue B3 | FRD-014/106/109/208 | Existing draft #1122 at `48e4db551067dc451dedc1995f3e9e56a81662e0`. Its runtime is in the local candidate through `644617355a3538d4aafa3202e13ec86dca506125`. Draft merge and hosted qualification remain with the existing owner. The existing exact owner passed a detached local rehearsal on the shared controls candidate without changing the owner runtime files. Freshness and exact-head CI still require the actual main base. [Two-screen staging checkpoint](../operations/evidence/frontend-redesign/frd-401/market-and-overview-staging-checkpoint.md). The same rehearsed owner tree now has verified main ancestry at `488bd21efef7d3288aa2703b9653265071a97fcf`. The path lock and roster equivalence passed. The sequenced exact FX source on the expected loan and Checking heads passed full repository, full Player, roster, authority and 32 Chromium checks. [Two-screen staging checkpoint](../operations/evidence/frontend-redesign/frd-401/market-and-overview-staging-checkpoint.md). |
| DEP-04 | Exact Banking DTO decimals; existing queue C2 | FRD-016/106/205/303 | Merged #1084 covers quote/display precision. Draft #1129 at `327f28dc870c93b3e70e17f7f20a73898fe709b2` owns the Player exact account read and is integrated locally through `9d49cc99d3590d46576f29a066dc01fbcdbc2db4`. The paired Admin posted read is integrated locally through `9eeae5e20c5a8d2bd114793935165aa1cee5c61c`. Hosted authority and broader route formatting remain open. The existing exact balance owner now has a local 26-path rehearsal on the controls candidate with matched decimal projection and form controls. Its exact eligible CI and protected projection remain open. [Two-screen staging checkpoint](../operations/evidence/frontend-redesign/frd-401/market-and-overview-staging-checkpoint.md). The same rehearsed owner tree now has verified main ancestry at `906ad99e157606c22c4ab9f5c58933d1f000a4ef`. The path lock and roster equivalence passed. The exact eligible Checking rehearsal passed the CI-pinned Deno 2.9.3 focused format and typecheck commands. [Two-screen staging checkpoint](../operations/evidence/frontend-redesign/frd-401/market-and-overview-staging-checkpoint.md). [Exact Checking PR #1129](https://github.com/kohnerbouchard-star/Student-Profile/pull/1129) is now in GitHub CI at `05c37d3da5cd2b4cc4ce10939fb275ff28092892` with the unchanged verified rehearsal tree on actual notices main. [Exact Checking PR #1129](https://github.com/kohnerbouchard-star/Student-Profile/pull/1129) is now on main as `88ab192b4dee0a9487da9e8aef64da8879518251` from the exact verified Checking source. Protected integration still needs the paired release. [Two-screen staging checkpoint](../operations/evidence/frontend-redesign/frd-401/market-and-overview-staging-checkpoint.md#source-reviews-and-stock-owner). |
| DEP-05 | Skill benefit availability/consumers; existing queue B7 | FRD-116/216/304 | Prevent misleading spending; preserve earned history; do not invent benefits. |
| DEP-06 | Campaign audience support; existing queue B6 | FRD-030/034/213/214/306 | Draft #1124 at `69507c3b26cfb0ab2538b4f7fe702ffa3badf2ca` owns supported audience checks through delivery. Qualify recipients, exclusions and supported effect kinds on that source. |
| DEP-07 | Timed services/callers and outcome observability; queue B2/B4 | FRD-109/208/209/305/313 | Drafts #1121 and #1123 own fairness and durable observations. Bind UI state to confirmed worker outcomes. |
| DEP-08 | Historical thread reply availability; queue C3 | FRD-114/215/307 | Preserve history, reflect current friendship and retain server denial. [#1127](https://github.com/kohnerbouchard-star/Student-Profile/pull/1127) owns the exact read projection used on the local candidate. Protected scope and owner merge remain open. [Class messaging policy and retained replies](../operations/evidence/frontend-redesign/frd-307/scoped-policy-and-replies.md). |
| DEP-09 | Canonical funded-dispute refund; queue B8 | FRD-112/211/305 | Reuse correction owner; no frontend inventory writer. |
| DEP-10 | Existing production release, exact-source gates and recovery | FRD-400–403 | Merged #1120 and #1141 reconcile the separate frozen December candidate and its protected database operation. The redesign requires its own exact artifact and protected approval. Its recorded approval and publication hold apply to its own source. The redesign has matched local migration replay and standalone archive evidence. Protected acceptance and production promotion remain separate requirements. [Two clean local database replays](../operations/evidence/frontend-redesign/frd-400/local-database-replay.md) · [Local release archive verification](../operations/evidence/frontend-redesign/frd-400/local-release-archives.md). The current local candidate also has a joined source and repeatable archive receipt. [Integrated local candidate checks](../operations/evidence/frontend-redesign/frd-400/integrated-connected-candidate.md). The next joined candidate also passed its local integrated archive checks. [Joined Player entry and Admin News release checks](../operations/evidence/frontend-redesign/frd-400/entry-contract-news-candidate.md). The joined native-flow sources and local package are recorded with exact hashes. Protected classroom qualification remains. [Joined native journeys candidate](../operations/evidence/frontend-redesign/frd-400/ordinary-journeys-candidate.md). The release seal and the deployment adapter are separate. Existing protected workflow and clean preview evidence identify different database targets. Record one approved pair and deployed byte identity before protected browser acceptance. [Two-screen staging checkpoint](../operations/evidence/frontend-redesign/frd-401/market-and-overview-staging-checkpoint.md). The newest scoped local archive attempt correctly refused three inherited production-bound browser recovery entries. Carry existing environment-neutral recovery code before repeating the exact archive and approved staging pair. [Two-screen staging checkpoint](../operations/evidence/frontend-redesign/frd-401/market-and-overview-staging-checkpoint.md). The bounded 476-file build now passes through the existing neutral auth and Edge packaging sources. The verified artifact rehearsal is local and remains separate from the protected deployment. [Two-screen staging checkpoint](../operations/evidence/frontend-redesign/frd-401/market-and-overview-staging-checkpoint.md). Unmerged #1142 still targets production mode in the staging project. Keep the Preview verifier separate from release completion until protected artifact, restore and role gates are met. [Paired review and exact evidence](../operations/evidence/frontend-redesign/frd-401/paired-review-dec15.md). The newer #1142 adds custody controls but still retires the current scheduler trigger and targets production mode. Preserve the trigger and require the staging-scoped credential, sealed delivery and protected recovery evidence. [Joined classroom evidence](../operations/evidence/frontend-redesign/frd-401/paired-review-dec15.md#joined-classroom-runs-on-december-15). |
| DEP-11 | Authorized update admission/public IDs/handover | FRD-021–023 | Compact authenticated polling verified. Preserve the existing committed stock publisher and qualify private Player/Staff admission, opaque class/public asset references, stock-only snapshot handover, revocation and bounded fallback. [Publisher evidence](../operations/evidence/frontend-redesign/frd-021/market-admission-and-cadence.md). The local Admin selected read and Player reconnect windows are verified. Protected private admission, staged latency and classroom request volume remain open. [Market history refresh and recovery](../operations/evidence/frontend-redesign/frd-024/market-history-refresh-recovery.md). The committed per-class observation revision and role scopes are locally verified. Qualify class admission, public ticker payloads and a consistent before-and-after handover for the matching private transport. [Committed Market checkpoint](../operations/evidence/frontend-redesign/frd-021/stock-observation-checkpoint.md). The actual runner has a disabled-by-default single-class preview. Establish real provider admission, credential validity, isolation and measured costs before wiring browser use. [Private Market preview](../operations/evidence/frontend-redesign/frd-021/private-stock-preview.md). A local role-isolated rollback probe, real Data API denial and both-role snapshot bracket passed. Confirm the managed service can assume only the intended receiver role and prove issuer, expiry, revocation and actual hosted costs. [Scoped snapshots and receiving policy](../operations/evidence/frontend-redesign/frd-021/private-market-admission-prerequisite.md). A real local provider socket proved private delivery, reader permissions, token expiry and when revocation takes effect. The fixture schema grant and signing authority were local. Protected provider access and actual browser handover remain open. [Local private Market connection](../operations/evidence/frontend-redesign/frd-021/local-market-socket.md). |
| DEP-12 | Durable Chronicle/history/effect reads | FRD-030/033/034/306 | Scoped histories cover saved choices, pending first choices, delivery, cash and route effects. The Seed owner archives rather than removes a class Contract with saved Story choices. Both roles link a qualified delivery to the exact saved or pending Contract. Canonical queued and included FX detail is implemented locally. The existing World receipt FK is included in the verified class-deletion review and exact graph. Location receipts preserve the exact applied status and current-state check. The existing public News owners share the safe bulletin identity and Chronicle links the exact posting in both roles. Player News continuation and protected qualification remain open. [Market bulletin evidence](../operations/evidence/frontend-redesign/frd-033/story-market-bulletins.md). [Location receipts](../operations/evidence/frontend-redesign/frd-033/story-world-location-chronicle.md). [Class deletion](../operations/evidence/frontend-redesign/frd-033/story-route-purge-qualification.md). [FX evidence](../operations/evidence/frontend-redesign/frd-033/story-fx-chronicle.md). [Linked choices](../operations/evidence/frontend-redesign/frd-033/story-delivery-contract-links.md). [Retention](../operations/evidence/frontend-redesign/frd-033/story-choice-retention.md) · [Pending](../operations/evidence/frontend-redesign/frd-033/story-pending-choices.md). |
| DEP-13 | Active Story delivery and presentation/choice metadata | FRD-030–035/306 | Explicit real delivery and owner mapping; no Campaign capability by implication. |
| DEP-14 | Usable browser/visual execution environment | FRD-005/300/310/311/401 | Pinned local Chromium fixtures, screenshot comparison and sampled actual 200% page zoom are usable. The owner confirmed laptop, tablet and phone coverage. Browser and OS support policy, inputs and representative device/browser coverage await qualification. [FRD-005](../operations/evidence/frontend-redesign/frd-005/README.md) · [Zoom receipt](../operations/evidence/frontend-redesign/frd-010/native-zoom.md). |
| DEP-15 | Legacy Admin persistence IDs in installed class, roster, Market, Store and Contracts adapters | FRD-013/016/200/202/204/207/209/210/219/300/301/304/306 where affected | Introduce compatible public references through the scoped source owners before expanding deep links. [Admin compatibility review](../operations/evidence/frontend-redesign/frd-006/admin-compatibility.md#existing-browser-reference-boundaries). |
| DEP-16 | Full-range Business Stockroom decimal transport | FRD-016/109/208/305 | Exact Player read implemented locally in migration `20261210031811`. Both mounted views, fully migrated native SQL and real local PostgREST preserved the stored maximum, with existing #1128 scoped lint passing. Hosted transport and protected staged browser parity remain open. [Stockroom receipt](../operations/evidence/frontend-redesign/frd-016/stockroom-unit-cost.md#local-postgrest-transport). |
| DEP-17 | Player read of the authoritative Attendance instant | FRD-016/115/203/301 | The existing session and Attendance owners supply the class-day record and a separate supplemental check-in for a stored date that differs. The local two-class Staff/Player journey verified clocks, rewards, replay and actor isolation through real PostgREST. Protected staged sessions and physical scanner qualification remain open. [Attendance receipt](../operations/evidence/frontend-redesign/frd-016/attendance-time.md#two-class-local-postgrest-and-date-boundary). The connected Staff and Player class-day reads agree across a timezone boundary. The single monetary credit follows the exact attendance record. [Connected class-date Attendance](../operations/evidence/frontend-redesign/frd-203/connected-class-day-correction.md). |
| DEP-18 | Full-range Market price, capitalization and history transport | FRD-016/020/024/104/204/304 | Existing Admin Market and Stock Market Player owners add exact read fields at `d7d315513f18ce7ae8e927a77a3b3f258fd0b2a7`. Native PostgreSQL, real local PostgREST and the frozen SDK preserve full-range values, listing identity and hot and cold rows. Both role browsers verify the applicable local presentations. The active selected-history read and separate chart publication now agree with a native scoped observation. Protected staged role parity and the chosen authorized live adapter remain open. [Active Market history](../operations/evidence/frontend-redesign/frd-020/active-market-history.md). [Local receipt](../operations/evidence/frontend-redesign/frd-016/market-values.md#additive-exact-reads-and-local-postgrest-verification). The bounded Player-specific existing read projection passed real PostgreSQL/PostgREST and mounted Chromium/WebKit with exact adjacent extremes on the 476 migration set. Admin and aggregate views retain separate acceptance. [Two-screen staging checkpoint](../operations/evidence/frontend-redesign/frd-401/market-and-overview-staging-checkpoint.md). The isolated Player exact-read scope is published in [Stock precision PR #1136](https://github.com/kohnerbouchard-star/Student-Profile/pull/1136) at `577a0c747fe6aea5161282f9f6a1824d5bfb955f` with Deno 2.9.3, exact roster and 476-file source checks ahead of CI. [Stock source review and release gate](../operations/evidence/frontend-redesign/frd-401/market-and-overview-staging-checkpoint.md#independent-stock-precision-and-the-scheduler-hold). |
| DEP-19 | Player Portfolio full-range position and valuation transport | FRD-016/105/304 | Implemented locally in the existing Portfolio reads at `0f94370c8fba75675a45c70c3ff2a9b3515af786`. Frozen SDK reads of existing PostgreSQL positions and native PostgREST preserve adjacent values, signed results, Business basis and per-currency totals. Both mounted compact profiles render supplied exact values. Banking owns available cash. The frozen replay adapter passed and all 477 migrations were enumerated. The latest bounded pings and isolated Docker preflight timed out before creating resources or applying a migration. Both contexts share the same unresponsive API endpoint. Protected role/device qualification remains open. [Native and mounted receipt](../operations/evidence/frontend-redesign/frd-016/portfolio-values.md#exact-scoped-positions-and-per-currency-valuations) · [Replay preflight](../operations/evidence/frontend-redesign/frd-016/portfolio-values.md#engine-follow-up-after-docker-was-reported-back-up). The subsequent `_ping` and `/version` requests received zero bytes. The isolated replay again applied zero migrations. The Docker-backed baseline recorded all 480 migration versions and passed native Portfolio inspection. Docker stopped responding before the clean 481-version replay or lint. The connected Portfolio SDK probe remains open. [Engine recovery](../operations/evidence/frontend-redesign/frd-016/portfolio-values.md#engine-recovery-through-the-local-raw-socket). Reattempt after the reported Desktop restart could not connect to the Engine. The final 488-version candidate is prepared. The final Engine retry, clean replay, lint and Portfolio HTTP requirements are recorded. [Candidate limits](../operations/evidence/frontend-redesign/frd-033/story-route-purge-qualification.md#local-verification). [Latest preflight](../operations/evidence/frontend-redesign/frd-033/story-delivery-contract-links.md#local-gates-and-docker-replay). The exact 489-version candidate prepared. The latest follow-up after Desktop returned still failed at Engine preflight. [Current replay record](../operations/evidence/frontend-redesign/frd-103/news-feed-and-dashboard-link.md#candidate-gates-and-limits). The 14:38 Asia/Seoul elevated check returned Engine refusal, confirmed the raw socket absent and applied zero migrations. [Latest Docker preflight](../operations/evidence/frontend-redesign/frd-016/portfolio-values.md#engine-preflight-following-the-latest-desktop-report). On 12 December, the isolated Docker replay applied all 494 versions. Native SQL and the real gateway Portfolio read passed. The pinned #1128 context-aware lint passed locally, while standard lint reported the known temporary-relation context error. Protected role/device qualification and the canonical CI gate remain open. [494-version Docker evidence](../operations/evidence/frontend-redesign/frd-016/portfolio-values.md#clean-494-version-docker-replay-and-connected-portfolio). |
| DEP-20 | Store receipt original instant and full-range recorded money transport | FRD-016/111/208/304 | Existing funded Business quote, settlement and Buyer receipt operations preserve exact units locally through original RPC representations. Default and time-only profiles remain compatible. Native replay and both compact roles are verified with separate fixtures. Staff supervision already preserves exact sales text in SQL. Fresh exact economic settlement, protected runtime and a connected same-settlement role check remain open. The separate catalog and seller Workspace reads still need their own full-range price check. [Exact money and scope](../operations/evidence/frontend-redesign/frd-016/store-receipts.md#exact-business-store-transport-and-compact-checkout). |
| DEP-21 | Attendance receipt recovery after full-document reload | FRD-203/300/301 | The existing scoped Attendance owner can return the recorded original or end a pending request with a durable same-key transaction fence. Both orderings, a rollback and the delayed writer are locally qualified. Full replay, protected session and physical scanner proof remain open. [Full-reload Attendance receipt](../operations/evidence/frontend-redesign/frd-203/full-document-recovery.md) · [Ending an unconfirmed Attendance scan](../operations/evidence/frontend-redesign/frd-203/ending-an-unconfirmed-scan.md) · [Scan recovery handoff](../operations/evidence/frontend-redesign/frd-203/full-document-recovery-handoff.md). |
| DEP-22 | Authoritative Market listing-period close | FRD-016/024/104/204 | The existing Stock Runtime seals ended windows locally. Exact same-class close, explicit empty, incomplete, missing and failed reads are separate. The prior window follows the class calendar and retains its record across raw retention. Both existing chart owners render it on the tested local candidate. Two clean local database replays passed. The existing standard lint finding and matching protected qualification remain open. [Two clean local database replays](../operations/evidence/frontend-redesign/frd-400/local-database-replay.md). [Previous trading-session close](../operations/evidence/frontend-redesign/frd-024/market-previous-session-close.md). The bounded Player-only projection `7ebd82c63e5de08a63ae92918ee0024a40bd7bf0` was integrated into `ac57dc5dfa2ea9677a4b52fea76f0dc7f23dc622`. The exact native receipt and isolated permission-denial recovery passed phone Chromium and short-laptop WebKit; hosted scheduler cadence and Admin/Dashboard parity keep their own gates. [Exact prior-session and paired source](../operations/evidence/frontend-redesign/frd-401/market-and-overview-staging-checkpoint.md#paired-source-with-prior-session-close). The independent Stock owner capsule has exact local commit `7bec1cfd46f7157057f29b223125a072a0c7541f`. It can enter source review independently. The exact paired Player route still needs the finance and route owners. [Two-screen staging checkpoint](../operations/evidence/frontend-redesign/frd-401/market-and-overview-staging-checkpoint.md#source-reviews-and-stock-owner). The existing main-push scheduler release matches the orchestrator files and wiring test and deploys and configures production. Keep that change off main until the source and staging review can proceed through an approved release path consistent with the production hold. The 479-file tree also requires its own approval instead of the existing frozen 476-file suffix authority. [Current source and release checks](../operations/evidence/frontend-redesign/frd-401/market-and-overview-staging-checkpoint.md#admin-reconciliation-and-disposable-lint). The full preserved draft-quality source is locally anchored at `ef4dd5dcb639f3518cb7fe60c8bd58f9516f5fd6`. The owner chose to keep the existing release trigger. The scheduler-bearing merge remains held because it would start a production deploy. Protected 479 qualification still requires its own authorized route. [Stock source review and release gate](../operations/evidence/frontend-redesign/frd-401/market-and-overview-staging-checkpoint.md#independent-stock-precision-and-the-scheduler-hold). |
| DEP-23 | Authoritative active Story delivery continuation | FRD-031/032/303 | The active queue selects eligible pending records before the cap, uses the stored session for next-login content, and checks an exact response. The existing publisher binds authored expiry and same-storyline earlier acknowledgements. The server enforces each Player’s eligibility in the active read and terminal response transaction. Local connected and mounted checks passed. The mounted eligibility refresh now updates loaded Chronicle filters on exact expiry or prerequisite confirmation. Protected acceptance and the final update adapter remain open. [Chronicle eligibility refresh](../operations/evidence/frontend-redesign/frd-031/chronicle-eligibility-refresh.md). [Authored briefing response policy](../operations/evidence/frontend-redesign/frd-031/authored-briefing-policy.md). Connected Chromium and WebKit verify same-session prerequisite release through ordinary Required refresh and preserve the original saved choice. [Connected briefing prerequisite and Chronicle](../operations/evidence/frontend-redesign/frd-031/chronicle-eligibility-refresh.md#connected-release-of-a-blocked-briefing). |
| DEP-24 | Authoritative evaluation for automatic Contract completion | FRD-108/207/302 | The configured labels for Attendance scan, Store purchase, stock trade, Story flag and general automatic checks have no installed event-to-Contract evaluation. Keep saved modes readable. Start with the existing Attendance result and the scoped Contract progress owner, and require exact class, Player and Contract binding, eligibility, duplicate-event handling and an authoritative outcome before enabling automatic authoring. [Stored mode values](../../backend/src/domains/contracts/contracts/contractModels.ts#L25) · [Player review submission](../../backend/src/domains/contracts/api/playerContractPublicSubmitHttpHandler.ts#L144). The installed scanner and self check-in share the daily source value. Evaluate only a verified original Staff operation once the qualifying day, use across assignments and correction policy are defined. [Native Attendance Contract compatibility and expiry](../operations/evidence/frontend-redesign/frd-302/attendance-completion-scope.md). |
| DEP-25 | Older retained Staff conversation history | FRD-215/307 | The owning Staff Edge list returns at most the newest 100 messages per conversation. The exact handler on `2a27126a2e86c32904cc271c2171a8532c62da5e` returned 400 before an RPC for proposed older-read variants. The existing moderation authority can act on an older retained message with a valid public reference. The bounded class-authorized read now uses that same action owner and passed native replay and two mounted browser profiles. Local baseline SHA-256 `039e2c12eeaee5980284c0f7454df148c9c1920dfaab3c417d62bfa7ac71ffe1`. The 509-file joined native replay and matching Staff and Player older records also passed. [Paired older conversation history](../operations/evidence/frontend-redesign/frd-307/paired-older-history.md). |
| DEP-26 | Open an older retained body match in the current Staff search | FRD-215/307 | The previous search matched at most the initial 100 message bodies per conversation. Earlier pages are available through DEP-25 and their cursor is exclusive. Extend the same class search with a bounded public match pointer. Resolve an earlier hit by the next-newer public record so the existing page contains the match. Verify both scoped search and exact installed focus. Native and mounted verification passed for the existing search owner and exact public message pointer. Protected checks remain open. [Exact retained Staff search](../operations/evidence/frontend-redesign/frd-215/open-retained-search-match.md). |

Queue labels identify the saved audit execution list, not necessarily existing repository task IDs. FRD-000/006 must map them to current ledger IDs and active owners. A dependency is closed only by linked evidence, not by copying its label into this document.

[FRD-006 contract evidence](../operations/evidence/frontend-redesign/frd-006/contracts.md) records exact current boundaries, compatibility and consumer tests.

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
| DEC-09 | 2026-12-10 | Continue baseline work on the local adoption candidate. | GitHub main and the planning anchor agree. The beta ledger links the adopted master and all six December corrective closures are preserved. FRD-000 remains unmerged. |
| DEC-10 | 2026-12-10 | Use pinned Chromium fixtures for visual comparison while separately qualifying actual browser/device support. | Two clean runs and a failing negative control establish the local baseline. The owner confirmed laptops, tablets and phones on 13 December. Browser and OS minimums and input policy remain open. |
| DEC-11 | 2026-12-10 | Keep new Admin deep links on safe scoped references and preserve bounded legacy resolution. | FRD-006 found persistence identifiers in current adapters. Coordinate resource owners before broadening links. |
| DEC-12 | 2026-12-10 | Put active class and immediate work ahead of secondary information on both surfaces. | Admin foregrounds scanner/review at higher density. Player puts the selected Market chart and current objective before secondary panels. Approved implementation work can use these reviewed fixture references. |
| DEC-13 | 2026-12-10 | Keep the B3 owner and record Admin Loans re-entry at its current read owner. | A mounted cancellation probe produced no replacement read on re-entry. Keep that boundary separate from the notice projection and preserve class/epoch checks. |
| DEC-14 | 2026-12-10 | Start shared implementation with the existing freshness components in both served apps. | The first slice improves visible state semantics and Admin keyboard Retry within the existing route and live presenters. A compact Player warning takes priority over long breadcrumb text while the full page title stays visible. |
| DEC-15 | 2026-12-10 | Give the Admin shell ownership of responsive rail focus and the Player Store dialog ownership of focused-field scrolling. | Mounted probes found focus on a closed rail and a clipped Quantity field. Scoped fixes preserve routes, page scroll and quote authority. See FRD-011. |
| DEC-16 | 2026-12-10 | Retire interrupted Admin read generations while re-arming the existing first-entry load gate. | Mounted Loans and News cancellations plus deterministic late Contracts settlements established the two failure modes. The owning controllers preserve resolved data and expose existing route retries. See FRD-014. |
| DEC-17 | 2026-12-10 | Reconcile an Inventory review within the current class queue and page. | Older reads could show the previous page, and a committed review could insert a row from another page. A post-commit scoped queue read overrules older reads and confirms membership. See FRD-014. |
| DEC-18 | 2026-12-10 | Present Attendance scan and notice delivery as separate stored events. | The Staff roster/scanner expose `clockedInAt`. The mounted Player inbox only receives `deliveredAt`. Format both explicitly and keep paired scan-time acceptance open pending an authorized Player consumer. See FRD-016. |
| DEC-19 | 2026-12-10 | Render the received Business Stockroom cost in its stored scale and track full-range transport separately. | A supported `0.0049` appeared as zero in Player. Four-place presentation fixes the observed result, while upstream Number conversion still loses digits at the stored limit. See FRD-016 and DEP-16. |
| DEC-20 | 2026-12-10 | Serialize the exact Stockroom cost before the Player SDK parses JSON. | The existing Admin serializer preserved text. The Player wrapper adds the exact field while the original scoped read and numeric consumers remain compatible. See DEP-16. |
| DEC-21 | 2026-12-10 | Put the Player's own class-day Attendance in the existing session read and Profile. | Authentication supplies every scope key. Local fixtures verify stored time, missing result, unavailable read and retired response isolation. See DEP-17 and FRD-014. |
| DEC-22 | 2026-12-10 | Preserve the Staff scanner’s recorded day and show a separate recent check-in when its instant falls within a different class day. | Real local PostgREST reproduced differing device and class civil days. A supplemental Player read exposes the recorded instant and keeps the class-day result, device cutoff and one-time reward rules. See DEP-17. |
| DEC-23 | 2026-12-10 | Preserve reported Market precision and add exact read fields before SDK number parsing. | Local fixtures fixed sub-cent labels and unavailable capitalization. Native SQL and local PostgREST verify the additive projection after the frozen SDK established full-range transport loss. Existing numeric consumers and mutation authority remain supported through additive read fields. See DEP-18. |
| DEC-24 | 2026-12-10 | Keep Portfolio valuations and spendable cash with their existing owners. | Portfolio groups visible positions by listing currency and exposes incomplete valuations. Banking supplies available cash. The frozen SDK reproduction identifies the separate exact position and valuation work in DEP-19. |
| DEC-25 | 2026-12-10 | Preserve exact Portfolio position inputs and per-currency valuations in the existing read. | Cast positions and listing price before SDK parsing and derive signed totals with fixed-scale integer arithmetic. Preserve the returned Business basis scale, keep unavailable groups explicit and retain the established cash and trade owners. See DEP-19. |
| DEC-26 | 2026-12-10 | Use explicit UTC for recorded and applied loan repayment receipts. | The stored receipt and the allocated installment each retain their normalized six-digit timestamp. Both role views show UTC while preserving exact machine-readable time. The class and facility owners retain their own scheduling authority. |
| DEC-27 | 2026-12-11 | Display Store amounts under their recorded settlement currency and receipt time. | Admin usage reports scoped completed System Store receipts by currency with explicit read completeness. Player review and receipt retain the supplied unit precision and settlement amount. DEP-20 owns the remaining original instant and full-range Store transport. |
| DEC-28 | 2026-12-11 | Publish routine Market quote values through the mounted Market view. | The same scoped read replaced six unrelated nodes on both compact baselines. The current presenter keeps selection, chart geometry and order work mounted, with safe full rendering for structural changes. Chart observations and selected-asset acquisition remain explicit next work. See FRD-012 and FRD-020. |
| DEC-29 | 2026-12-11 | Recover an authorized Admin presentation error inside the existing route boundary. | The Settings draft already survived the independent notice update. Logs recovery now remains in the active class with the existing controller, session and mutation owners. See FRD-013. |
| DEC-30 | 2026-12-11 | Negotiate exact Store receipt time on the existing receipt operations. | Installed Player clients validate the exact response field set. A receipt-only Accept preference lets the new client request the microsecond field while the default reply and fallback millisecond format remain compatible. Verify both proxy layers and keep the original mutation and replay boundaries. See DEP-20. |
| DEC-31 | 2026-12-11 | Keep the selected chart read and mounted publication in the Player Market owner. | The existing manifest and scoped detail GET are sufficient for selection and explicit refresh. Preserve the directory tick and review prices when replacing a bounded chart window. FRD-021 qualifies publisher admission and production cadence separately. |
| DEC-32 | 2026-12-11 | Qualify Admin notification publication through existing route-owned drawers and a decision. | Scoped notice updates preserve actual roster selection and a loan review with no write until explicit confirmation. Keep the hosted notice and corresponding Player outcome in the existing #1118 and cross-role acceptance. |
| DEC-33 | 2026-12-11 | Keep full-range Business receipt precision at the current funded receipt authority. | The local native proof preserved PostgreSQL number tokens with the existing scalar CSV representation and established a signed-margin rejection in the current projection. Qualify the hosted parser before adoption and preserve the default published receipt shapes. See DEP-20. |
| DEC-34 | 2026-12-11 | Treat UI text as required acceptance on both existing tracks. | Integrate the #1132 audit from the reviewed registration head. Existing implementation and valid evidence stand. Review the actual current wording and keep remaining copy work with its route and state owner. |
| DEC-35 | 2026-12-11 | An incoming Story waits for the current blocking review or receipt. | The installed baseline opened a second dialog and prematurely recorded a seen event. Preserve review and focus, then mark the briefing seen only once it opens. See FRD-015. |
| DEC-36 | 2026-12-11 | Keep uncertain confirmations distinct from a documented refusal and a confirmed receipt. | Player Market/Store can reuse the retained original request when the existing API confirms it. Admin Loans has a scoped read-only check and stays guarded until a fresh definite status. See FRD-104/111/206/312. |
| DEC-37 | 2026-12-11 | Recover a Story response through the existing authenticated read. | Require matching recorded evidence. A bounded empty or failed read stays unconfirmed and does not revive the write. Staff revision keeps the original choice. [Story recovery](../operations/evidence/frontend-redesign/frd-032/story-response-recovery.md) · [Admin review](../operations/evidence/frontend-redesign/frd-034/admin-story-review-and-publication.md). |
| DEC-38 | 2026-12-11 | Keep current bounded Market refresh while qualifying private admission. | Installed compact cadence is measured. The stock publisher still needs scoped public identifiers, role admission, a cursor and hosting proof. [Market evidence](../operations/evidence/frontend-redesign/frd-021/market-admission-and-cadence.md). |
| DEC-39 | 2026-12-11 | Bind Business commercial and funded amounts using original decimal units. | Use a scoped opt-in response alongside the default and time-only forms. Admin Business SQL already supplies exact strings. [Native role evidence](../operations/evidence/frontend-redesign/frd-016/store-receipts.md#exact-business-store-transport-and-compact-checkout). |
| DEC-40 | 2026-12-11 | Bind the Story presentation version at the first choice. | Existing client and database presentation can differ. Capture the reviewed public snapshot atomically before composing Chronicle. [Source review](../operations/evidence/frontend-redesign/frd-033/chronicle-source-contract.md#reviewed-choice-version). |
| DEC-41 | 2026-12-11 | Use saved Story wording for Player history and Staff explanation review. | Keep the existing raw Contract status and derive the Player revision view from saved choice evidence and submission time. Isolate optional read failures. Qualify the database and Player rollout together because first capture requires a version. [Implementation and evidence](../operations/evidence/frontend-redesign/frd-033/reviewed-story-presentation.md). |
| DEC-42 | 2026-12-11 | Page Chronicle from persisted Story decisions and keep trust and rewards tied to their own receipts. | Use the precise decision instant, stable decision key and version for the cursor. Staff history uses both roster and Contracts permission in the selected owned class. Do not use RFID or login identifiers as history references. [Evidence](../operations/evidence/frontend-redesign/frd-033/recorded-story-chronicle.md). |
| DEC-43 | 2026-12-11 | Keep the scoped Story delivery journal independent of choice and unread attention. | Page on recorded delivery time and public reference. Acknowledgement and dismissal keep their own timestamps. Filter supported required deliveries before limiting and reuse existing response authority. [Evidence](../operations/evidence/frontend-redesign/frd-033/story-delivery-chronicle.md). |
| DEC-44 | 2026-12-11 | Use the journal for the amount and time of a posted Story cash consequence. | Scope the read to a verified delivery origin, class and Player. Preserve the actual two-place amount when an original posted journal header and expected historical rounding explain a discrepancy. Keep cash history independent of the decision and acknowledgement commands. [Evidence](../operations/evidence/frontend-redesign/frd-033/story-cash-chronicle.md). |
| DEC-45 | 2026-12-11 | Use the World route revision to qualify the current state of a recorded Story route effect. | Record the exact route write in the existing transaction and bind the completed Story claim. A later write to the route supersedes it, even if the reported terms match. A change elsewhere leaves its local state intact. [Evidence](../operations/evidence/frontend-redesign/frd-033/story-world-route-chronicle.md). |
| DEC-46 | 2026-12-11 | Retain committed Story history through the existing Seed rollback archival policy. | Preserve a class Contract with any saved Story choice. Strict rollback fails atomically under existing policy. Keep explicit erasure tied to its existing authority. [Evidence](../operations/evidence/frontend-redesign/frd-033/story-choice-retention.md). |
| DEC-47 | 2026-12-11 | Give accepted first Story choices an independent pending view. | Verify scoped Contracts eligibility and current presentation. Use a fresh read for Player navigation and a separate Staff read. Keep delivery acknowledgement and saved choices independent. [Evidence](../operations/evidence/frontend-redesign/frd-033/story-pending-choices.md). |
| DEC-48 | 2026-12-11 | Link Story choices through the persisted delivery, class, Player and exact Story event. | Keep saved wording in the existing historical projection and require the matching class Contract on a fresh availability read before a Player opens the pending form. [Evidence](../operations/evidence/frontend-redesign/frd-033/story-delivery-contract-links.md). |
| DEC-49 | 2026-12-11 | Show a canonical Story FX authorization and its one-time fixing inclusion as one receipt. | Exact frozen Story command and class scope determine eligibility. Keep the authorization identity and cursor when inclusion is recorded. [Evidence](../operations/evidence/frontend-redesign/frd-033/story-fx-chronicle.md). |
| DEC-50 | 2026-12-11 | Bind the exact route receipt CASCADE to the existing class-deletion review and fingerprint. | Qualify one added edge and the scoped indirect count. Preserve routine permissions and direct deletion order, and require the refreshed approval to authorize the new reviewed cascade. [Evidence](../operations/evidence/frontend-redesign/frd-033/story-route-purge-qualification.md). |
| DEC-51 | 2026-12-11 | Preserve exact class location receipts in the existing World command. | Keep immutable terms and local revisions in the same transaction, classify later and unknown states from the original location identity, and verify the unchanged class-deletion graph. [Evidence](../operations/evidence/frontend-redesign/frd-033/story-world-location-chronicle.md). |
| DEC-52 | 2026-12-11 | Identify public Market bulletins across Dashboard, World News and Chronicle with a scoped opaque reference. | Keep the stored shock key and ordering in the existing owner, emit v2 continuation and accept previously issued v1 cursors. Frame the exact Story effect as publication. [Evidence](../operations/evidence/frontend-redesign/frd-033/story-market-bulletins.md). |
| DEC-53 | 2026-12-11 | Keep linked Player News lookup independent of the chronological feed. | Use the existing Player session and public bulletin reference, confirm current scope on the exact read, and keep cursor pages and selected article state in the News workspace. [Player evidence](../operations/evidence/frontend-redesign/frd-103/news-feed-and-dashboard-link.md). |
| DEC-54 | 2026-12-11 | Bind an open Admin News recovery drawer to the publication effect the teacher reviewed. | Retain the rendered identity in the controller and check the same effect in the latest class data before using the existing recovery command. [Admin evidence](../operations/evidence/frontend-redesign/frd-214/recovery-target.md). |
| DEC-55 | 2026-12-11 | Open exact related entities from Player News through the existing Country and Stocks capabilities. | Use the selected article’s public reference and a contextual detail read, preserve directory coverage and return focus to the article. [Player evidence](../operations/evidence/frontend-redesign/frd-103/related-entity-inspectors.md). |
| DEC-56 | 2026-12-11 | Describe Admin News counts using the availability of their owning feeds. | Keep searchable loaded rows and mark an incomplete aggregate unavailable. Reserve zero for a successful read with no qualifying records. [Admin evidence](../operations/evidence/frontend-redesign/frd-214/partial-feed-availability.md). |
| DEC-57 | 2026-12-11 | Read the completed Campaign bulletin from the stored public publication. | Bind the reviewed effect to its exact class, persisted key and Campaign provenance, then return the shared public bulletin identity and row posting instant. [Evidence](../operations/evidence/frontend-redesign/frd-214/recorded-campaign-publication.md). |
| DEC-58 | 2026-12-11 | Inspect the exact owned Inventory item with the existing read and redemption owners. | Retain category, page position and focus and preserve the meanings of known and missing quantities. [Evidence](../operations/evidence/frontend-redesign/frd-113/item-inspection.md). |
| DEC-59 | 2026-12-11 | Keep Admin Banking activity bound to the exact Student, account type and currency. | Resolve the current opener by exact identity after roster reorder and retire removed accounts. [Evidence](../operations/evidence/frontend-redesign/frd-017/admin-banking-account-inspection.md). |
| DEC-60 | 2026-12-11 | Link Inventory through the canonical Crafting key and recorded Store item key. | Recheck the exact recipe on entry and keep recent completed Store purchases separate from item-lot provenance. [Inventory relationships](../operations/evidence/frontend-redesign/frd-113/item-relationships.md). |
| DEC-61 | 2026-12-11 | Project the signed decimal text from the existing Staff ledger read. | Preserve recorded scale and time, validate missing values and sort exact values within their displayed currency. [Staff ledger values](../operations/evidence/frontend-redesign/frd-016/staff-banking-ledger-values.md). |
| DEC-62 | 2026-12-11 | Treat a lost Banking correction acknowledgement as an unconfirmed outcome. | Native Staff and Player reads verified the original posting and safe same-key retry. The mounted review must retain the original account, terms and idempotency key. [Connected correction](../operations/evidence/frontend-redesign/frd-016/staff-banking-ledger-values.md#connected-staff-correction-and-player-banking). |
| DEC-63 | 2026-12-11 | Require fresh ownership and catalog reads for the Inventory Store handoff. | Recheck the recorded alias, require the canonical match for grouped products, and keep the previous catalog offscreen after superseded loads. [Exact Store handoff](../operations/evidence/frontend-redesign/frd-113/store-catalog-handoff.md). |
| DEC-64 | 2026-12-11 | Keep one unresolved Banking correction per exact class, Student and account. | Retain the same amount, reason and key until a validated receipt confirms the posting. A denied retry leaves the original outcome unconfirmed. [Mounted correction recovery](../operations/evidence/frontend-redesign/frd-205/correction-recovery.md). |
| DEC-65 | 2026-12-11 | Resolve listed Contract reward links from the exact stored Store item. | Project the scoped public keys and revalidate the exact Contract before showing its existing controls. Issuance history has a separate record. [Contract reward links](../operations/evidence/frontend-redesign/frd-113/contract-reward-links.md). |
| DEC-66 | 2026-12-11 | Recover Banking receipts after reload through read-only reconciliation. | Retain a tab-scoped opaque marker, confirm the exact creator and posting, and keep the affected account locked while its outcome is unconfirmed. [Banking receipt after reload](../operations/evidence/frontend-redesign/frd-205/reload-recovery.md). |
| DEC-67 | 2026-12-11 | Read issued Contract rewards from the existing scoped issuance records by their exact Store reference. | Require a current matching holding, use recorded grant units and time, and distinguish public titles, capped history and a confirmed empty read. A required item needs a separate validated authoring contract. [Issued Contract rewards](../operations/evidence/frontend-redesign/frd-113/issued-contract-rewards.md). |
| DEC-68 | 2026-12-11 | Let the original Banking posting and explicit cancellation contend on one existing idempotency scope. | New public references derive an actor-scoped internal key. The first committed outcome remains authoritative. Older references remain readable. [Banking cancellation](../operations/evidence/frontend-redesign/frd-205/correction-cancellation.md). |
| DEC-69 | 2026-12-11 | Render the published Staff-authored requirements through both existing Player read models. | Preserve actual line breaks and structured entries. Typed item authoring continues with the existing Contracts owner. [Staff-authored requirements](../operations/evidence/frontend-redesign/frd-108/staff-authored-requirements.md). |
| DEC-70 | 2026-12-11 | Resolve an unconfirmed departure from the exact active trip. | A missing write acknowledgment retains the original key. A verified GET must match quote, journey pointer and route. The next receipt dependency covers completed trips and reload. [Travel recovery](../operations/evidence/frontend-redesign/frd-102/checked-travel-departure.md). |
| DEC-71 | 2026-12-11 | Select the same unique live Campaign in the Staff and Player read owners. | Scoped selection uses the persisted completion constraint and preserves ordered archived history. Emergency review confirms the class and revision and explains the remaining queued effects. [Current Campaign review](../operations/evidence/frontend-redesign/frd-213/current-campaign-review.md). |
| DEC-72 | 2026-12-11 | Return a terminal conflict when the reviewed Campaign revision is already stale. | The existing guarded command keeps its class, actor, audit and revision checks. The forward migration preserves genuine transaction retry handling. Native stale, repeated and exact emergency cases passed. [Emergency verification](../operations/evidence/frontend-redesign/frd-213/current-campaign-review.md#durable-emergency-review-and-stale-revision). |
| DEC-73 | 2026-12-11 | Use recorded public place names and exact stored travel times in Player World. | Preserve existing public location keys for requests and revision checks for reviewed travel. Render exact names and machine times through the same checked trip and quote. [Travel recovery](../operations/evidence/frontend-redesign/frd-102/checked-travel-departure.md). |
| DEC-74 | 2026-12-11 | Preserve the scheduled Campaign checkpoint through reversible Pause and Resume. | The scheduler and event owner keep paused campaigns ineligible. Resume retains the original instant, including for overdue checkpoints. The earlier missing-time case still needs class-specific authority. [Reversible Campaign checkpoint](../operations/evidence/frontend-redesign/frd-213/reversible-campaign-checkpoint.md). |
| DEC-75 | 2026-12-11 | Recover the original travel receipt through a read-only lookup by consumed quote. | Store only the public quote reference in the same tab under the verified session and class partition. The World API derives access from the authenticated Player and class. A null read leaves commitment unresolved. [Durable travel receipt](../operations/evidence/frontend-redesign/frd-102/durable-travel-receipt.md). |
| DEC-76 | 2026-12-11 | Allow a reviewed future checkpoint for a paused Campaign whose former schedule is missing. | The previous instant was erased. Save the new instant and one audit record under the selected class and Campaign revision. Resume remains a separate reviewed action. [Set a missing Campaign checkpoint](../operations/evidence/frontend-redesign/frd-213/missing-campaign-checkpoint.md). |
| DEC-77 | 2026-12-11 | Save typed manual-review item declarations through the existing Contract owner. | Validate each exact public item reference and quantity in the selected class. Keep the typed list outside generic JSON writes and project it through the existing authorized Player read and Inventory handoff. [Staff-listed Contract items](../operations/evidence/frontend-redesign/frd-113/staff-listed-item-requirements.md). |
| DEC-78 | 2026-12-12 | Bind written submission evidence and Staff review to the exact progress revision. | The original Player submission is checked by scoped read after an uncertain acknowledgement. Staff review compares the exact recorded version, and one confirmed approval admits a separate idempotent reward. [Written Contract review](../operations/evidence/frontend-redesign/frd-108/connected-written-contract-review.md). |
| DEC-79 | 2026-12-12 | Read Crafting outputs from committed Inventory credits and original jobs. | The exact current personal holding supplies class, item and account scope. Present the granted units and recorded instant with capped, empty and unavailable responses. [Recorded Crafting outputs](../operations/evidence/frontend-redesign/frd-113/recorded-crafting-acquisitions.md). |
| DEC-80 | 2026-12-12 | Require the same canonical item on the committed Marketplace buyer credit, order and reservation. | Keep the exact purchased units and original order completion time. Show a bounded record under the current personal holding and keep the original credit after refund. [Recorded Marketplace purchases](../operations/evidence/frontend-redesign/frd-113/recorded-marketplace-purchases.md). |
| DEC-81 | 2026-12-12 | Serialize expiry recovery through the original checkout Player and quote locks. | Decide from the database clock after locking, return the original journey when checkout wins, and commit terminal expiry only for the exact original quote with consistent history. [Expired travel quote](../operations/evidence/frontend-redesign/frd-102/expired-travel-quote.md). |
| DEC-82 | 2026-12-12 | Show Admin Campaign and execution history availability independently. | A failed current read supplies no checkpoint or scheduler counts. A successful history response remains useful until its own read fails. [Campaign read availability](../operations/evidence/frontend-redesign/frd-213/campaign-read-availability.md). |
| DEC-83 | 2026-12-12 | Reuse the same geography and country inspector in Player World. | Only exact scoped countries can open the inspector. World offers existing country information through a travel outage and retains the current draft, map viewport and exact return focus. [World country map](../operations/evidence/frontend-redesign/frd-102/country-map-and-travel-draft.md). |
| DEC-84 | 2026-12-12 | Keep the selected Admin News event scope during refresh. | Returned rows must still match the teacher’s selection. They can deliberately clear it and inspect other loaded records. [News event scope](../operations/evidence/frontend-redesign/frd-214/retained-event-scope.md). |
| DEC-85 | 2026-12-12 | Track World check time and freshness independently of displayed conditions and reviewed terms. | Pending and failed reads retain the last accepted time. Valid reviewed travel stays with the existing quote authority, and the original trip receipt uses its independent read. [Retained World conditions](../operations/evidence/frontend-redesign/frd-102/retained-world-conditions.md). |
| DEC-86 | 2026-12-12 | Verify the existing Admin publication owner through an authorized class handoff. | Closing in the same class restores the original row. Changing class retires the old publication read even when the next class has a similar timeline row. [News publication class handoff](../operations/evidence/frontend-redesign/frd-214/publication-class-handoff.md). |
| DEC-87 | 2026-12-12 | Present Player Campaign history from the recorded phase and timestamp. | Retain the server’s scoped sequence, exact UTC instant in the date attribute and any supplied Player summary. Separate occurrence, recording, missing data and confirmed empty history. [Recorded Campaign history](../operations/evidence/frontend-redesign/frd-102/recorded-campaign-history.md). |
| DEC-88 | 2026-12-12 | Reconcile an unconfirmed News retry through the existing public effect and original request identity. | Tell Staff when the server confirms the retry, and check publication separately. A missing or changed attempt without an exact receipt kept the original outcome unresolved in the first same-session implementation. The follow-up qualifies a scoped receipt and guarded attempt checks. [Failed publication retry](../operations/evidence/frontend-redesign/frd-214/failed-publication-retry.md) · [Reopened publication retry](../operations/evidence/frontend-redesign/frd-214/reopened-publication-retry.md). |
| DEC-89 | 2026-12-12 | Present the recorded World route terms separately from the reviewed quote. | Show exact factors and known reasons. Distinguish missing, unavailable, empty and stale data, and keep authoritative quote terms through partial reads. [Recorded route terms](../operations/evidence/frontend-redesign/frd-102/recorded-route-terms.md). |
| DEC-90 | 2026-12-12 | Scope the original publication recovery receipt and compare the reviewed attempt inside the existing worker lock. | Record the original time and reviewed attempt. Restore only the same actor and class record in the tab and require exact current state to resend. Preserve earlier World recovery clients. [Reopened publication retry](../operations/evidence/frontend-redesign/frd-214/reopened-publication-retry.md). |
| DEC-91 | 2026-12-12 | Keep current location availability, residency and the recorded trip receipt independent. | The geography outage preserves the country map and a confirmed receipt. The scoped residency state and its exact update support only eligible reviewed requests. [Location, residency and arrival](../operations/evidence/frontend-redesign/frd-102/location-residency-and-arrival.md). |
| DEC-92 | 2026-12-12 | Read the original bulletin before presenting its headline in Admin News. | Keep reference search and optional support details. Distinguish a failed read, unavailable text and a retained previously recorded headline. [Publication headline availability](../operations/evidence/frontend-redesign/frd-214/publication-headline-availability.md). |
| DEC-93 | 2026-12-12 | Qualify the saved retry through the real database API and authenticated gateway independently. | The World handler and PostgREST preserve the exact original receipt across worker advance. The real local AAL1 refusal leaves zero audits. The AAL2 browser replay and protected publication need their own evidence. [Retry verification](../operations/evidence/frontend-redesign/frd-214/reopened-publication-retry.md#actual-world-operation-through-postgrest) · [Authenticated gateway attempt](../operations/evidence/frontend-redesign/frd-214/reopened-publication-retry.md#local-authenticated-admin-gateway). |
| DEC-94 | 2026-12-12 | Count queued publications separately from Campaign checkpoints. | Use the selected class server due count and validated saved times. Preserve the publication queue through a failed Campaign read and label retained data. [Server checkpoint timing](../operations/evidence/frontend-redesign/frd-214/server-checkpoint-timing.md). |
| DEC-95 | 2026-12-12 | Qualify the real scheduler and both bulletin reads in a disposable local database. | The checkpoint remains paused after its due time. Resume produces one event and the exact public bulletin along with separate active Player delivery records. Protected trigger and authenticated browser evidence remain open. [Connected local scheduler and publication](../operations/evidence/frontend-redesign/frd-213/scheduled-publication-loopback.md). |
| DEC-96 | 2026-12-12 | Use recorded rates and indexes in Player World with an explicit country refresh. | Preserve reported zeros and the exact effective instant. Mark retained observations after temporary failure and retire results that lose the original country scope. [World country economic facts](../operations/evidence/frontend-redesign/frd-102/country-economic-facts.md). |
| DEC-97 | 2026-12-12 | Show the existing not-yet-arrived result inside World. | A scoped browser run recovers the original departure, preserves pending residency and confirms arrival only when its recorded time is due. A later World failure leaves the settled receipt readable. [Connected residency and arrival](../operations/evidence/frontend-redesign/frd-102/connected-residency-and-arrival.md). |
| DEC-98 | 2026-12-12 | Keep a recorded Story on the same explicitly selected Contract. | Qualify direct and read-only recovery, reject a changed public origin, and read the original stored decision from Chronicle after reload. [Market and recorded Story outcome](../operations/evidence/frontend-redesign/frd-032/market-story-recorded-outcome.md). |
| DEC-99 | 2026-12-12 | Keep the selected Admin Player through authoritative roster readback. | Display confirmed save feedback and stale data distinctly, then restore focus to the exact visible roster opener. The required paired Admin operation stays with Attendance. [Retained Admin Player detail](../operations/evidence/frontend-redesign/frd-202/retained-player-detail.md) · [Connected Attendance authority](../operations/evidence/frontend-redesign/frd-016/attendance-time.md#two-class-local-postgrest-and-date-boundary). |
| DEC-100 | 2026-12-12 | Use the existing scoped delivery list for immediate Story arrival in the active session. | Share the bounded freshness cadence, deduplicate exact deliveries, preserve Story and Store interactions, and keep next-login eligibility. [Active Story arrival](../operations/evidence/frontend-redesign/frd-031/active-story-arrival.md). |
| DEC-101 | 2026-12-12 | Check the original Attendance receipt before rearming a scanner with an unconfirmed result. | A receipt-only check keeps the reviewed scope and can safely return the record after the scanner day changes. Preserve the exact stored time and single Checking credit across Admin and Player. [Original scan recovery](../operations/evidence/frontend-redesign/frd-203/original-scan-recovery.md) · [Connected paired Attendance](../operations/evidence/frontend-redesign/frd-300/paired-attendance-local.md). |
| DEC-102 | 2026-12-12 | Give the selected chart its own due time and carry its range in workspace state. | Keep the existing detail read and shell scheduler. New observations affect the chart while the reviewed quote, draft and focus stay in place. The full Story overlay can repaint without losing the asset’s selected range. [Active Market history](../operations/evidence/frontend-redesign/frd-020/active-market-history.md) · [Connected Player reference](../operations/evidence/frontend-redesign/frd-300/paired-player-local.md). |
| DEC-103 | 2026-12-12 | Rearm and clear the scanner within the mounted scanner surface. | Keep the reviewed correction and focused field in place after the roster read. Handle a full-document reload through the scoped existing receipt owner under DEP-21. [Attendance correction continuity](../operations/evidence/frontend-redesign/frd-203/scanner-reset-retains-correction.md) · [Full-document scan recovery](../operations/evidence/frontend-redesign/frd-203/full-document-recovery-handoff.md). |
| DEC-104 | 2026-12-12 | Make the Attendance reload check read the exact original command receipt. | Keep only a scoped opaque reference in the tab. Current Staff and class checks gate the shared owner. Require an atomic receipt outcome before allowing any abandon. [Full-reload Attendance receipt](../operations/evidence/frontend-redesign/frd-203/full-document-recovery.md). |
| DEC-105 | 2026-12-12 | Use the chart’s same observed range for the Player data alternative. | Preserve selected observation identity and keyboard focus as real data arrives and Story returns. Keep available times, numeric values and gaps explicit. [Player Market observation access](../operations/evidence/frontend-redesign/frd-024/market-observation-access.md). |
| DEC-106 | 2026-12-12 | Serialize the Staff end decision with the original Attendance write. | Use the existing scoped key and private command record. A committed original returns its receipt, and a confirmed end prevents a late write. [Ending an unconfirmed Attendance scan](../operations/evidence/frontend-redesign/frd-203/ending-an-unconfirmed-scan.md). |
| DEC-107 | 2026-12-12 | Bind both chart inspectors to the permitted observation source. | Player uses the same plotted and selectable record positions. Admin distinguishes the plotted range from actual archived open, high, low and close. [Player chart inspection](../operations/evidence/frontend-redesign/frd-024/player-chart-inspection.md) · [Admin Market observations](../operations/evidence/frontend-redesign/frd-024/admin-market-observations.md). |
| DEC-108 | 2026-12-12 | Compare the exact observations at the edges of the selected Player range. | Preserve available archive intervals and values. Keep the listing reference and live quote distinct from observed-range change, and track authoritative session closure under DEP-22. [Market comparison and archive provenance](../operations/evidence/frontend-redesign/frd-024/market-comparison-provenance.md). |
| DEC-109 | 2026-12-12 | Apply a server wait to selected Player history and refresh only the open Admin chart. | Reuse the existing authenticated reads and keep monitored scope and controls stable. Qualify private and hosted updates separately under DEP-11. [Market history refresh and recovery](../operations/evidence/frontend-redesign/frd-024/market-history-refresh-recovery.md). |
| DEC-110 | 2026-12-12 | Identify Admin listing comparisons by their stored source. | Label the stored reference and extrema separately from archived observations, and retain the genuine prior-session close dependency. [Admin Market reference prices](../operations/evidence/frontend-redesign/frd-024/admin-market-reference.md). |
| DEC-111 | 2026-12-12 | Preserve the order of already admitted Player Story briefings. | Fill available queue capacity after retained records, preserve active work and use confirmed seen state. Complete older delivery eligibility through its scoped owner under DEP-23. [Active Player Story queue](../operations/evidence/frontend-redesign/frd-031/admitted-story-backlog.md). |
| DEC-112 | 2026-12-12 | Track observed Market changes with a committed per-class revision. | A late lower tick can change a quote without moving the simulation maximum. Publish the database revision at commit, read it under existing role scopes and certify the snapshot before applying private hints. [Committed Market checkpoint](../operations/evidence/frontend-redesign/frd-021/stock-observation-checkpoint.md). |
| DEC-113 | 2026-12-13 | Resolve Story delivery eligibility against the stored active session before bounding results. | Drain the existing pending queue in authored order, and check an uncertain older response by its exact readable state. [Authoritative Story backlog](../operations/evidence/frontend-redesign/frd-031/authoritative-story-batches.md). |
| DEC-114 | 2026-12-13 | Compare Admin Market prices within the selected recorded range. | Expose exact endpoints and archive labels, keep selection and focus on refresh, and require authoritative period disposition before a previous session close. [Admin recorded range](../operations/evidence/frontend-redesign/frd-024/admin-recorded-range.md). |
| DEC-115 | 2026-12-13 | Prepare a one-class private stock event under the committed runner. | Validate its class, exact revision and public tickers, and omit the signal when concurrent commits make attribution uncertain. Keep the setting unset through protected admission qualification. [Private Market preview](../operations/evidence/frontend-redesign/frd-021/private-stock-preview.md). |
| DEC-116 | 2026-12-13 | Keep authorized stock observations with the class trading window that produced them. | The existing runtime preserves exact prices, currencies and calendar bounds despite archival. Finalize window coverage before using a prior-session price. [Committed trading-window observations](../operations/evidence/frontend-redesign/frd-024/market-period-observations.md). |
| DEC-117 | 2026-12-13 | Bind a briefing’s authored response conditions at publication. | An exact same-player acknowledgement releases dependent work. The database controls the deadline and retains previously confirmed responses. [Authored briefing response policy](../operations/evidence/frontend-redesign/frd-031/authored-briefing-policy.md). |
| DEC-118 | 2026-12-13 | Require independent role isolation and a stable market snapshot before a private browser join. | The local policy and gateway separation and actual checkpoint race are proven. Qualify the managed role, issuer, socket expiry and revocation in protected staging. [Scoped snapshots and receiving policy](../operations/evidence/frontend-redesign/frd-021/private-market-admission-prerequisite.md). |
| DEC-119 | 2026-12-13 | Seal the latest scheduled ended window in the existing Stock Runtime. | Both chart owners accept only the exact same-class listing and currency. The cutoff, interruptions and membership evidence govern whether a price qualifies. [Previous trading-session close](../operations/evidence/frontend-redesign/frd-024/market-previous-session-close.md). |
| DEC-120 | 2026-12-13 | Publish exact Chronicle eligibility through its own signal. | Confirmed ineligibility alters the Required and All presentation while real acknowledgements retain their existing receipt path. [Chronicle eligibility refresh](../operations/evidence/frontend-redesign/frd-031/chronicle-eligibility-refresh.md). |
| DEC-121 | 2026-12-13 | Keep Attendance correction state scoped to the exact Player and explicit class date. | Preserve a draft through same-day reads and retire it when the date, Player or class changes. [Attendance correction continuity](../operations/evidence/frontend-redesign/frd-203/concurrent-roster-refresh.md). |
| DEC-122 | 2026-12-13 | Package Edge imports alongside both browser applications in the local build. | Keep the domain tree and the two shared function imports available in the standalone archives. [Local release archive verification](../operations/evidence/frontend-redesign/frd-400/local-release-archives.md). |
| DEC-123 | 2026-12-13 | Keep account recovery project authority in the existing issuer and runtime owners. | The browser uses environment-neutral assets and gives clear state for a validated or unconfirmed outcome. [Environment-neutral account recovery](../operations/evidence/frontend-redesign/frd-301/environment-neutral-recovery.md). |
| DEC-124 | 2026-12-13 | Treat provider renewal and expiry as the private admission boundary. | Reject fresh joins after revocation and retire a live channel on denied renewal or expiry. Protected managed access and the real issuer remain required. [Local private Market connection](../operations/evidence/frontend-redesign/frd-021/local-market-socket.md). |
| DEC-125 | 2026-12-13 | Keep the existing class Attendance date authority and read the linked monetary credit. | Both installed roles share the configured day, and Staff sees the same amount credited to Player Checking. [Connected class-date Attendance](../operations/evidence/frontend-redesign/frd-203/connected-class-day-correction.md). |
| DEC-126 | 2026-12-13 | Recover written submissions through the existing scoped read. | Present confirmed acceptance and unconfirmed submission separately, and keep the original write single. [Connected written submission recovery](../operations/evidence/frontend-redesign/frd-108/connected-written-submission-recovery.md). |
| DEC-127 | 2026-12-13 | Preserve the original Marketplace receipt time alongside the established millisecond field. | The settlement and existing Inventory owner can show the same exact recorded instant. [Connected Marketplace settlement and Inventory](../operations/evidence/frontend-redesign/frd-113/settled-marketplace-inventory.md). |
| DEC-128 | 2026-12-13 | Review the recorded submission with the Staff dialog’s displayed version. | Require the existing guarded owner and original request identity for revision and approval. Verify the exact feedback in the Player’s ordinary read. [Installed Staff and Player Contract review](../operations/evidence/frontend-redesign/frd-302/paired-written-contract-review.md). |
| DEC-129 | 2026-12-13 | Keep distinct Player sign-in outcomes and preserve the next usable action. | Use existing session checks and cleanup. Keep the form and retry reachable after compact error text appears. [Player sign-in recovery](../operations/evidence/frontend-redesign/frd-301/player-sign-in-recovery.md). |
| DEC-130 | 2026-12-13 | Keep saved unconfirmed publication requests reachable independently of the timeline filter. | Check the original journaled request. Preserve the teacher’s filter and focus through receipt recovery. [Saved News recovery with timeline filters](../operations/evidence/frontend-redesign/frd-214/filtered-saved-recovery.md). |
| DEC-131 | 2026-12-13 | Keep the original Marketplace purchase on a lost settlement reply. | The existing retry owner requires the reviewed original key and payload. The canonical acquisition and order stay unchanged on a replay. [Connected Marketplace settlement and original retry](../operations/evidence/frontend-redesign/frd-113/mounted-marketplace-checkout.md). |
| DEC-132 | 2026-12-13 | Show the assigned country from the existing scoped Player session. | Return public assignment fields and preserve the server-owned account and class scope. Keep the expired session form visible and ready for sign-in. [Ordinary Player entry and Account](../operations/evidence/frontend-redesign/frd-301/ordinary-player-entry.md). |
| DEC-133 | 2026-12-13 | Keep Staff creation feedback with the roster that recorded it. | Preserve a reachable and scoped detail after the existing create flow confirms the Player. [Installed Staff enrollment and roster](../operations/evidence/frontend-redesign/frd-202/connected-roster-creation.md). |
| DEC-134 | 2026-12-13 | Show scheduled Contract availability and listed country currency from existing server rules. | Keep stored publication status and economic writes in their existing owners. Qualify the original posted reward and exact replay in Player Banking. [Installed Contract scheduling and reward](../operations/evidence/frontend-redesign/frd-302/installed-authoring-and-reward.md). |
| DEC-135 | 2026-12-13 | Read the original Arrival outcome on a lost reply. | Refresh the existing World, Dashboard, Banking and Progression resources after the scoped result. Keep the confirmation with the World questionnaire. [Required first-session Arrival](../operations/evidence/frontend-redesign/frd-301/required-first-session-arrival.md). |
| DEC-136 | 2026-12-13 | Use one exact UTC presentation for saved News replies. | Keep the stored offset and fraction in the original time attribute. Prove the receipt through the real local MFA and reload owner. [Authenticated saved News recovery](../operations/evidence/frontend-redesign/frd-214/authenticated-saved-recovery.md). |
| DEC-137 | 2026-12-13 | Use the existing scoped Store association for listed Contract rewards. | Show the approved item name and preserve the original issuance identity and Inventory receipt. Complete the installed authoring picker through scoped Contracts options. [Installed item reward and Inventory](../operations/evidence/frontend-redesign/frd-302/installed-item-reward.md). |
| DEC-138 | 2026-12-13 | Focus the current country dialog in its render. | Verify the first Escape before browser frames and keep the map return under its exact region owner. [Dashboard country dialog first Escape](../operations/evidence/frontend-redesign/frd-101/first-escape-country-dialog.md). |
| DEC-139 | 2026-12-13 | Keep the native Destination control within the World travel pane. | Use the existing visual treatment and verify native selection, 44 px hit size and 1 px layout tolerance across both engines. [Compact World travel control](../operations/evidence/frontend-redesign/frd-102/webkit-travel-panel-width.md). |
| DEC-140 | 2026-12-13 | Author item rewards with the existing scoped Contract writer. | Use stable ordered Store keys, make clearing explicit and preserve cash terms. Confirm the exact save before publishing and reuse existing issuance. [Mounted Staff and Player reward journey](../operations/evidence/frontend-redesign/frd-302/mounted-item-reward-authoring.md). |
| DEC-141 | 2026-12-13 | Show the full selected destination below the native selector. | Use the current destination draft for both the control and its caption, and clear the caption when the exact option is unavailable. [Full selected World destination](../operations/evidence/frontend-redesign/frd-102/full-selected-destination.md). |
| DEC-142 | 2026-12-13 | Use typed multiple-choice questions with the existing Staff review owner. | Freeze the terms once a Player is eligible on the due publication or has accepted. Store the actual prompt and selected answer. Confirm uncertain Player responses by reading the same scoped saved choices. [Mounted Staff and Player multiple-choice Contracts](../operations/evidence/frontend-redesign/frd-302/mounted-manual-choice-authoring.md). |
| DEC-143 | 2026-12-13 | Keep Arrival answer rejection beside the submit action. | Reveal the focused alert and preserve the draft. Continue using the original request to check an unconfirmed outcome. [Arrival answer rejection](../operations/evidence/frontend-redesign/frd-301/arrival-answer-rejection.md). |
| DEC-144 | 2026-12-13 | Reload a changed Staff submission in the existing review dialog. | Preserve feedback, refresh the exact participant and require an explicit decision on the displayed version. [Reload a changed submission without losing feedback](../operations/evidence/frontend-redesign/frd-207/reload-submission-preserves-feedback.md). |
| DEC-145 | 2026-12-13 | Retain a completed written response in the scope-authorized receipt read. | Keep the exact terminal evidence and outcome available across expiry. Preserve current class targeting, omit incomplete history totals and offer only a retry of the read. [Completed written receipt after expiry](../operations/evidence/frontend-redesign/frd-108/completed-written-receipt-after-expiry.md). |
| DEC-146 | 2026-12-13 | Keep acknowledged class values visible through Settings readback. | Use only typed parts of a current save receipt. Preserve the displayed values on an earlier replay and restore editing after the current class read. [Confirmed Settings save and readback](../operations/evidence/frontend-redesign/frd-217/confirmed-save-readback.md). |
| DEC-147 | 2026-12-13 | Continue completed Contract receipts through the existing scoped list owner. | Use a bounded current-session cursor and the exact persisted evidence. Keep earlier pages and the selected detail available through a failed read. [Older completed Contract receipts](../operations/evidence/frontend-redesign/frd-108/older-completed-receipts.md). |
| DEC-148 | 2026-12-13 | Require a scoped policy check after an unconfirmed Admin save. | Retain the last reviewed terms within the same class controller. Compare the current terms after a read and require a new explicit review for a subsequent save. [Messaging policy save recovery](../operations/evidence/frontend-redesign/frd-215/policy-save-recovery.md). |
| DEC-149 | 2026-12-13 | Read class admission and current conversation reply permissions from their existing owners. | New conversations follow the selected class policy. Existing replies use the scoped thread status and current friendship. Recover stale denials with a read and keep the unsent draft in its original scope. [Class messaging policy and retained replies](../operations/evidence/frontend-redesign/frd-307/scoped-policy-and-replies.md). |
| DEC-150 | 2026-12-13 | Retire a moderation review when its scoped target becomes unavailable. | Use one existing safe 404 for missing and outside-class targets. Reconcile affected controls through a fresh read and preserve unrelated class controls. Use the shell’s stable Check target for Player policy recovery. [Scoped moderation and messaging focus](../operations/evidence/frontend-redesign/frd-307/scoped-moderation-and-check-focus.md). |
| DEC-151 | 2026-12-13 | Use the existing scoped reads for Player query and exact history, and filter at the Admin class authority before paging. | Preserve Player timestamp precision and existing Inbox read actions. Keep Admin matching inside moderation-visible history and preserve the v1 browse contract. [Player conversation search](../operations/evidence/frontend-redesign/frd-114/conversation-search.md) · [Admin search before paging](../operations/evidence/frontend-redesign/frd-215/search-before-paging.md). |
| DEC-152 | 2026-12-13 | Keep accepted Admin search terms bound to their rendered page. | Display the actual retained terms, suspend mismatched paging and retry the latest request with keyboard focus. [Admin filter recovery](../operations/evidence/frontend-redesign/frd-215/filter-recovery.md). |
| DEC-153 | 2026-12-13 | Prepare a standalone Admin and Player control candidate and keep temporary pending labels readable. | Verify controls independently on the current main baseline. Keep unavailable buttons disabled and display busy feedback at full opacity. [Isolated shared-controls candidate](../operations/evidence/frontend-redesign/frd-010/isolated-catalogue-candidate.md). |
| DEC-154 | 2026-12-13 | Continue retained conversation history through the existing role-specific reader. | Preserve exact timestamp and public-reference paging, role-specific moderation visibility and the established command owner. Join both migrations in the existing forward order. [Paired older conversation history](../operations/evidence/frontend-redesign/frd-307/paired-older-history.md). |
| DEC-155 | 2026-12-13 | Qualify the classroom workflows across laptops, tablets and phones. | The owner confirmed those form factors. Use representative tablet portrait and landscape touch profiles alongside phone and laptop checks. Keep minimum OS and browser versions and physical accessibility requirements open under DEP-14. [Exact paired evidence](../operations/evidence/frontend-redesign/frd-401/market-and-overview-staging-checkpoint.md#paired-source-with-prior-session-close). |
| DEC-156 | 2026-12-15 | Preserve the existing Stock scheduler release trigger. | The owner chose the current trigger. Run the redesigned paired milestone through the protected staging artifact path and retain the separate frozen production candidate. [Merged Market and Overview](../operations/evidence/frontend-redesign/frd-401/market-and-overview-staging-checkpoint.md#market-and-overview-merged-into-main). |
| DEC-157 | 2026-12-15 | Keep the exact quoted Stock terms through settlement and uncertain retry. | Reuse the shared decimal terms and existing Checking and FX owners. Keep the original request and validate the actual receipt before confirming the trade. [Exact sale and split funding](../operations/evidence/frontend-redesign/frd-020/active-market-history.md#exact-sale-and-split-funding). |
| DEC-158 | 2026-12-15 | Match protected staging to the sealed paired source. | Reuse the existing release owner and its Edge version and JWT verification. Require the staging adapter to preserve the sealed frontend and Edge bytes and satisfy the existing Admin Preview identity and protected browser gates. [Compatibility review](../operations/evidence/frontend-redesign/frd-401/market-and-overview-staging-checkpoint.md#existing-release-owner-compatibility). |
| DEC-159 | 2026-12-15 | Keep the exact trade boundary separate from the scheduler release. | FRD-020 and FRD-303 use the existing Stock trade parser and repository in #1144. The inherited scheduler contract fails independently on main. Preserve its trigger paths. Match each economic witness against its own stored currency and public references. [Paired review and exact evidence](../operations/evidence/frontend-redesign/frd-401/paired-review-dec15.md). |
| DEC-160 | 2026-12-15 | Qualify both mounted roles on the same exact application. | Reuse the compact loan review owner, distinguish chart prices from immutable trade terms and require economic snapshots before and after rejection and replay. Keep protected Preview and production evidence separate. [Joined classroom evidence](../operations/evidence/frontend-redesign/frd-401/paired-review-dec15.md#joined-classroom-runs-on-december-15). |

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

### 12.5 Registered scope

[`FRONTEND-REDESIGN-20261210`](econovaria-beta-completion-roadmap-v1.md#scope-intake) records the owner-requested Admin and Player redesign. The beta roadmap holds the parent status and this master holds the FRD ledger and tranche evidence.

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
