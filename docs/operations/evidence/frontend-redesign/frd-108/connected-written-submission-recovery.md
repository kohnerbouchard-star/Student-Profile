# FRD-108/207 Written submission recovery and Staff review

Player Contracts now names a confirmed acceptance **Contract accepted.** A later unconfirmed written submission keeps its own status and the read-only **Check submission status** action. The two messages can remain visible together without attributing the earlier confirmation to the later write. The scoped change is in `f6885ab7ec7d83cb27e6277636af40943d18398f`. [Player write and refresh owner](../../../../../player-terminal/src/core/player-terminal-lifecycle.js) · [Installed regression](../../../../../player-terminal/tests/browser/player-manual-contract-submission.spec.mjs).

The connected fixture let the actual Player handler save the original bilingual note and link to isolated PostgreSQL through PostgREST, then dropped only the browser acknowledgement. The installed form kept its text and moved focus to the status check. The check recovered the existing submission through the scoped read without an additional submission write. A genuine same-class Staff request returned feedback. An approval with the older microsecond revision returned 409. The Player resubmitted the revised note once, Staff approved the current submission, and the installed Player read the approval after a full reload. A same-class peer and a foreign Player could read only their scoped Contracts, and the foreign Staff request returned 404.

All four connected Chromium and WebKit profiles at 320 × 568 and 1024 × 540 passed. All 20 maintained browser cases and 57 focused source checks passed. The compact review showed the named acceptance notice next to the separate unconfirmed submission and focused status check. The connected run used installed Player, the actual Player and Staff API handlers, and fixture session bootstrap and rate admission. Mounted Staff browser review and protected classroom qualification remain open.

| Artifact relative to `work/` | SHA-256 |
| --- | --- |
| `frd108-written-connected-browser/receipt-manifest.sha256` | `f19f66d30d0a04a72014e6431a667fe71bba669d56b12d831f8741ecbe832fed` |
| `frd108-written-connected-browser/managed-browser-summary.log` | `08f77bf61eb7e54f6239a4552d4a2ea7ac3d20403c7db2ffc5813636fddb8ff1` |
| `frd108-written-connected-browser/run.r4Fi77/native-receipts.sha256` | `10932b70dd4e0b4a845a027a543d49dc6f86197d806b47084e72e1aea8e235f2` |
| `frd108-written-connected-browser/run.r4Fi77/chromium-phone-unconfirmed.png` | `1f852378df39af0ba2e3ffbd8b1f6e485c798caab37a98dc0b2135bc50f5040d` |
| `frd108-written-connected-browser/run.r4Fi77/webkit-desktop-recorded-approval.png` | `5609090c3f015d646faf198918d6827740e03989a803afdf7038dbd5afc78f13` |
