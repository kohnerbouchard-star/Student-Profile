# FRD-011/102 Player World travel panel

At 320 × 568, WebKit measured the travel panel at 294 px client width and 310 px scroll width both before and after calculating a quote. The Destination label’s grid measured 180 px client width and 253 px scroll width. The quote and its facts had zero overflow. Removing the Destination select in the inspected page removed all 16 px of panel overflow. A block label with the native select laid out inline restored the panel and label widths without hiding overflow. WebKit’s automatic control appearance measured 23 px tall. The existing native select now uses a styled chevron and measures 44 px. Forced colors use the system select appearance. [World stylesheet](../../../../../player-terminal/css/player-terminal-world-v2.css#L8) · [Destination and quote markup](../../../../../player-terminal/src/pages/world-page.js#L285)

The baseline was `d8de561bdf31f67631f6026899a2a4ef3a7b2b08`, tree `4ecb5743de1f36a5b7e35fcc7409f08c796d0a93`. The stylesheet changed from blob `87191727dc9913d712ef40a62d804587941f8531` to `44e728a6e44ef644f7e13595dea6e6ffc5d1de19`. The browser test changed from `ea01a4b337fd35f801056c4f815c9b9cc37cd60f` to `61cd58c4e838a4fff52c452bf1f5733fe3b4cd7f`. [Travel layout and existing command tests](../../../../../player-terminal/tests/browser/world-reviewed-quote.spec.mjs#L281)

All 12 cases passed, six each in Chromium 147.0.7727.15 and WebKit 26.4. Each fit test ran at 320 × 568, 390 × 844, 1024 × 540 and 1440 × 900. Separate captures at 320 × 568 and 1024 × 540 recorded zero overflow before and after the quote in both browsers. Panel client and scroll widths matched at 294 px and 725 px respectively. The 44 px Destination target received hits near its top and bottom, held the selected value, and accepted keyboard focus. The quote retained its route, ELD 1.25 fare, guidance and reachable confirmation. Chromium at 320 × 568 used touch to calculate the quote. At 320 px, the collapsed single-line select shortens the long option label. The selected value is intact and the quote shows the complete destination. The loopback preview exited and released its port after capture.

| Artifact relative to `work/frd102-webkit-travel-fit/` | SHA-256 |
| --- | --- |
| `source.txt` | `dceb80a647a72323b99bafeb345a55c3494c99c9f2844a822a7a4ae61be7216e` |
| `measure-webkit-baseline.log` | `f823c634bbc2914858def57e950c71394a90aacda71e76443fac37db0d144f4b` |
| `measure-webkit-experiments.log` | `c55cdc11010fc39e9384122cbe02479c09f9817214c3a94258203e37d27c85a1` |
| `measure-webkit-block-select.log` | `8dcfb94b7dd056d7bb497520b5e1966170a9a6408fc9b31f1f957dd17f89015d` |
| `browser-final.log` | `6911e7ed9b2f9569ec166bdefbf79353765642859d0281e2a298f1e655328169` |
| `geometry-final.jsonl` | `850161f500292593a072262028fe052fd977d973f0c035ff60d48b18f8fcffc3` |
| `chromium-phone-destination.png` | `78b47457411e95467a5c6c6919a4924dbb34b9b213d34a61aa6bc1baad1d354f` |
| `chromium-phone-quote.png` | `5d179d75fd9a60a00b3ba449616dc75e23a8fa910c9c9fb29d62e4a867429bc2` |
| `webkit-phone-destination.png` | `0c0bea45b527ec0accd171790d07653724b94e74800fe2a06379ce64ab08895e` |
| `webkit-phone-quote.png` | `e7debef38b1560541837ac7dd2fef77966e3f4f33d6e620b4c5079b5ba9997b0` |
| `chromium-compact-destination.png` | `9bd46d6e4f3feb019b202a03fbef71acfd8b322574e09df0c33c62c2b3d3cba8` |
| `chromium-compact-quote.png` | `f302d95b6f54fb37633f386ce246b9d7374acee193bdd29ae894d4d37fdff415` |
| `webkit-compact-destination.png` | `c39e2d9e9e581976d7aad1424e280bd6822b99c084b1ac1b186228406766a974` |
| `webkit-compact-quote.png` | `741ed13375292b68a5b4c4f2aa247f9b6be38a4afee823a45f2dd0f002897ca7` |
