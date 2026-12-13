# FRD-002 Admin action inventory

Inspected source `c4caaef8150196cf58f1c044bfff34b9c06e4b64`. This inventory describes the served Admin v2 application and its shared sign-in entry. The Admin actions below are source-supported unless a row specifies partial exposure, a missing contract, or a proposal. The [master](../../../../roadmaps/econovaria-frontend-redesign-master-v1.md) records status. Use the [served baseline](../frd-001/baseline.md) and [browser receipt](../frd-005/README.md) for the cases actually exercised. A listed check names an existing harness, not a run result.

Each route heading supplies the Admin surface, hash destination and navigation viewpoint, task, authorized Staff permission, request scope, controller and styling owner, and existing verification to all its rows. Restricted Staff are active `game_admin` users with a subset of permissions. They can see the navigation but receive a route denial and no protected route load when the required grant is absent. Students and unauthenticated or revoked Staff cannot enter the Admin shell. Effective permissions and game membership are server-derived. See `admin/v2/src/core/navigation-registry.js:58–77`, `admin/v2/src/app-presentation.js:45–87`, `admin/v2/src/app.js:293–317`, `backend/supabase/functions/admin-api/adminSecurityGuard.ts:87–221,226–280`, and `backend/supabase/functions/admin-api/adminPermissions.ts:1–23`.

`/games/{game}` and `/account` paths below are relative to `/api/admin`, unless labeled Web Session or Bootstrap. `{game}` denotes the selected game token. Existing legacy UUID-validated command parameters are explicitly marked for compatibility review before redesign. Keep them internal to the existing adapter boundary during migration and do not expand their use to new browser contracts, display, or navigation. Staff mutation flows inherit HttpOnly transport, CSRF and request identity from `admin/v2/src/api/admin-bff-transport.js:92–154`. The route shell owns the common permission, refresh, stale/failure, and retry boundary, with optional read cancellation and per-controller result fences (`admin/v2/src/app.js:237–326`). Common read states are loading, ready, empty, partial when independent panels allow it, stale, denied, error and rate-limited. Common command states are validation, review, pending, committed, denial, conflict, retry and uncertain result as applicable. Check narrow/mobile, desktop, keyboard/touch and focus return on all actionable overlays. The responsive patterns below are acceptance targets for FRD-003/011, while the listed CSS files describe present ownership.

## Global entry, identity, context and navigation

Owners `index.html`, `frontend/src/core/login.js:235–250,393–410`, `api.js:229–365`, `login-account-enrollment.js:11–177`, `admin-mfa.js`, `login-game-selection.js:17–146`, `admin-game-selection.js:1–81`, `admin/auth-session-manager.js:105–189,252–356`, `admin/v2/src/main.js:21–69`, `app.js:156–224,293–395`, `shell-ux-enhancements.js:73–151,167–305`, `components/AdminDrawer.js`, `components/AdminDialog.js` and `styles/shell-ux.css`. Evidence `scripts/admin-v2-browser-smoke.mjs:1110–1616`, `scripts/admin-game-creation-browser-smoke.mjs`, `scripts/admin-logout-confirmation-browser-smoke.mjs`, `.github/workflows/admin-mfa-browser.yml`, `.github/workflows/auth-browser-review-contract.yml` and `.github/workflows/admin-game-lifecycle-controls-v1.yml`.

