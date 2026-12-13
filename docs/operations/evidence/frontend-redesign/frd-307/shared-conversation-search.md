# FRD-307 Shared conversation search and moderation visibility

Staff and two Players read the same stored conversation through the installed applications’ existing backend owners. This local paired authority check used the same disposable database, class, thread and message across roles. The [Player browser journey](../frd-114/conversation-search.md) and [Admin browser journey](../frd-215/search-before-paging.md) have separate mounted receipts.

## Shared records and role boundaries

Fifteen guarded HTTP reads passed against the joined search application at `8e5d7f7665d322db93e67421d4057fea9951197d`, tree `3a45db5f9846f767fd287904be0125a0471b6aed`. PostgreSQL 17.6 and PostgREST 14.14 applied 507 application migrations from tree `d8ec182563ef24f5309eca0af83e46e3c01070f1` with recorded provider exclusions.

- Staff found the stored hidden message through the existing Admin list and the new database search function. The conversation was outside the first unfiltered page. The exact public references ended in `0895` for the thread and `1895` for the message.
- Each participant searched the identical hidden-body phrase and received zero results. Each Player then opened the exact saved conversation and saw the same public references with the moderated placeholder `Message removed by an administrator.` Both participants’ companion searches returned their respective authorized public results.
- Staff searching an owned second class received zero matches. Staff without Messaging permission received 403. A same-class nonparticipant and a Student in a different class each received 404 when opening the exact conversation.
- The Messaging tables had identical before and after counts. The fixture recorded zero Messaging writes and stopped cleanly.

| Local receipt | SHA-256 |
| --- | --- |
| Shared guarded HTTP result | `28d24f1cae70816ffe96e3d2dcb871c6ccb7c63cbe1560c810abdb48db39824b` |
| Evidence manifest | `39fe1c87d17a1668c48d62a1316faff5d82ed5c0c7a16a84abcfcadabc7d0931` |
| Matching Messaging tallies | `6c09b3e5e55339becf7c4273bd38df5ee76c2447e149588512dae28e24ab9482` |

The protected two-Player and Staff search journey remains required. [Previous paired hide and restore verification](scoped-moderation-and-check-focus.md) covers the actual moderation commands, retained history and stale target refusal.
