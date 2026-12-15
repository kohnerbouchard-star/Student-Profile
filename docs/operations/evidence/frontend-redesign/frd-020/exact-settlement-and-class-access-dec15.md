# Exact Market settlement and Overview class access

15 December 2026, Asia/Seoul. [Master checkpoint](../../../../roadmaps/econovaria-frontend-redesign-master-v1.md) · [Required text audit](../../../../roadmaps/econovaria-frontend-redesign-ui-text-audit-v1.md) · [Earlier interval and class evidence](market-interval-and-game-picker-dec15.md)

**Local integration passed. Hosted staging is waiting.** No task changed status. FRD-104 still depends on FRD-100/020/024 and FRD-201 on FRD-200/017. These results cover bounded work on the installed screens under FRD-013/015/016/020/303. They do not qualify a release.

## Tested applications

The integration branch `feat/econovaria-frontend-redesign-freshness-20261210` started clean at `f5ee23a167c92a40c44067a951349a2ce05b7438`. It retains the existing chart, session, retry, receipt, freshness, loan and non-Market request owners. No SQL, scheduler, release automation or other capability was added.

| Source | Commit | Tree |
| --- | --- | --- |
| Overview picker and fixture | `9ee5dbea77246db5ce36848518d08ec43e76541e` | `3edfb355df8db300f53c9c8286ede7c93f384418` |
| Stock parser and response from #1144 with existing boundary tests | `c21d71cb46e30cfaa449a632ef0dd367ba8565ed` | `05b5b11f54fec71c567f83a24faca7116b8fc7fa` |
| Installed integration with #1143 request identity, exact orders and numeric sale validation | `e287e949ea136e060ff89c211b897f166d43b89e` | `e81df36df040aeb9cf581cd154bacae566a70fa7` |
| Smaller local client owner `fix/player-stock-decimal-transport-client-20261213` | `1226d3a660ff9ee5344bca4ad7b59066a406e6b3` | `1510c23adba308ac5b40c7508f2f9e86342134b5` |
| Smaller rehearsal on main with #1143 and #1144 | `b1d97d4746ba733cdcbfa600a57c8c357535b24e` | `580e82fdb08f8644e552dbfdc3e9887c60bdfa72` |

The installed Market and classroom runs verified the same 3,129 installed blobs, manifest `97a7e9ea2149e8f29f803036130c086c5cd59179f007ade5f3edcb2089307521`. Their 510 SQL files belong to migration tree `0fa8ac6b5feb9afef49107ccaf896c5e326c4b1c`. The smaller rehearsal used its own 476 files from `5c3260f3112b2f2b51281ff6e7080930cbfd345f`. Both used private local PostgreSQL, PostgREST and the installed application handlers via loopback bridges. Synthetic identities, bootstrap, capabilities, local clocks and provider substitutes limit this evidence. Five provider extension statements were excluded from the local replay. The scheduler was inert. Fixtures shut down after each run.

## Player Market

The earlier integrated screen rounded a 0.0001-share order to zero in the dialog and displayed the adjacent price. The first smaller rehearsal at `c5b7a5bf33125a3677cb0bf9318ecb3d3450141c` corrected those digits. On its first phone run the server committed a purchase, the response was deliberately lost, and the dialog had no enabled retry. The test stopped before tick 43. That run remains a failure.

The existing [transport](../../../../../player-terminal/src/integrations/student-profile-api-call.js) now identifies a rejected asynchronous Market POST fetch as an interrupted network request. The existing Player API retains the key. [Order review](../../../../../player-terminal/src/features/market/market-order-flow.js) validates the scoped asset, recorded tick, price and receipt before showing completion. Price and payment scales stay separate in [trade terms](../../../../../player-terminal/src/features/market/market-trade-terms.js). Numeric sales also check the destination, currency, quantity, gross, price, tick, settlement reference and any exact fields. An absent numeric receipt keeps the existing check-holdings guidance. An inconsistent receipt cannot show a completed trade. A background update cannot write an order.

Each of six independent purchases, three per source, produced the following evidence.

