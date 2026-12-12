# FRD-207 Reload a changed submission without losing feedback

Previously, **Reload submission** closed the review dialog and dropped the teacher’s draft. The same dialog now keeps the draft while it reads the latest submission for the exact participant. A stale version is labelled **Previously viewed submission** and blocks the decision. If the refresh fails, **Couldn’t reload the submission. Try again.** leaves the draft visible and offers the same read. If the participant’s submission no longer needs review, the reread reports that state without offering a decision. [Review dialog](../../../../../admin/v2/src/routes/contracts/ContractReviewDialog.js#L49) · [Drawer and participant match](../../../../../admin/v2/src/routes/contracts/ContractsRoute.js#L289)

The refreshed evidence receives focus once the exact currently reviewable record is shown. Staff use the original action to decide on that newer version. The test reorders two participants with the same display name and keeps the decision and Escape focus tied to the original record. It verifies the six fractional digits in the confirmed version and the new explicit decision request, with no replay of the superseded request. [Browser scenarios](../../../../../scripts/admin-v2-contracts-browser-smoke.mjs#L1547)

The original focus and feedback-loss assertions reproduced at 320 × 568 and 1024 × 540 in Chromium and WebKit. The current installed Staff fixture passed all 40 Chromium checks. The focused subset passed both sizes in each engine and captured the preserved draft with reachable review actions. All 46 focused Contract source checks passed. The compact 320 px case explicitly confirmed the new decision. The 1024 px case exercised return focus after the participant reorder. The browser fixture supplied synthetic scoped responses. The source manifest pins all three runtime modules and the maintained browser fixture relative to baseline `7784ab8bf4be35a5e7ffbcf91d8295119951b388`.

## Guarded native conflict and notification

The initial guarded Chromium phone run reached an actual stale version response, but a duplicate generic notice briefly covered the top of the review dialog. The Contracts client and controller now route that exact stale review response to the existing inline guidance. Other error and success notifications are preserved. The compact fixture passed at both sizes in Chromium and WebKit and all 47 focused source checks passed. [Scoped notification owner](../../../../../admin/v2/src/routes/contracts/ContractsController.js#L148)

With the notification correction in place, the installed 320 × 568 Chromium run used PostgreSQL 17.6 and PostgREST 14.14 with synthetic class sessions. Another authorized Staff revision followed by a Player resubmission advanced the same progress record. The stale decision returned HTTP 409 before any write. One inline alert appeared, and an observer saw zero duplicate generic notices. Reload was read-only, showed the latest exact bilingual note and link and focused a hit-testable evidence heading while preserving the Staff draft. An explicit confirmation sent the latest version and recorded one decision. Other-class Staff and ineligible Players stayed excluded, and the economic records stayed unchanged. Teardown succeeded. Base `c8dc6ad57fbb2e128c7a0fb10ccca1b768443ddf`, two exact runtime overlay blobs `aeeccdb64981d7f614b392805c351bab1a9ba865` and `2283e9125cff1c2e065d4b09a6ac5d26775d46f2`. Protected verification remains open.

| Artifact within `work/frd207-review-reload/` | SHA-256 |
| --- | --- |
| `source.git-blobs` | `b1491e1c73bdeb61f188e57e12d38ff25fd29c1cdf2a67daeaa8691c0323a8d4` |
| `baseline-chromium/admin-v2-contracts-browser-results.json` | `021cedb87e4df7ead89774480c073afb43e0e1eed989ff9c39452d8cddacf007` |
| `baseline-webkit/admin-v2-contracts-browser-results.json` | `e1fefbc2051096658606d5381a5a17bb29d08f4f70435e1b9c0e02970c116dd0` |
| `chromium-exact/admin-v2-contracts-browser-results.json` | `8759fb593715ecb87c39760d377f2f35da5c7ca3498e36625ee2aea0e012556b` |
| `chromium-focused/admin-v2-contracts-browser-results.json` | `aae9a151381d9d42ad6a8a09265855d7908447db358cb32682fca8d708ba96df` |
| `webkit-focused/admin-v2-contracts-browser-results.json` | `a873b7c85f0e130c3caec7d6b03ff5c5072c5870e842c89acd821b9fac8b9ef9` |
| Chromium 320 px `contracts-published-item-reloaded-review-320x568.png` | `9066bd90b4dd4075f3a9902c9e619f9ab739ad2e6dc5d52bfabb6acb408a4f22` |
| WebKit 1024 px `contracts-published-item-reloaded-review-1024x540.png` | `632f3a9a6a9c3c18a3bc86d65fd650acb1833e57f489efecc073c40abaa83ff6` |

| Follow-up artifact within `work/` | SHA-256 |
| --- | --- |
| `frd207-review-conflict-notice/source.git-blobs` | `cf292d679bc097134d244cced8515343243222fc535b05cc3c5e835bff81799e` |
| `frd207-review-conflict-notice/chromium/admin-v2-contracts-browser-results.json` | `2b7a4d89c0cd4a82a3c58353b4a0771269fa5054bc6cceb30faba10757812e1e` |
| `frd207-review-conflict-notice/webkit/admin-v2-contracts-browser-results.json` | `610c1fdb2478b8ea18824d4fcd27334914ccf937d45d26406a818ccd731c3882` |
| `frd302-stale-review-no-toast/native-stale-review-no-toast.log` | `09cfefc4c424324650b463fb4c2a2d5db6a6568bed7743e384b80f31045fc07a` |
| `frd302-stale-review-no-toast/run.3zrMO1/receipt.json` | `c2feb3ac399028570b86476bb4bb8ebfb12d1380575cbb97b7c940f3ff3ad34e` |
| `frd302-stale-review-no-toast/run.3zrMO1/chromium-native-reloaded-review.png` | `adeae24618ba996cef0cf3c1ab065e607fed86d7fec98ced046dad8c4353f34b` |
