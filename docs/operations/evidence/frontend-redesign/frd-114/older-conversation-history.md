# FRD-114 Older Player conversation history

Player can load earlier retained messages from both the Inbox and a conversation opened from search. The existing exact conversation read accepts a thread-bound cursor for the oldest message already displayed. Each continuation brings in up to 50 records before that point. The original Inbox and exact-detail window sizes still apply. The separate paging state keeps the displayed history, composer draft and focused control through a retry. A rejected scope removes the history and reply action and retains the unsent text as read-only.

## Exact source and compatibility

- Integrated Player source `3b14c6c3a` matches the sixteen changed blobs at detached commit `7603ecdb3fda0fd792c4fe4ac505ff4890467594`, tree `9c528bcfd3196598fba1ee50c8676e79ee3c1539`. The [forward migration](../../../../../backend/supabase/migrations/20261213012755_page_player_conversation_history_v1.sql) follows the 507 previously qualified app migrations. The new 508-file tree is `f4da2ea0c2d8d335a0ec3e9c82346ed4e1cee038`.
- Integrated follow-up `8444ce072392d5939bc04ef226da86a1a8ddd06d` matches detached `0b17122b0b7a5c5e3a07701534b28de359da3bc8`. The paged view owns the scroll anchor when older records arrive. The [shared view-state owner](../../../../../player-terminal/src/features/messages/message-view-state.js) retains its original ordinary composer carets and tolerates removing the log when scope is rejected. An ordinary short history with an explicit null cursor keeps its usual scroll behavior.
- The [existing read owner](../../../../../backend/src/domains/messaging/application/readPlayerMessageThread.ts) uses the [validated exact cursor](../../../../../backend/src/domains/messaging/api/playerMessageHistoryCursor.ts) and the stored UTC microsecond and public message identifier. The original first-page RPC remains available. The continuation SQL admits the active class participant and exact retained thread before projecting the page, including current moderation placeholders and historical Story speaker names.
- The [history control](../../../../../player-terminal/src/features/messages/message-history-flow.js) requests only the selected conversation and retires previous requests on scope, selection and first-page replacement. The [Messages view](../../../../../player-terminal/src/pages/messages-page.js) uses the established composer and history log. The optional response field lets older deployments continue serving the initial window.

Apply the forward migration before qualifying the continuation path in a hosted environment. Existing first-page callers retain the same authority and limits. The new control appears only once the selected response has a valid continuation from the installed reader.

## Native evidence

The native fixture replayed 507 existing app migrations with recorded hosting exclusions, then applied the exact continuation migration. The guarded Player Inbox returned 50 latest messages and a separate older page. The exact selected read returned the latest 100, then the five missing oldest rows across adjacent microseconds and equal-timestamp public ID ties. It preserved a moderated placeholder and the saved Story sender. A same-class nonparticipant and a foreign-class session each received 404. An invalid cross-thread cursor received 400. Global unread remained at 104 and the read checks caused zero mark-read or send writes. The new database function remained service-only. The fixture shut down cleanly.

## Mounted compact evidence

The final search and history suite passed 24 cases across Chromium and WebKit at 320 × 568 and 1024 × 540. The separate 12-case focus matrix checked visible older-row focus, ordinary short history, and retirement of the history and reply action after exact scope denial. The compact captures show the newly focused row and the earliest-message status. Player source verification and all 140 Backend Messaging cases passed.

The wider mounted runs had intermittent WebKit timeouts in older disclosure and search gestures. The isolated phone lifecycle retry passed twice. Both older search gestures passed in the exact 24-case suite. The desktop class-policy Friends fixture passed one of two isolated cases and still needs a stable reproduction before broader Messaging qualification. Its failing run stopped before any older-history request.

A later controlled WebKit run reproduced interrupted pointer activation on both exact prior `2a27126a2e86c32904cc271c2171a8532c62da5e` and joined Player `8444ce072392d5939bc04ef226da86a1a8ddd06d`. An admitted same-scope Inbox refresh between trusted pointerdown and pointerup replaced the original disclosure or Friends control. WebKit emitted no click, so the disclosure stayed closed or no Friends request was sent. Enter on the surviving controls worked and sent one scoped Friends request. The actual wide-run timing is inferred from its trace. Its exact pointer interleaving was observed in the controlled result, SHA-256 `82615fd05fa1d123972e64973e7ffab1a9f91e911d64bc4f3002a0dda68e652c`.

| Exact local receipt | SHA-256 |
| --- | --- |
| Prior 105-row mounted baseline | `e36256e114912e15930a3948797036a3d46b8e29c6943dd8719bec1c533fff77` |
| Native older history result | `4c3217ba0573d8902f622230b51909d6837e5bcd15b45dcf6c28e970c65aa469` |
| Detached source blobs | `3b33547b3f208cbea276d82bb0cbdccccf4a9cfa462892998278d1caa08f2af3` |
| Final mounted focus and denial matrix | `efc129ac1835c429b947c597c5e5c3e611e0bd7fed232dabcac1535b8def4c8a` |
| Final mounted search and history suite | `5499cc0266195dd83e5042b17ec891933c31c1cb6d7ef18cf98bfe4ff410a114` |
| Final visual capture manifest | `fb22f56ab3bb641006f35c7a37ebf4b3ac4dd8dcc42fe1c00e3ffec226d7a7e0` |
| Isolated WebKit lifecycle retry | `54671c2832c353fa0c5d1ab70a43fedc81b8a61428e986ff1e1407cdfafdaf58` |

The existing [class policy and retained reply evidence](../frd-307/scoped-policy-and-replies.md), [Player conversation search](conversation-search.md) and [Admin filter recovery](../frd-215/filter-recovery.md) remain part of protected role acceptance. Older Admin history uses its own class-authorized read dependency.