| Task, navigation entry and action | Read or command, permission and reference | Resource, state and responsive evidence |
| --- | --- | --- |
| FRD-200 shared entry mode tabs and sign-in sound controls | Student/Staff mode, music toggle and volume use local controls in `index.html:67–74,109–113` and `frontend/src/core/login.js:364–384,426–428`. | Keep keyboard access, selected mode and safe behavior when the browser blocks autoplay. |
| FRD-200 root sign-in, submit Staff credentials, retry, cancel | Staff credential verification through `callSupabasePasswordSignIn` and Admin Web Session. Staff sign-in accepts email and password. Authorized shell requires `account.read`. | Session, device binding, selected game and bootstrap. Safe invalid credentials, cooldown, pending, expiry, and wrong role. Narrow single-column form with keyboard and password-manager checks. |
| FRD-200 MFA enroll, reveal setup material, continue, verify, back | Admin Web Session `/mfa`, `/mfa/enroll`, `/mfa/verify`. Server-issued factor handle and one-time code, AAL2 assurance. | Handle expiry/abort, recoverable verification failure, session refresh and restored navigation. Responsive form with QR fallback and no secret leakage in evidence. |
| FRD-200 request/reset password, start Staff signup, resend/cancel verification, return to sign-in | Password recovery via `login-account-enrollment.js:11–41` and `auth/reset-password.html`. Bootstrap `/staff/signup`, `/staff/signup/resend`, `/staff/signup/cancel` use a verification handle. | Account verification and sign-in state. Safe recovery copy, expired token, pending/resend/cancel. Use synthetic delivery in recorded evidence. |
| FRD-200 sign-in game list, previous/next, open selected game or sign out | Admin Web Session status returns eligible active game sessions. `urlFor` writes the existing scoped game token into Admin location, including a legacy ID form under DEP-15. Game-picker Sign Out uses the shared handler at `frontend/src/core/login.js:411`. Server verifies game access on requests. | First-use empty list, long names, pagination and no-context redirect. Game selection changes client context. |
| FRD-200/301 first game or new game wizard, cancel, submit, choose newly created game | `callLicensingActivationApi` invokes Admin BFF `POST /games` under `game.create`. License code, session name, timezone, difficulty and `game:` idempotency key. | Refresh authoritative game list, preserve retry key on uncertain result, validate all fields, distinguish created/list-refresh failure from failed creation. Selection follows explicit user action. |
| FRD-200/013 switch class in shell, accept/cancel discard | Game drawer reuses session's eligible games and `EconovariaAdminGameSelection.write(gameId)`, reloads selected context. Settings controller guards dirty/saving drafts. | Dispose old page/context, reload scoped route from validated session, keep cancellation and same-game no-op. Test pending old-context response, denied game and return focus. |
| FRD-200/201 view join code, refresh, copy code/link, open native share | Shell share drawer reads current game code (`shell-ux-enhancements.js:73–151,248–295`), invokes its refresh callback and clipboard/native share when available. Public join code only. | Class context and join-code availability, clipboard failure, share cancellation, and browser feature support. Verify related Player join separately. |
| FRD-200 account drawer, open Settings/select game, sign out confirmation | Account frame and quick actions from current session. `frontend/src/core/admin-logout-override.js:49–86` owns CSRF-checked Web Session logout and login signed-out cleanup owns teardown. | Abort/cancel confirmation, focus restore, revoked/expired session, clear client auth/selection, redirect to login. |
| FRD-219 left nav links, browser back/forward, skip link, desktop collapse, mobile open/close/Escape | `#<route>` resolved by `core/route-boundary.js:28–85`. Unknown/malformed hash resolves to Overview. `components/AdminShell.js:42–135` owns responsive disclosure and focus. Browser UI preferences never grant access. | Preserve direct entry and route mode/permission, keyboard focus and sensible heading/viewport on return. Keyboard-help layer is a proposal pending source inventory, not an installed control. |
| FRD-014/201 bell, drawer open/close, retry and current-game notice count | `GET /notifications?scope=admin-console` is explicitly `not_configured` on anchor (`admin-api/unsupportedOperations.ts:24–29`). Existing `OverviewNotifications.js:8–24` renders unavailable. | Partial exposure: retain safe unavailable/empty distinction, coordinate #1118 pending-loan projection. No source-supported Admin read/dismiss/general inbox contract at this anchor. |
| FRD-010/013/014/015/023 modal, drawer, toasts, retry, lost connection or expired session | `components/AdminDrawer.js`, `components/AdminDialog.js`, `components/AdminFreshnessStatus.js`, `core/data-state.js` and Admin BFF own common behavior. `app.js:351–355` protects dirty Settings on unload. Transport 401 schedules sign-in return. | Check keyboard trap, Escape/close/no-op, focus restoration, stale/denied/429/reconnect, review retention and safe uncertain-write retry. Per-route draft/lifecycle behavior is recorded below. |

## Overview `#overview` · FRD-201 and game lifecycle FRD-200/217/301

`game.read`, with additional panel permissions and `game.update` for lifecycle changes. Selected game. Owners `routes/overview/OverviewController.js:23–105`, `OverviewRoute.js:120–397`, `GameLifecycleController.js:19–94`, `GameLifecyclePanel.js:21–98`, `api/admin-api-protocol.js:137–143`, `api/admin-api-client.js:408–442`, `api/game-lifecycle-model.js:3–13`, `styles/routes/overview.css`. Evidence `scripts/admin-v2-browser-smoke.mjs`, `scripts/admin-v2-game-lifecycle-browser-smoke.mjs` and `.github/workflows/admin-game-lifecycle-controls-v1.yml`.

| Control or action | Endpoint, reference and resource impact | Required pattern |
| --- | --- | --- |
| Load/refresh dashboard, class list and optional Store summary | `GET /games/{game}/dashboard`, `/games`, `/games/{game}/store/items?include=stock,prices,purchaseStats`, and notices. Overview refresh updates shell context and count independently. | Dense operational cards collapse into a single column, preserve per-panel unavailability and no-data behavior. |
| Open Scan Attendance, Add Contract or Add Player quick action | Permission-gated route intent `focus-scanner` or `create` in `OverviewRoute.js:114–138` and `app.js:226–234,304–310`. Destination controller owns command. | Back and deep-link preservation, hidden unavailable command and no submit on navigation. |
| Search and sort the visible Player leaderboard | `OverviewRoute.js:249–293` filters loaded Dashboard names and shows up to ten ranked entries. No query goes to the server. Preserve same-currency ranking scope and separate unavailable/no-results states. | Search focus and entered query continuity through refresh, keyboard sorting and locally scrollable narrow table. |
| Refresh lifecycle and start, pause, resume, end or archive game or revoke Player sessions | `GET /games/{game}/lifecycle`. `POST .../lifecycle/{action}` or `POST .../sessions/revoke` with expected version and idempotency identity. Refresh lifecycle and Overview after success. Game admission, active sessions, join code and mutation availability are affected as applicable. | Server-supplied allowed actions and review phrases `END`, `ARCHIVE`, `REVOKE`. Verify stale version, denied, pending, retry and committed outcome in Admin and connected Player. |

