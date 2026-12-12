# FRD-024 Player inspects a recorded price on the chart

The [recorded data alternative](market-observation-access.md) remains available from the same selected Market range. The new crosshair previews the nearest loaded observation under a pointer. Clicking or tapping an observation selects that same record in the native picker and table. A preview over a blank interval has no invented value. A click in the gap does not change the selection. Keyboard selection draws the guide from the same geometry as the chart. The preview itself does not move keyboard focus or announce continuously. [Plot, caption and pointer handler](../../../../../player-terminal/src/features/market/market-chart-inspection.js) · [Shared observation model](../../../../../player-terminal/src/features/market/price-history.js) · [Picker and selection](../../../../../player-terminal/src/features/market/market-observation-view.js).

The readout identifies recorded time in UTC and the stored listing currency. Archived observations show the five-minute interval, and exact zero and full-range prices remain visible. **Latest in this range** labels the separate latest recorded value. The selected guide stays with the same record when the stored history advances or a Story overlay repaints the shell. The guide clears if a range change excludes that record, and the data alternative retains the existing explanatory status. No Market write is required.

## Local browser and visual evidence

The current Player source was finalized at `e6c6e42e03d5284938cd468ee6c5ea6a39f09bc9`. At actual Chromium 200% with a fixed 1024 × 700 browser window, the CSS viewport was 512 × 306 with DPR 2. The plot measured 456 × 141 CSS pixels and the full caption remained hit-testable above navigation. The exact ECO 99,999,999,999,999.9999 archived observation at 04:10–04:15 UTC stayed selected with the latest 24 records. Keyboard access to the 430-pixel-wide table and visible focus passed with no horizontal overflow. The responsive screenshot was reviewed. [Player Market page](../../../../../player-terminal/src/pages/market-page.js) · [Browser cases](../../../../../player-terminal/tests/browser/player-market-observation-accessibility.spec.mjs).

The 120-case installed Market and Story matrix passed in Chromium and WebKit at 320 × 568 and 1024 × 540. It covered mouse preview, real tap and click, the blank chart gap, keyboard data access, the selected record leaving the range, updated prices with unchanged reviewed trades, and the existing Story and sale paths.

The connected PostgreSQL and PostgREST Player fixtures additionally used the real scoped Market owner. Both engines kept their selected ECO 8.1251 record at `2026-12-11T00:02:00.123Z` through an authoritative tick and Story acknowledgement. The guide reprojected to the older point’s new position. A real tap or click selected ECO 8.2502 at `2026-12-11T00:03:00.654Z` in both chart and table. No Market settlement was sent. These tests used Enter to open the data alternative and verified picker focus. Native select option changes used Playwright’s selection API because the headless popup did not deliver an arrow-key choice. Each disposable fixture shut down.

| Artifact relative to `work/` | SHA-256 |
| --- | --- |
| `frd024-chart-inspection/market-browser-exact.log` | `1fea9f7fc286d347ae781696844314261eae250fd7a609b9f27b10c1c2afcecb` |
| `frd024-chart-inspection/native-chromium-200.json` | `20807b92629eb7237a31055ef9970235853d1daeec9f7d063567ff2257092645` |
| `frd024-chart-inspection/native-chromium-200-chart.png` | `74a283a9041ce4c9e72dba19934cc678f42fcd0845e71421c85c4563738929f1` |
| `frd024-chart-inspection/native-chromium-200-observations.png` | `3b2368aa932596d33c4e25b3e9dded237dcd3188d00270682e8818ee4a7462c9` |
| `frd024-market-native-crosshair/run.0dU2QN/browser-proof.json`, Chromium native | `7bc4347fd345c9746aa4e7a17b7dc37cfb9249602dae813dff45985963edfb02` |
| `frd024-market-native-crosshair/run.2YP3xI/browser-proof.json`, WebKit native | `629a58c59bb37654c7ef37af12e62480833c20f618180fa8a0c183b61080ad54` |
| `frd024-market-native-crosshair/crosshair-confirmed-two-engines.log` | `822f99884f8b669c62896d3197658e32ea1dde333d22b2bb92693b344f46e8be` |
| `frd024-chart-inspection/combined-player-final.log` | `d59e21d91a559708ce04249036422d08d46c4a78095c9902f4bcbed9ecbad630` |

Comparison-period semantics and matching protected evidence remain open. The current chart uses the data from the selected recorded observations, with related existing open and day high/low values in a separate quote panel.
