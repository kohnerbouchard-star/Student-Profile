# FRD-011 Player Store dialog

Implementation commit `d369b8f8901d446b77f7ad0be5f58c8519b0f9d8`. [Store dialog owner](../../../../../player-terminal/src/features/store/store-purchase-flow.js) · [Markup](../../../../../player-terminal/src/components/modal.js) · [Scoped Store layout](../../../../../player-terminal/css/player-terminal-economy-items-v2.css) · [Browser regression](../../../../../player-terminal/tests/browser/player-store-business-offer-acceptance.spec.mjs)

The existing Store purchase dialog placed keyboard focus on Quantity without scrolling its local body. At 1024×540, the body ended at y436 and Quantity began at y506, entirely below the scrollport. At 320×568, the input also extended to x325. The Store dialog now reveals the focused field by adjusting its own scroll position. Its specialized grid and form children fit the dialog width. Existing quote, confirm, receipt and inventory actions use the same route and command contracts.

At 1024×540, Quantity is now inside the body at y384–432 with the body ending at y436. At 320×568 it fits x24–296 inside x8–312. The pinned browser checked 1440×900, 1024×540, 720×406, 390×844, 390×360, 320×568 and 320×320. Initial focus was visible and passed hit testing at all sizes. Escape returned focus to the opener and restored the original document scroll position. Quote Review, Confirm and the Dashboard country dialog remained reachable.

The [native Chrome page-zoom method](../frd-010/native-zoom.md) also passed on Store. At 200%, the 1440×900 window stayed fixed, with a 720×406 CSS viewport and DPR 2. Quantity was visible, focused and hit-testable. Only the local body scrolled, to y235. Escape restored the opener and document y1035. Wider route/dialog coverage and classroom device qualification remain open.

The final Store browser command passed 13 cases, with three expected extra mobile matrix skips. Player's `store-flow`, `store-connected`, `store-negative`, `route-refresh` and syntax checks passed. The integrated Player `npm run verify` also passed.
