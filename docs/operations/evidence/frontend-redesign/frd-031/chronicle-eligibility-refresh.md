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

## Connected release of a blocked briefing

The next connected runs used the existing Player handlers, PostgreSQL 17.6 and PostgREST 14.14. All 39 relevant source blobs matched `f1757bb9e831676d840d7c7d8ad749bc1caf6c76`. Both Chromium at 320 × 568 and WebKit at 1024 × 540 received the real rejected response before the predecessor was acknowledged. One stored Player session then acknowledged the predecessor. The ordinary **Refresh** on Chronicle's Required filter returned the exact pending later delivery. Its subsequent acknowledgement persisted once. The earlier acknowledged delivery and the actual saved Story Contract choice kept the exact reviewed presentation, reasoning, version and timestamp. An enrolled classmate and a Player from another class could read only their own history and received a 404 on exact read and write attempts for the owner's delivery.

Separate mounted stale-view runs in both browsers used one declared fixture-only change. They removed the disposable predecessor delivery after admission, then exercised the real rejected response, visible focused return, zero extra Chronicle reads and later exact re-admission through an ordinary refresh. The normal ordered journey ran with fixture data intact. The local browser bridge used a synthetic bootstrap and rate-limit harness.

| Artifact relative to `work/` | SHA-256 |
| --- | --- |
| `frd031-connected-prerequisite/final-receipts.sha256` | `3d86f9252cbe081889d4372235e565fa3a15dca8e4b061d375b2b15a52bc796d` |
| `frd031-connected-prerequisite/run.46SI84/browser-proof.json` | `3819c509ac058fa48dd97ce8d30a9b633c4b93310b3faa51ba499a31f957f4a7` |
| `frd031-connected-prerequisite/run.fnnfz3/browser-proof.json` | `7b87f766e9ba64e90c7121b7d5359e0a14424dadb69bd36472971de99d43460d` |
| `frd031-connected-prerequisite/run.iNcVGd/browser-proof.json` | `1e00886de35df9ab7cad0ef57e9cc4c7bc741e404e0c5374f726f25abfab143c` |
| `frd031-connected-prerequisite/run.Nq5bWp/browser-proof.json` | `45f64660fe24525f86e44e210768ec8d8768c44a6735d1d4db444deb232fe5ed` |