## Players `#players` · FRD-202

`players.manage`, selected game and player targets. Owners `routes/players/PlayersController.js:177–407`, `PlayersRoute.js:16–220`, `PlayerForms.js`, `RosterImportController.js:6–59`, `RosterCsvReview.js:6–200`, `api/admin-api-protocol.js:100–114`, `api/admin-api-client.js:116–143,336–407`, `api/player-roster-import.js:31–49`, `styles/routes/players.css`. Evidence `scripts/admin-v2-players-browser-smoke.mjs`, `scripts/admin-v2-roster-csv-browser-smoke.mjs`, `scripts/admin-v2-roster-import-browser-smoke.mjs`, `.github/workflows/roster-connected-e2e.yml`.

| Control or action | Endpoint, reference and resource impact | Required pattern |
| --- | --- | --- |
| Refresh roster, search, filter status/presence, sort and inspect details/back | `GET /games/{game}/players`. Client filters and detail from returned rows. Preserve public player reference separate from display name and credentials. | Search/focus/scroll continuity, loaded-boundary label, offline/recent/online, no search match versus empty class. Dense table and narrow detail drawer. |
| Add individual player | `POST /games/{game}/players`. Game context, validated create payload and idempotency key. Controller refreshes roster after commitment and exposes supported generated result. | Review and pending, correct empty-class update, safe handling of access code, known failure and uncertain retry. |
| Open and edit player profile/settings | `PATCH /games/{game}/players/{player}/settings` allows display name, status, country assignment and admin note. Existing command resource is UUID-validated (`admin-api-protocol.js:75–81`). Refresh authoritative roster. | Existing-value form, validation, dismiss/back, permission denial, saved result and dirty-field review. |
| Update player login identifier or access code | `POST /games/{game}/players/{player}/access-code/reset` accepts requested credential fields and UUID-validated existing command resource. Refresh scoped Players read and verify new Player sign-in separately. | Existing credentials are not revealed in this editor. Mask sensitive input and results in artifacts and cover review, focus and denied/conflict states. |
| Select roster CSV, validate and review names, import, inspect rows/outcome | `POST /games/{game}/players/imports/csv` via `RosterImportController` uses names-only rows and request identity. Review parser errors before send, apply canonical response and reload roster. | Near 30/40 names, long names, invalid/duplicate data, retry/replay, pending-close behavior and responsive results. Keep existing Classroom provisioning owner. |

## Attendance `#attendance` · FRD-203

`attendance.manage`, selected game and authority-checked attendance day/player. Owners `routes/attendance/AttendanceApi.js:137–247`, `AttendanceController.js:93–331`, `AttendanceRoute.js`, `AttendanceScannerPanel.js`, `styles/routes/attendance.css`. Evidence `scripts/admin-v2-attendance-roster-browser.mjs`, `scripts/admin-attendance-response-observers.browser.mjs` and `.github/workflows/admin-v2-attendance.yml`.

| Control or action | Endpoint, reference and resource impact | Required pattern |
| --- | --- | --- |
| Refresh today, inspect roster/day/reward and choose a player explicitly | `GET /games/{game}/attendance/today`. Server timezone and row identity. The controls leave the player unselected initially. | Date and reward accuracy, report missing data, stable narrow roster. |
| Scan/re-scan | `POST /games/{game}/attendance/scan` with supported scan value, device timezone if present, and request identity. Show authoritative player/date/reward before background refresh. | Repeated scanner focus, duplicate/replay, invalid scan, locked day, delayed response and committed reward on Player. |
| Manually correct attendance status | `POST /games/{game}/attendance/corrections`. Player/date/status/note. Refresh accepted roster state. | Scoped review with selected date, authority and current state. |
| Save attendance note | `POST /games/{game}/attendance/notes`. Player/date and note. Refresh scoped day and row. | Draft, pending and validation, restore focus on completion. |
| Adjust attendance reward | `POST /games/{game}/attendance/reward-adjustments`. Player/date/amount/note, checking account and player-country currency. Refresh attendance and verify Player ledger. | Currency/amount confirmation, committed result, duplicate prevention and permission. |
| Lock or unlock current day | `POST /games/{game}/attendance/lock`. Day, requested state, reason. Refresh day and write availability. | Clear lock purpose, review, scan denial while locked, authoritative unlock. |

## Market Monitor `#market` · FRD-204

