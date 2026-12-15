# Market retry windows and classroom payment feedback

15 December 2026, Asia/Seoul. Local implementation and isolated evidence for FRD-013, FRD-014, FRD-015, FRD-020, FRD-021 and the existing FRD-303 loan child. Parent dependencies and the separate FRD-401 staging gate remain open. No FRD task changed status.

## Sources and ownership

The application tested on `feat/econovaria-frontend-redesign-freshness-20261210` is `d9bb2c571ddf5a13ad1caeb819fa52cc8878507c`, tree `ba52b72d1af24477ba6abab78b88b5fa8839f53d`. It continues [the prior checkpoint](market-handover-access-dec15.md) from `cbd3b8d78c5d9f74728a6a07090598c63a801032`. No release configuration, API contract, database function, migration, scheduler or live target changed on this branch.

| Commit | Scope |
| --- | --- |
| `db02a46482e05ac275de5c22bdef6bd2930ba320` | Staff chart admission and preserved inspection in `admin/v2/src/api/admin-api-client.js`, `admin-api-protocol.js` and `admin/v2/src/routes/market/{MarketController,MarketInstrumentDetail,MarketReadModel,MarketRoute}.js`. Updated the single MarketRoute fingerprint in `scripts/fixtures/admin-market-function-hashes.json` with new reopen coverage in `scripts/admin-v2-market-{snapshot.test,browser-smoke}.mjs`. |
| `9563bb80d2d55b290259f505b7a144cdfbb84a57` | Player wait display and retry readiness in `player-terminal/src/features/market/{market-history-flow,selected-market-history}.js` and `src/pages/market-page.js`. Tests in `tests/market-price-history.mjs` and browser specs `player-market-history-retry-window` and `player-market-value-meaning`. |
| `84b90574c6516c4cbedbf566b097c6353b95aeaa` | Scoped payment response and focus in `player-terminal/src/features/loans/payment-outcome.js`, `src/api/{player-api,request-context}.js`, `src/core/player-terminal-{actions,lifecycle}.js`, `src/pages/{loans-history,loans-page}.js` and `css/routes/player-terminal-shared-details.css`. Updated `tests/app-interactions-characterization.mjs`, `tests/browser/player-loans-lifecycle.spec.mjs` and the generated architecture inventory for one new module. |
| `1534e751f2b5b5a7cd12154b6da140eed1d53355` | Shared the same padding rule among the existing panels. The stylesheet fell from 5,240 to 4,820 bytes under the unchanged 5,000-byte limit. |
| `d9bb2c571ddf5a13ad1caeb819fa52cc8878507c` | Forecast product and balance with an expandable loan reference in `loans-history.js`. Verified by `tests/loans-lifecycle-forecast.mjs` and the mounted lifecycle spec. |

## Two independent Market readers

**Admin.** Reopening the instrument during a 120-second Retry-After previously sent a third chart GET immediately. The client now retains a class-specific wait for both 429 and 503, including a received header followed by an aborted body. Closing the drawer, changing instruments and explicitly refreshing details do not lift the wait. Profile and financial reads continue independently. The last loaded prices and an inspection can survive a same-instrument refresh. A denied or missing read does not authorize reuse. The mounted cases counted three chart reads including recovery, four explicit detail reads and preserved selection. No new timer or request owner.

**Player.** The existing server delay held across navigation, but the active-looking Refresh button ignored input. Its focused disabled state now explains when a new read is possible in local time. Tests covered short waits with automatic reads off, a different ticker, an obsolete response, denial, the original sale review and a ready control after expiry. Six additional midnight checks confirmed that a displayed deadline can round up by one second. No early request was observed.

**Live price read in a local fixture.** The installed Player view and Admin instrument controller used native PostgreSQL, PostgREST, Deno and scoped checkpoints. The fixture supplied sessions, other panels and a quote. It deliberately controlled notice delivery and visibility. Both readers admitted ticks 12, 16 and 17 after an overlapping response, repeated notice, missing update and return. PERX moved from NRC 4.0001 through NRC 6.1257 to NRC 9.0103. The line changed. The original quote for 100 at NRC 4.0001, total NRC 400.01, retained the same elements, text and focus. The only POST created the quote. No trade settled. Each captured run passed the offline check of 510 migration inputs and 17 hashes. The local Docker socket was absent on a fresh engine check. Authenticated private socket disconnect, revocation and rejoin on this source, managed admission and traffic cost remain open under DEP-11.

