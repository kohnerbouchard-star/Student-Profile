# DEP-23 Refresh required briefings in Chronicle

Application `ca415045e1dab3ed2f3cf1c929873319b7c8fc13`, tree `5454b133b4ab86192b00ac5376cca59a465f4d17`, migrations `1f428bb129f93d57a4e06cb34654024bc1f88e3c`.

Chronicle's **Acknowledgement required** filter now removes the exact delivery when the existing Story response or read-only check confirms that its deadline passed or an earlier acknowledgement is required. **All deliveries** keeps that briefing and its original timestamps while clearing the stale acknowledgement label. The notification carries a public delivery reference and eligibility status. Confirmed acknowledgements still use the existing response-recorded path. [Authored Story response policy](authored-briefing-policy.md) · [Eligibility owner](../../../../../player-terminal/src/features/notifications/story-delivery-flow.js) · [Chronicle lane owner](../../../../../player-terminal/src/features/chronicle/chronicle-pagination.js).

The scoped update preserves the selected filter, history pagination and the earlier record the Player was reading. It waits for the Story overlay's focus return. An already-running read cannot restore the stale prompt, and a later authoritative read can restore a temporarily blocked delivery after its prerequisite clears. Unknown or retired delivery reads leave the visible history alone.

## Local verification

The baseline reproduced an expired briefing left in the Required list. All 16 final mounted checks passed in Chromium and WebKit at 320 × 568 and 1024 × 540. The cases covered exact expiry, prerequisites, unrelated deliveries, focused reading position, a late page response and later re-admission. They observed zero additional Chronicle reads from the eligibility signal and zero response-recorded signals from that path. Both connected browser runs used the existing Story and Chronicle handlers with isolated PostgreSQL and PostgREST. They verified the server's expired response, the same original record in All, its omission from Required, the unchanged acknowledgement timestamp on an already acknowledged record and foreign-class isolation. The mounted matrix separately covered late reads and release of a blocked record. [Mounted regression](../../../../../player-terminal/tests/browser/player-chronicle-eligibility.spec.mjs).

A separate local fixture passed true 200% Chromium zoom at a 512 × 306 CSS viewport. Keyboard navigation reached the full expiry reason and deadline, returned to **Continue** and restored the earlier Chronicle heading above the persistent navigation. The historical record kept its timestamp. Both briefing controls measured 44 CSS pixels, and the document stayed within the viewport width.

| Artifact relative to `work/` | SHA-256 |
| --- | --- |
| `frd031-chronicle-eligibility/player-blobs.txt` | `b7206e472a4d16ec2e71e2b3ceb52e607a0dcc964dc3348a5e1717362f8ba2ae` |
| `frd031-chronicle-eligibility/mounted.json` | `475962d976baa1f39a00d0d1cc10326244e5af9cc9e9489a22876ca50bf0d575` |
| `frd031-chronicle-eligibility/verified-matrix.log` | `837023b10dc94250d956c003728dce2efbfc8ee52082f4d69cded652c88019f3` |
| `frd031-chronicle-eligibility/native/run.Ku3P7R/browser-proof.json` | `d4117d7a447ab4146827af557418c6f655ecf8ee38e1d0a2511dc9635e0aa16b` |
| `frd031-chronicle-eligibility/native/run.zseO4X/browser-proof.json` | `12400c8b667e16e7d02798f1d1c39b1120de9bd454ba2310c733a94e559635d6` |
| `frd031-chronicle-eligibility/final-receipts.sha256` | `fbd3b1659252f031bc9522fe1941abd1b9fe55b76c251f29df01fa6ac2310791` |
| `frd031-chronicle-eligibility/zoom/receipt.json` | `3de8318600e5ebdc40f71d751f45ede45c0ea443cf7c2638b463a69e4a2bac51` |
| `frd031-chronicle-eligibility/zoom/receipts.sha256` | `0300a063b5187595dd745a1acc9bf521bc98c83b686c3a2f60f7bd00ce749146` |

The final delivery adapter and protected current-candidate journeys remain open.
