# FRD-020 and FRD-204 Market history refresh and recovery

## Player history

The selected history owner keeps one in-flight request. A server wait on a scoped history response applies to the current Player session’s selected history route, including manual refreshes, asset changes and reconnect. The adapter returns an explicit positive wait to its caller before performing its ordinary short retry. Supported reads without a server wait retain their existing transport behavior. The chart clearly marks the retained last loaded value when the service asks it to wait. [Player chart scheduler](../../../../../player-terminal/src/features/market/market-history-flow.js) · [Adapter retry](../../../../../player-terminal/src/api/adapter-transport.js) · [HTTP Retry-After](https://www.rfc-editor.org/rfc/rfc9110.html#name-retry-after).

The selected chart uses the existing visible Market cadence at no less than 15 seconds between ordinary due attempts. Returning online or visible can request a due update. Repeated signals cannot create a concurrent request or override the server wait. Market can publish a chart or quote refresh in place after a reconnect when other resource copies are unchanged by value. A different session reference and any meaningful unrelated state still follow the existing render guard. [Market publication](../../../../../player-terminal/src/features/market/market-quote-publication.js) · [Mounted retry window checks](../../../../../player-terminal/tests/browser/player-market-history-retry-window.spec.mjs).

## Admin history

The existing selected-instrument drawer uses a controller-owned, completion-based schedule. In the background it makes one scoped chart request after 60 seconds. The board, profile and financial panels retain their own explicit reads. The interval follows the runner’s scheduled one-minute due check. It is a request budget, and the game tick or hosted latency may differ. An open and visible drawer, online browser and current asset/class are required. Closing the drawer, leaving the route, losing visibility or network, or changing class retires a pending request. [Timer and lifecycle](../../../../../admin/v2/src/routes/market/MarketHistoryRefresh.js) · [Existing chart dispatcher](../../../../../admin/v2/src/api/admin-api-client.js) · [Runner schedule](../../../../../backend/supabase/migrations/20260810083500_configure_stock_market_runtime_scheduler_every_minute_v1.sql#L80).

## Request and rendering evidence

- The Player tests inject HTTP 429 with a 40-second wait and HTTP 503 with a 30-second wait. Repeated manual requests, a different ticker and a return online before the deadline issued zero extra history reads. An eligible return after the deadline issued one chart read, kept the last 24 range and keyboard focus, and restored the updated exact price. The adapter preserved a 503 wait without adding a second immediate transport request. Both Chromium and WebKit at 320 × 568 and 1024 × 540 passed. These mounted tests use controlled browser time and presence signals.
- Admin passed 49 source, timer and transport tests and all 39 full Chromium browser checks. The two focused WebKit functional checks retained the baseline fixture’s report-only CSP diagnostics. On both compact profiles the controlled browser fault sequence recorded seven chart reads and three explicit detail reads. There were zero scheduled reads hidden, offline, closed, off-route or on repeated resume. An HTTP 429 from either a scheduled chart read or an explicit detail read deferred the next automatic attempt by at least 120 seconds. An in-flight chart response retired when the same ticker was selected in another class. A failed chart refresh left the previous observation selected and its focus and other panels intact. The compact and short stale-history screens were visually reviewed.
- The connected Staff Market fixture ran in Chromium at 320 × 568 and WebKit at 1024 × 540. Each drawer first made four Staff GETs and then one due chart GET. The real scoped read returned tick 12 with NRC 8.2502 at `2026-12-10T00:13:00.123459Z`. The previous archived observation stayed selected and keyboard focus remained. No new directory, quote or financial read occurred, and those nodes stayed mounted. The synthetic stored tick was inserted outside the app and removed after each run. The database fingerprint agreed before and after, and the fixture stopped. [Admin existing observation evidence](admin-market-observations.md).

The Admin source commit is `ebe9f491b9e37eb229538849bfea6fc162086c18`. The combined local application is `368f64b9b09427af9c30be65aeb7df9ea8c2dd10` with tree `9a7e227bd71ebfca25fb7c3c9f574648272b6b6a`. The runtime changes use existing authenticated reads. This tranche did not add a migration. The existing full database replay, clean full WebKit policy diagnostics and authenticated hosted private transport remain pending.

| Artifact relative to `work/` | SHA-256 |
| --- | --- |
| `frd024-admin-history-cadence/source-git-blobs.txt` | `b7c73098423e366be815a898d5095e6fae107c75da509fd711d81ecf08fead5d` |
| `frd024-admin-history-cadence/source.log` | `3a2f4240d6996f3019180ba7bc60494a65d0207791f3071298305126b3e5ba23` |
| `frd024-admin-history-cadence/chromium-final/admin-v2-market-browser-results.json` | `124d2b807f86b5d279c9c0d9c68ff216502455ec9e999bfad0225ec70cd7e643` |
| `frd024-admin-history-cadence/webkit-final/admin-v2-market-browser-results.json` | `9c3bf16ac54a56a4940379610989103fcc5c96215ef3cca9d217ee3fc367d705` |
| `frd024-admin-market-live-native/run.OvMjtr/browser-proof.json` | `cc37c9ca5c173d84822cdb0fa40a2501133d475b7e6650450dd6a28a6684ec57` |
| `frd024-admin-market-live-native/run.OvMjtr/blobs.before` | `9ced4225b0d9938b5a2163087b8392f57ae96c35a728d3821e1eeec0ebd697e5` |

## Combined verification

The combined repository and Player verification suites, 463 Admin tests, 128 Player Market and Story browser checks, backend smoke and type checks for all 28 Edge roots passed. Static validation counted 498 migration versions. The repository suite kept the existing GNU tar archive and opt-in mixed-reservation test skips. The Player 429 waiting state was reviewed at the compact sizes.

| Artifact relative to `work/` | SHA-256 |
| --- | --- |
| `frd024-market-combined/repository.log` | `1ca9d8908c970038b371df8b9dffb345ca35e2f604c3b5c3197393ff7eeea6bb` |
| `frd024-market-combined/admin.log` | `9ffa2d778ea7944f4307045057e3ea90ac48e17e8c1a411a66e41243e97a7210` |
| `frd024-market-combined/player.log` | `e5af36ffc117117c3ba84119fad531b5b606a2519b2705a5348fa9d76f98117c` |
| `frd024-market-combined/backend-typecheck.log` | `65e7b02f888bb9275fddbb962a2d81d44f589183f213ec4e308fcf4d720194fa` |
| `frd024-market-combined/backend-smoke.log` | `0f5fecb69d8b29ac2e618b0c957bbd9bd663ccfec30c5f737e105e4c29f88652` |
| `frd024-market-combined/player-market-browser.log` | `5f786fea9ea57fcdb7b9edee45f8bfb922c1252b80de0eef90f938f3e9282f2f` |
| `frd024-market-combined-browser/player-market-history-retr-d0b98-y-then-resumes-exactly-once-chromium-mobile/market-history-server-wait.png` | `ed36a416472bfa1f4e7bb2f214c05446609c843b50503fdba12623b0cd51ad57` |
