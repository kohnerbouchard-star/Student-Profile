# FRD-024 Market comparison and archive provenance

The Player chart compares the first and latest recorded prices in the currently selected range. It shows both recorded times in UTC and the signed amount in the listing currency. The comparison preserves exact supplied decimals. One observation has no beginning-to-end change, and a comparison needs usable endpoint prices and a reported currency. The existing chart and table continue to show observation gaps and separately flag last loaded history. [Selected chart range](../../../../../player-terminal/src/features/market/market-range-comparison.js) · [Player observation table](../../../../../player-terminal/src/features/market/market-observation-view.js).

## Listing reference, prior tick and archive interval

- The stock engine uses the preceding listing price to produce each tick’s previous price. It carries the listing’s reference, open and accumulated high and low forward independently. The runner persists its supplied listing snapshot, and the public list uses that stored reference for its percentage. There is no authoritative previous-session close time or observable reset tied to a trading period in the current owner. [Stock engine](../../../../../backend/src/domains/stocks/calculations/stockMarketEngine.ts#L161) · [Runner projection](../../../../../backend/src/domains/stocks/application/runStockMarketRunner.ts#L203) · [Player listing map](../../../../../backend/src/domains/stocks/services/playerStockAssetDtoMapper.ts#L11).
- The archive owner creates real five-minute UTC buckets from stored tick prices. Its opening, high, low and closing values come from the first, maximum, minimum and last samples in that bucket. The history owner presents the archive’s opening value in the archive previous-price field. For a hot tick the field has the preceding tick semantics. The Player history response supplies the exact archive decimals and resolution. Its public shape omits raw tick indices and the sample count of each archive. [Archive owner](../../../../../backend/supabase/migrations/20260920081000_phase15_reconcile_stock_tick_archive_lifecycle_v1.sql#L330) · [Effective history routine](../../../../../backend/supabase/migrations/20260920081800_phase15_reassert_campaign_market_routines_v1.sql#L863) · [Player detail projection](../../../../../backend/src/domains/stocks/services/playerStockAssetDetailService.ts#L87).

The Player table shows opening, high, low and closing prices only when the record has a supplied archive interval and the corresponding value is available. The listing’s existing price reference is labelled **Reference price**. A genuine previous-session close needs its calendar definition, authoritative close time and period reset before presenting that label or a session comparison. This is tracked in DEP-22.

## Native verification of the existing contract

Source `1a2983b7f5267cf3ba549c51e01c8c44949b79b1` and migration tree `86a4dab9eb2fba775eec858c46fe3487606c2ba0`. The disposable database ran the existing archive writer with three synthetic samples and served the mounted game-scoped Player HTTP owner through native PostgREST. The selected asset returned ECO 8.0000 as its listing reference and ECO 8.1251 as its current price. A hot tick returned ECO 8.0031 as its preceding price. The archive returned its ECO 7.2525 open, ECO 7.5001 high, ECO 7.2525 low, ECO 7.3003 close and the UTC 23:20 five-minute interval. The independent bounded hot read and a foreign class using the same ticker did not expose that archive. The read test preserved the native fingerprint. An independent runner check carried the same reference, open and extrema through distinct tick indices while previous tick price changed.

| Artifact under `work/frd024-player-provenance/` | SHA-256 |
| --- | --- |
| `run.au8YD8/receipt.json` | `91abb0587b5841e68c8c209a48439d0db2acd7829429bce7fbcc9781efb50c01` |
| `run.au8YD8/production-blobs.txt` | `1d4ea3e81a11b5ea998159752fdc22897e0c28dffb329ea0a6f61dcc0410c21c` |
| `run.au8YD8/inputs.sha256` | `87dda0ace69c53b84b9471ad519c74703adcc482a48b83ac0985b4e36fc032ad` |
| `engine-runner.json` | `e9e269bf9f8a5f7141f5aae8732b7d74451809d0e952590d4d37abadedf0c986` |

## Mounted comparison on the exact Player source

Application `1046c8d9c5a0ddb176eb8ed369fbc4ac59f00168`, tree `cca5845dc48515e49c4a7c928dee59d36c840197`. Chromium at 320 × 568 and WebKit at 1024 × 540 mounted the chart against the existing native scoped Market read and actual archived fixture data. The full loaded record set gave ECO +0.8248, including the exact archive. The selected latest 24 records gave ECO +0.1902 and then ECO +0.3122 after the stored successor tick. The exact listing reference stayed ECO 8 and the reviewed sale quote stayed ECO 8.1251. Story arrived, the range was retained, and the original choice remained in Chronicle after reload. No Market settlement occurred. Both disposable database fixtures shut down.

Actual Chromium 200% kept the same 1024 × 700 browser window while the CSS viewport changed from 1024 × 613 to 512 × 306. DPR doubled and pinch scale stayed at 1. The rendered endpoint times were fully visible and hit-testable above navigation. The archive fields were readable with the narrow table and fold. [Player Market copy](../../../../../player-terminal/src/pages/market-page.js) · [Mounted observation browser checks](../../../../../player-terminal/tests/browser/player-market-observation-accessibility.spec.mjs).

| Artifact relative to `work/` | SHA-256 |
| --- | --- |
| `frd024-player-range-comparison/player-source-blobs.txt` | `341a5a26e4efe6556421b606cc385fdf02a28103bf116249ba31a083be00897b` |
| `frd024-player-range-native/native-range-two-engines.log` | `59a3eeb2274bbb9ba2dfee949ddb755ecc7765a5809a0da66c70261218581848` |
| `frd024-player-range-native/run.2pKYVS/browser-proof.json`, Chromium | `d91c4c3ab25d10b79cbcf2779aabda8d39e9016b713046dbc73aff436d0fa298` |
| `frd024-player-range-native/run.VpdirW/browser-proof.json`, WebKit | `3ede814570403356a0d60268ad7f62bb11e703432b15dcc8385e6d88743650f7` |
| `frd024-player-range-native/native-captures.sha256` | `07900a390aa3aae7d979199019104a99bbe7237c1d56fafda5f2c290c3cbee4b` |
| `frd024-player-range-comparison/native-chromium-200.json` | `26068bf342eaf135ee3bd0ead24c20046ab062bc8bacbb788dfff95616eb7424` |
| `frd024-player-range-comparison/native-chromium-200-range.png` | `3047a4ff05963786d75cb1c89bcfb8b15b4b966af31f35d315eeb257c2d2ba88` |
| `frd024-player-range-comparison/native-chromium-200-archive.png` | `1e66fa8510dece6f49d690fa1dae9183775a8de0021ba12292ed767d44b3e4cb` |
| `frd024-player-range-comparison/final-compact.log`, 16 exact browser checks | `fc90fc8b07519f16697ff8cdf401944249837841df1e819647fb28c02dd64564` |
| `frd024-player-range-comparison/final-compact-captures.sha256` | `ff0a4f0a23ada13d8fa5c0f942b3ce50ac5598397808161b9f95f1e6fdb59822` |