`market.manage`, selected game. Owners `api/admin-api-protocol.js:116–135`, `api/admin-api-client.js:144–225`, `routes/market/MarketController.js:59–215`, `MarketRoute.js`, `MarketInstrumentDirectory.js`, `MarketInstrumentDetail.js:139–294`, `MarketChart.js`, `styles/routes/market.css`. Evidence `scripts/admin-v2-market-browser-smoke.mjs`, `.github/workflows/admin-v2-market.yml` and the shell overflow regression.

| Control or action | Endpoint, reference and resource impact | Required pattern |
| --- | --- | --- |
| Refresh market, inspect recent trades/events, search/filter/sort directory | `GET /games/{game}/market/assets?include=quotes`, `/events?status=active,recent`, `/trades/recent?scope=all-players` under same Market prefix. Separate panel settlement. Filters operate on returned directory. | Bounded coverage, stale data and partial reads, mobile table scroll without document overflow. |
| Open asset detail/chart/fundamentals, retry failed panel, close/back | `GET .../assets/{asset}/profile`, `/chart`, `/financials`. Existing API asset resource key via UUID-validated `requireItemToken`. Reconcile public-reference compatibility in FRD-006/016. Asset read cancellation is separate from directory. | Keep selected instrument and chart gaps, preserve focus and explicit no history. Keyboard/touch detail. No Market Monitor trade command in the served controller. |

## Banking `#banking` · FRD-205

`economy.adjust`, selected game and public player target. Owners `routes/banking/BankingApi.js:230–315`, `BankingController.js:57–243`, `BankingRoute.js`, `BankingActivityPanel.js`, `styles/routes/banking.css`. Evidence `scripts/admin-v2-banking-browser-smoke.mjs`, `.github/workflows/admin-v2-banking.yml`.

| Control or action | Endpoint, reference and resource impact | Required pattern |
| --- | --- | --- |
| Read/refresh account roster, filter, select player, close player detail | `GET /games/{game}/banking/players`. Row/player/account references from scoped catalog. | Distinguish posted, held, available and unavailable values. Tables and narrow drawer. Current filters preserved. |
| Inspect/retry selected ledger history | `GET /games/{game}/banking/players/{player}/history-audit`. Separate current/detail state and cancellation. | Partial ledger proof, signed amounts, times, empty/history failure, late response disposal. |
| Review/commit balance adjustment | `POST /games/{game}/banking/players/{player}/ledger-adjustments`. Validated account type/currency/amount/reason and retry identity. Reload account summary and selected history after commitment. | Confirm direction, account, precise amount and associated ledger, preserve denial and uncertain result. Keep domain owner and Banking precision dependency. |

## Loans `#loans` · FRD-206

`economy.adjust`, selected game. Owners `routes/loans/LoansApiClient.js:142–248`, `LoansController.js:265–421`, `LoansRoute.js:82–313`, `styles/routes/loans.css`. Evidence `.github/workflows/admin-v2-loans.yml`, `scripts/admin-v2-loans-api.test.mjs` and separate #1118 owner check. No dedicated Loans browser script was found on the anchor. Qualify the served Loans route as an explicit browser target.

| Control or action | Endpoint, reference and resource impact | Required pattern |
| --- | --- | --- |
| Refresh queue, application, active loan, product and servicing information | `GET /games/{game}/economy/loans`. Public application/loan IDs, product keys and queue summary. | Queue/detail views, bounded lists, precise amount/interest, no synthetic approval or zero count on error. |
| Approve or decline pending application with reason | `POST /games/{game}/economy/loan-applications/{application}/review`. Refresh Loans. Overview notice refresh/invalidation belongs to #1118. | Pending only, exact terms and result, approval payout/replay and decline status visible in Player. |
| Restructure eligible loan | `POST /games/{game}/economy/loans/{loan}/restructure`. Current loan, revised terms and request identity. Refresh loan read. | Existing versus proposed terms, terminal status checks, conflict handling and Player repayment read. |
| Add/edit/pause/retire product | `POST /games/{game}/economy/loan-products`. Validated product fields/key and requested status. Refresh products and applicable offers. | Long numeric fields, safe amount/rate/term validation, delayed read and disabled actions. |
| Service loan statuses | `POST /games/{game}/economy/loans/service` with as-of time and current adapter contract. Refresh Loans. | Pending lock, authoritative status, servicing safety and Player agreement. Do not infer a replay contract beyond the source. |

## Contracts `#contracts` · FRD-207

`contracts.manage`, with a separately permitted optional game-timezone read and selected contract/progress. Owners `api/contracts-api-client.js:41–57,241–449`, `routes/contracts/ContractsController.js:73–349`, `ContractsRoute.js:104–299`, `ContractForm.js:38–255`, `ContractSubmissionDetail.js:12–46`, `styles/routes/contracts.css`. Evidence `scripts/admin-v2-contracts-browser-smoke.mjs`, `scripts/admin-v2-contracts-lifecycle-browser-smoke.mjs`, `.github/workflows/admin-v2-contracts.yml` and native `contractReviewOperation.test.ts`.