## Admin Overview to Player Loans

Each synthetic classroom had 32 players, two pending requests and another class as a negative control. The installed Overview opened the intended application. The held second Loans GET blocked decisions until the same request regained focus. Staff approved ECO 200 once. The Player saw the active loan after reload and repaid ECO 20 once. SQL matched the application, approval audit, single disbursement, receipt, ECO 180 remaining principal and ECO 10,180 checking balance. One alert remained. The other application and class stayed pending.

The native fixture verified 3,125 pinned runtime files and the 510-input migration tree `0fa8ac6b5feb9afef49107ccaf896c5e326c4b1c`. Its scheduler was inert and it omitted five pg_cron or pg_net extension creation statements. The Player capability shell and session identities were synthetic. Actual loan handlers, scoped reads and SQL transactions ran. This evidence cannot replace hosted authentication or full database replay.

**Payment authority.** The existing [payment handler](../../../../../backend/src/domains/business-banking/api/playerBusinessBankingHttpHandler.ts) returns a key and a replay flag. The [repayment function](../../../../../backend/supabase/migrations/20260812113000_bind_loan_repayment_accounts_v1.sql) can cap the amount. A success therefore requires a valid reply for this loan. Only one matching payment in current-session history supplies the displayed amount and currency. Enter on View receipt opened that exact row. The status received focus without a second toast. The old phone toast obscured 48 of 58 pixels of the focused control. The new status cleared navigation and passed 27 hit tests. All 18 disclosure and focus measurements had zero overlap.

**Controlled error cases.** The delayed post-commit read held the button disabled and a second submit sent no new POST. A wrong loan or lost response retained the entered amount and request identity for the same intent. An explicitly declined payment reported insufficient funds in the repayment account. A replay did not announce a second charge. A failed balance refresh retained the original confirmation. A missing receipt withheld the amount. A reversal replaced the earlier result. No speculative balance update or automatic repayment was introduced.

## Acceptance evidence