1. The two strings `999999999999.9997` and `999999999999.9998` map to the same JavaScript Number. A wrong-price request at tick 42 returned 409. The economic state before and after the refusal was identical.
2. The browser reviewed 0.0001 ARC at the original .9997 price, with ELD 100,000,000.00 due. The first settlement returned HTTP 200 at the server. The browser lost that reply. It focused “Trade unconfirmed” and offered “Retry same order”.
3. Tick 43 changed the headline and chart to .9998. History grew from 32 to 33 observations. The graph path changed while the inspected point, range, focus and .9997 review stayed intact. No second settlement was sent during refresh.
4. A manual retry used the original quote, body and idempotency key. The server returned the already-completed receipt at tick 42. SQL showed one order, one trade, one funding quote and one balanced debit. Checking fell from ELD 100,000,001 to ELD 1. Three other balances stayed unchanged. The peer and foreign-class access probes both returned 404.

## Admin Overview and teacher action

On the old 320-pixel view the long English and Korean class label extended 52 pixels past its button and 35 past the drawer. The [existing selector](../../../../../admin/v2/src/app-presentation.js) and [scoped styles](../../../../../admin/v2/styles/shell-ux.css) now wrap class names, identify the current game and keep choices at least 44 CSS pixels tall. The [lifecycle smoke](../../../../../scripts/admin-v2-game-lifecycle-browser-smoke.mjs) supplies the correct Store GET for the second class. The real Store contract was unchanged.

Chromium 159 and WebKit 26.5 passed all 12 two-class and 32-class cases at 320, 768 and 1366 pixels. Tab and Shift+Tab kept distant choices visible. A delayed Dashboard response preserved scroll and focus. Switching class retired the old read. All second-class Store reads returned 200. The intentional permission failure returned 403 and focused the alert. No class switch wrote data.

In each of three isolated 32-player classes the teacher opened the pending application from Overview and approved ECO 200. The pending count fell from two to one. The Player saw the resulting facility and paid ECO 20. SQL confirmed ECO 180 principal and a separate pending application. The 11 projected dates per class matched the response. These were real scoped commands within disposable data.

| Device | Integrated Market | Smaller Market rehearsal | Teacher and Player |
| --- | --- | --- | --- |
| Phone | Chromium 320×568 `run.rZCPqe` | Chromium 320×568 `run.zB5KeD` | Chromium 320×568 `run.F6Xumk` |
| Tablet | WebKit 768×1024 `run.RUn3YJ` | WebKit 768×1024 `run.vytLZi` | WebKit 820×1180 `run.D2RM8S` |
| Laptop | Chromium 1366×768 `run.Iatwsd` | Chromium 1366×768 `run.KvupjK` | WebKit 1366×768 `run.LQE5CI` |

## Copy and local checks

