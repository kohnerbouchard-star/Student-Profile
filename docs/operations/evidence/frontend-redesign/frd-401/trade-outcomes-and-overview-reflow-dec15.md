# Market order outcomes and Overview at enlarged text sizes

15 December 2026 · Local verification for FRD-011, FRD-015, FRD-020 and FRD-303 and bounded checks under FRD-104, FRD-201, FRD-310, FRD-400 and FRD-401. [Previous paired checkpoint](paired-review-dec15.md#market-and-overview-final-local-checkpoint).

**Result.** All nine database-backed browser journeys passed. The current Stock release trigger stays in place. No hosted run, publication, release approval, merge or parent task closure is recorded here.

## Which code ran

| Source | Identity |
| --- | --- |
| Main and prerequisite for the local Git bundle | `1394ff410d912152dcf5cf3dbc50b865a51c5dcb` |
| Paired proof, 476 migrations | `ba09f26189924491b4a411299c5400e4cba6e4c7`, tree `a0027235d776627db07ae7a18e754ed3413575fd`. Only the connected Roster pin changed after `e8da7b2ff566f64d580e6830fce08e3f3b52ee56`. |
| Paired Admin and Player trees | `24153f4ceddeff2895a45036686f2fb19994a885` and `2b07c13c8040084b9a1fcda0dbe15f4908b901c9` |
| Paired backend source, functions and migrations | `85a3c743dfef73f0f9c242b2266ef13f09061545`, `2d132b72061293d782c107a68b6f1a2c8fd9f2bc` and `5c3260f3112b2f2b51281ff6e7080930cbfd345f`, unchanged from `c0bb6577` |
| Existing Player client | `fix/player-stock-decimal-transport-client-20261213` at `d9b9a4cfd66258d040e042032b41830ed4ca9ac9` |
| Development stack | `feat/econovaria-frontend-redesign-freshness-20261210` from `9c4f0ee4b5b26881eed151421895f7a6d43a349b`. Player `94aacebd62c9f7e9532c42edf95c155602a6774d`, Admin `fed1955a9f65446b9cd3351117e765a97de6078e`. Keep this 510-migration integration stack separate from the 476-migration proof. |
| Mandatory [UI text audit](../../../../roadmaps/econovaria-frontend-redesign-ui-text-audit-v1.md) | Blob `f7312441f3d95979e677751abe0afaf23b68e28d`, matching main after #1132 |

## Player · FRD-015, FRD-020 and FRD-104

**Child work — recover a submitted order after closing its review.** Three phone regressions reproduced missing status or receipt handling. A Player can close a submitted review while the server is still processing it. The control changes from “Cancel” to “Close review” and the status explains “Closing this review won’t cancel your order.” After dismissal, “Awaiting confirmation. Don’t place this order again.” stays with the ticket. A second attempt directs focus to the pending outcome. An accepted order offers “View receipt”. An uncertain response offers “Review outcome” and the original same-key retry. A late reply does not reopen the dialog or carry the result to a different session.

**Child work — distinguish settlement from a refresh failure.** A partial Portfolio 503 after settlement leaves the receipt available and explains the need to refresh. “Last loaded position” distinguishes previously seen holdings from current holdings. A class without holdings support has a separate explanation. Until current data returns, the sale path rejects even a direct form submission and omits derived estimates. Long values wrap. Browser checks covered late success, uncertainty, stale terms, a partial refresh, recovery and the associated focus behavior. The complete Market copy and assistive technology review remain open.

The existing owners are `player-terminal/src/features/market/{market-order-flow,market-receipt-lifecycle}.js`, `player-terminal/src/pages/market-page.js` and `player-terminal/css/player-terminal-finance-v2.css`. The exact-price client also updates `market-sell-review.js`. Regression coverage is in `player-terminal/tests/market-order-flow.mjs` and `tests/browser/player-business-market.spec.mjs` on the development stack or `tests/browser/market-review-realtime.spec.mjs` on the paired proof. The checks use the existing trade, refresh and receipt owners. Server prices, settlement and replay authority are unchanged.

## Admin · FRD-011, FRD-201 and FRD-310

**Child work — keep class actions and the leaderboard accessible at 200%.** The phone clipped the status refresh and filter. A long sign-out description pushed Cancel and the required phrase outside the usable panel. The consequence now scrolls inside the dialog with its accessible description intact. “Name” fits under the retained “Filter leaderboard” label. The table caption stays within its local scroller. Header actions and the rail reflow with available space. At 768 px in Chromium the enlarged rail shrank from 528 to 269 px, leaving 424 px for the route instead of 165. At 320 px the account button grew from 2 to 54 px.

The integration owner coordinated `admin/v2/src/routes/overview/{GameLifecyclePanel,OverviewRoute}.js`, `admin/v2/styles/routes/overview.css`, `admin/v2/styles/shell-ux.css`, `scripts/admin-v2-game-lifecycle-browser-smoke.mjs` and `scripts/admin-v2-responsive-navigation.browser.mjs`. No new loan decision or sign-out handler was introduced.

On the integration stack, 20 Chromium layout samples and 68 Chromium/WebKit shell samples exercised long English and Korean names and root text at 16 and 32 px. Separate native Chrome 159.0.8154.6 page zoom at a fixed 1440 × 900 window retained a partially entered confirmation and focus at 200%. Keyboard traversal reached the field and controls. Escape restored focus with no sign-out. The Admin V2 suite passed 468 tests, the focused lifecycle suite passed 12, the legacy contract passed and 73 shell source tests passed. These suites overlap. See the separate reflow evidence below. Physical devices, screen readers and hosted sessions remain unverified.

## Three isolated journeys per device size · FRD-020 and FRD-303

Each run used its own disposable PostgreSQL 17.6 database, PostgREST 14.14, Deno 2.9.3, the installed frontend and existing handlers. Test identities, admission and Stock timing were controlled. Replay used all 476 migration files with five provider-only statements excluded, listed in each run’s `provider-exclusions.txt`. All nine databases were shut down and removed. The device names refer to browser viewports.

| Flow | Chromium 147.0.7727.15 | WebKit 26.4 | Verified outcome |
| --- | --- | --- | --- |
| Selected ARC history and Buy | 320 × 568, 1440 × 900 | 768 × 1024 | Polling advanced tick 42 to 43 and the chart from 32 to 33 points. The chart’s latest price moved from ELD 8.125 to 8.25 while the reviewed quote stayed at 8.125. The headline retained its existing value during review. Selection, range, inspected point, chart and dialog nodes, funding and confirmation focus stayed intact. Stale confirmation returned 409 with no debit. |
| Separate split Buy and Sell | 320 × 568, 1440 × 900 | 768 × 1024 | Selling one share after the two-account purchase credited ELD 8.13 once and left one share. Reusing the original key returned the same result. |
| Overview alert to loan decision and Player repayment | 320 × 568 | 820 × 1180, 1366 × 768 | A teacher approved one ECO 200 application through the existing loan review. Overview fell from two alerts to one. The correct Player saw the loan and repaid ECO 20 once. ECO 180 principal remained. Both other applications stayed pending, including the other class. |

In all three live-price runs the next two-share purchase committed for ELD 16.50, leaving ELD 983.50. The fixture held the actual successful reply after the SQL commit. The Player closed the review with Escape or its close action. Delivering the unmodified reply triggered a fresh Portfolio read and left the receipt available on request. The database snapshots before delivery, after delivery and after same-key replay matched byte for byte. Only one order, trade and debit were recorded. This proves polling under review. FRD-021 still requires managed admission, ordered handover and reconnect evidence under DEP-11.

## Local checks and independent review inputs

- On the 476-migration proof, Node 22.23.1 locked root and backend installs, repository `npm test`, backend smoke, Deno 2.9.3 source typecheck including 28 Edge roots, full Player verification, 92 architecture tests and 5,480 connected Roster inputs passed. The default run skipped deterministic packaging and database reservations. Separate runs passed the GNU tar check (1/1) and isolated PostgreSQL reservation suite (5/5).
- The paired browser runs passed 108 Player cases, 17 Admin lifecycle checks, four leaderboard layouts including two emulated touch layouts and ten navigation checks. The development stack separately passed full Player verification, 92 architecture tests and 54 final mounted Market and accessibility cases. Suite counts include overlapping coverage.
- The initial reduced Player mount lacked backend source for full verification. The initial Overview review mount lacked shared Player media. Full source verification and the corrected mount with the original imports passed. Initial system tar lacked deterministic sorting. Two GNU tar 1.35 builds matched for all 29 archives. Set SHA-256 `130a151fd6ab4dc93b74d235d6c113805937325d2363239dd921ce2a0c871fe9`, frontend `96917f3399cd9cc7d2bec3b9ae5dd71c509ce74f0443748bf1f52ef0e5f962d9`. All 972 packaged browser files matched source. Nine runtime files and two tests changed since `c0bb6577`. The 28 independently extracted Edge roots passed frozen-lock checks with Deno 2.8.3. **Authenticated release provenance rejected both local manifests.**

The following local patches apply and reverse cleanly against the observed draft heads. Tree IDs identify temporary Git indexes. The drafts were unchanged. Neither patch includes workflow changes, database changes or a new release pin. Rebind connected Roster on the actual owner source and run all required CI before acceptance.

| Patch under `work/frd020-trade-outcome-dec15` | Base draft and projected tree | Independent checks | SHA-256 |
| --- | --- | --- | --- |
| `market-review.patch`, 20 Player paths, excluding loan edits | [#1143](https://github.com/kohnerbouchard-star/Student-Profile/pull/1143) `23190790eaf43e9973e914ce5fcb05f72c7a8ac0` → `90fdf3c7b1d1d479e66e3e8d3adbf0b47fafc1a7` | 78 mounted browser cases, 32 flow, 13 funding and five holdings tests passed. Coordinate with exact Stock #1144 before exposure. | `a0b8a4f136363e1ecff807526ac9cc7cbab9d6bb90f705555204698966a93ae0` |
| `overview-review.patch`, nine Admin and test paths | [#1145](https://github.com/kohnerbouchard-star/Student-Profile/pull/1145) `9d9d0cfd942d82d9a48a8aa563b01eb70b14613e` → `83b7834f1f431ba7864c21c64b649383339ef7bd` | 17 lifecycle, four leaderboard and ten navigation checks passed. Preserve #1118 ownership of loan notifications. | `3d9f52d5ec54d11ef62ecdf2b2e4f85b277f0b97342453428749a61bd53e2c56` |

## Hosted staging · DEP-10, FRD-400 and FRD-401

At 09:50:25 KST, the clean staging project `econovaria-staging-clean` returned zero matching deployments for both the main SHA and `ba09f261`. The staging name check found no `FRONTEND_DEPLOY_TOKEN` entry. Of 129 tracked JSON files under main’s `docs/operations/evidence`, none matched the environment or promotion record key sets. The [promotion workflow](https://github.com/kohnerbouchard-star/Student-Profile/blob/1394ff410d912152dcf5cf3dbc50b865a51c5dcb/.github/workflows/release-promote.yml#L107-L134) requires a commit reachable from main and committed evidence. [Sealing the package](https://github.com/kohnerbouchard-star/Student-Profile/blob/1394ff410d912152dcf5cf3dbc50b865a51c5dcb/.github/workflows/release-promote.yml#L191-L226) still requires the deployment adapter described in the [staging runbook](../../../release-promotion-runbook.md#staging-promotion).

All four observed PRs were open drafts. #1143 had 51 successful checks and 11 skipped, [Stock #1144](https://github.com/kohnerbouchard-star/Student-Profile/pull/1144) at `87869728b99a9a74cbdf8b836bcf9a0690fbc022` had 32 and 11, #1145 had 34 and 11 and [release #1142](https://github.com/kohnerbouchard-star/Student-Profile/pull/1142) at `a799eaa791b08376d9bbe46313f06ebb5d285314` had 79 and two. These observations do not qualify the local patches. The earlier separate Stock scheduler source check remains at 4/5 on main and #1144. It looks in the HTTP handler for the delegated storyline call. That check and the trigger remain untouched. The Stock workflow blob is `44c587a9aa86e9a7b34081dbf6543c8acd0ef62b`.

**Next action.** The release owner must reconcile a protected staging-only upload of approved sealed artifacts and Preview rollback with the existing Stock trigger. The current [#1142 disposition](https://github.com/kohnerbouchard-star/Student-Profile/blob/a799eaa791b08376d9bbe46313f06ebb5d285314/config/release/workflow-dispositions.json#L3090-L3114) retires that workflow. Its Git build and Production target on the separate staging project do not qualify this proof. Keep production and the prior release isolated. After RP-07 custody, restoration and caller controls, confirm the approved source, artifact and runtime identity, original request target and authorized Staff and Player sessions. Repeat both screen journeys and the rendered copy checks there. Independent review of the two patches and FRD-021 publisher delivery remain open.

## Rechecking the local evidence

The local gallery `work/frd020-trade-outcome-dec15/classroom-review.html` links 20 captures for each device size. The selector and all 60 images were checked. Enlarged text captures use the mounted layout fixture. The other classroom captures use the isolated databases described above. No credentials or private fixture payloads are added to the repository.

| File under `work/` | SHA-256 |
| --- | --- |
| `frd020-trade-outcome-dec15/checkpoint.sha256` (169 files including the following manifests, suite logs and patch paths) | `c5d258d74badb9e47a3f2b8238c8f3657f9a76300ff0a263486a88a127f39560` |
| `frd020-trade-outcome-dec15/market-overview.bundle` | `092dc557049cd7d171c1d69045c0e3535f787f3da8fea2059f7b1f4eb0c158cc` |
| `frd300-outcome-live-dec15/journeys.sha256` | `5ea2f875b9ecf6299ffba4c39bc0631dca1557c53fb9e45eb582751a974c0f43` |
| `frd300-outcome-sale-dec15/journeys.sha256` | `9ff08719da8851ce0da97319a7b74db0b1c6a1c5915a122fe8957d5858981ed1` |
| `frd300-outcome-class-dec15/journeys.sha256` | `5353f5b7afd028e2e9f5d86aac6a311db5ae82f897018bc446f09f747069d461` |
| `frd201-overview-reflow-dec15/evidence.sha256` | `aa5faf576c2d8e45e82435e99f8f291325e9ee40e786332eec9dafdff66a3c64` |
| `frd201-shell-reflow-dec15/evidence.sha256` | `356db059d7249ea6b250ff463ffe479ff2b089cdf25714cdf563cca99f62c17c` |

Verify each manifest from its parent directory with `shasum -a 256 --check`. To recover space, the two prior clean disposable verification clones under `frd020-ready-phone-dec15` and `frd201-ready-overview-dec15` were made sparse and their generated root and backend dependencies cleared. Their commits, bundles and evidence remain available. Full checkout and locked installs can restore them.
