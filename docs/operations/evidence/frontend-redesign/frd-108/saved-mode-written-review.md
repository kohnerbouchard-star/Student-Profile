# FRD-108 Written review for older Contract settings

Older assignments can still be stored with attendance, purchase, stock trade, Story flag or general automatic settings. For assignments served with the existing written submission form, the installed endpoint receives written evidence and keeps it pending for Staff review. Player uses the same scoped submission and review controls as an assignment created for written review. The stored mode remains available to Staff. Automatic evaluation remains an open dependency. [Installed Player interaction owner](../../../../../player-terminal/src/features/contracts/contract-interaction-v2.js#L61) · [Guarded submission handling](../../../../../backend/src/domains/contracts/api/playerContractPublicSubmitHttpHandler.ts#L144)

The older form said “You’ll see a confirmation when your response is received.” It now explains “Your teacher will review your submission.” After a lost reply, the draft and link remain in place and the focused “Check submission status” button reads the same saved response. After the teacher requests a revision, the detail says “Revision requested” and restores the original note and link. Previously the record came back as Active with no revision notice. [Player form](../../../../../player-terminal/src/pages/contracts-page.js#L152) · [Result status and evidence](../../../../../player-terminal/src/features/contracts/contract-read-model.js#L196)

Installed Chromium at 320 × 568 and WebKit at 1024 × 540 both reproduced the missing status check on baseline `7784ab8bf4be35a5e7ffbcf91d8295119951b388`. The corrected suite passed 14 checks across the two profiles, including the existing written and multiple-choice submissions. The added attendance-mode scenario confirms a saved bilingual note and link after one write and a read-only check. It verifies the held submit control, the focused retry-free recovery action, the confirmed review state and the draft restored for a revision. The review panel remains within one pixel of its available width. The browser used synthetic scoped HTTP responses. Screenshots from both profiles were inspected. [Mounted regression](../../../../../player-terminal/tests/browser/player-manual-contract-submission.spec.mjs#L230)

The guarded local Staff and Player commands also verified the installed stored attendance mode with real PostgreSQL and PostgREST. They recorded the same note and link, a Staff revision, resubmission and final approval without any reward change. The candidate rendered the correct revision from that same response. The native run reproduced the loss of the Player’s completed receipt at exact expiry. [Native compatibility and expiry](../frd-302/attendance-completion-scope.md)

| Artifact within `work/frd108-saved-mode-review/` | SHA-256 |
| --- | --- |
| `source.git-blobs` | `f8a372e747fcacf88b7bc951ccf17b5c01bf76693aa8a5c7a99b2a5dab7f0992` |
| `red-browser.log` | `03d8a79efab1ff8555d634906b02290b9cd8cc05603b89a590a57546faf58410` |
| `green-browser.log` | `f300076c6df4cfd8fb92e9d55830c1d2ac4f8de6319eb7ee0773bab3f213a1ec` |
| Chromium `saved-attendance-unconfirmed-response.png` | `2f7c9f02fdfb5aa81d85868980e8114d03f9e2e967d22a97b394fa8201a5098c` |
| WebKit `saved-attendance-unconfirmed-response.png` | `7f81b98206604ecebc3b388aadfebcc80a68831da852ccdc3a6e9ef74b3cb3fb` |
