# Selected player, staff labels and overlapping Market reads

15 December 2026, Asia/Seoul · [Master](../../../../roadmaps/econovaria-frontend-redesign-master-v1.md) · [Required UI text audit](../../../../roadmaps/econovaria-frontend-redesign-ui-text-audit-v1.md) · [Previous paired check](../frd-020/declined-price-and-class-picker-dec15.md)

**Local evidence only.** Branch `feat/econovaria-frontend-redesign-freshness-20261210` resumed from `aa8506f412ebe5aa578316645558a953ed7de75f`. The Market regression is `7b8bd5e51c6d21c371e8040e68e8b876192f880a`. Admin and both test suites ran on application `970a1ceba68e2cac0c4c6cf7b71106d3e1b0b9a8`, tree `843c716e0ffe627676726bff5da24f97d4c7c2f8`. The subsequent documentation and connected Roster binding leave application inputs unchanged. No parent task or dependency has been closed.

## Admin and shared controls

FRD-015/016 continue the existing selected detail child. FRD-202 remains planned behind FRD-200/015/017. In the previous 320×568 probe the long name moved behind the header on the way to View. At 200% text the center of Close reached x=348.76. Touch could not close the panel. The first editor probe also placed the display field behind the footer. These failures are preserved in `work/frd202-compact-probe-dec15` and `work/frd202-installed-focus-dec15`.

- [Roster presentation](../../../../../admin/v2/src/routes/players/PlayerRoutePresentation.js) links each View action to its own player name through a generated DOM ID. [Players styles](../../../../../admin/v2/styles/routes/players.css) move the action directly under the name on compact rows. The long heading and body scroll independently of the footer. The [route](../../../../../admin/v2/src/routes/players/PlayersRoute.js) reveals the first field before the dialog takes focus.
- The P1 loaded-empty message in the audit now reads “Add your first player to this class.” Filtered results and unavailable, refreshing and stale data remain separate. “Player account” explains the name and status a staff label cannot change. “Staff labels and notes” identifies the private fields. The [editor](../../../../../admin/v2/src/routes/players/PlayerForms.js) explains the limits of the display, country and status labels. The [controller](../../../../../admin/v2/src/routes/players/PlayersController.js) announces “Staff labels saved” only on success. Existing API payload, action names, game and player scope and credential safeguards remain in place.
- [Installed browser smoke](../../../../../scripts/admin-v2-players-browser-smoke.mjs) and the [compact checks](../../../../../scripts/admin-v2-player-detail-browser-check.mjs) passed 25 groups with 60 captures. Keyboard and simulated touch exercised search, View, the nested editor, Close or Escape and return to the same name and row without programmatic focus or scrolling in the test. The four compact cases issued only their expected read. The normal and doubled name sizes were 15.04 and 30.08px, with 321 and 253px of scrollable body height. Separate controlled browser tests covered saved labels and stale readback. The database workflow below made no staff profile or credential changes.

**Remaining findings.** A supplemental 320×568 macOS WebKit check initially skipped buttons with plain Tab. With Option+Tab, 100% passed. At 200% the focused View bottom measured 568.359375px, including after scrolling settled and at device scale 2. The strict full-bounds assertion failed. A separate activation test recorded the overrun on entry and return. It could open the detail, open the editor, reach its controls and return with keyboard focus intact. This separate result leaves strict bounds open. At 820px the freshness badge also encroaches on the Active card after returning. The credential explanation still contains “internal Player UUID”. Review replacements against actual sign-in and session consequences before accepting the copy. Browser emulation provides no physical device or screen reader result.

## Player Market

FRD-015/020 added a [browser case](../../../../../player-terminal/tests/browser/player-business-market.spec.mjs) using the installed manual reader, invalidation controller, publication logic and a delayed adapter. The prior manual and automatic request interval could overlap. Both readers shared one directory GET. A new review for three shares kept the same element, accessible content, confirmation focus and NRC 7.5 total as the displayed price changed from NRC 2.5 to NRC 3. Closing the review allowed the deferred price of NRC 3.5 to appear. The original quantity and checking destination remained. Exactly one initial sale was sent. All 18 focused cases and nine repeats passed. The complete final regression ran 270 cases with zero retries.

The only changed Player file was the browser spec. All 485 non-test Player files match `758c05f55`, including the 219 source files. The earlier Market and Overview gallery and two native illustrated Story and Chronicle journeys remain attributed to that earlier application. The installed Market-to-Chronicle suite ran six cases again on this one.

## Local connected checks

Both archives matched all 3,129 selected application files under manifest `97bcebf3715b3fc0404d791905a41dcb8198e2e2adb5e2c19e5f4be18b827b2b`. All nine final fixtures replayed 510 application migrations from tree `0fa8ac6b5feb9afef49107ccaf896c5e326c4b1c` in separate local PostgreSQL instances using PostgREST and installed handlers. The synthetic sessions, accounts, clock, omitted provider extension statements and inert scheduler are the same limits as the previous paired check. One earlier diagnostic had an exit check race after database shutdown. The six final Market cases all passed with the original teardown guards.

