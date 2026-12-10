# FRD-011 Admin Logs and Player Market review

Local source commits `6c679cd8c7fd851ca70afdd41c47e4011acde7c8` (Admin Logs) and `cb1c25c590c304c63b5f1e9900c59b1157d005c1` (Player Market). The mounted runs use synthetic bilingual records and quotes.

## Admin Logs

Before the change, long safe metadata produced a 1,782px table at every sampled width. Even at 1440px, the Safe metadata column lay outside the table's visible area. Keyboard Apply sent the authorized audit query and moved focus to the document body as the route updated.

Logs now uses the shared table's row reflow and sizes its filter grid to the actual panel width. At 1440×900, 1024×540, 390×844 and 320×568, the table's visible and scroll widths agreed at 1,076, 665, 340 and 270 CSS px respectively. At native 200% Chromium zoom, the viewport changed from 1440×813 to 720×406 and the 643px table fit within its visible width. The document fit at all five sizes. Visual review confirmed that long Korean/English status and reason values wrap and remain readable in the narrow metadata field. [Logs route](../../../../../admin/v2/src/routes/logs/LogsRoute.js) · [Logs styles](../../../../../admin/v2/styles/routes/logs.css)

Keyboard Apply and Clear keep focus on the corresponding control after the Logs view updates. An invalid date range focuses To and sends no query. The mounted suite checks UTC filter serialization, the selected-class GET, sorting, safe metadata, redaction and document width. All 16 API/controller cases and 10 mounted Chromium scenarios passed. [Controller](../../../../../admin/v2/src/routes/logs/LogsController.js) · [Mounted tests](../../../../../scripts/admin-v2-logs-browser-smoke.mjs)

## Player Market order review

WebKit 26.4 reproduced a short-height keyboard problem with the real Market order flow. Tab skipped the unnamed scroll area, leaving the tail of the quote inaccessible by keyboard. Default traversal also skipped the review footer. The Market review and receipt bodies now expose named focusable scroll regions. The existing Market overlay handles Tab movement among its own controls and returns focus to the opener on close. Quote authority, funding and settlement still follow the existing Market flow. [Market dialog](../../../../../player-terminal/src/features/market/market-order-dialog-view.js) · [Market order flow](../../../../../player-terminal/src/features/market/market-order-flow.js) · [Focus styling](../../../../../player-terminal/css/player-terminal-finance-v2.css)

The 34 focused Chromium desktop and Pixel 7 emulation checks passed. Mounted buy and sell review covered wide, narrow and short sizes, including 1440×900, 1024×540, 390×844, 320×568 and 320×320. WebKit passed 1024×540 and 320×568, including Close, details, Cancel, Confirm, wrap and Escape. Direct touch and wheel kept scrolling within the review. Native Chrome 159.0.8154.6 at 200% held the 1440×900 browser window while exposing a 720×406 CSS viewport at DPR 2. Both authoritative detail tails and footer actions remained reachable, and close restored the opener and page offset. Visual review at 320px confirmed the focused quote body, wrapped funding reference and visible Cancel and Confirm. [Mounted Market tests](../../../../../player-terminal/tests/browser/player-business-market.spec.mjs) · [Market flow source tests](../../../../../player-terminal/tests/market-order-flow.mjs)

The evidence qualifies these responsive consumers. Remaining component adoption, classroom browser and device coverage, and connected acceptance stay open.
