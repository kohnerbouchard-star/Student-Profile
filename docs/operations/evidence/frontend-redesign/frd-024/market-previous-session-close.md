# DEP-22 Previous trading-session close

Application `ca415045e1dab3ed2f3cf1c929873319b7c8fc13`, tree `5454b133b4ab86192b00ac5376cca59a465f4d17`, migrations `1f428bb129f93d57a4e06cb34654024bc1f88e3c`.

The Stock Runtime seals the most recent ended window on its class calendar. The scheduler checks ended windows independently of whether a new tick is due. The row update guard can seal an outgoing window before the next committed tick replaces its cursor. A verified close requires a matching committed observation before the cutoff with the next tick due at or after the cutoff. The read uses the currently expected ended window and an exact same-class listing and currency. A missing recent window remains without a receipt. [Stock Runtime migration](../../../../../backend/supabase/migrations/20261212153411_finalize_stock_market_listing_periods_v1.sql) · [Recorded observation prerequisite](market-period-observations.md) · [Scheduler](../../../../../backend/supabase/functions/stock-market-orchestrator/index.ts).

An ended session can return an exact verified price, an explicitly empty session, or an incomplete record. Incomplete, empty, missing and failed checks carry no close price. Retention stays with the class runtime. The earlier tick, stored listing reference, plotted range and verified session close keep their separate labels.

The finalizer checks the canonical class pause and resume receipts. It checks listing activation and retirement in the existing transaction-scoped observation revision owner. A class interruption within the window can make the result incomplete, and a membership change between the terminal tick and cutoff clears the affected listing's price. A later retirement or class pause can preserve a prior valid close. A timezone change with overlapping windows can leave the affected window unavailable until the pending window rolls over. The read requires the current calendar's exact window before returning a receipt.

## Admin

**Previous trading session** lives in the selected instrument's history panel. It gives the trading day, class timezone, exact listing-currency price, cutoff and recorded observation time. The difference uses an exact later recorded price when the selected chart has one. The chart-only cadence retains the focused observation and selected range. A failed close read can leave the observed prices available. [Admin chart operation](../../../../../backend/supabase/functions/admin-api/marketAssetOperations.ts) · [Admin close panel](../../../../../admin/v2/src/routes/market/MarketPreviousListingPeriod.js).

All 52 focused source checks passed. The full Chromium Market browser suite passed 43 checks. The final panel passed a dedicated Chromium and WebKit check at both 320 × 568 and 1024 × 540. The installed WebKit used the compatible local Player Playwright driver. True 200% Chromium zoom kept the original 1024 × 700 window and yielded a 512 × 306 CSS viewport. All four close facts stacked without overflow. Visual review checked the long exact price, precision of the timestamp and legibility at both sizes.

## Player

**Previous session close** uses the existing selected listing detail and history publication. The panel gives the exact price independently of the selected recorded range and trading review. Currency or scope disagreements clear the close. A stale response retires with its original selected instrument, and the trade's reviewed terms and written inputs survive the history refresh. [Player scoped listing read](../../../../../backend/src/domains/stocks/infrastructure/supabasePlayerStockAssetDetailRepository.ts) · [Player close panel](../../../../../player-terminal/src/features/market/market-previous-listing-period.js).

The focused installed Player matrix passed all eight cases across Chromium and WebKit at 320 × 568 and 1024 × 540. The full affected browser spec passed all 44 checks over the same four engine and viewport profiles. The checks covered long exact prices, touch and keyboard interaction, missing and invalid evidence, retired responses and a retained active trade review. The focused backend and Player history source suites passed 13 and 34 checks respectively.

## Connected local verification

Isolated PostgreSQL 17.6 verified the final migration blob `5d7d6c689686ffd628a2c82bfffb1b9749f63932`. The checks covered the exact cutoff, an explicitly empty period, a known pause and resume, a late class or listing change, a temporary active listing in an otherwise empty window, raw-tick retention, an actual restart and an in-flight retirement concurrent with the finalizer. Immediate flushes of two membership changes kept one observation revision for the transaction. The scheduler passed its five checks. The separate Edge loopback used the pinned SDK to verify that denial stops before maintenance, that maintenance seals periods even when no game is due, and that maintenance failure still reaches due-game discovery.

The frozen Admin and Player handlers read the same exact `99999999999999.9999 NRC` close through PostgreSQL and PostgREST 14.14 for `2026-12-11` in `Asia/Seoul`. The retained observation time was `2026-12-11T07:59:33.123456+00:00` and the scheduled end was `2026-12-11T08:00:00+00:00`. Both charts retained four actual post-archive observations when the close was available, when no receipt existed and when the close-specific permission was denied. The fixture separately checked the foreign class's empty Staff result, Player inactivity, a cross-class mismatch and a revoked Player session.

