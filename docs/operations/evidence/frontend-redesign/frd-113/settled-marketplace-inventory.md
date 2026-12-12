# FRD-112/113 connected Marketplace purchase and Inventory

## Fresh local settlement

The connected run used application `dfcca4a51a11d3a048dd1d6c51075ea83f14bad1`, application tree `8a50bd5542850c8fc597b942e92bafc54d1c5a09`, Player Terminal tree `6a36863116745a45db30c03671e9cbf7e8960abd` and migration tree `1f428bb129f93d57a4e06cb34654024bc1f88e3c`. The isolated Supabase project applied all 503 migrations. PostgreSQL 17.6.1.143, PostgREST 14.14 and Supabase SDK 2.108.2 served the real Player handlers. The fixture seeded stock, opening balances and stored synthetic Player sessions in two classes. The existing seller and Buyer commands created the listing, activated it, quoted the purchase and settled it. [Player Marketplace handler](../../../../../backend/src/domains/marketplace/api/playerMarketplaceHttpHandler.ts#L130) · [Funding repository](../../../../../backend/src/domains/marketplace/infrastructure/supabasePlayerMarketplaceFundingRepository.ts#L26) · [Settlement and Inventory writer](../../../../../backend/supabase/migrations/20261208010231_converge_marketplace_funded_inventory_posting_v1.sql)

The Buyer purchased two of three listed units for 20 DRV using one Checking allocation in the listing currency. This fixture used zero fees and taxes. SQL verified one settled order, one funding receipt, one matching Inventory transfer and two posted Banking transactions for funding and distribution. The Buyer's Checking balance fell by 20 DRV and the seller's rose by 20 DRV. The Buyer gained two units of the canonical item with zero reserved. The seller retained two owned units with one still reserved. The Buyer order read and Inventory acquisition read matched the same order, canonical item, original credit and recorded instant `2026-12-12T16:28:25.062903Z`. [Buyer order projection](../../../../../backend/src/domains/marketplace/infrastructure/marketplaceRepositoryRowMapping.ts#L77) · [Owned holding and original credit read](../../../../../backend/src/domains/inventory/infrastructure/supabasePlayerMarketplaceAcquisitions.ts#L34)

A classmate and a Player in the other class each received 404 when attempting to settle the Buyer's reservation. The classmate had no access to the Buyer's order or holding history. The other class owned a separate copy of the same canonical key and returned an empty purchase history for that holding. Anonymous and revoked sessions received 401. A client-supplied class selector received 400. Replay with the original key returned the same order. The recorded SQL facts after replay and mounted reads matched the post-settlement snapshot byte for byte. The fixture's containers, volumes, networks, listeners and temporary credentials were removed. [Scoped acquisition endpoint](../../../../../backend/src/domains/inventory/api/playerInventoryMarketplaceAcquisitionsHttpHandler.ts) · [Prior retained-history and refund-read proof](recorded-marketplace-purchases.md)

## Installed Inventory

Chromium 147 at 320×568 used touch and WebKit 26.4 at 1024×540 used keyboard interaction. Both opened the Buyer holding and made one read with its canonical item key. The inspector showed two recorded purchased units, the original UTC time and two currently available units. The exact zoned value remained in the HTML time element. Results received focus and Escape restored the original Inventory button. Both profiles made zero browser writes and the receipt row fit at 286 and 566 pixels respectively. The browser used a synthetic session shell and forwarded both Inventory reads to the local real handlers, where the stored Player session resolved the scope. [Inventory inspector](../../../../../player-terminal/src/features/inventory/inventory-inspector.js#L179)

## Original settlement time follow-up

The connected run exposed the funded settlement response's millisecond boundary. PostgreSQL and the acquisition read retained `.062903`, while the response converted it to `.062`. The follow-up keeps the compatible `completedAt` field and adds `completedAtExact` from the original zoned timestamp using the same precision helper as Store. The Player receipt accepts that optional field when it agrees with the original millisecond. Existing Marketplace order reads already retain the stored zoned value. Order History renders it in `datetime` and `title` and labels the visible time in UTC. [Shared timestamp helper](../../../../../backend/src/platform/supabase/postgrestTimestamp.ts#L6) · [Settlement response](../../../../../backend/src/domains/marketplace/infrastructure/playerMarketplaceFundingResponse.ts#L63) · [Player receipt](../../../../../player-terminal/src/features/marketplace/marketplace-funding-read-model.js#L244) · [Order History](../../../../../player-terminal/src/pages/marketplace-page.js#L76)

The follow-up passed 33 backend cases, 53 Player funding cases and six installed Marketplace cases across the same compact Chromium and WebKit profiles. The fixtures covered `.062903` with UTC and a `+09:00` offset, normal millisecond input and fallback when the optional precision disagreed with the existing value. These are focused response and installed presentation checks against the listed follow-up blobs. The connected settlement and mounted Inventory run above used the earlier pinned application. [Backend regression](../../../../../backend/src/domains/marketplace/api/playerMarketplaceHttpHandler.test.ts#L161) · [Player receipt regression](../../../../../player-terminal/tests/marketplace-funding-ownership.mjs#L61) · [Mounted Marketplace cases](../../../../../player-terminal/tests/browser/marketplace-lifecycle-core.mjs#L507)

## Evidence fingerprints

Artifacts are under `work/frd113-marketplace-settled-connected`. Connected receipts and screenshots are in `replay.jxa7Rg` within that directory.

| Evidence | SHA-256 |
| --- | --- |
| Connected source, fixtures and receipts manifest `evidence.sha256` | `345a24aa1fd0f6494ba936a72f83d31444b70f3824a60f56a0645a1f3898d7e5` |
| Connected source blobs | `c524df8b7f3b68ba69758dbf425047b3b246df2a69922f1b8e17c44c5885e5ab` |
| Fresh quote and settlement result | `1ca9d87525551cd33cdcb4940171a99b3d5fb7e25b28d17a9702626c3424cf12` |
| Scoped reads and original-key replay result | `eb500999626bf97ff064e55605e619a195bbddaedef85398ac296947694ea38c` |
| Local handler and PostgREST request trace | `5250e6ba071b211ff7c7d29122c63172d7b0fceb3dc31be2f45fddf6f48c4fb7` |
| Post-settlement and final SQL snapshots, identical | `00cd430a6b1f21cc590b0970cd21715e92528a2c8bbd03ec25887f9ee1b42f15` |
| Connected SQL, browser and replay verdict | `64ee7b377a1ca2ab8c57d1f7e672cfe3d3776cd28e10f524f2040b2854efc45f` |
| Chromium 320×568 capture | `82d32e38d853aaccdc408b48361195ab6bce09407542425e48727636042aa014` |
| WebKit 1024×540 capture | `0bae512dec09cbae012adc12118c5eb8875d7003cd1609feff6104c3fb306d54` |
| Project teardown verdict | `9b0fd8c9cb1c51f25635524b49b92b168c5a5b7bcbc26305e74602050a2b399a` |
| Timestamp follow-up manifest `receipt-evidence.sha256` | `c10d2fd40c07d8bf81bf0d00b61408663f9f89fcb7c99aad2eebb890a28bf764` |
| Timestamp follow-up source blobs | `fe74d997e9b890ca6d9fba6df7aa48e0f019dbae5058a5145b1921e2e0a86cac` |
| Timestamp follow-up mounted results | `7ee04bac74a36530ee3353a5c1facc140b8f8ebf7a97abf26b4f7ba9489706ab` |

Matching protected evidence remains open. Use the final deployed application with an ordinary signed-in Player and authorized synthetic class data. Verify that the protected cookie proxy carries one real fresh funded Marketplace checkout, that the same linked acquisition appears in the installed Inventory, and that the final receipt preserves the original instant through replay and the two negative scopes. The separate Contract lifecycle, cross-currency settlement and funded dispute/refund boundaries retain their existing acceptance.
