# FRD-114, FRD-215 and FRD-307 Scoped moderation and messaging focus

The WebKit phone failure in the [previous Messaging candidate](scoped-policy-and-replies.md) came from the shell’s recorded focus target. **Check messaging settings** had no unique target, so the generic form selector could match **Send message** when the policy response enabled it. The Check control now has a stable identifier and keeps focus after the read. Switching to another conversation while a check is held preserves the focused reply and its unsent text. Leaving the route retires the older check, and the newer read owns the return to Messages. [Player Messages page](../../../../../player-terminal/src/pages/messages-page.js) · [Mounted Player regression](../../../../../player-terminal/tests/browser/player-messaging-compact.spec.mjs)

All 16 installed Chromium and WebKit checks passed at 320 × 568 and 1024 × 540 using controlled transport responses. Three isolated WebKit phone keyboard repeats passed the formerly failing recovery. The held-check case used touch on phones and keyboard at 1024 × 540. It sent one existing read receipt for the selected conversation and no message writes. The compact notice and visible history were inspected. The exact Player source is `86c7cd6d29acefe5d185484cf7bacde6cb0b379d` plus `messages-page.js` at Git blob `fa2ea9561359e3273303f81d26ee2326528f554d` and the mounted test at `e42a39b8f16aebc9b0ed56dd00b02434396b87c5`.

The existing Admin atomic moderation write already limits targets to the selected class. Its strict Edge route previously translated the two missing-target errors to a generic HTTP 500. It now uses the existing Messaging 404 response for both missing thread and missing message. The response carries no individual target details and does not suggest retrying the write. The scoped command, permission, audit and idempotency owners remain the same. [Scoped Admin handler](../../../../../backend/supabase/functions/admin-api/messagingOperations.ts) · [Regression against both missing-target errors](../../../../../backend/supabase/functions/admin-api/messagingOperations.test.ts)

The selected-class Admin workspace uses **Review conversations and moderate messages in this class.** for users admitted through its existing moderation permission. This resolves the P1 route introduction from the [UI text audit](../../../../roadmaps/econovaria-frontend-redesign-ui-text-audit-v1.md).

| Artifact within `work/` | SHA-256 |
| --- | --- |
| `frd114-messages-check-focus/compact-matrix.log` | `742adc3e9b98b1194ff219e33d127965fc597e5a3a1ae4214e0fde8c792bad8e` |
| `frd114-messages-check-focus/final-matrix.json` | `fde2ac8a3ba3e3f273cf2f59fe27937a8be03c10a10160f341c3f738496750fd` |
| `frd114-messages-check-focus/webkit-repeated-focus.log` | `cdd2e767bb390256d25e17501899c8647c2c151f75a030d88f37bcae5a3aa875` |