| Control or action | Endpoint, reference and resource impact | Required pattern |
| --- | --- | --- |
| Browse/refresh dashboard, search/filter lifecycle, inspect contract/progress/submissions | `GET /games/{game}/contracts`, optional `/settings`, and `/contracts/{contract}/progress` and `/submissions` scoped detail. Existing adapter requires UUID-shaped contract/progress resource IDs. Scope an explicit public-reference compatibility decision in FRD-006. | Separate section-level failures, safe content, evidence/feedback/records, selected game timezone and no-setting fallback. |
| Create draft, schedule or publish now | `POST /games/{game}/contracts` with documented lifecycle/visibility/target country codes, requirements and cash reward. Refresh Contracts after commitment. | Support manual review, automatic, attendance, purchase, stock trade and story flag completion controls. Validate timezone/DST, visibility, date/deadline, metadata, and target consequences. |
| Edit teacher draft/scheduled contract | `PATCH /games/{game}/contracts/{contract}`. Editable teacher draft/scheduled state and target restrictions. Refresh scoped collection/detail. | Unsaved editor, preserve existing timestamp precision, clear unsupported advanced targeting. |
| Publish, archive or duplicate eligible record | `POST .../contracts/{contract}/publish`, `/archive` or `/duplicate`. Controller routes explicit actions and refreshes collection. | Review lifecycle restrictions, success and appropriate Player availability. |
| Approve, reject or request revision on submitted progress | `POST .../contracts/{contract}/progress/{progress}/review`. Action and feedback. Preserve evidence/history. Refresh review and Player result. | Distinguish existing response evidence from proposed narrative reasoning work, confirm reward outcome only if present. |
| Issue rewards on eligible completed progress | `POST .../contracts/{contract}/progress/{progress}/rewards/issue`. Existing authoritative reward path and replay protection. | Check eligible/reward-issued state, committed ledger/inventory effects and refusal of repeated economic effects. |
| Review rich reasoning, durable Chronicle linkage and connected attachments | Partial exposure: current progress detail renders evidence/text and feedback. No new contract inferred. See `backend/supabase/functions/admin-api/unsupportedOperations.ts:44–64` and DEP-12/13 for required history/outcome and Story scope. | Keep submission/reward modes explicit in FRD-006/034. Do not infer arbitrary material upload or submission messaging. |

## Business Oversight `#business` · FRD-208

`business.manage`, selected game and business public key. Owners `routes/business/BusinessApi.js:129–173`, `BusinessController.js:165–233`, `BusinessRoute.js:145–308`, `BusinessSupervisionView.js`, `styles/routes/business.css`. Evidence `scripts/admin-v2-business-browser-smoke.mjs` and `.github/workflows/admin-business-supervision.yml`.

| Control or action | Endpoint, reference and resource impact | Required pattern |
| --- | --- | --- |
| Refresh supervision summary, search, filter lifecycle/country, sort list | `GET /games/{game}/businesses`. Filters on returned catalog with disclosed truncation. | Operational health and absent signals, long names, 2,000-row limit disclosure, stable narrow rows. |
| Open details, retry/close/back | `GET /games/{game}/businesses/{businessKey}`. No mounted business mutation in `BusinessController.js:205–218`. | Show read-only operational and seasonal details with per-value unavailable state. Preserve focus on drawer Retry. Retain closed Business composition and dispatch owners. |

## Crafting Operations `#crafting` · FRD-209

`inventory.redeem`, selected game, public job/resource keys. Owners `routes/crafting/CraftingApi.js:303–400`, `CraftingController.js:56–260`, `CraftingRoute.js`, `CraftingDialogs.js`, `CraftingJobsPanel.js`, `styles/routes/crafting.css`. Evidence `scripts/admin-v2-crafting-browser-smoke.mjs`, `scripts/admin-v2-crafting-supply-browser-smoke.mjs`, `.github/workflows/admin-v2-crafting.yml` and the connected Crafting workflow.

| Control or action | Endpoint, reference and resource impact | Required pattern |
| --- | --- | --- |
| Refresh oversight, filter queue, inspect recipes/jobs/supply | `GET /games/{game}/crafting/oversight?limit=250` with optional status. Preserve honest bounded counts and failed reads. | Separate quantities, recipes and progress/readiness. Mobile details and status labels. |
| Review/requeue failed job or release reservations and fail eligible job | `POST /games/{game}/crafting/jobs/{jobKey}/recover`. Validated recovery action and idempotency. Reload oversight after authoritative outcome. | Protect terminal jobs and duplicate recovery. Connect Player crafting state and resulting inventory in integration evidence. |
| Review and apply Crafting supply | `POST /games/{game}/crafting/supply/{itemKey}` with supported supply command, reasons and idempotency. Refresh quantity and readiness. | Preserve distinction between Store identity and supply change. Use #1114 for affected paid Store → Crafting identity. |

## Store `#store` · FRD-210

