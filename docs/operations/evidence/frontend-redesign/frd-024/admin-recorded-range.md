# FRD-024 and FRD-204 Admin Market recorded range

The existing selected instrument drawer offers all loaded prices or the latest 24 observations from the bounded history response. A range choice changes the plotted data, comparison and inspection together without requesting more history. The selected observation is remembered within its current class and instrument. When an observation falls outside the selected range the drawer says so and can show it again when the teacher returns to the larger range. The chart retains the range during its own due refresh. [Chart](../../../../../admin/v2/src/routes/market/MarketChart.js) · [Observation details](../../../../../admin/v2/src/routes/market/MarketObservations.js) · [Drawer controller](../../../../../admin/v2/src/routes/market/MarketRoute.js).

“Price change in this range” compares the exact first and latest loaded observations within the selected range. The panel shows both prices, the listing currency and the observed time. An archived endpoint is labeled “5-minute archive close” with the archive interval. A single observation and an unverified time, price or currency have separate states. The old stored listing reference, opening value and extrema retain the meanings shown in the directory and activity panel. [Listing reference evidence](admin-market-reference.md).

## DEP-22 listing-period close

The following notes describe the recorded-range baseline. Later local evidence covers the finalizer and same-class Admin and Player reads. [Previous trading-session close](market-previous-session-close.md).

The stock calendar computes whether a class-local trading window is eligible using the class calendar and timezone. When the window is closed, the stock runner returns without writing a closing observation. A tick timestamp records the observation created by the existing atomic apply, and its simulation index identifies that observation. Compact candles retain prices and tick ranges in fixed intervals. The checkpoint after a set of complete ticks tracks simulation progress. These records support the displayed observed comparison. A period close still needs a persisted period and verified closing provenance. [Class calendar](../../../../../backend/supabase/migrations/20260719133000_require_stock_market_timezone_v1.sql) · [Tick apply](../../../../../backend/supabase/migrations/20260623103000_add_stock_market_runner_apply_rpc_v1.sql) · [Simulation checkpoint](../../../../../backend/supabase/migrations/20260814042826_attach_stock_market_checkpoint_after_full_tick_v1.sql).

The next contract belongs to the existing runner and orchestrator. Materialize one class-local period with the contributing timezone, local date, calendar revision and UTC opening and closing bounds. Persist one audited class, instrument and period result from the last eligible committed tick, including its observation time, the scheduled boundary, finalization time, exact price and immutable listing currency. Finalization needs to run even when no later tick is eligible. Retain the result independently of hot tick retention. Give empty, paused, unlicensed and incomplete periods their own recorded outcome. Comparisons require a verified close. Test replay, gaps, calendar changes and archiving before exposing a prior-session comparison. [Runner calendar guard](../../../../../backend/src/domains/stocks/api/stockMarketRunnerHttpHandler.ts) · [Due and eligibility owner](../../../../../backend/supabase/migrations/20260813090014_stock_market_runtime_eligibility_v2.sql) · [Listing currency](../../../../../backend/supabase/migrations/20260827110000_multicurrency_stock_funding_schema_v1.sql).

## Local verification

The Admin source is `70b7c4ef44363155a330523c5bc4e7cdbabebce4` (tree `3dadba70a005d94f0fae9b734f6cd164e4c52f6e`). All 51 focused source and 41 Chromium browser checks passed. The compact 320 × 568 and short 1024 × 540 WebKit checks passed with the fixture's existing report-only CSP diagnostics. An actual 200% Chromium zoom with a 1024 × 700 window rendered a 512 × 306 CSS viewport. Visual review confirmed the endpoint cards stacked without splitting the large exact prices. The mounted checks use a local authenticated-transport fixture with real installed Admin modules.

Choosing the last 24 changed the displayed example from +0.0027 NRC to +0.0023 NRC with zero additional reads. One due chart-only GET changed the selected-range amount to +0.0025 NRC. Restoring the full range showed +0.003 NRC and recovered the earlier archived observation. The focus, selected range and keyboard interaction stayed in the drawer. A separate instrument's empty chart kept its scope. There were zero writes. Protected classroom acceptance and the period-close contract remain open.

| Artifact relative to `work/` | SHA-256 |
| --- | --- |
| `frd024-admin-range/source-manifest.txt` | `19b8fc896149e83dbd1af5274db74f331644a8ad8293aed96ea49947fd3c955a` |
| `frd024-admin-range/dep22-audit-manifest.txt` | `9dac5b4f76e0319f58ca7b152fb2f371c0ae0359efabc7972ee77ebbf9f02cb0` |
| `frd024-admin-range/source.log` | `47788da4bcf86767475fe76fa3875113bdfba7943df5f0a9ec93b520cec0b9f5` |
| `frd024-admin-range/chromium-qualified/admin-v2-market-browser-results.json` | `d66db7f25b9da22e5e2d8309dcd258505c48e5142a8c91ec682584e0015437a2` |
| `frd024-admin-range/webkit-qualified/admin-v2-market-browser-results.json` | `99ae9afa8f6835de6e67f34f277e6dfeca7514a53481fb528ea4363d1816c3a7` |
| `frd024-admin-range/native-chromium-200.json` | `59db090243c39bbe8694878af8fc5b05bf28bfae4de4627cfdddfcbc4b7cb96b` |
| `frd024-admin-range/native-chromium-200-comparison.png` | `9e74619abf1fb74ad4995d1c7f66bf5e75ab9d64e5c3e8737be9513d9252f171` |
| `frd024-admin-range/combined-admin.log` | `06fdb10e919a07f1a1b013824cdd4b15c59444be016eb60bc2c65c5a0c2ee0c7` |
