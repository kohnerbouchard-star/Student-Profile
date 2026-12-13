# FRD-215 Older retained Staff history

An owning Staff member can page into the older retained messages of an admitted conversation. The recent list and search keep their initial display window. The older view follows the exact thread and preceding public message reference, retains earlier and later controls, and uses existing Hide and Restore actions. Pending and failed reads preserve the recent conversation, while an unavailable older scope retires its separate view.

## Exact source and compatibility

- Integrated Staff source `ea26a88dc` matches detached `b843dd005a6b7b5bb3974c0b5171842ab89baa1f`, tree `c30ffdf01e2d17120ee45f62b580feda3aa4e729`. The [scoped Staff Edge read](../../../../../backend/supabase/functions/admin-api/messagingOperations.ts) uses the existing permission boundary and the [Staff read limiter](../../../../../backend/src/security/staffMessagingRateLimitDispatch.ts).
- The [forward migration](../../../../../backend/supabase/migrations/20261213013554_read_scoped_staff_message_history.sql) validates the owning class, exact thread and `before` record, resolves the stored timestamp and public identifier, and reads a bounded page in that order. The SQL function permits service-role execution. The existing public list, search and write contracts remain available.
- The [history controller](../../../../../admin/v2/src/routes/messages/MessagesHistoryController.js) and [history view](../../../../../admin/v2/src/routes/messages/MessagesHistoryView.js) keep the older page and its focus separate from the initial list. Existing moderation receipts update the exact affected row. The local focused Admin suite passed 61 cases, including current size checks. Sixteen Admin Edge cases, Edge typecheck, all 468 Admin tests and the official mounted Chromium suite passed.

## Native and installed evidence

The earlier scoped list returned 100 records at most. The exact handler declined candidate older reads before an RPC. This exposed the history reachability gap while the existing command owner still supported hiding or restoring the older message by its valid public reference.

The disposable PostgreSQL 17.6 and PostgREST 14.14 fixture applied the previous 507 app migrations and the exact forward Staff migration with documented provider exclusions. Twenty-six guarded HTTP reads returned the remaining 34 messages as 25 and nine, and in pages of three. Each scan preserved the exact order across equal database timestamps and public identifier ties. The owning Staff read showed the stored hidden body and reason. A different thread or class and an absent cursor produced 404. Limited Staff received 403 and malformed bounds received 400.

Native installed Chromium at 320 × 568 and WebKit at 1024 × 540 each kept the recent 100, navigated both older pages, and returned to the intended review controls. Both verified the same older message with real Hide and Restore commands and readbacks. The before and after message data matched, with the original hidden message still hidden and the expected moderation audit entries. The disposable database stopped cleanly. A separate mounted matrix covered a pending request, a 503, exact Retry and focus in both engines at both sizes.

| Local receipt | SHA-256 |
| --- | --- |
| Earlier handler reachability baseline | `039e2c12eeaee5980284c0f7454df148c9c1920dfaab3c417d62bfa7ac71ffe1` |
| Exact runtime blobs | `687d00b6eb7224fcf79e8ce7ea375c9d99682043c9a54b72c6637195744a5a52` |
| Native guarded read result | `7cef7ca915f75ea63431cef5bf295030c30bf6c11ef37bf310759803a6f46465` |
| Native mounted Chromium | `30b474064c4f150834f57287e8278e122ce08834362cdbac0b059628ae82d00f` |
| Native mounted WebKit | `23bef1c764efa489dea4f00f18b771556ffb97368fc570960d7acb9fff51508b` |
| Mounted retry and focus matrix | `df609c6cf0eee8c78ef41bd143910638b9c88cd27809a503a9f0d70aab21ca89` |

The protected classroom and standard Docker database checks remain open. [Player older history](../frd-114/older-conversation-history.md) supplies the independent participant read evidence. The current Admin search still matches bodies in the initial review window. Finding a match in an older page and opening its exact context remains a separate search follow-up.