The mandatory audit blob is `f7312441f3d95979e677751abe0afaf23b68e28d`. The active execution prompt blob is `bd8937e2ca7628888df12067293c213eb08afe44`. [Registration #1132](https://github.com/kohnerbouchard-star/Student-Profile/pull/1132) remains merged. Checked fractional quantities, payment guidance, unavailable precision, decline, uncertainty, original receipt, pending class, current game and access denial. The existing general recovery notice can still appear behind the uncertain-trade dialog. Its extra diagnostic code is restricted to loopback or developer diagnostics. Coordinate those two messages in FRD-015/020 while retaining the warning after dismissal. Standard WebKit screenshots added inline-style diagnostics. Independent frame capture still saw report-only fixture warnings and no enforced violation. Keep clean-console, copy, physical device, assistive technology and browser minimum acceptance open.

- Player verification passed with the registered Market flow and 54 focused tests. Admin units passed 507/507. Architecture passed after regenerating the inventory for two additional modules. Backend typecheck, smoke and 81 Stock asset tests passed. Repository tests passed with one opt-in database skip. Running that reservation fixture separately passed 5/5.
- The final browser runs passed 249 integration, 36 chart and 57 loan cases. Nine mounted sale checks covered a wrong destination, adjacent price and interrupted reply. Admin passed 50 Market checks, 54 browser smoke checks with eight expected legacy exceptions, 28 lifecycle checks and the loan browser command. The isolated picker suite also passed 179 targeted units.
- Exploratory runs exposed stale assumptions about rounding, keyboard order, receipt recovery and numeric fixtures. Final coverage checks two- and four-place payments, numeric and exact commands, and rejection of out-of-range exact values. Earlier failed logs remain distinct. The earlier restricted PostgreSQL shared-memory attempt did not qualify.
- The smaller client test first reproduced `REQUEST_FAILED` on the owner at `b045db654070363c811d0ec5b07b9391e3188c6d`. The corrected owner passed 19/19. The smaller rehearsal passed Player verification, 34 contracts and release source validation. A full clean disk checkout matched 5,311 Roster inputs against parent `282b04d572d5bcdf785f08e0893085979c759a77`, tree `cacb5a517950a9cb8897d851cd3b40ec1cd9234c`. Secret scan passed. No patched or relaxed scope checks were used.

## Review, staging and release

Main `3c92c1543ed5c5cd247f782673e131eebedde6cb` after #1149 has tree `d900afb9f4242899694e89be3eaf4e178799f239`. At the 13:55 KST recheck all three PRs were open drafts with no merge conflict. Each skipped FX Temporal Cutover Qualification. The counts below describe workflow runs.

| Draft | Head | Successful | Skipped |
| --- | --- | ---: | ---: |
| [#1143 Player request identity](https://github.com/kohnerbouchard-star/Student-Profile/pull/1143) | `59ffc0b2fbae8c89dd5b55a8dae551a9217d731f` | 22 | 1 |
| [#1144 Stock API](https://github.com/kohnerbouchard-star/Student-Profile/pull/1144) | `8c39c7652925a249314eeb75df00b39a75e79c23` | 14 | 1 |
| [#1145 Overview](https://github.com/kohnerbouchard-star/Student-Profile/pull/1145) | `5a20f9d52e80127347f13e1c21f2263fb9954f83` | 24 | 1 |

The two-file fix and 33 Player paths passed their separate local scope checks. The 35-path aggregate correctly refused the architecture inventory and Roster binding. It needs its own permitted review after dependency integration. None of the drafts is the integrated application.

The [immutable build](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/49462709349/job/152263470740) passed. The [protected staging job](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/49462709349/job/152264020170) remained waiting. No matching Vercel deployment was found for main or the three draft heads. RP-07/09 stay with the release owner. A Docker recheck reported a missing daemon socket. Authenticated disconnect, expiry, revocation and rejoin remain open under DEP-11. The production reference remains `196b88e6dec9fc951ae0e690fe96057d67bf7bf5`. The current release trigger was preserved.

## Recheck local evidence

These directories are siblings of the checkout. Verify each manifest with `shasum -a 256 -c` from its directory. The offline index `frd020-reviewed-settlement-dec15/market-and-overview.html` loads 54 original captures. Navigation, keyboard use, device switching and image bounds passed at three widths. It depends on those sibling folders.

| Local file | Entries | SHA-256 |
| --- | ---: | --- |
| `frd020-reviewed-settlement-dec15/application.sha256` | 429 | `e9ee253f6b39899e760216effd9ecdb006a076bdd3eaec93beb01fbb5534b9ab` |
| `frd020-precision-live-dec15/journeys.sha256` | 136 | `ec19346afba9c6574b2a4d1505c645ced79291eff5f7352b5a515f9816b4d8ca` |
| `frd303-precision-class-dec15/journeys.sha256` | 99 | `31630eab44313c6cf98c695cb6d1d126cac0d10fa923f40d8db102d2fa478735` |
| `frd013-long-class-picker-dec15/final.sha256` | 53 | `7f291d20a55721c82c1fdcb42b94df1c50a1f48d1f3f95ed51505d506794b687` |
| `frd020-owner-recovery-dec15/owner-recovery.sha256` | 26 | `5d81a53ffae2f835ac3550ab87349763e01cae9aa6eb959651d3bad2a0e92dfe` |
| `frd020-owner-precision-dec15/journeys.sha256` | 124 | `405244ae10bd689c8d98b140ea98bc98effc18160ad73172f9a07fa7b7696115` |
| `frd020-adjacent-native-dec15/failed-recovery.sha256` | 37 | `029985421c876f9654e2a6d4ee5878df59cf3432cbffb0794b063307b3e57bb1` |
