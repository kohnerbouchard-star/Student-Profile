# Market intervals and game selection

15 December 2026 · FRD-013, FRD-014, FRD-015, FRD-016, FRD-020 and FRD-021 · linked FRD-303 evidence

**Local verification only.** The source on `feat/econovaria-frontend-redesign-freshness-20261210` is `0427812c87afbfddece60842cc3696d910a85d42`, tree `60bd39b9eedd87ba07a9e57e994412cd8759f1e0`. The [previous checkpoint](../frd-021/market-waits-and-payments-dec15.md) ends at `93d8b813888d84c36ae90b790896ab13bba8990b`. The [master](../../../../roadmaps/econovaria-frontend-redesign-master-v1.md) keeps the same 82 IDs, dependencies and statuses. The branch includes earlier development history. Do not promote this branch over main's release pipeline.

## What changed

| Source | Owner and bounded change |
| --- | --- |
| `6e54ed905d44647fd8471ce406f2a31df42505d7` | FRD-013/015. [Overview shell](../../../../../admin/v2/src/app.js) retains the focused game choice through an unrelated read. [Lifecycle browser checks](../../../../../scripts/admin-v2-game-lifecycle-browser-smoke.mjs) cover cancellation, stale delivery, a new class and a denied game list. |
| `54df05415165fcff43c1b117b867566da2c98648` | FRD-016. [Installment presentation](../../../../../player-terminal/src/pages/loans-history.js), [forecast units](../../../../../player-terminal/tests/loans-lifecycle-forecast.mjs) and [installed Loans checks](../../../../../player-terminal/tests/browser/player-loans-lifecycle.spec.mjs). |
| `fe6af6a06f42abe258e943fc63932a4ebe2f0b5b` | FRD-013. [Picker wording](../../../../../admin/v2/src/app-presentation.js) identifies the denied resource and retains the request reference. |
| `2e799e36d3cce386e63afa587c44ad06c5eb64f3` | FRD-014/020. [Chart model](../../../../../player-terminal/src/features/market/price-history.js), [range publication](../../../../../player-terminal/src/features/market/market-history-view.js), [inspection](../../../../../player-terminal/src/features/market/market-chart-inspection.js), [observation table](../../../../../player-terminal/src/features/market/market-observation-view.js), [route](../../../../../player-terminal/src/pages/market-page.js), [shell](../../../../../player-terminal/src/app.js), [responsive styles](../../../../../player-terminal/css/player-terminal-finance-v2.css), [units](../../../../../player-terminal/tests/market-price-history.mjs) and [browser cases](../../../../../player-terminal/tests/browser/player-market-gap-range.spec.mjs). |
| `40ab312d5dbe1ab3fd1c88521c89fb276c13ef73` | FRD-015/020. A phone probe caught the old “outside” notice after a 403 and successful reread. Clear it with the revoked selection. The regression verifies both empty text and hidden status. |
| `0427812c87afbfddece60842cc3696d910a85d42` | FRD-013/015. The [shared dialog](../../../../../admin/v2/src/components/AdminDialog.js) offers explicit keyboard traversal for the button list. Only Select game opts in. The lifecycle smoke exercises both directions and alert exit. |

## Player Market

The original four-point regression had no way to expand the latest interval. A five-day gap in the database fixture left five recent records spanning less than 0.01 CSS pixels on the full scale. **Since last gap** appears when the existing gap rules leave at least two distinct times. It fits real elapsed time, including tied records, and uses the same five-minute archive boundaries as the plotted breaks. All observations remains the default. Last 24 retains its original tick ordering for membership. Price comparisons, labels, picker and rows follow the displayed range.

The native class fixture loaded a five-minute archive at tick 6. The latest observations in timestamp order were **12, 7, 15, 16, 17**. The exact picker remains useful when two points are only milliseconds apart. At 320 px their expanded interval spanned 166.24 CSS pixels. The full axis and the selected archive returned after a switch back to All. Only the same session, asset, currency and still-loaded record qualify for restoration. A disappearing range handed focus to the selected alternative or refresh. Denied access cleared both geometry and selection.

A student pinned the archive, narrowed the range and opened a quote for **100 PERX at NRC 4.0001**, total **NRC 400.01**. The current price moved through NRC 6.1257 to NRC 9.0103. The chart changed twice while the same dialog, Confirm button, focus and reviewed text survived. Exactly one quote request and no settlement occurred. Closing returned focus to the buy control. The paired staff reader retained its dialog and inspected record. The fixture used native PostgreSQL, PostgREST, Deno, scoped snapshots and controlled delivery with missing and duplicate notifications. Offline checks confirmed 510 migration inputs and 17 hashes per profile. The private provider was not exercised. DEP-11 remains open for authenticated disconnect, expiry, revocation, rejoin and measured cost. Docker Desktop had no socket at `~/.docker/run/docker.sock`. The local receiver also lacked its projected 1,400 MiB of temporary space.

## Admin Overview

