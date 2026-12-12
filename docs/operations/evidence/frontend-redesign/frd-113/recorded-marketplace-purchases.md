# FRD-113 recorded Marketplace purchases

The existing Player Inventory inspector can look up Marketplace purchases for the open, currently held canonical item. Application `6b64a154174e522612383226abb65b48b080b97d` (tree `c530b1d82e5bba41e184e30ccece2c65ef80e438`). UI text audit blob `f7312441f3d95979e677751abe0afaf23b68e28d`. [Inspector](../../../../../player-terminal/src/features/inventory/inventory-inspector.js) · [Scoped reader](../../../../../backend/src/domains/inventory/infrastructure/supabasePlayerMarketplaceAcquisitions.ts).

## Recorded quantity and purchase time

The guarded `GET /players/me/inventory/marketplace-acquisitions` endpoint accepts only the canonical item key. Both Player composition roots and the existing Player web-session proxy admit the same route. The Player's current personal holding supplies the class, item and Inventory account. Each displayed transaction needs a committed funded settlement transfer with one positive buyer credit, a matching scoped original order and reservation, the exact buyer and canonical item in both, original public reference, funding receipt and quantity. The read uses the order's original completion instant. The journal timestamp and line ID supply stable order. The newest 25 are visible when older qualifying records exist. The original purchase stays in history after refund. [Guarded HTTP read](../../../../../backend/src/domains/inventory/api/playerInventoryMarketplaceAcquisitionsHttpHandler.ts) · [Canonical order lineage](../../../../../backend/supabase/migrations/20260806120400_add_marketplace_redemption_canonical_context_v2.sql) · [Funded settlement writer](../../../../../backend/supabase/migrations/20261208010231_converge_marketplace_funded_inventory_posting_v1.sql).

The inspector shows original purchased units and the purchase time independently of today's holding quantities. An empty confirmed search shows no recorded purchases. An unavailable or inconsistent read leaves the list empty and exposes retry. Changing the item retires the earlier read and closing the dialog returns focus to the original holding. Purchases from before canonical journal coverage may be missing. The current holding supplies its own available quantities.

## Local evidence

A native PostgreSQL 17.6 and PostgREST 14.14 fixture ran the actual scoped HTTP handler with real named relational constraints and 30 pre-seeded purchase and credit examples. Eleven cases verified a stable 25-record window, exact purchase microseconds, the original credit after refund, own records for the same canonical key in another class, matching of the item on the order and reservation, an empty holding history, and invalid scope and session denial. Direct anonymous and authenticated reads of raw rows failed. The before and after database fingerprints matched and teardown removed the fixture. The fixtures supplied the persisted order and transfer rows. The production settlement command has its own upstream witness and still needs a connected run through this new read. [Existing funded acceptance](../../../../../scripts/ref-024-marketplace-acceptance.ts) · [Protected settled writer proof](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/48016178653/job/147305667060).

Sixteen mounted cases passed in Chromium and WebKit, including Marketplace history, switching the selected item with a read pending, and the equivalent Crafting regression. The rendered 320×568 Marketplace capture was inspected. Focused Inventory passed 58 cases, security passed 67, capability manifest passed 25, and the Player suite passed. The guarded web-session catch-all also forwarded the exact canonical selector in a controlled request fixture.

| Evidence | SHA-256 |
| --- | --- |
| Backend Git blob manifest | `2932e70fbd1ae26704eaf67750b9c0939c2f081554a410549e34914de487f0f5` |
| Native read source manifest | `6bfa6f588327526c4c47f3311e75d86b5b433a7186fde4507741a54e5c1b7977` |
| Native fixture manifest | `f629fc1cf158d96f8542f500a145b49b2b4d01b9c8ddb024307a5e9c0b6ebc99` |
| Native connected read result | `37e43f6378806d9df194a78abdebe7548d11529591edde5e164e47a109eec241` |
| Before and after read fingerprints | `57a265ce2e78094f03017e55dcc436504d024d656ea45a7ca6cb51a8934ffb3e` |
| Native read and teardown | `5097299e08d50c06c8673cc4fd089cd37647156216e0036a75142c613eabd190` |
| Browser results | `b9466b942a86ab34a41cb93223d677344c5c1d966a465ddca8c60e0c9668fb4e` |
| Browser run log | `6ea143eae87c8e8c7c5ca9a75191254349b47ea43c8bf5ea2521cf4baea869ea` |
| Compact WebKit purchase capture | `3d09a8cc08d6039b4e2fba546cfde719b4917df292e3ef16ecc01fc8a53c5200` |
| Focused Inventory results | `1bca7b91f722c88112e93022f2696404680b250740d6f1aba6167745351dd820` |
| Guarded Player proxy fixture | `a5b9ec6232947a0d99264c19f5b8561aebdc06d2a4b7447ed73069985a52a3fe` |
| All 28 Edge typechecks | `65e7b02f888bb9275fddbb962a2d81d44f589183f213ec4e308fcf4d720194fa` |
| Final backend smoke | `a7eed9ac1123caa4f15b6d08a455b1991d708a4625427338328eb07a0cad56e8` |
| Root suite | `aea99bc819f6f7094d114ca77c863a44fde251581de146db9b8d86935a274a8d` |
| Player suite | `f331124975ae2d7278f3451c69539450be8c861b7fac744084ef8a6a48467c5c` |

The full Docker-backed settlement attempt was rejected by automatic approval review before startup. The review cited the earlier read-only audit restriction. The completed native check used a separate read fixture with no Docker or settlement commands. Protected Marketplace-to-Inventory confirmation, including exact deployed source and a real newly settled order, remains open. The inverse refund transfer stays with existing draft [#1126](https://github.com/kohnerbouchard-star/Student-Profile/pull/1126).