| Profile | Declined Market quote | Lost reply and replay | Teacher to Player |
| --- | --- | --- | --- |
| Chromium 320×568 | `run.KnRoFj` | `run.JvD4z0` | `run.ciwyAa` |
| WebKit 768×1024 Market and 820×1180 Admin | `run.EEGifK` | `run.fEjkwP` | `run.2mqenz` |
| Chromium 1366×768 Market and WebKit 1366×768 Admin | `run.qSMOQR` | `run.jVhQBK` | `run.mZfMSW` |

- A stale price returned 409 with no trade and no debit. All 15 unaided focus samples stayed visible. The clock separated the deliberate price refresh from the next periodic directory and chart reads. On the lost-reply path the chart advanced from 32 to 33 records, and the live price moved to ELD 999,999,999,999.9998. The review preserved ELD 999,999,999,999.9997, the chosen range, inspected point and focus. Replaying the original request and key returned the original receipt for one trade and one ELD 100,000,000 debit.
- FRD-303 exercised teacher class selection, all 32 View descriptions and the filtered borrower. Native readback confirmed the same name and status. Escape returned to the filtered borrower without a corrective scroll. Four out-of-scope reads returned 404 in each profile. The teacher approved ECO 200. The same Player saw the loan and repaid ECO 20. SQL showed one approval, one payment and ECO 180 principal remaining. The pending count fell from two to one.

## Checked commands and evidence

| Command or browser group | Result on `970a1ceba` |
| --- | --- |
| `npm --prefix player-terminal run verify`, `npm run test:admin-v2`, `npm run audit:architecture` | Passed, including 507 Admin tests and 92 architecture checks |
| `npm test` | Passed with one opt-in PostgreSQL skip. A separate disposable database invocation passed all five reservation tests with no skips. |
| Backend `typecheck:all`, `test:player-market-assets`, `smoke` | Passed across 28 Edge roots, 81 Stock checks and the backend smoke suites |
| Player Playwright integration, charts, loans and Market-to-Story | 270, 36, 57 and six passed. Nine additional sale guards passed. |
| Admin Players, Market, general and loans browser commands | 25 groups, 50 checks, 54 checks with eight expected legacy exceptions, and the loan browser command passed |
| Admin lifecycle and `--with-webkit-picker` | 34 and 46 passed. WebKit report-only diagnostics remain as recorded in the previous check. |
| Supplemental WebKit phone keyboard | Plain Tab did not reach View. Strict Option+Tab bounds failed at 200%. Independent activation and return succeeded. |

Verify each named manifest from its directory beside the checkout with `shasum -a 256 -c`. The new offline roster gallery includes 16 phone captures and two larger native views. All 18 embedded images matched their sources in the local viewer tests at 320 and 1366px. No external requests were observed.

| Evidence | Entries | SHA-256 |
| --- | ---: | --- |
| `frd020-detail-live-dec15/journeys.sha256` | 159 | `97bf26f98159cbb7f73b034f0406b17cad4bc44275238cd60f0306d078e7cae9` |
| `frd303-detail-class-dec15/journeys.sha256` | 126 | `60d83d57c74b3e5aaeffc474094cd63e6af00835341910117de121ba709d2541` |
| `frd020-detail-live-dec15/refusals.sha256` | 159 | `340abc05fc3c01e9e6cbc041f70363239adf3fee7528fda37b3c86aa77d1241f` |
| `frd020-detail-live-dec15/comparison/files.sha256` | 9 | `eabe065477f019a7e58a31029dfde0b7605807f6c37b9d88ff68ab8d9f1c3aca` |
| `outputs/Econovaria-Roster-970a1ceba.html` | 1 | `677f37a66a3a253d7d9614aa560784e33f7cffd020b3eaa62cff18b1fd0d98ab` |
| `frd015-detail-gallery-dec15/gallery.sha256` | 31 | `1f0e6be1b4093cb66c66a0eac64a1cf662e9c00845eab457507e147c0acd9128` |
| `frd015-detail-review-dec15/application.sha256` | 670 | `d9de5877b6bfbf25e07028b9c70739a216f744e2e77d5b39b10d843edf4d9e08` |

## Release and next action

Main remained `6728998b9c7f68f5cbdf1cacc4af155401e236fd` after [#1150](https://github.com/kohnerbouchard-star/Student-Profile/pull/1150). At 15:32 KST its [immutable build](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/49474920434/job/152304043406) had passed, [the deployment job](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/49474920434/job/152304292936) was pending and the previous [#1149 job](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/49462709349/job/152264020170) was waiting. No matching Vercel deployment for main, this application or the three separate draft heads in the [previous check](../frd-020/declined-price-and-class-picker-dec15.md#hosted-and-release-status). The [protected staging process](https://github.com/kohnerbouchard-star/Student-Profile/blob/6728998b9c7f68f5cbdf1cacc4af155401e236fd/docs/operations/release-pipeline.md#first-main-qualification) still requires independent custody, a signed restore result and exact controls. Keep that work with the release owner. The separate production branch remains `196b88e6dec9fc951ae0e690fe96057d67bf7bf5`. No release trigger or scheduler was changed.

Continue the compact focus bounds, tablet badge and credential wording checks under FRD-015/016. For FRD-020 verify loss of connectivity and a later successful manual price refresh during another review. The audit remains mandatory at blob `f7312441f3d95979e677751abe0afaf23b68e28d`.
