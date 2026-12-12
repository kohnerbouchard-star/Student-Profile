# FRD-113 recorded Crafting output history

## Authority and source

Application `bbe5e1f9dc2749459a3667970c03833ff49b67ca` (tree `b86b549145c3d92cefb95db13ddd8c179ba6091b`) on the existing local redesign branch. UI text audit blob `f7312441f3d95979e677751abe0afaf23b68e28d`. The read uses the existing Crafting claim credit and Inventory journal. The paid Crafting branch continues to own paid identity and settlement.

The exact current personal holding establishes the Player’s class, canonical item and Inventory account. The read joins committed Crafting output credits to their original jobs and granted outputs. It verifies the item, account, stored quantity, recorded instant and durable public reference before presenting any receipt. Planned output, current holding quantity and Store aliases do not establish Crafting history. The newest 25 records are visible when older retained rows exist. An owned item with an empty history stays distinct from unavailable evidence. [Scoped HTTP handler](../../../../../backend/src/domains/inventory/api/playerInventoryCraftingAcquisitionsHttpHandler.ts) · [Inventory read](../../../../../backend/src/domains/inventory/infrastructure/supabasePlayerCraftingAcquisitions.ts) · [Crafting claim owner](../../../../../backend/supabase/migrations/20260806120140_cutover_crafting_cancel_claim_v2.sql).

The installed Inventory inspector offers **Find Crafting outputs** for a verified holding when the scoped read is available. It shows the individual amounts received and their recorded times. The original holding quantity and other acquisition sources keep their own meaning. A failed read has a **Retry Crafting outputs** control, while selecting another item retires any pending earlier read. [Inventory inspector](../../../../../player-terminal/src/features/inventory/inventory-inspector.js) · [Relationship controller](../../../../../player-terminal/src/features/inventory/inventory-relationships.js).

## Local verification

Actual `claim_player_crafting_job_v1` calls in isolated PostgreSQL 17.6 produced the original credits. PostgREST 14.14 and the scoped Player handler recovered the newest 25 of 27 completed grants with stable same-instant order and the recorded quantity 87 on the newest output. A new session for the owner recovered the same history. The same canonical key in another class returned that class’s own quantity 35. The proof distinguished an ordinary empty holding history from unknown, foreign and Store-alias requests. Anonymous, revoked, expired, malformed and unauthorized raw data attempts did not expose receipts. The before and after persistence fingerprints agreed and teardown removed the disposable database.

Eight mounted cases passed across Chromium and WebKit, desktop and compact Player Inventory. Six completed on the initial run. The two compact WebKit cases passed on an exact-source follow-up after the original run stopped during capture. Coverage distinguished empty and unavailable results, exercised retry and a retired read after an item switch, and checked the capped history with original quantities and times. The compact Chromium receipt was inspected. The focused Inventory suite passed 53 tests.

| Evidence | SHA-256 |
| --- | --- |
| Application Git blob manifest, 23 paths | `bb2ac1ca50ad1dfa9374851cc1f8a38364914e21203790e1f2385a8ab7e7110f` |
| Native claim and scoped Player reads | `e6ddb678752da423969348af5d56101d1115b6b9a428796b17787e70957ca402` |
| Read-only persistence fingerprint | `ea59e0b51fbf6e70bf51fa4a1643b8b784f758c308f90d948c825274b4f6bac9` |
| Native source manifest | `5b33aeebcbe554ba80c9ea9e6d8b2a2d80b8c2942094368ab566b29faa6735dd` |
| Native run and cleanup | `f648e990d3ec4348dca2e22b2c767afbec3d6f890a2fd4bb76f21ae652551b0d` |
| Browser first run, six completed | `a713ebbbdcc4f056b70bad66246351b577a7e547e83fd25967aaeb11a2460ec2` |
| Compact WebKit follow-up log | `ff4cf24b413fc7e7d8fa44ead55b5d97c8661447d50e8e43de94412fda187d84` |
| Compact WebKit result | `a9694291039e9bbd06e0e785a387470f5e04d6b3265c410e3e681f842241db7a` |
| Compact WebKit captured receipt | `864af247e230b0929f6852e69c187d96d8d6e7b83901bb493bb7c251205365f1` |

## Remaining scope

Protected Crafting-to-Inventory confirmation remains open. The next Inventory child can read recorded Marketplace purchases from the existing settled funded order and the positive, committed buyer credit in the exact same-class personal account and canonical item. The board runs expiry maintenance and offers a capped alias-based listing view. Preserve the original credit after a subsequent refund. Legacy sales can lack canonical journal entries, and current holdings do not establish which units from a given purchase remain. Draft [#1126](https://github.com/kohnerbouchard-star/Student-Profile/pull/1126) owns the separate inverse refund path. [Merged settlement owner](../../../../../backend/supabase/migrations/20261208010231_converge_marketplace_funded_inventory_posting_v1.sql) · [Existing funded acceptance witness](../../../../../scripts/ref-024-marketplace-acceptance.ts) · [Prior Inventory relationships](item-relationships.md) · [Issued Contract rewards](issued-contract-rewards.md).