A delayed Dashboard response moved focus to the document body in both the previous application and draft #1145 at `1e82da01c`. After the fix, the selected class button survived the response. Changing games cancelled the old read, ignored its late response and opened Resume game review for the second class without a write. A 403 removed the stale choices and focused the alert. Escape restored the opener.

At `2e799e36d`, plain Tab on WebKit 26.5 left the picker at all three widths. Option+Tab reached the available class. The final picker passed ordinary Tab and Shift+Tab, wrapping, delayed reads, alert exit and return focus at 320, 768 and 1366 px. Each final WebKit trace contains seven plain Tabs and two reverse Tabs. See `work/frd013-overview-webkit-dec15/final/{screenshot,frames}/results.json`. The ordinary screenshot path generated four inline-style policy events per width. Independently captured frames recorded no injected styles, enforced violations or page errors. The console still contained report-only diagnostics, two unhandled second-class Store reads returning 404 and the deliberate game-list 403. **Clean-console acceptance is open.** Keep policy enforcement and fix fixture coverage before repeating it.

## Teacher action and Player result

Each isolated 32-player class started on Overview. The teacher opened Loans and approved one ECO 200 application. The second request remained pending and the alert count changed from two to one. Player saw the approved facility, paid ECO 20 once and opened the matching receipt. Recorded principal was ECO 180 and Checking was ECO 10,180. Eleven projected payments per profile matched the scoped read. The first due time matched SQL to the forecast's millisecond precision. The 18 historical dates retained microseconds. Actual application and SQL owners handled the writes. The fixture used synthetic identities, local bridges and an inert scheduler. The 510 migration inputs exclude five extension-creation statements across three files for unavailable scheduling/network extensions. No hosted account, real classroom or running scheduler was changed.

## Copy and browser acceptance