`store.manage`, selected game. Owners `api/admin-api-protocol.js:91–98`, `api/admin-api-client.js:84–115,270–334`, `routes/store/StoreController.js:136–279`, `StoreRoute.js`, `StoreItemForm.js`, `styles/routes/store.css`. Evidence `scripts/admin-v2-store-browser-smoke.mjs`, `scripts/admin-v2-store-api.test.mjs`, `scripts/admin-v2-store-media.test.mjs`.

| Control or action | Endpoint, reference and resource impact | Required pattern |
| --- | --- | --- |
| Refresh catalog, filter/search/order, inspect items and unavailable stock/prices | `GET /games/{game}/store/items?include=stock,prices,purchaseStats`. Local query/state. | Reveal actual stock/prices/history only when available, sortable table/mobile catalog, seeded lifecycle constraints. |
| Add catalog item, edit supported fields, reorder up/down | `POST .../store/items`, `PATCH .../store/items/{item}`. Sort uses allowed `sortOrder` patch and neighbor calculation. Existing item adapter uses UUID-validated resource key. Controller refreshes Store. Verify Overview/Player reads separately. | Validate stock and prices, preserve seeded item restrictions, bounded review and truthful quantity/purchase. |
| Archive, restore or undo eligible item | `DELETE .../store/items/{item}` and `PATCH .../store/items/{item}` restore. Toast Undo invokes same supported restore path. | No irreversible UI surprise, explicit visibility/state, review, retry and Player purchase effect. |
| Inspect Store artwork and Store-wide pause availability | `StoreItemForm.js:67–73,89–100` uses repository art or branded fallback and omits custom image upload. `unsupportedOperations.ts:121–126` states Store-wide pause unavailable. | Preserve artwork fallback and explicit capability boundary. |

## Marketplace `#marketplace` · FRD-211

`marketplace.moderate`, selected game and public listing/dispute references. Owners `routes/marketplace/MarketplaceApiClient.js:200–362`, `MarketplaceController.js:64–259`, `MarketplaceRoute.js`, `MarketplaceRoutePresentation.js:150–305`, `styles/routes/marketplace.css`. Evidence `scripts/admin-v2-marketplace.test.mjs`, shell browser and native settlement/concurrency evidence in beta ledger `:69`.

| Control or action | Endpoint, reference and resource impact | Required pattern |
| --- | --- | --- |
| Refresh, search/filter and inspect listing/dispute/policy data | `readMarketplace` settles listings/disputes/policy independently. Preserve public references, loaded scope and policy state. | Moderation queues and narrow cards. Partial/empty distinction and actor privacy. |
| Hold, approve or reject listing | `POST .../marketplace/listings/{listing}/{hold\|approve\|reject}` with reason and expected revision. Refresh canonical listing state. | Permit only visible eligible statuses and show authority conflicts and committed result. |
| Refund buyer, resolve for seller or reject dispute | `POST .../marketplace/disputes/{dispute}/{refund\|resolve-seller\|reject}` with expected revision and reason. Refresh disputes and settlement/read after authority. | Review funding, ownership and outcome, confirm single authoritative ledger and inventory effects with owner. DEP-09 for refund. |
| Review/edit policy | `PATCH .../marketplace/policy`. Supported policy fields and idempotent mutation. Refresh policy. | Keep restrictions, moderation and validated country codes readable on narrow layout. |

## Inventory `#inventory` · FRD-212

`inventory.redeem`, selected game and public redemption request. Owners `admin/inventory-redemption-queue-client.js:193–270`, `routes/inventory/InventoryController.js:98–233`, `InventoryRoute.js:122–272`, `InventoryReviewDialog.js`, `styles/routes/inventory.css`. Evidence `scripts/admin-inventory-redemption-queue-contract.mjs`, `scripts/admin-inventory-review-dialog.test.mjs`, and connected browser coverage in `admin-browser-e2e.yml`.

| Control or action | Endpoint, reference and resource impact | Required pattern |
| --- | --- | --- |
| Refresh queue, change status, previous/next page, filter loaded rows | `GET /games/{game}/inventory/redemptions`. Server status/page, local page search. | Preserve bounded visible set, disclose loaded-only search, exact quantity and request status. |
| Approve or reject pending redemption, fulfill approved redemption | `POST .../inventory/redemptions/{request}/{approve\|reject\|fulfill}`. Review note rules and canonical result update row and aggregate. | Distinguish state transitions, reason/read-only finished states, no repeat inventory effect. Connect Player holdings/redemption in proof. |
| Inspect quantities across arbitrary class/player inventory | Partial exposure: current v2 route shows redemption queue/items and applicable quantities. Full general-purpose holdings inspector requires actual scoped read capability evidence under FRD-212/006. | No manufactured values or mutation. |

## World Management `#world-management` · FRD-213

