# FRD-102 World conditions after a failed refresh

Application `adbdfea0a816ed9ea4b656d3f63ead7aaa5cfc3a` (tree `2cbfb273cbac26508417cbf04ef8a806759ad590`). The first mounted retained-refresh matrix used `452367450fbd5424107b5b423bde57f9beb12d11`. UI text audit blob `f7312441f3d95979e677751abe0afaf23b68e28d`.

The mounted baseline `492dd403587bc0deaf0fbbd7a615d092b707e3fc` showed **Live runtime** while the same request reported a World service failure. The Player now sees **Refreshing World…** during the read and **Showing last known conditions** after a failed refresh with retained data. The successful state says **Current conditions**. **Last checked** shows the browser-observed accepted read time using the existing UTC formatter. A failed read, a quote response, an independent receipt response and re-entering the same World snapshot leave that time intact. The Campaign heading also leaves its timeliness to the World status. [World view](../../../../../player-terminal/src/pages/world-page.js) · [Read ownership](../../../../../player-terminal/src/features/world/world-runtime-flow.js) · [Route projection](../../../../../player-terminal/src/core/route-renderer.js).

The exact travel quote, selected destination and modes, and opened route details remain visible. An unexpired matching quote keeps its existing server-validated confirmation path. A later accepted World response with a changed route makes the original quote unusable, while its reviewed fare and expiry stay visible. A confirmed trip retains its recorded fare and exact timestamps across World and receipt-read failures. **Check your trip** can still use the independently scoped original receipt while World is refreshing. Ordinary refresh sends no departure or receipt write. [Review rules](../../../../../player-terminal/src/features/world/travel-quote-review.js) · [Original receipt owner](../../../../../player-terminal/src/features/world/travel-receipt-recovery.js) · [Refresh focus](../../../../../player-terminal/src/features/world/world-travel-view.js).

The later 404 qualification checks the separate **Country data only** view. The fallback persists while a retry is held, even when a separate terminal snapshot arrives. The last check time and travel controls are absent until the scoped World retry succeeds. A successful read restores the travel draft and the original reviewed terms with their actual validity. [Installed Player tests](../../../../../player-terminal/tests/browser/world-retained-refresh.spec.mjs).

The connected browser fixture mounts the ordinary Player application and uses the existing session proxy with synthetic class and transport responses. It checks keyboard return to **Refresh**, preserves the original quote and recorded receipt, and exercises the held, failed and recovered World states at phone and desktop widths. The source regression also checks a repeated same-scope resource, a separate terminal snapshot while explicit refresh is held, and the existing 60-second age advisory. [Mounted Player cases](../../../../../player-terminal/tests/browser/world-retained-refresh.spec.mjs) · [Source scenarios](../../../../../player-terminal/tests/world-reviewed-quote.mjs).

All eight retained-World cases passed on the final application in Chromium and WebKit at 320×568 and 1024×540. The existing committed-trip recovery regression also passed in all four browser profiles. The initial parallel run hit the overall time limit in the compact Chromium recovery case. Its serial rerun completed in 7.5 seconds. The compact retained status and receipt captures were inspected.

The complete Player and repository suites passed. The repository suite recorded two explicit skips for deterministic release archive comparison without GNU tar and the opt-in mixed-reservation database case. The World backend retained its existing 495-version verification. [Local database evidence](expired-travel-quote.md#full-local-schema).

| Evidence | Exact source or SHA-256 |
| --- | --- |
| Reproduced baseline, both Chromium widths | `4d5275bbfcb672ef5bd424598a6d79fe85b0868a8f817e4e0281a15ced9dfc04` |
| First mounted retained-refresh matrix, 8 passed | `c9dd808c1ff8344331cee5e66de381d28b470acf6b50ee37e296643d104bb05d` |
| Reviewed captures from that matrix | `bc7435f3acebd2095e889aca685b62ab1a628ad5204313a6fc08f71bc5e1438e` |
| Final World controller source blob | `92fc7f41b50894eb695894778128663e665ad18b` |
| Final installed case source blob | `35ae16e39ed8748694f534bbea3882eab12a9f66` |
| Shared browser fixture source blob | `1d9f76ac8b923f7cf1da47622b9c8386c75682f1` |
| Final focused World Node, 34 passed | `a4d78262a4791f78ef1b4cc1a1519f08fc6578c22fd8795381e6563e6d3e4a31` |
| Final mixed browser run, 11 passed and one overall timeout | `87eeeca401006561ef1c7f2994e0394424290112f4305b9c4cf4185afd5b0a5f` |
| Final serial Chromium compact recovery, 1 passed | `e2d3185b3899169ec5d4e6c9bbd91cd69152b1af96c914278bf77b1c5eef8c55` |
| Final complete Player suite | `3911fbdf048f45778eab396ddf1f04e3349861bfb6b5bbd18b642b782e55ba42` |
| Final repository suite | `171313306b9293be01f40c814e3bc170258f61ef686015e6d1ae3f82842ee772` |

Confirmed World receipts and authored Campaign records still need their protected classroom qualification. The next local World check addresses the baseline Campaign row, which renders the stored offset timestamp directly and displays the technical event key as the title. Use the recorded phase and the existing time formatter while keeping the exact recorded instant. [World history source](../../../../../player-terminal/src/pages/world-page.js) · [Expired quote evidence](expired-travel-quote.md) · [Travel receipt evidence](durable-travel-receipt.md).
