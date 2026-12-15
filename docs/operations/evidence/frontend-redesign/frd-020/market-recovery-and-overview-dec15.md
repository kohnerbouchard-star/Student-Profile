# Market recovery and Overview class selection

15 December 2026, Asia/Seoul · [Master](../../../../roadmaps/econovaria-frontend-redesign-master-v1.md) · [UI text audit](../../../../roadmaps/econovaria-frontend-redesign-ui-text-audit-v1.md) · [Previous precision and class evidence](exact-settlement-and-class-access-dec15.md)

**Local integration only.** The paired runtime on `feat/econovaria-frontend-redesign-freshness-20261210` is `6ac614b8411fc10f1a0e8dec76dddef79b73c0d1`, tree `6a517abdd53155ef3bd3c29d9cd687512835f585`. The documentation and connected Roster source binding follow this application. No new task is verified complete. FRD-104 still needs FRD-100/020/024 and FRD-201 needs FRD-200/017.

## Scope and source

The branch started clean at `d610c402b7fda948731e27428627b070b8017f3b`. The [registration PR](https://github.com/kohnerbouchard-star/Student-Profile/pull/1132) merged as `1eb26624f0ca4aec344905f3e6fbf2dff948c13c`. The mandatory audit on the active branch and main is blob `f7312441f3d95979e677751abe0afaf23b68e28d`. The active [execution prompt](../../../../prompts/econovaria-frontend-redesign-execution-v1.md) retains the later copy acceptance rules at `bd8937e2ca7628888df12067293c213eb08afe44`.

| Change | Source | Scope |
| --- | --- | --- |
| FRD-015/020 | `2bac53ceeaf28f43fbc7880ce67616f35b05e904` | Settlement and recovery presenters, retained-key guard and tests |
| FRD-013/015 | `84d5c3f4781b5098c4c204a35048ff1f5ceb7f0d` | Browser policy control and WebKit capture |
| FRD-020 | `556c35b17675303ff52e23bafd3b2bafd93a6bff` | Two line wraps brought the adapter within the existing size limit |
| FRD-016/020 | `70e8db1690bdf886c201dc8ad25bafff7b91c405` | Whole directory prices, keyboard and touch assertions |
| FRD-013/015 | `6ac614b8411fc10f1a0e8dec76dddef79b73c0d1` | Enlarged recovery text, action bounds and waiting for dismissal before checking restored class focus |

## Player Market

The [order flow](../../../../../player-terminal/src/features/market/market-order-flow.js) rechecks the existing Player API’s retained state after session synchronization. A lost key sends zero new orders. The [receipt lifecycle](../../../../../player-terminal/src/features/market/market-receipt-lifecycle.js) ties the result to an opaque review marker and the existing session epoch. Only the submitting mount receives the marker and outcome. No account, payload, retry key or session data travels in this event.

The [instrumentation](../../../../../player-terminal/src/recovery/player-operation-instrumentation.js) limits inline handling to participating buy and sell settlements. Quote creation and the existing first price-change handling stay separate. The [controller](../../../../../player-terminal/src/recovery/player-recovery-controller.js) retains one bounded reminder independent of other actions. An unrelated success cannot establish a trade’s result. Multiple unresolved trades retain a shared reminder. A session change clears it. A delayed result after navigation never reopens a retired dialog.

| Situation | Earlier observation | Rendered result |
| --- | --- | --- |
| Lost receipt | The shell and trade review both gave recovery instructions. | One focused “Trade unconfirmed” message. Minimizing during submission preserves “Review outcome”. |
| Second attempt refused | The shell switched to conflict even though the first response was lost. | The original result stays unconfirmed. The retry button disappears. No automatic resubmission occurs. |
| Review dismissed | A new quote or Store operation could discard the warning. | “Check your holdings and checking activity before placing another order. Refreshing won’t resend the trade.” The check refreshes data and preserves uncertainty. “Hide notice” restores keyboard access without changing the result. |
| Matching receipt | A general warning could outlive the trade. | “Order already completed” identifies the original receipt. Closing it returns focus to Market. |

[Recovery copy](../../../../../player-terminal/src/recovery/player-recovery-contract.js) and [notice layout](../../../../../player-terminal/css/player-terminal-recovery.css) keep the warning and both actions readable. At 200% root text the previous tablet and laptop notice overflowed by 76 CSS pixels. In the corrected [browser test](../../../../../player-terminal/tests/browser/player-business-market.spec.mjs), both controls sit below the message at 100% and 200%, measure at least 44 pixels high and fit the viewport. [Controller tests](../../../../../player-terminal/tests/player-recovery-states.mjs) cover overlapping Store recovery, two unresolved trades and session retirement.

The [directory layout](../../../../../player-terminal/css/player-terminal-finance-v2.css) now lets a long quote move below the asset name. The [rendered range test](../../../../../player-terminal/tests/browser/player-market-value-meaning.spec.mjs) first failed on phone and laptop. After the change it kept all digits of ECO 99,999,999,999,999.9999 together at the tested widths.

## Admin Overview

The [class lifecycle test](../../../../../scripts/admin-v2-game-lifecycle-browser-smoke.mjs) exercises two and 32 games at 320×568, 768×1024 and 1366×768. It compares actual navigations against a script-free document with the same response headers and enforced meta policy. The focused selection and scroll offset survive a delayed Overview reply. The previous class read is cancelled. The resume review uses the chosen class. Escape must dismiss the dialog and restore visible, unobscured focus. A deliberate denied list request returns 403 and shows the existing access guidance.

WebKit emitted two report-only warnings per document even without scripts. Its screenshot helper also tried to insert an inline stylesheet in the control. WebKit frame capture avoids that insertion on the mounted application. An extra console error and a forbidden stylesheet injection each failed a separate negative control on the earlier picker script. The test still rejects new application errors and policy violations. No policy or release settings changed. The mirrored report-only messages keep clean-console acceptance open.

## Two local journeys on the same build

Both archives match 3,129 Git files, manifest `ff8f5b7612ad73f94b6c98711bd0ed87be40d9d650625055753050fb48a222fe`. They use migration tree `0fa8ac6b5feb9afef49107ccaf896c5e326c4b1c`. Each isolated run used local PostgreSQL, PostgREST and installed handlers with fixture identity, seed data and clock. The replay loaded 510 migration files, omitted five provider extension statements and used inert scheduler metadata. Hosted identity, private realtime admission and production scheduling remain outside this evidence.

| Device | Market | Overview to Player |
| --- | --- | --- |
| Phone | Chromium 320×568 `run.QZLsRw` | Chromium 320×568 `run.dM8mST` |
| Tablet | WebKit 768×1024 `run.Lq2JAj` | WebKit 820×1180 `run.68e06P` |
| Laptop | Chromium 1366×768 `run.bYnRJN` | WebKit 1366×768 `run.zbFR8D` |

1. At tick 42 an adjacent unreviewed price was refused without a trade. The Player bought 0.0001 ARC at ELD 999,999,999,999.9997. The server settled the purchase and the browser lost its reply. At tick 43 the quote and chart advanced to ELD 999,999,999,999.9998. History grew from 32 to 33 points. The inspected point, range, original price and focus stayed in place. One deliberate retry used the same body and key. The original receipt returned. SQL showed one trade and one ELD 100,000,000 debit. Each directory value fit before and after refresh.
2. For FRD-303 each teacher opened one of two applications in a class of 32 and approved ECO 200. The count fell to one. The Player saw the new loan and repaid ECO 20. SQL confirmed one disbursement, one repayment and ECO 180 principal remaining. A second request stayed pending. The forecast’s 11 due dates matched in each class. These journeys cover approval and repayment, with the existing loan owners unchanged.

## Verification and remaining work

The following commands ran on the application above. The separate native fixtures exercised the installed routes and state changes. The browser suites use local interception for controlled faults.

| Check | Final local result |
| --- | --- |
| `npm --prefix player-terminal run verify`, `npm run test:admin-v2`, `npm run audit:architecture` | Passed, including 507 Admin tests. Generated inventory matches the baseline. |
| `npm test` | Passed with one explicit PostgreSQL reservation skip. The opt-in test then ran against a disposable local database, 5/5 passed with zero skips. |
| Backend `typecheck:all`, `test:player-market-assets`, `smoke` | Passed. Typecheck covered 28 Edge roots and Stock tests passed 81/81. |
| Player Playwright with `integration.mjs`, `zoom.mjs`, `loans.mjs` | 255/255, 36/36 and 57/57. Chromium phone and laptop, WebKit tablet, with some tests setting their own compact viewports. Nine supplementary sell receipt guards passed. |
| Admin `test:admin-v2:market-browser`, `test:admin-v2:browser`, `test:admin-v2:loans-browser` | 50 Market checks and 54 general checks passed, with eight expected legacy exceptions explicitly recorded by the general suite. Loan browser command passed. |
| `node scripts/admin-v2-game-lifecycle-browser-smoke.mjs` | 31/31 in Chromium 159. The supplemental `--with-webkit-picker` run using the installed Playwright 1.61.1 browser pair passed 40/40 in Chromium 149 and WebKit 26.5. |

The fixture copy test also checked a refused retry at 200% text in three profiles. WebKit tablet and Chromium laptop had overflow before the correction. The final message row, controls, readable price, denied game-list message, original receipt, Overview and loan progress were inspected visually. These are viewport, DOM, accessibility-tree and keyboard observations. They do not establish full browser zoom, physical device or screen-reader behavior.

Earlier failures are retained separately. The original implementation failed the rejected-retry and lost-key tests. The initial architecture inventory reported 501 lines. The limit stayed unchanged. Two browser cases raced receipt focus and touch layout. The strengthened checks passed 18 repeated runs. Initial chart and loan batches were interrupted by low disk space. The supplemental picker check observed focus before the review had closed. The results above use completed reruns.

## Evidence integrity

The following directories sit next to the checkout. Run `shasum -a 256 -c` with the named manifest from its directory. The portable review contains 42 original captures and uses no remote requests. Its phone, tablet and laptop gallery controls were also checked in both engines.

| Evidence | Entries | SHA-256 |
| --- | ---: | --- |
| `frd015-accessible-live-dec15/journeys.sha256` | 156 | `663b8c7850e42e41785575ff9edb6c1ccdcd998353731310476274693147935e` |
| `frd303-accessible-class-dec15/journeys.sha256` | 99 | `5d036e2ec1f13b239cd1c53718ff8f1ee5c0ecdcea6b351488ee7a3f77f8dfb5` |
| `frd015-accessible-review-dec15/application.sha256` | 505 | `7220c6428f76687809dc0923f6af5373d61ce138d597c60b54bdd23b537e360b` |
| `frd015-accessible-gallery-dec15/gallery.sha256` | 11 | `f1efd63b41161bc2383aa0a30b0857c18dc409fc86a20e33a24026a15eb6956d` |
| `outputs/Econovaria-Market-and-Overview-6ac614b84.html` | 1 | `395f0a8351e8a13bb743b88d18e9df1c29701c5c26abce3fbdd59af2f290b42a` |

The current evidence directory includes the failed test-copy parse and disk-limited capture attempts. `notice-scale.log` records the successful rerun. The separate earlier directories `frd015-market-recovery-dec15` and `frd015-verified-dec15` preserve initial failure logs. The 70e8db169 and earlier native runs are distinct from the final source.

## Existing capability owners

The scope review for the earlier smaller Player client at `1226d3a660ff9ee5344bca4ad7b59066a406e6b3` does not cover this integrated branch. Its 35-path aggregate previously refused inventory and connected Roster paths. Preserve independent review and enforce the existing scope checks. Crafting [#1114](https://github.com/kohnerbouchard-star/Student-Profile/pull/1114) remains a separate draft. [Loan notices](https://github.com/kohnerbouchard-star/Student-Profile/pull/1118) and [freshness](https://github.com/kohnerbouchard-star/Student-Profile/pull/1122) remain merged. The six completed December corrections remain closed.

## Hosted and release status

At 14:39 KST, main was `3c92c1543ed5c5cd247f782673e131eebedde6cb` after #1149. The [immutable build](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/49462709349/job/152263470740) passed. [Apply, deploy, and verify staging](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/49462709349/job/152264020170) was waiting. The [first main qualification](https://github.com/kohnerbouchard-star/Student-Profile/blob/3c92c1543ed5c5cd247f782673e131eebedde6cb/docs/operations/release-pipeline.md#first-main-qualification) requires independent recovery custody, a signed restore report and protected controls on the exact main source. Keep the initial mutation job unapproved. Release owners retain RP-07 and RP-09. The isolated database and disabled fixture scheduler do not satisfy that requirement.

The following drafts are separate capability owners. Workflow totals exclude the one skipped FX Temporal Cutover Qualification per draft. No matching Vercel deployment was found for the three draft heads or main.

| Draft | Head | Successful workflows |
| --- | --- | ---: |
| [#1143 Player request identity](https://github.com/kohnerbouchard-star/Student-Profile/pull/1143) | `59ffc0b2fbae8c89dd5b55a8dae551a9217d731f` | 22 |
| [#1144 Stock API](https://github.com/kohnerbouchard-star/Student-Profile/pull/1144) | `8c39c7652925a249314eeb75df00b39a75e79c23` | 14 |
| [#1145 Overview](https://github.com/kohnerbouchard-star/Student-Profile/pull/1145) | `5a20f9d52e80127347f13e1c21f2263fb9954f83` | 24 |

The Docker daemon socket was unavailable at the local recheck. No provider replay, protected action, push, merge, scheduler edit, release trigger change or production operation occurred. The release branch stayed at `196b88e6dec9fc951ae0e690fe96057d67bf7bf5`.

Next under FRD-015/020, check the minimized **first** price refusal and its refresh guidance separately from a rejected retry. Under FRD-013/015 check long-list denial and focus return at 200% text. Physical devices, minimum platform versions, assistive technology, all remaining route wording, hosted qualification and release evidence are open.
