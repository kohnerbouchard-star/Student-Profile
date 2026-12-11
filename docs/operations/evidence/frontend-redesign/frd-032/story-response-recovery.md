# Story acknowledgement and dismissal recovery

This local Player evidence covers Story briefing acknowledgement and dismissal under FRD-015 and FRD-031 and applies the Story briefing entry in the UI text audit. The baseline is `536a874fd41add8c0c3e5d8a494edb0d8a2cf3a5` on `feat/econovaria-frontend-redesign-freshness-20261210`. The candidate used that base and the exact working-tree blobs below. The audit was adopted in `54139371895dff7b3ed824e12c7f17f6c8493a70` from [draft #1132](https://github.com/kohnerbouchard-star/Student-Profile/pull/1132), with registration head `da9220efaf7221ca34db11ad8a77ba7491a56339` and audit blob `f7312441f3d95979e677751abe0afaf23b68e28d`. [UI text audit](../../../../roadmaps/econovaria-frontend-redesign-ui-text-audit-v1.md) · [Earlier Store and Story coexistence](../frd-015/purchase-story-and-safe-review.md)

| Tested source | Git blob |
| --- | --- |
| [Player Story delivery and recovery owner](../../../../../player-terminal/src/features/notifications/story-delivery-flow.js#L263) | `da61bdfbde54ddf69a923e4983e8ca3f40aee42c` |
| [Story dialog branch in the shared Player modal file](../../../../../player-terminal/src/components/modal.js#L213) | `d7334169ed7b21bf46ea1b7766fe0e2c9da37416` |
| [Story source fixture](../../../../../player-terminal/tests/story-delivery-flow.mjs#L253) | `a95375207f465ead5b09b94ea2f7b7c3e24a64d0` |
| [Installed Story response recovery fixture](../../../../../player-terminal/tests/browser/player-story-response-recovery.spec.mjs#L140) | `32992bf99916cb0592f23afcbc6335c9e9f14d44` |
| [Retained installed Store and Story fixture with server-shaped delivery state](../../../../../player-terminal/tests/browser/player-store-story-coexistence.spec.mjs#L139) | `db45efc311bbcc1644410898111b8162d25fca70` |

## Outcome and recovery

At 320×568 and 1024×540, the archived baseline rendered “The story response could not be saved. Try again.” after an acknowledgement returned HTTP 503 and left the acknowledgement action available. The error did not establish whether the original response had been saved. Both baseline reproductions failed the new wait-for-status assertion. [Installed recovery scenarios](../../../../../player-terminal/tests/browser/player-story-response-recovery.spec.mjs#L140)

The candidate shows “Your response wasn’t accepted” after an explicit rejection and keeps the existing response action available. Permission rejection uses a separate plain-language explanation. An HTTP 503, a response conflict without an explicit refusal, or a malformed success response moves the original briefing into read-only recovery. It says “We couldn’t confirm your response. Check its status before continuing.” Escape leaves the briefing open and “Check response status” is the only available response control. The alert gives the player the next action in ordinary language. Scoped delivery identifiers, status codes, and raw server diagnostics stay out of the rendered briefing. [Response handling](../../../../../player-terminal/src/features/notifications/story-delivery-flow.js#L302) · [Recovery control](../../../../../player-terminal/src/components/modal.js#L213)

The first recovery step uses the existing authenticated notification read when its manifest entry is available. It makes one bounded `GET /players/me/notifications?status=all&limit=50` per check. A terminal timestamp on the same Story delivery and notification resolves the briefing. The API supplies both acknowledgement and dismissal timestamps. The pending Story list is the fallback when the notification read is unavailable in the manifest. Absence from either bounded result leaves the outcome unconfirmed. The source fixture covered an empty pending list followed by a failed read, and repeated close or response activation left the original acknowledgement as the only write. [Recovery read and matching evidence](../../../../../player-terminal/src/features/notifications/story-delivery-flow.js#L269) · [Notification DTO](../../../../../backend/src/domains/notifications/services/playerNotificationService.ts#L162) · [Pending Story query](../../../../../backend/src/domains/notifications/infrastructure/supabasePlayerStoryDeliveryRepository.ts#L37)

The mounted scenarios distinguish an HTTP 400 rejection, a lost HTTP 503 acknowledgement, and a dismissal response with a successful transport envelope that lacked the dismissal timestamp. The first read in the two ambiguous cases returned records for another delivery or notification, and the original briefing stayed open. A second read with the exact matching terminal state advanced to the next queued briefing. Each ambiguous case sent one POST for the original response, and checking again sent only a GET. Keyboard focus reached the status check and the briefing region, and returned to Dashboard after the next briefing’s explicit acknowledgement. Store cancellation and confirmed settlement still kept the original quote, focus and dialog while the Story queued. [Mounted status and queue assertions](../../../../../player-terminal/tests/browser/player-story-response-recovery.spec.mjs#L162) · [Retained Store coexistence](../../../../../player-terminal/tests/browser/player-store-story-coexistence.spec.mjs#L350)

## Verification and limits

The local synthetic authenticated browser run passed 16 Chromium cases in 48.8 seconds. It included six mounted response recovery cases, four installed Store–Story coexistence checks and six retained Story focus, dismissal and session checks. Player `story-delivery`, `check` (348 JavaScript modules), `css:foundation` (30 stylesheets), `app-lifecycle` (37 cases) and scoped `git diff --check` passed.

Both viewport captures for the unconfirmed acknowledgement were visually inspected. The focus indicator and recovery action were visible, and the document width equalled the viewport width. The action measured 272×44 CSS px at x24/y494.25 on 320×568 and 193.3125×44 CSS px at x196/y424.25 on 1024×540. The dismissal action maintained the same dimensions at x24/y465.25 and x196/y409.25.

| Local evidence | SHA-256 |
| --- | --- |
| `work/frd015-story-response-baseline.log` | `ef9998a08e3d1a5efc2e3f87b05fe7963acaaf528116bd561be38cf5b073e85b` |
| `work/frd015-story-response-initial.log` | `b99c3fd8b54c66a6d0b651a423d03375287f530c39c5770bb1ab922734018c51` |
| Unconfirmed acknowledgement at 320×568 | `068caa7832e54f6fa5757af44c168c782715b93051fe437c6c2c7432377678c9` |
| Unconfirmed acknowledgement at 1024×540 | `6f850f849a426d2c153e1edd1fb45689cade70c9a567ef71c24fee11494a979e` |
| Unconfirmed dismissal at 320×568 | `ebec41df064c9be41f0fce8f15a700380fa0f1b1f225b7b9cd485c4b199cacd7` |
| Unconfirmed dismissal at 1024×540 | `8f16b09a4f03a3cd545273879806d4351cbfc1ede6ccc6fa7b601de04e9b3d2e` |

The browser matrix covers desktop Chromium and its emulated touch profile on a local loopback fixture. Native browser and classroom device checks, protected hosted sessions and persistence evidence remain open for this recovery slice. Delivery beyond the first scoped notification page remains unconfirmed. The mounted delivery arrived during the existing session-entry read. Active-session publication, backlog chronology and the separately owned final choice remain separate acceptance work.

## Story choice and explanation

The installed Contracts flow on application `6180a7cd8c9c0275b2309a9014af6e75861ab69c` (tree `a8626d0f8cafe60687c2221078e76e5275fa4b5f`) now says “Save choice” and identifies the explanation as material for review. The revision form keeps the recorded choice and explains that the original outcome and trust stay in place. A documented rejection leaves the draft editable and preserves it across a shell render. An unconfirmed write offers “Check saved response”, disables the original write, and keeps the draft visible. A safe request reference is available through “Support details”. The Story flow owns that message in the mounted form, so the generic diagnostic banner does not compete with the check. [Form presentation](../../../../../player-terminal/src/pages/contracts-page.js#L58) · [Story operation classification](../../../../../player-terminal/src/recovery/player-operation-instrumentation.js#L75)

Direct success requires a public progress record with the same Contract key, a submission status and time, and the exact choice and explanation sent. A matching successful reply remains confirmed through a failed follow-up Contracts read. The conversation renders authored dialogue only when the successful reply includes it. When the write response is uncertain, the existing scoped Contracts GET can resolve the attempt. It needs the exact response on that Contract, and a newer authoritative submission time when checking a revision. An older record, missing match, or failed read leaves an uncertain result pending. If a newer record contains a different response, the interface directs the player to that record. The server still owns the existing scoped submission and Story commit. No new endpoint, database write path, or automatic repeated POST is introduced. [Response evidence checks](../../../../../player-terminal/src/features/contracts/story-decision-result.js#L24) · [Contracts read and recovery](../../../../../player-terminal/src/features/contracts/story-decision-flow.js#L210) · [Existing submission](../../../../../backend/src/domains/contracts/api/playerContractPublicSubmitHttpHandler.ts#L127)

The same installed cookie-backed fixture passed 16 Chromium cases across 320×568, 1024×540 and 1440×900, including eight retained history and time cases. Five compact WebKit cases also passed. Each compact profile verified a definite 400 rejection, a 504 from a second explicit submission, a failed status GET, an empty match, and a matching successful read with zero retry POSTs from recovery. The fixture checked the bilingual draft after a shell rerender, an in-viewport recovery target at least 44 CSS px high, and focus returning to Submitted after resolution. Separate cases confirmed that a successful POST survives a failed Contracts GET and a late successful POST does not open the conversation over another contract. The source fixture verified identical older revision text remains unconfirmed, newer matching records resolve, and future review can reveal a different saved response. [Mounted proof](../../../../../player-terminal/tests/browser/player-contract-review-history.spec.mjs#L224) · [Late reply test](../../../../../player-terminal/tests/browser/player-contract-review-history.spec.mjs#L322) · [Choice response predicates](../../../../../player-terminal/tests/story-decision-flow.mjs#L84)

| Tested source or artifact | Git blob or SHA-256 |
| --- | --- |
| Contracts decision controller | `bbb3b852988e6a3c4e24141543f9c1f37fd107b3` |
| Decision result predicates | `df4876d4c12b3ff229f8160edf716fca016f761a` |
| Contract read model and rendered form | `112390f501a9eddf5c2f6c2d21d7e68e30de2f1e`, `aba79a8d0ed181a32ed631fa5e720fc96dc60234` |
| Choice source and installed tests | `2308916cdc6fc221cd93cf3359f053cd0b6054b5`, `ea77be6252c79e446f8460861dbafb636b35938c` |
| `work/frd032-story-choice-browser-accepted.log` | `4e805125c10cda3c2832292f3aed50f246f0e47ea88666e43a9354f9243a8f25` |
| `work/frd032-story-choice-webkit-accepted.log` | `c0276b15c1288cf1fbb34a139ac411f4512a62a1a2ec03fb65dc16592e6301b0` |
| Chromium unconfirmed recovery at 320×568 | `92201dc295163dc194417e8c4122682eabdbb887495c20dc50e2d8d9493f1d49` |
| Chromium unconfirmed recovery at 1024×540 | `d68a77fe7efd2953d13262709548654e63b43ed92da0f705d7db3cae601145dd` |
| Chromium confirmed choice with refresh unavailable at 320×568 | `726437c0b447070af3954b4783ab6ba83b7176b98fadcdecb55d35509f20f6df` |
| Chromium confirmed choice with refresh unavailable at 1024×540 | `2fce426106ce69060cd5641b97d00368589b2ca725109b59c578d1bc4454d38b` |

Choice recovery uses in-session state and the existing recorded Contracts evidence. Protected session/reload qualification, durable authored presentation and effect history, and the linked Staff journey remain open. [Staff scope](../frd-034/admin-story-review-and-publication.md)

## Story briefing keyboard order in WebKit

The exact Store tranche uncovered a retained Story focus failure. In the four coexistence cases, Story opened and focused Acknowledge, then WebKit skipped Acknowledge on Tab from the focusable briefing region. The same four cases failed at the corresponding assertion on archived `27258688f8c68e339b3c769899cf76c64796b8c4`. A minimal engine probe reproduced native sequential focus skipping the button in WebKit 26.4 and showed an explicit tab stop moves focus to it. [Mounted focus sequence](../../../../../player-terminal/tests/browser/player-store-story-coexistence.spec.mjs#L350)

Application `e6a311e156564bed38592c17978adb147d9813c3` (tree `6713563de0bca1f40414e24cb210c5040d013b34`) gives the active Story footer action an explicit tab stop. Continue, Acknowledge and Check response status use the same existing action. The existing processing state retains its disabled announcement and guard. No Store control, shared focus handler or Story command changed. [Story footer](../../../../../player-terminal/src/components/modal.js#L245)

Both engines passed all four unchanged Store and Story coexistence cases plus six acknowledgement and dismissal recovery cases. The installed fixture covered 320×568 and 1024×540 in WebKit 26.4 and Chromium 147. Story source checks and 28 Store unit cases passed. These are local browser and source fixtures. Hosted sessions, actual classroom device modes and broader Story delivery acceptance remain open.

| Local evidence | Git blob or SHA-256 |
| --- | --- |
| Story footer source | `08df51be4c3b36d07ca1d4fdc32799c7a26b7ae8` |
| `work/frd031-story-footer-webkit.log` | `b2e8c6e18fa60552949406274cc66e3c765c84e1ed942940996dddd8313ab68f` |
| `work/frd031-story-footer-chromium.log` | `f6b252c8843d59ae2b65989c7eceef27d7a85235ea4022223b596686102a9bbc` |
| `work/frd031-story-footer-source.log` | `0f810e107d593e00ce12fcda9fc83c664a1f00e1137daf8a9f79906fe59fa73a` |
| WebKit Story after Store settlement at 320×568 and 1024×540 | `297bab0e63e3b2e39fe8b1e4cf8c5ddedc21e2d1afb9d57a71e6408baebe1a97`, `35544f0fbec5ed4918837f571b79ee270825b28e50cad83f0df9248b326d245f` |
| Chromium Story after Store settlement at 320×568 and 1024×540 | `fa5c9c86b17191e64605fffe8a190dc6a3e67d33ded9750b32ebd687365d6bbf`, `dbe165dc6324954ae45463f8e22ee431b976e9f3b23288153c2d68f5712a6296` |

## Reviewed wording and explanation revision

A first choice now uses the presentation returned by Contracts. When the Story changes, the Player retains the explanation and must explicitly choose from the updated options. Confirmation checks the stored choice and snapshot. Explanation revision uses the existing `in_progress` status with a recorded submission and retains the original choice. Compact Chromium and WebKit exercised the real status and temporary snapshot unavailability through installed Player fixtures. [Exact version and browser receipt](../frd-033/reviewed-story-presentation.md#installed-browser-and-copy-evidence)
