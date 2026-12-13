# FRD-114, FRD-215 and FRD-307 Scoped moderation and messaging focus

The WebKit phone failure in the [previous Messaging candidate](scoped-policy-and-replies.md) came from the shell’s recorded focus target. **Check messaging settings** had no unique target, so the generic form selector could match **Send message** when the policy response enabled it. The Check control now has a stable identifier and keeps focus after the read. Switching to another conversation while a check is held preserves the focused reply and its unsent text. Leaving the route retires the older check, and the newer read owns the return to Messages. [Player Messages page](../../../../../player-terminal/src/pages/messages-page.js) · [Mounted Player regression](../../../../../player-terminal/tests/browser/player-messaging-compact.spec.mjs)

All 16 installed Chromium and WebKit checks passed at 320 × 568 and 1024 × 540 using controlled transport responses. Three isolated WebKit phone keyboard repeats passed the formerly failing recovery. The held-check case used touch on phones and keyboard at 1024 × 540. It sent one existing read receipt for the selected conversation and no message writes. The compact notice and visible history were inspected. The exact Player source is `86c7cd6d29acefe5d185484cf7bacde6cb0b379d` plus `messages-page.js` at Git blob `fa2ea9561359e3273303f81d26ee2326528f554d` and the mounted test at `e42a39b8f16aebc9b0ed56dd00b02434396b87c5`.

The existing Admin atomic moderation write already limits targets to the selected class. Its strict Edge route previously translated the two missing-target errors to a generic HTTP 500. It now uses one generic Messaging 404 for missing threads and missing messages. Staff can recover by reading the current list. The handlers use the existing scoped command, permission, audit and idempotency owners. [Scoped Admin handler](../../../../../backend/supabase/functions/admin-api/messagingOperations.ts) · [Regression against both missing-target errors](../../../../../backend/supabase/functions/admin-api/messagingOperations.test.ts)

The selected-class Admin workspace uses **Review conversations and moderate messages in this class.** for users admitted through its existing moderation permission. This resolves the P1 route introduction from the [UI text audit](../../../../roadmaps/econovaria-frontend-redesign-ui-text-audit-v1.md).

Before the Admin fix, the installed 320 × 568 route left the old confirmation open and made Apply available after a definitive 404. On the current route, the response retires the review and puts keyboard focus on **Refresh**. If the refresh fails, the affected action remains disabled and other valid controls remain available. A response from a read that began before the denial cannot clear the lock. A successful scoped read removes the stale target and retains the selected filter. Chromium and WebKit exercised this sequence at 320 × 568 and 1024 × 540 with one refused write and three explicit or initial reads per case. The permission and introduction checks passed eight additional installed cases.

## Joined native moderation

Both final-copy browser profiles matched every changed application runtime blob in `f269e15aeb855e5bb65da25eed026372738c4735`. Each used an isolated PostgreSQL 17.6 and PostgREST 14.14 fixture with the same 506-migration projection. In the mounted Staff route, Hide replaced the selected bilingual message with the server’s moderation notice in both Players’ histories. Restore returned the exact original text. Both Players retained the follow-up message and its order. A search for a phrase unique to the hidden message returned one match before Hide, none while hidden, and one after Restore. The native records showed exactly the two authored messages and the two expected moderation actions in the first class. The second class had no changes. Both databases shut down cleanly.

The guarded service returned the same public 404 for the foreign-class target and the unavailable message in the selected conversation. A separate expired conversation was removed by the existing retention action while Staff had its Hide review open. That review closed on the real 404, the affected action remained unavailable and Refresh stayed reachable. It sent one scoped refresh after the Staff action. The separate record accounted for one retention deletion, with no stale moderation write. The 320 × 568 and 1024 × 540 captures were inspected.

## Local release checks

Application `f269e15aeb855e5bb65da25eed026372738c4735`, tree `c6dff7de3ac259a77476cdf2920e6cb10f817104` and migration tree `1d6492b985d53321682f6476b9cb6c5e82194424`. The repository suite, 468 Admin cases, Player verification, Backend smoke and all 28 Edge typechecks passed. The exact clean checkout produced 29 matching archives across two builds. The browser files compared byte for byte with the archived frontend, and all 28 extracted Edge entrypoints typechecked. The deterministic artifact set SHA-256 is `3953ee1e49e64cd8ebe77054170aee53c042c70bd21ba679796d34a9886bcc4e`. Standard Docker replay and lint and protected-staging deployment checks remain open.

| Artifact within `work/` | SHA-256 |
| --- | --- |
| `frd114-messages-check-focus/compact-matrix.log` | `742adc3e9b98b1194ff219e33d127965fc597e5a3a1ae4214e0fde8c792bad8e` |
| `frd114-messages-check-focus/final-matrix.json` | `fde2ac8a3ba3e3f273cf2f59fe27937a8be03c10a10160f341c3f738496750fd` |
| `frd114-messages-check-focus/webkit-repeated-focus.log` | `cdd2e767bb390256d25e17501899c8647c2c151f75a030d88f37bcae5a3aa875` |
| `frd307-moderation-paired-browser/admin-node.log` | `51d4e3106bb3317e7d11d4884ef6e3d5bee28d62db033208b546fab0d1313b5e` |
| `frd307-moderation-paired-browser/intro-copy/results.json` | `ca2cf4bb959d1612fa8dbd7333664e1795639bb3b65b16e77e99f0150941cd63` |
| `frd307-moderation-paired-browser/candidate-source-final/.receipt-fixture-source-blobs` | `5583aa8fe6ac15bd6c3c14df944b66acc232ec16fb636acd4d464e35d6684763` |
| `frd307-moderation-paired-browser/run.UJNnCJ/phone/paired-moderation.json` | `db058521eee3380bfd48fcf307f27d7ea48f2436c9766a82015bdb4aae1681ee` |
| `frd307-moderation-paired-browser/run.KFRc6w/webkit/paired-moderation.json` | `37927bdbd1da78ba25d2385d1d1b9c756f1f755372b89a0865190acd56138f64` |
| `frd307-moderation-paired-browser/run.UJNnCJ/verified-state.json` and `run.KFRc6w/verified-state.json` | `ee6220bf03bf8c817429c5c110ac0d123959203b58bc7f656388dbf691630b9d` |
| `frd307-moderation-joined/final-repository.log` | `265d97d558acd4951086f2f6153af1039be4033deb63e7dda50c9b796c2e858f` |
| `frd307-moderation-joined/admin-suite.log` | `b5a6396588e2be300f06d79db48f6dfc2d8c467088716c169c059b8a0b551006` |
| `frd307-moderation-joined/backend-smoke.log` | `c76ca52962b4a7845ef5e6795a115f260c3fc8aade41b2a63c78f553aaab3268` |
| `frd307-moderation-joined/player-verify.log` | `b478aac02a24dadf18d965d753b8e9d31d21274bd2b07fb44177ea594912b506` |
| `frd307-moderation-joined/final-archives/local-archive-proof.json` | `6ed420afe64d83083e43dff2a019a8dbb76b70fd5e3703235d8ca96e36d97e83` |
