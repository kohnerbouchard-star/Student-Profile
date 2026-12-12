# FRD-102 Full selected World destination

The 320 × 568 WebKit baseline could select the correct destination, but the closed selector shortened the option and there was no full label below it. The travel form now shows the full selected place name and its listed availability as wrapping text below the native selector. The existing draft owner changes that text in place and the World renderer restores it from the selected option after refresh. Clearing the selection or receiving a scoped read that closes the selected location removes the old caption. [World markup](../../../../../player-terminal/src/pages/world-page.js#L276) · [Draft owner](../../../../../player-terminal/src/features/world/world-travel-view.js#L31) · [Caption styles](../../../../../player-terminal/css/player-terminal-world-v2.css#L29)

Chromium 147.0.7727.15 and WebKit 26.4 each showed the full Korean name, the long unbroken English name and the status in the dedicated captures at 320 × 568 and 1024 × 540. All four had 0 px travel panel overflow and 0 px caption overhang. The same 44 px native select retained focus, and its top and bottom hit points remained inside the control. Both 320 px profiles supplied touch. The selected ID stayed unchanged, the visible caption survived an ordinary World refresh and country inspection, and map zoom and pan survived both. The quote flow still showed the original destination and fare, and confirmed through the existing control. Selection and map inspection produced no writes in the connected fixture. [Map and draft regression](../../../../../player-terminal/tests/browser/world-country-map.spec.mjs#L17) · [Quote regression](../../../../../player-terminal/tests/browser/world-reviewed-quote.spec.mjs#L4)

Verification ran the installed application in loopback with the existing synthetic World session and response fixtures. The final run passed 30 browser cases and 70 source cases. The two phone projects skipped the deliberately duplicated viewport matrix, which passed at four sizes in both desktop engine projects. The four dedicated captures completed on the same source as the browser run. The local preview exited and released its port. The baseline was commit `a37af813beb3ada7bc0338a56b23367ab5794811`, tree `a12826a42922faee46a05344972116b570e511c8`. The candidate source manifest records the exact six World stylesheet, renderer, draft and test blobs. [Earlier 44 px selector qualification](webkit-travel-panel-width.md)

| Artifact relative to `work/frd102-destination-label/` | SHA-256 |
| --- | --- |
| `source.txt` | `7f8ec20d6c52b2db43d3803f79b466133b025b2eaed4017ceae0974aa3931c76` |
| `browser-baseline.log` | `5a1c5bd6e5f3121730de942372791112e9623c5cbd47febd7b60870cf0a42c9b` |
| `browser-final.log` | `bb796ccc14570b1fd703de4253d6abd7bb1dc244945dbb66fd33935c8a6d4d58` |
| `source-tests.log` | `d3d4c243876ab65d0a1217f9b2881b70d38c1369a7d38b6ba3a3793accad4956` |
| `playwright.config.mjs` | `3b2a3d64b129b58b76b1ec90120b99229f2b70f7b7da1b89e63249802df4c113` |
| `capture.mjs` | `64cc38e679e4bd23f38aabc56026744a70675b6171a945d0b53fadd8b9949018` |
| `geometry.jsonl` | `8d6db42e9186989f9487b74b6bf731feeef05f440b7fd5a4204bce5c7c61a305` |
| `chromium-phone-destination.png` | `d21b6c7a0253f2dba71fe796a9b397d597b72651d5865375e20c23e1bcce6453` |
| `webkit-phone-destination.png` | `3823453f6bf4c96aa0a72d101441a77d74ba4809c39ae979eaa8adafe6d3def7` |
| `chromium-compact-destination.png` | `b88011735dbbdc03864f9f9ea5df61e9c3d0a6ade6ba5d2f21a340bee21ae04f` |
| `webkit-compact-destination.png` | `531a5fad2f13c4cadabfe640419e7a8caff2e998d4e2b28e1045ce328e593c9d` |