The [mandatory audit](../../../../roadmaps/econovaria-frontend-redesign-ui-text-audit-v1.md) is blob `f7312441f3d95979e677751abe0afaf23b68e28d` on main and the active branch. Registration [#1132](https://github.com/kohnerbouchard-star/Student-Profile/pull/1132) merged at `1eb26624f0ca4aec344905f3e6fbf2dff948c13c` from `da9220efaf7221ca34db11ad8a77ba7491a56339`. The [execution prompt](../../../../prompts/econovaria-frontend-redesign-execution-v1.md) retains the active copy and release requirements.

- Reviewed Price history, Since last gap, outside-range feedback, unavailable and denied history, empty, stale, recovery, exact quote and unconfirmed-payment states. A gap describes missing observations in loaded history. It implies no specific cause.
- Select game now says “Choose a game to manage.” Permission denial names the game list. The raw error was withheld. Independent tests cover missing and impossible dates, offset timestamps, leap days, unsafe legacy labels and “Due date unavailable”. Dates without a time keep their calendar day.
- Remaining acceptance includes route-wide text, long class lists and narrow date typography, physical devices, supported browser versions, assistive technology and clean consoles. These emulated sizes follow the owner's laptop, tablet and phone requirement.

### Evidence beside the checkout

The local review index is `work/frd020-keyboard-dec15/market-and-overview.html`. The original, intermediate failures and draft bundles remain in `work/frd020-after-gap-dec15`. The final browser evidence below belongs to the application hash above. No earlier screenshot substitutes for final acceptance.

| Profile | Installed Market under `frd020-keyboard-dec15/native` | Teacher to Player under `frd303-loan-final-dec15` |
| --- | --- | --- |
| Phone | `run.MZJPLk`, Chromium 320 × 568 | `run.vKch5h`, Chromium 320 × 568 |
| Tablet | `run.ZFLnOK`, WebKit 768 × 1024 | `run.QLE8zc`, WebKit 820 × 1180 |
| Laptop | `run.NQEadY`, Chromium 1366 × 768 | `run.yiVrVn`, WebKit 1366 × 768 |

The receipt in `frd303-loan-final-dec15/receipt.json` has SHA-256 `6917be75bac7e9e6cc2c5f1d061142ce914a0253767723397eb17808b5b97143`. Its journey manifest covers 99 files. All 60 original gallery links, navigation, touch controls and responsive layouts passed at the three review sizes. Keep the gallery beside its original files.

| Local check at the application source | Result |
| --- | --- |
| `npm --prefix player-terminal run verify`, `npm run test:admin-v2`, `npm run audit:architecture` | Passed, including 507 Admin tests and 92 architecture cases |
| `npm test` | Passed. One PostgreSQL reservation case skipped in the default environment. A dedicated isolated database run passed all five cases including that test. |
| `npm --prefix backend run typecheck:all` and `npm --prefix backend run smoke` | Both passed |
| Installed Player Chromium and WebKit | 132 refresh, review and transaction cases, 57 Loans cases and 36 chart cases passed. The first concurrent chart run passed 35 of 36. WebKit missed a Research sector selection. That case passed three repeats and the full suite passed serially with unchanged assertions. Keep the intermittent result in the record. |
| Admin Chromium | Market 50 checks, Overview 54 checks with eight expected legacy exceptions, lifecycle 25 checks, Loans decline and approval browser smoke passed |
| WebKit game picker | Three widths passed with both capture methods. The independent console limitation above remains. |

See `checks.log`, `release-*.log`, `charts-serial.log`, `control-repeat.log`, `paired-check.log` and `local-evidence.sha256` under `frd020-keyboard-dec15`. The first phone screenshot at the earlier source caught the tap before the full graph repainted. The final harness checked the visible SVG bounding box and captured the settled chart at all three widths.

### Drafts and hosted staging

Current main is `3c92c1543ed5c5cd247f782673e131eebedde6cb`, tree `d900afb9f4242899694e89be3eaf4e178799f239`. [#1149](https://github.com/kohnerbouchard-star/Student-Profile/pull/1149) corrected the release history check for jobs with no assigned runner. [#1148](https://github.com/kohnerbouchard-star/Student-Profile/pull/1148) introduced the staging scheduler bootstrap. Only the connected Roster source file conflicted in the three existing drafts. Both roles were rebound to each integrated parent. Each passed its unchanged path authority, exact runtime equivalence, release validation and 97 contract cases after #1149. The earlier #1148 run passed 94 cases. The original draft scopes remain distinct.

| Draft | Published head and integrated parent | Separate local checks |
| --- | --- | --- |
| [#1143](https://github.com/kohnerbouchard-star/Student-Profile/pull/1143) Player request identity | `59ffc0b2fbae8c89dd5b55a8dae551a9217d731f` from `1b37c31d4b993bb941af3872cbbf7cd3f2647c5c` | 5 paths within 7, 5,304 inputs, order flow and nine directory cases |
| [#1144](https://github.com/kohnerbouchard-star/Student-Profile/pull/1144) Stock API | `8c39c7652925a249314eeb75df00b39a75e79c23` from `20a510da0558219704be9d81dda34f8fd8012417` | 9 within 11, 5,304 inputs and 75 Stock cases |
| [#1145](https://github.com/kohnerbouchard-star/Student-Profile/pull/1145) Overview | `5a20f9d52e80127347f13e1c21f2263fb9954f83` from `5bcec9fd42106ef56e06d7cafcedc98373d2374b` | 15 within 17, 5,305 inputs, 399 units with loopback, four leaderboard and 22 lifecycle cases |

Only the delayed-read fix and its smoke cases from this tranche entered #1145 at `40dcd59a930da6ba4de2db81673f356067819071`. Shared dialog traversal, permission wording, interval controls and loan dates remain on the development branch. The local three-draft rehearsal on #1149 reached `0650dffcb966e4229a1bc50443f8694dd42bb814`, tree `c0eced2f5187ee2b92fb3493dc0ea47d273af0f9`. All 26 changed owner files, 5,308 preserved base files and 5,307 runtime inputs matched. See `frd020-keyboard-dec15/composition/receipt.json`. Its 28 contract tests and secret scan passed. The prior rehearsal on #1148 remains in `frd020-after-gap-dec15/composition/receipt.json`. This rehearsal confers no combined review or release authority.

At 13:28 KST GitHub showed all three as open drafts without merge conflicts. [#1143 checks](https://github.com/kohnerbouchard-star/Student-Profile/pull/1143/checks) had 22 outstanding, [#1144 checks](https://github.com/kohnerbouchard-star/Student-Profile/pull/1144/checks) had 14 and [#1145 checks](https://github.com/kohnerbouchard-star/Student-Profile/pull/1145/checks) had 24. Each skipped the #1005-specific FX qualification. Main had seven successful workflows, one running and one waiting. Vercel returned no deployments matching the three draft heads or this main. The branch with both installed screens has no hosted preview.

The [immutable main build](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/49462709349/job/152263470740) succeeded. The [protected staging job](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/49462709349/job/152264020170) was waiting. The [#1148 staging job](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/49459640720/job/152253393818) was cancelled and [the older waiting job](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/49437795114/job/152179540483) ended in failure. The release owner still requires [first-main qualification](https://github.com/kohnerbouchard-star/Student-Profile/blob/3c92c1543ed5c5cd247f782673e131eebedde6cb/docs/operations/release-pipeline.md#first-main-qualification) including controlled ingress and callers, protected roles and secrets, independent recovery, scheduler inventory and approval on the same candidate. The trigger and `release/production` at `196b88e6dec9fc951ae0e690fe96057d67bf7bf5` are unchanged. No job was approved, cancelled or bypassed here.

**Next dependency-ready action.** Use the existing exact Player client to verify adjacent prices, an unconfirmed reply and one receipt against the reconciled request and Stock owners. Retain the [35-path review boundary](../frd-021/market-refresh-loan-review-dec15.md). Inventory and Roster changes need the actual follow-up review scope. Refresh the pins serially after each reviewed merge. In parallel isolate the missing second-class fixture reads, verify long-list focus and recheck the console. Only a matching merged build can qualify both screens on staging.