| Artifact relative to `work/` | SHA-256 |
| --- | --- |
| `frd022-stock-period-finalize-revised/run.vUWHtg/proof.json` | `7acb986594eb90d3717579dfb4cdf066bb3f9164c95d5846221cfaaee65b8522` |
| `frd022-stock-period-finalize-revised/run.vUWHtg/concurrency.json` | `fa05fb9c077660ee9e35dd6de6b2eeea8318517b369b9e1e70db3bf288171de2` |
| `frd022-stock-period-finalize-revised/run.vUWHtg/restart.txt` | `69dace4106a4b402a355d6407dd337242bbd17e7da0aa60ee2d0928a37fbd3d5` |
| `frd022-stock-period-finalize-native/scheduler.log` | `7bb9290549be4315c051b79b418e02582b288bc4db0490fc37a363d1a9d484d5` |
| `frd104-player-prior-close-final-native/run.MD6Qim/verified.json` | `b88be7fc11bc37dd99502fae66cf96acc6de6716e63f5ef738eef47f641637ff` |
| `frd104-player-prior-close-final-native/run.MD6Qim/unavailable.json` | `4e9df23ff29dde9245af406b1606a57a1b76c4e94ed31f53f64270c57102529b` |
| `frd104-player-prior-close-final-native/run.MD6Qim/no-receipt.json` | `0a23063499ddc705cacca5f78d1f193f753fb12f8450b622f01356d752278dab` |

## Mounted evidence

| Artifact relative to `work/` | SHA-256 |
| --- | --- |
| `frd022-admin-source.log` | `0be461ca00838abe99e0e0660cf65a18db544fdb51d6b77bae8f45b666b39505` |
| `frd022-admin-previous-close/chromium-full/admin-v2-market-browser-results.json` | `46c77cc3c0cf283abacbd2cf46d8408c8571cadc005f9dcf8f6d9c67de594b91` |
| `frd022-admin-previous-close/chromium-final/admin-v2-market-browser-results.json` | `389926061195aedb52843bdc0eadd3b6938b17ffcb79865306ae545a83fb8ad4` |
| `frd022-admin-previous-close/webkit-final/admin-v2-market-browser-results.json` | `89edcd5ceb4af377e7ce4c2b93cf70173331c57866b139a4debaced3c7c0ceed` |
| `frd022-admin-previous-close/chromium-final/market-previous-listing-period-320x568.png` | `063a7f324bbb86511224fcec2b05db3664da3b348f4074ca33cd378703a2ea51` |
| `frd022-admin-previous-close/webkit-final/market-previous-listing-period-1024x540.png` | `73742157e1db48ae2e04a4e5bede48530231047d305efbd3945a49da9c958da0` |
| `frd022-admin-previous-close/native-chromium-200.json` | `512764565fdb4bf46b3cd379e00314013efb3669799671ca0b07fc6062076154` |
| `frd022-admin-previous-close/native-chromium-200-previous-close.png` | `c4c7b2742ec609ce128858a735cfb524acf1ef56c7d87817e1264fd159e3b75f` |
| `frd104-player-prior-close/browser.json` | `38007e4253d63f6099a948224a6bfaab9e55cc0900004a58127f02cf797a1049` |
| `frd104-player-prior-close/full-browser.json` | `8d4d12c8df0685177477cb524ee6e902e00bdd50f63e0429b4e3a19af3dd0035` |

## Combined candidate checks

The frozen application passed the repository suite, all 466 Admin source checks, Player verification, all 28 Edge typechecks, backend smoke, and the architecture and source-size checks. The repository suite skipped release archive determinism because GNU tar was absent, and skipped the opt-in mixed reservation case. Static enumeration found 503 migrations. The latest Docker check found no local Engine socket. The complete migration replay, standard database lint and protected release qualification remain open.

| Artifact relative to `work/` | SHA-256 |
| --- | --- |
| `frd1213-session-chronicle-combined/repository-final.log` | `dfb538c64ae5a762b391926efcecd7c5d68a72143e0a09c3b3c0eea75d1e6078` |
| `frd1213-session-chronicle-combined/admin-final.log` | `e8252a65e572be05a066231abc9fa606e261301a8f99f5fce60f532dd80fef44` |
| `frd1213-session-chronicle-combined/player-final.log` | `c9e68408b18d208c1aec776fbb071a17fe587480e6759abb792440b63b4e7f1a` |
| `frd1213-session-chronicle-combined/backend-typecheck-final.log` | `65e7b02f888bb9275fddbb962a2d81d44f589183f213ec4e308fcf4d720194fa` |
| `frd1213-session-chronicle-combined/backend-smoke-final.log` | `8f8799dab3f2cb792fe958fdae091921544337396786983819e56433f2896362` |
| `frd1213-session-chronicle-combined/docker-final.log` | `a3abd9927d857a02cb28c0d33fb745aabf3f5be215b1dbde83aaf0b3f49c29fe` |
