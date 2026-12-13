# FRD-215 Open an exact retained Staff search match

The existing class-scoped Messages search can find text beyond the first 100 messages of an authorized conversation. Each matching thread can carry one public message pointer. Staff can open the matching message in the recent window or request its exact older context through the existing earlier-page reader. A metadata-only result shows the existing conversation without a message action. If the returned page lacks the exact match, the view asks Staff to refresh the search and withholds the unrelated page text.

The [forward migration](../../../../../backend/supabase/migrations/20261213015128_open_staff_message_body_search_context.sql) updates the existing scoped search with the same query and paging parameters. The [Admin response normalization](../../../../../backend/supabase/functions/admin-api/messagingOperationValidation.ts) validates the optional match pointer. The [history controller](../../../../../admin/v2/src/routes/messages/MessagesHistoryController.js) uses the immediate newer stored reference for the existing exclusive older-page cursor and admits the requested match before moving focus. Current Staff permission, rate limits and moderation owners continue to apply.

Detached `04e7896126aaabacefa75cb33142f3f04109e19c` and copy correction `942afb4a84c6889208267f9b2afcb35560e39cdc` integrated as `037aeac03` and `0c112acee`. The candidate migration tree is `0fa8ac6b5feb9afef49107ccaf896c5e326c4b1c`.

The native 509-file baseline missed four older-only terms and still matched recent and metadata controls. The corrected 510-file replay passed 22 guarded calls. Four older-only matches returned their exact older page, including an equal-timestamp boundary. Recent matches used the embedded message, metadata-only results omitted the pointer, and wrong-thread or missing pointers and restricted Staff were denied. The database oracle matched before and after with zero domain writes. Both native stages stopped cleanly.

Real installed Chromium at 320 × 568 and WebKit at 1024 × 540 focused the exact visible older message. Opening the older match required one scoped history GET. The recent match focused its existing record without another history request. Focused browser cases also passed 503, Retry and a returned page missing the exact message. The final recovery wording is “This search result could not be opened. Refresh the search to check again.” Compact captures show that wording with heading focus at both sizes. The Admin suite, focused Edge tests and Admin Edge typecheck passed.

| Local receipt | SHA-256 |
| --- | --- |
| Baseline guarded result | `65c873acfbf460ec1512809e6b0ef6441bb59b44a99ccd37a8bd8d87cde1bba8` |
| Corrected guarded result | `6370397a9e6c8f666983f8cb3cd8363884c7b5e87ea39063cafeb5240cc1d5c5` |
| Native installed Chromium | `6cdaf2c615535c85796173f100b8060a5a885f3c33935594bed6673c78a95862` |
| Native installed WebKit | `ea6666897741ee975a1e17ab6928c4d5bb9c137c8fd9a71fbb5242c35a27717c` |
| Ordered migration manifest | `3c2e6d2a39ce0a9ccd3c2589e42f08e7023b51f1caf23599fd2f841f4aa12010` |

Protected classroom and standard Docker verification remain open. [Paired moderation and older history](../frd-307/paired-older-history.md) records the shared Staff and Player authority.

## Unavailable match recovery

The installed baseline allowed keyboard activation of the same older match after a same-class history 404. Detached child `0ae94638bc4af660e9c1c2a13942ed74423b281f`, tree `d6b2f2c1a65f489bbf3cf3120829df9949962ca4`, was integrated as `8c30717510825ef78ab19df563c8a396424a65fa`. The existing Messages controller retires the missing match and focuses the older-history heading. **Refresh search** reads the same filter. Failed refresh preserves the safe state. A fresh exact result restores the action and focus, and an explicit reopen focuses its message body. Other results and older-history paging keep their separate owners.

The exact child passed 94 focused source tests, 468 Admin tests, full installed Chromium, compact WebKit and three architecture checks. The simulated missing and retry responses covered 320 × 568 and 1024 × 540. Viewport bounds and center hit testing verified the local recovery action. The native 22-call authorization receipt above still applies to the unchanged API and database. Local evidence manifest SHA-256 `63e33dc03829d72c626827e2d15022f9a177a6e124904bd77bcec4f20b1379ce`.