`world.manage`, selected game, with public Campaign/effect/arrival/route references. Owners `routes/world-management/WorldManagementProtocol.js:104–118`, `WorldManagementApi.js:33–229`, `WorldManagementController.js:77–273`, `WorldGeographyPanels.js`, `WorldCampaignPanels.js`, `WorldOverviewPanels.js`, `styles/routes/world-management.css`. Evidence `scripts/admin-v2-world-management.test.mjs` and `scripts/admin-v2-browser-smoke.mjs:606–670`.

| Control or action | Endpoint, reference and resource impact | Required pattern |
| --- | --- | --- |
| Refresh and inspect Campaign, history, effects, arrivals, geography, travel and residency | `GET /games/{game}/world/{campaign,campaign/history,campaign/effects,arrival-classes,geography,travel,residency}`. Independent panels with explicit limits. | Expose realm/world scope, exact records and failures. Preserve map/route information on narrow screen. |
| Pause, resume or emergency-disable current Campaign | `POST .../world/campaign/control` with campaign ID, expected revision, state and reason. Reload World after server commit. | Current state and explicit consequence review. No local simulation. |
| Recover supported failed effect | `POST .../world/campaign/effects/{effect}/recover`. Reload current effects and review actual delivery state. | Separate requested recovery from confirmed outcome. Only bounded supported kinds. |
| Correct arrival class assignment | `POST .../world/arrival-classes/{assignment}/correct`. Class/revision/reason/idempotency. Refresh arrivals. | Safe scoped review, current and requested values, Player outcome. |
| Open or close travel route | `POST .../world/routes/state`. Public route ID and revision. Refresh geography/route state, verify Player travel result. | Scope and consequences on confirmation, conflict, loading and undo only when supported. |
| Author or launch arbitrary cutscene, Contract or Player-impact Campaign kind | Missing capability for these kinds in `backend/src/domains/campaign/contracts/campaignRuntimeContracts.ts`. Route controls above do not establish a new issuer. Campaign audience validation and active Story delivery remain explicit dependencies. | Render supported-only management and transparent unavailable states. |

## News & Event Monitor `#news-events` · FRD-214

`world.manage`, selected game. Owners `routes/news-events/NewsEventsApi.js:160–211`, `NewsEventsController.js:271–355`, `NewsEventsRoute.js`, `NewsEventsTimeline.js`, `NewsEventsDetail.js`, `styles/routes/news-events.css`. Evidence `scripts/admin-v2-news-events-browser-smoke.mjs`, `.github/workflows/admin-v2-news-events.yml`.

| Control or action | Endpoint, reference and resource impact | Required pattern |
| --- | --- | --- |
| Refresh timeline, filter existing publication/history/effects, inspect details | `GET /games/{game}/world/campaign`, `/history?limit=250`, `/effects?status=all&limit=250`. Use scoped effect/publication keys and independent panel settlement. | Distinguish queued/delivered/failed/unsupported and overlapping localized time. Detail/back on narrow screen. |
| Recover eligible failed news publication | `POST .../world/campaign/effects/{effect}/recover`. Controller reloads current projection. Player News/Story confirmation remains cross-role. | Require reason, safe retry, authoritative status and no fake recipient acknowledgement. |
| Query active-session Story delivery/outcomes and durable Chronicle | Partial source evidence for Campaign publication/effects only. DEP-12/13 own richer history and active delivery. No implied general event authoring. | Make delivery versus outcomes explicit and qualify role/game scoping. |

## Messages `#messages` · FRD-215

`messaging.moderate`, selected game and public thread/message references. Owners `routes/messages/MessagesApi.js:151–264`, `MessagesController.js:176–368`, `MessagesRoute.js:145–250`, `MessagesPolicyPanel.js`, `styles/routes/messages.css`. Evidence `scripts/admin-v2-messages-browser-smoke.mjs`, `scripts/admin-messaging-moderation-contract.mjs`, `.github/workflows/admin-v2-messages.yml`.

| Control or action | Endpoint, reference and resource impact | Required pattern |
| --- | --- | --- |
| Search, set/reset filters, page threads, inspect participants, messages and retention state | `GET /games/{game}/messages` with bounded filter/sort/page inputs. Existing `allowPlayerReplies` read is disclosed with each thread. | Visible filter scope, no-results and UI focus, sanitize displayed content. Historical Player reply availability is a separate dependency. |
| Enable, disable or close an eligible thread | `POST .../messages/threads/{thread}/{enable\|disable\|close}` with reason as applicable and canonical idempotency. Refresh affected conversation. | Review lifecycle and Player reply consequence. Unauthorized additional role gets no data. |
| Hide or restore an eligible message | `POST .../messages/threads/{thread}/messages/{message}/{hide\|unhide}` with matching public references. Reload authoritative thread. | Reason, confirmation, text privacy, safe failure and Player agreement. |
| Delete expired retained content | `POST .../messages/threads/{thread}/delete`. Pass scoped reference and reason. Reload authority. | Expiry/retention check, explicit destructive confirmation, committed state and prevention of accidental replay. |
| Inspect and update messaging policy | `GET`/`POST .../messages/policy` behind `messaging.moderate`. Policy panel owns its reads and form. | Dirty/saving behavior, exact restrictions and cross-role agreement. No generic Staff send command inferred. |

