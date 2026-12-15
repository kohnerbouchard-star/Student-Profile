# Market declined orders and Overview class selection

15 December 2026, Asia/Seoul · [Master](../../../../roadmaps/econovaria-frontend-redesign-master-v1.md) · [UI text audit](../../../../roadmaps/econovaria-frontend-redesign-ui-text-audit-v1.md) · [Previous settlement evidence](market-recovery-and-overview-dec15.md)

**Local integration only.** The paired runtime on `feat/econovaria-frontend-redesign-freshness-20261210` is `758c05f55120938c3cd0cba3dc08f2e0509b2930`, tree `31995f1d890b280ea938cf56c0142ced569d4ba7`. The documentation and connected Roster source binding follow this application. No new task is verified complete. FRD-104 still needs FRD-100/020/024 and FRD-201 needs FRD-200/017.

## Scope and source

The branch started clean at `9b3812d1e0dda2e48272f5e4a317002ad17c6a72`. The [registration PR](https://github.com/kohnerbouchard-star/Student-Profile/pull/1132) merged as `1eb26624f0ca4aec344905f3e6fbf2dff948c13c`. The mandatory audit on the active branch and main is blob `f7312441f3d95979e677751abe0afaf23b68e28d`. The active [execution prompt](../../../../prompts/econovaria-frontend-redesign-execution-v1.md) retains the later copy acceptance rules at `bd8937e2ca7628888df12067293c213eb08afe44`.

| Change | Source | Scope |
| --- | --- | --- |
| FRD-015/020 | `da804e58a9b97876656491f70692abfa73619513` | Keep a declined trade with its original review. Refresh prices after dismissal without sending a trade. |
| FRD-013/015 | `4534dd2133e492288b5e6aab85b4f29f380997c8` | Keep the active class and permission message visible with enlarged text. |
| FRD-015/020 | `758c05f55120938c3cd0cba3dc08f2e0509b2930` | Stop the scroll to the previous opener. Strengthen the browser and renderer checks for both directions of trade. |

## Player Market

The [order flow](../../../../../player-terminal/src/features/market/market-order-flow.js) distinguishes a recognized price or tick refusal on the first submission from a refused retry after a lost receipt. The [receipt lifecycle](../../../../../player-terminal/src/features/market/market-receipt-lifecycle.js) owns the result until the Player closes the original review. The [operation observer](../../../../../player-terminal/src/recovery/player-operation-instrumentation.js) no longer competes with this inline result. The [controller](../../../../../player-terminal/src/recovery/player-recovery-controller.js) observes the current terminal and route. Leaving Market or ending the session retires the price reminder.

| Situation | Visible text and behavior |
| --- | --- |
| Confirming | Closing the review leaves the original order pending. The focused ticket stays visible. |
| First price or tick rejection | “Order declined. The price changed.” or “Order declined. The market updated.” appears beside “Review outcome”. No interim shell message. The [review](../../../../../player-terminal/src/features/market/market-order-dialog-view.js) focuses its explanation. “Close review” replaces “Cancel” after submission. |
| After dismissal | One “Refresh Market” action reads the directory. “Refreshing Market…” is disabled during the read. Success restores the listing and removes the message. Failed reads keep recovery available. “Hide notice” sends nothing. |
| Reply missing or retry declined | Preserve “Trade unconfirmed” with the prior receipt safeguards. A retry cannot establish that the first submission failed. No replacement order or fresh retry key. |

[Recovery language](../../../../../player-terminal/src/recovery/player-recovery-contract.js), [state assertions](../../../../../player-terminal/tests/player-recovery-states.mjs), [renderer contract](../../../../../player-terminal/tests/market-order-flow.mjs) and [interaction tests](../../../../../player-terminal/tests/browser/player-business-market.spec.mjs) cover the new handoff. The original test observed an extra shell notice. After removing it, the earlier build `4534dd213` passed 266 of 267 checks. WebKit let the previous smooth scroll carry the focused status above the screen. The stronger pre-fix test failed on first visibility. The final code focuses the notice and centers it immediately. The repeated test passed 24/24, then the complete matrix passed. The earlier renderer digest failed on the single intentional dismissal-label change. The updated digest is paired with explicit assertions that both actionable reviews retain Cancel and both declined and uncertain reviews show Close review and disable an ordinary confirmation.

## Admin Overview and teacher workflow

The [Overview picker](../../../../../admin/v2/src/app.js) uses the existing drawer. Its [scoped styles](../../../../../admin/v2/styles/shell-ux.css) reduce excess spacing and wrap the class name without reducing the chosen text scale. On the 320px problem case the focused option had needed 331px in a 246px list. It now fits at 247px in a 415px list. The permission explanation took 288px. In the [browser check](../../../../../scripts/admin-v2-game-lifecycle-browser-smoke.mjs) the 32-class picker preserved the current selection, keyboard focus and scroll during delayed Overview responses. A denied read removes class choices and focuses “Game list is unavailable” with the reason. Closing returns to the active class.

Chromium and WebKit covered 320×568, 768×1024 and 1366×768. Measured text went from 15.04 to 30.08 CSS pixels. The 18 mounted scenarios had no page errors or enforcing policy violations, and exactly one intended 403 each. WebKit retained two report-only diagnostics per document even on the script-free control. No policy or error suppression changed. Full clean-console acceptance remains open.

**Roster follow-up.** On the same application, the 320px extended keyboard and touch probe reproduced the name clipping after reaching View without programmatic scrolling. At 200% the long-name detail drawer left only about 14px of Close visible. Escape returned, but the center of Close was off screen. Seven of eight returns succeeded. Check the existing selected detail child under FRD-015/016 with FRD-202 kept planned. Clarify the distinction between the name a Player sees and staff labels and notes. “Authoritative account status” and “Edit admin metadata” remain review findings. Keep the existing protected credential text. This finding is separate from the passing class picker.

## Local connected evidence

All three runtime archives match the same 3,129 files at manifest digest `61a1331f7c8e92b5c329a921242dfd2448d8e4f24e8dd29664bf27d466f66794`. Migration tree `0fa8ac6b5feb9afef49107ccaf896c5e326c4b1c` supplied 510 migrations per run. The disposable PostgreSQL and PostgREST fixtures use installed handlers, synthetic sessions, accounts and controlled time. Five provider extension statements were excluded and scheduler metadata was inert. Authentication at the hosted boundary, provider admission and scheduler execution are outside this evidence.

| Size | First price refusal | Original receipt replay | Approval from Overview | Select class and borrower first |
| --- | --- | --- | --- | --- |
| Phone | `run.94f34c` | `run.7usbq2` | `run.G2JSkC` | `run.U4gk40` |
| Tablet | `run.Ek8vLh` | `run.2xOtdt` | `run.RGiewp` | `run.wxEOrO` |
| Laptop | `run.GnDNZQ` | `run.bVujWP` | `run.VBpjTk` | `run.2fwv4z` |

- Market ran in Chromium 320×568 and 1366×768 and WebKit 768×1024. In the first cohort an authoritative stale-price refusal returned 409 with no trade or debit. All 15 unassisted measurements kept the focused result unobstructed, with zero vertical drift. On both Chromium profiles the initiator trace distinguishes one deliberate directory GET in the recovery controller from the subsequent invalidation controller GET and selected-history read. The browser clock separated these phases. In earlier unpaused laptop probes two reads could overlap. Their individual initiators were not recorded.
- The second cohort bought 0.0001 ARC at ELD 999,999,999,999.9997. Tick 43 moved Market to ELD 999,999,999,999.9998 and extended history from 32 to 33 observations while the original terms, inspected point, range and focus stayed intact. The committed response was lost. The same payload and key recovered one original receipt. Each database showed one trade and one ELD 100,000,000 debit.
- FRD-303 ran in Chromium 320×568, WebKit 820×1180 and WebKit 1366×768. Three direct approval runs and three additional selections verified the teacher’s ECO 200 approval, one fewer pending application and the Player’s ECO 20 payment. SQL confirmed ECO 180 principal left. Each additional run switched from class C to A, excluded B, reconciled 32 roster identities and matched the same borrower through the loan and payment. Four out-of-scope reads returned 404 per profile. One earlier diagnostic sampled a sliding drawer. The completed test waits for the animation before testing visibility.
- The existing Player reference ran again in Chromium 320×568 (`run.3mUUrQ`) and WebKit 1024×540 (`run.bzEL7p`). The actual history changed to ELD 8.2502 while the sale under review stayed at ELD 8.1251. The queued illustrated Story waited until the review closed. One acknowledgement, one linked Contract decision, one trust adjustment and zero trade submissions were recorded. Chronicle returned the original choice after archival, changed author text and a full reload. A second scoped session agreed and a foreign session saw no choice. Media, shell and auxiliary balances were fixtures. This is bounded Story and Chronicle evidence, leaving full FRD-300 acceptance and the specific Attendance journey open on this source.

## Verification and remaining work

The following commands ran on the application above. The separate native fixtures exercised the installed routes and state changes. The browser suites use local interception for controlled faults.

| Check | Final local result |
| --- | --- |
| `npm --prefix player-terminal run verify`, `npm run test:admin-v2`, `npm run audit:architecture` | Passed, including 507 Admin and 92 architecture tests. Generated inventory matches the baseline. |
| `npm test` | Passed with one explicit PostgreSQL reservation skip. The opt-in test then ran against a disposable local database, 5/5 passed with zero skips. |
| Backend `typecheck:all`, `test:player-market-assets`, `smoke` | Passed. Typecheck covered 28 Edge roots and Stock tests passed 81/81. |
| Player Playwright with `integration.mjs`, `zoom.mjs`, `loans.mjs` and `story.mjs` | 267/267, 36/36, 57/57 and 6/6. Chromium phone and laptop, WebKit tablet, with some tests setting their own compact viewports. Nine supplementary sell receipt guards passed. |
| Admin `test:admin-v2:market-browser`, `test:admin-v2:browser`, `test:admin-v2:loans-browser` | 50 Market checks and 54 general checks passed, with eight expected legacy exceptions explicitly recorded by the general suite. Loan browser command passed. |
| `node scripts/admin-v2-game-lifecycle-browser-smoke.mjs` | 34/34 in Chromium 159. The supplemental `--with-webkit-picker` run using the installed Playwright 1.61.1 browser pair passed 46/46 in Chromium 149 and WebKit 26.5. |

The original red tests and scroll diagnosis are preserved in `frd020-minimized-review-dec15` beside the checkout. The isolated connected tests are separate from the browser suites with mocked service responses. Visual inspection covered pending and declined quotes, the updated chart, the class picker, the denial, Overview, borrower detail, principal progress and the illustrated decision record. Emulation does not establish physical device, scanner, minimum OS version or screen reader compatibility.

## Evidence integrity

Use the paths relative to `work/`, except for the portable review under the workspace’s `outputs/`. Verify each manifest from its own directory with `shasum -a 256 -c`. The review includes 72 source captures. Its six local gallery runs across Chromium and WebKit checked 144 frames, switching devices, Escape, touch, keyboard and full-size viewing. No external requests were needed.

| Evidence | Entries | SHA-256 |
| --- | ---: | --- |
| `frd020-visible-live-dec15/journeys.sha256` | 159 | `c41b22737a82614c245906c6ac56cd4288efa71e88149fa0d8fd83b1edebda1b` |
| `frd303-visible-class-dec15/journeys.sha256` | 99 | `306f97be5f7a862ac484afef4ea7ae878e592323592f02f49d8b71821fca186d` |
| `frd303-visible-class-dec15/selection/journeys.sha256` | 119 | `bdc1d7ac7946603bc1a4a1fe51399cab8a83a78b5dcf496350c8b63a687fb09e` |
| `frd020-visible-live-dec15/refusals.sha256` | 159 | `f123ff241159b44155f919d21541973d1a51ed7adbee9a8b90005c5a079c383e` |
| `frd303-visible-class-dec15/selection/comparison.sha256` | 3 | `762c14ebbf988c230274839e4cc95df7068ed7532305b1d85173769ad7be45aa` |
| `frd300-visible-story-dec15/story.sha256` | 61 | `74038ffa597534a59e77102013e9bc9a43e7b7814d39f8592143213a3b8c2b08` |
| `frd202-compact-probe-dec15/evidence.sha256` | 33 | `d62befbde85b88261678eccd4a79e826c7304f9938d26c91d1375b01fe951064` |
| `outputs/Econovaria-Market-and-Overview-758c05f55.html` | 1 | `0d83efa369e84728b97295dc8d2324c43661708ed589bbe8c82e47ea2f03794b` |
| `frd020-refusal-gallery-dec15/gallery.sha256` | 14 | `4c56d306a942f0029ad5fecd6989c5af5531d504edd78cc13bc1a3d859530970` |
| `frd020-visible-review-dec15/application.sha256` | 583 | `6f014796a529f3759ae530b73a08a623ebd5c8f15cdb0ebfb23686f5c0f6e148` |

## Existing capability owners

The scope review for the earlier smaller Player client at `1226d3a660ff9ee5344bca4ad7b59066a406e6b3` does not cover this integrated branch. Its 35-path aggregate previously refused inventory and connected Roster paths. Preserve independent review and enforce the existing scope checks. Crafting [#1114](https://github.com/kohnerbouchard-star/Student-Profile/pull/1114) remains a separate draft. [Loan notices](https://github.com/kohnerbouchard-star/Student-Profile/pull/1118) and [freshness](https://github.com/kohnerbouchard-star/Student-Profile/pull/1122) remain merged. The six completed December corrections remain closed.

## Hosted and release status

At 15:15 KST, main was `6728998b9c7f68f5cbdf1cacc4af155401e236fd` after [#1150](https://github.com/kohnerbouchard-star/Student-Profile/pull/1150). Tree `fa1fc35e7fa7f790075d4187937cf0a7a6513e33` differs from the redesign. Its [Release Pipeline CI](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/49474920427) passed all five jobs. The [immutable build](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/49474920434/job/152304043406) passed. [Apply, deploy, and verify staging](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/49474920434/job/152304292936) was pending. The [previous run](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/49462709349/job/152264020170) was waiting. The [first main qualification](https://github.com/kohnerbouchard-star/Student-Profile/blob/6728998b9c7f68f5cbdf1cacc4af155401e236fd/docs/operations/release-pipeline.md#first-main-qualification) requires independent recovery custody, a signed restore report and protected controls on the exact main source. Keep the initial mutation job unapproved. Release owners retain RP-07 and RP-09. The isolated database and disabled fixture scheduler do not satisfy that requirement.

The [current beta handoff](https://github.com/kohnerbouchard-star/Student-Profile/blob/6728998b9c7f68f5cbdf1cacc4af155401e236fd/docs/roadmaps/econovaria-beta-completion-roadmap-v1.md) also records the prior preview’s separate Staff confirmation and session errors. #1150 changed signup and resend, web review, and the release acceptance probe. Its email and Edge handlers need the same pinned origin. The probe requires enrolled staff and a selected classroom. The release team still needs protected RP-07 recovery custody, real caller verification and RP-09 entitlement and identity evidence. The local classroom uses synthetic enrollment and cannot qualify those controls.

The following drafts are separate capability owners. Workflow totals exclude the one skipped FX Temporal Cutover Qualification per draft. No matching Vercel deployment was found for the three draft heads, this local application or main.

| Draft | Head | Successful workflows |
| --- | --- | ---: |
| [#1143 Player request identity](https://github.com/kohnerbouchard-star/Student-Profile/pull/1143) | `59ffc0b2fbae8c89dd5b55a8dae551a9217d731f` | 22 |
| [#1144 Stock API](https://github.com/kohnerbouchard-star/Student-Profile/pull/1144) | `8c39c7652925a249314eeb75df00b39a75e79c23` | 14 |
| [#1145 Overview](https://github.com/kohnerbouchard-star/Student-Profile/pull/1145) | `5a20f9d52e80127347f13e1c21f2263fb9954f83` | 24 |

The Docker daemon socket was unavailable at the local recheck. No provider replay, protected action, push, merge, scheduler edit, release trigger change or production operation occurred. The release branch stayed at `196b88e6dec9fc951ae0e690fe96057d67bf7bf5`.

**Next action.** Under FRD-015/016, keep the selected Player’s name and Close accessible in the 320px detail drawer at doubled text, including keyboard wrap and touch return. Check the staff-only wording in the same scope. Under FRD-015/020, test a new review during an overlapping manual and scheduled refresh. Keep the unmatched staging build separate.