The [mandatory text audit](../../../../roadmaps/econovaria-frontend-redesign-ui-text-audit-v1.md) matches the merged [registration](https://github.com/kohnerbouchard-star/Student-Profile/pull/1132) and current main at blob `f7312441f3d95979e677751abe0afaf23b68e28d`. The local execution prompt remains `bd8937e2ca7628888df12067293c213eb08afe44`. Preserved FRD-000 intake, FRD-010 shared controls, the six closed corrective scopes, accepted work, and all task IDs and dependency lists.

| Local checks on the application | Result |
| --- | --- |
| Required repository and backend gates | `npm test`, `npm --prefix backend run typecheck:all` (28 roots), `npm --prefix backend run smoke` passed. One opt-in reservation proof skipped in the default run. A separate isolated PostgreSQL run passed all five including that case. |
| Installed apps | `npm --prefix player-terminal run verify`, `npm run test:admin-v2` (507), `npm run audit:architecture` (92) passed. |
| Browser | 132 Market, banking and background refresh cases and 54 Loans cases passed. The first concurrent run timed out waiting for a phone FX tap to start a request. The complete rerun passed unchanged assertions. The one-off miss remains unexplained. |
| Admin Chromium | Market 50 checks and 58 captures. Browser smoke 54 checks, eight expected legacy exceptions and 26 captures. Lifecycle 22 checks. Loans browser passed. The first Overview attempt exhausted disk during its disposable build. Final runs completed after staggering checks. |
| Supplemental WebKit Admin | Market drawer interaction assertions ran but clean-console acceptance failed. The 14-step trace on the same Admin code at `9563bb80d` matched `e7601a858`. Two startup diagnostics came from the fixture report-only policy and screenshot capture produced stylesheet violations. No diagnostic was filtered. Isolate capture and HTTP fixture reporting in a dedicated test repair. Retain the strict gate. |

Local evidence lives beside the checkout. All checks below used browser profiles. Physical devices, minimum school browser versions and assistive technologies remain unqualified.

| Profile | Market under `frd021-reopen-dec15/native` | Classroom under `frd303-loan-certified-dec15` |
| --- | --- | --- |
| Phone | `run.Us3cdU`, Chromium 320 × 568 | `run.CCkxYm`, Chromium 320 × 568 |
| Tablet | `run.gAto6N`, WebKit 768 × 1024 | `run.9FxGcv`, WebKit 820 × 1180 |
| Laptop | `run.FGsQLB`, Chromium 1366 × 768 | `run.hPiQYx`, WebKit 1366 × 768 |

`frd021-reopen-dec15/market-and-overview.html` passed 13 scenes at each of the three widths. SHA-256 `e8fa546b2ffff662a054bb5bbacdd75421330fa1508cf8656e5e44754bedaa0b`. The classroom `receipt.json` SHA-256 is `33bd9eccd7a56cf53e5d2cfc1c83626a07fbdee7d13e19036fc1cdbaf65c15ff`. All 96 entries in `journeys.sha256` verified. The dated local evidence includes the earlier failures and separate final logs.

**Still visible.** The long archive gap compresses recent observations against the right side of the chart. FRD-020 should offer an honest recent interval while retaining the full elapsed-time axis, selected record and review. The active facility due time uses UTC. The individual projected installment rows in `loans-history.js` still show raw ISO instants. FRD-015/303 should format only valid instants while preserving calendar-only dates and unknown values. Keep the FRD-107 and FRD-024 gates open.

## Hosted state and route to staging

Main `7ff95917a78a4bfcdfc2e9f34769152349c997c5`, tree `c365ad9823a182b0d2c13cc18279974007dfc6e1`, incorporates #1147’s local ingress rehearsal. The only merge conflict for each existing draft was `scripts/roster-connected/sources.json`. Both roles now reference each draft’s integrated parent. All pre-existing changed paths except the pin match the corresponding old head byte for byte. The local retry and receipt changes above are separate from these PRs.

| Existing draft | New head and integrated parent | Verification |
| --- | --- | --- |
| [#1143](https://github.com/kohnerbouchard-star/Student-Profile/pull/1143) Player request identity | `4885a87d6046294957da7218fb7cac20455d58c2` from `68e0653ba3d6d14ae21d3aabb4851167e7669134` | 5 changed paths within 7 allowed, 5,300 Roster inputs, order flow and nine directory cases. [CI](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/49457972294) |
| [#1144](https://github.com/kohnerbouchard-star/Student-Profile/pull/1144) Stock API | `cc276fdebf25df42ada287707a5d65e3e9ddc05f` from `22f14dbdce44d81c0b110c406598b55031087eb2` | 9 within 11, 5,300 Roster inputs and 75 Stock cases. [CI](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/49457973063) |
| [#1145](https://github.com/kohnerbouchard-star/Student-Profile/pull/1145) Admin Overview | `1e82da01c662ab41cab95e823a5af23e786df0e0` from `8a3348761061bfc9c533333fca00e28f1e877065` | 15 within 17, 5,301 Roster inputs, 399 Admin tests with the local listener permitted, four leaderboard and 19 lifecycle cases. [CI](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/49457968860) |

Each draft passed local authority, connected source equivalence, release CLI validation and 35 contracts, including the scheduler and staging controller. GitHub confirmed all three as open drafts without merge conflicts after the fast-forward updates. At 12:54 KST, #1143 had 9 successful and 13 queued or running, #1144 had 6 successful and 8 queued or running, #1145 had 21 successful and 3 queued or running. Each also skipped the #1005-only FX workflow. These are observations of the draft heads. Required checks remain binding.

The [merged build](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/49451024547/job/152224230946) succeeded. Its [protected staging job](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/49451024547/job/152224436004) remained pending. The [older staging job](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/49437795114/job/152179540483) was waiting. Vercel returned no matching deployment of current main or the three draft heads. No release job was approved, rejected or bypassed. The trigger and `release/production` at `196b88e6dec9fc951ae0e690fe96057d67bf7bf5` are unchanged.

**Next.** Review the new draft checks separately. Reconcile each subsequent Roster pin serially as main moves. Follow #1143 and #1144 with the exact Player client under an actual review scope. Keep Staff Market and loan feedback outside #1145. Preserve main’s release files. The [RP-07/09 first-main qualification](https://github.com/kohnerbouchard-star/Student-Profile/blob/7ff95917a78a4bfcdfc2e9f34769152349c997c5/docs/operations/release-pipeline.md#first-main-qualification) still requires real ingress and caller control, reconciled cron inventory, protected fixtures and credentials, independent signed recovery evidence and approval on the same merged candidate. The local rehearsal cannot supply those controls.