## Progression `#progression` · FRD-216

`progression.review`, selected game and public player reference. Owners `routes/progression/ProgressionClient.js:53–65,180–300`, `ProgressionController.js:53–183`, `ProgressionRoute.js:71–168`, `ProgressionCorrectionEditor.js`, `styles/routes/progression.css`. Evidence `scripts/admin-progression-contract.mjs` and `.github/workflows/progression-runtime-v1.yml`.

| Control or action | Endpoint, reference and resource impact | Required pattern |
| --- | --- | --- |
| Refresh player progress and correction history, search/filter, select player | Bounded `readPlayers` and `readCorrections` under `/games/{game}/progression`. Client filters experience/reputation or query. | Explicit unavailable/missing level/awards, sparse history, narrow selection and authorized Player details. |
| Review, submit XP or reputation correction | `POST .../progression/players/{player}/corrections`. Type/delta/reason and retry identity. Refresh progress and correction history. | Validate safe integers, show committed change, verify Player XP/reputation and supported benefits without duplicate awards. |
| Inspect supported skill mechanics | Partial exposure pending supported-skills audit. Existing correction contract is no unlock/arbitrary reward editor. | FRD-006 and supported-skills dependency own benefit claims. |

## Settings `#settings` · FRD-217

`settings.manage`, selected game. Owners `routes/settings/SettingsApi.js:159–192`, `SettingsController.js:226–357`, `SettingsRoute.js:268–439`, `styles/routes/settings.css`, `app.js:211–224,351–355`. Evidence `scripts/admin-v2-settings-browser-smoke.mjs`, `scripts/admin-settings-save-lifecycle.test.mjs`, `.github/workflows/admin-v2-settings-check.yml` and `.github/workflows/ref-014-settings-qualification.yml`.

| Control or action | Endpoint, reference and resource impact | Required pattern |
| --- | --- | --- |
| Read/retry/refresh Settings, inspect supported current values | `GET /games/{game}/settings`. Selected game and current settings record. | Report unavailable fields, retain dirty state when refresh interrupts, label game timezone. |
| Edit/validate/reset form, discard/cancel leave | Form/controller own editable difficulty preset, present/late reward, attendance timezone and late cutoff, with validation/reset. Lock context switch while saving and warn before reload or switching. | Keyboard validation focus, long labels, field and whole-form errors. Verify only authoritative responses replace accepted baseline. |
| Save supported settings | `PATCH /games/{game}/settings` with validated changed fields/retry identity. Controller accepts returned authoritative settings and refreshes presentation. | Dirty/saving/committed, conflict, retry and reopened correct settings. Verify settings-consumer impact. Lifecycle has an independent Overview path. |

## Logs `#logs` · FRD-218

`audit.read`, selected game. Owners `routes/logs/LogsApi.js:42–69,153–191`, `LogsController.js:216–307`, `LogsRoute.js`, `styles/routes/logs.css`. Evidence `scripts/admin-v2-logs-api.test.mjs`, `scripts/admin-v2-logs-browser-smoke.mjs` and shell browser.

| Control or action | Endpoint, reference and resource impact | Required pattern |
| --- | --- | --- |
| Refresh, apply/clear filters and paginate | `GET /games/{game}/logs` with supported term/date/limit/offset/filter serialization. Cancel superseded query. Public audit reference and selected context. | Read-only table and narrow detail, empty/no-matches/stale distinction, safe request IDs and redaction. |
| Inspect visible audit event fields and safe request references | Scope is the rendered table's authorized fields. A distinct event inspector is a redesign proposal pending evidence of what the Logs API can safely expose. | Display actor/action/scope/timing accurately where returned and report unavailable evidence. |

## Comparison and open evidence

- All 18 registry destinations and their corresponding controller entries are represented. Compare `admin/v2/src/core/navigation-registry.js:58–77` to `admin/v2/src/app.js:81–154` and `admin/v2/src/app-controllers.js:40–179` before Admin inventory acceptance. Shared login, local game selection, actual create command, lifecycle, share, notifications, modal/drawer behavior and safe degradation require separate tests from registry existence.
- Core public-reference exception discovery: `api/admin-api-protocol.js:65–81` and Contracts `api/contracts-api-client.js:41–57,241–246,416–445` validate legacy UUID-shaped resource parameters. Reconcile actual browser exposure, existing service obligations and a compatible transition with FRD-006/016. Do not assume classes use raw internal UUIDs from older fixture data.
- Candidate browser/device support pending real classroom/product-use evidence. Existing coverage is predominantly Chromium with desktop and mobile emulation. 320/390/768/1024/1440 width and keyboard/touch should be evaluated against the master’s matrix. A viewport is not proof of a mobile browser engine. No hosted access, runtime execution, design approval, or completeness of future contracts is inferred by this inventory.
