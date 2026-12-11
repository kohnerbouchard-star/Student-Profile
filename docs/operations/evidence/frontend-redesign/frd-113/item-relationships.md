# FRD-017 and FRD-113 Inventory item relationships

## Source and scope

Application `200e2888e65f0daefb11e6bf967f6055ac755e7b` (tree `b9b22d9dd40a9d072fe6a7e9dbe761edf79e9253`). Browser fixture `36fa4a58fd480fdaed9ff57b5b2a5ff4df8bf4e7` records the actual scroll at activation.

The existing [Inventory repository](../../../../../backend/src/domains/inventory/infrastructure/supabasePlayerInventoryReadRepository.ts), blob `b95d9337b2e454d7ab2c5a8f16c51ecbee3fa14a`, and [service projection](../../../../../backend/src/domains/inventory/services/playerInventoryReadService.ts), blob `7a1069e3c46051e30f7c2d65c5d956947b9688be`, add the class item's canonical key and the Store key when the holding records a linked Store row. The existing mutation reference keeps its established meaning. Similar names and other Store listings supply no item relationship.

The [Player inspector](../../../../../player-terminal/src/features/inventory/inventory-inspector.js) loads recipes and Store purchases on demand. [Crafting relationships](../../../../../player-terminal/src/features/inventory/inventory-relationship-read.js) match the exact canonical ingredient or output. The [navigation owner](../../../../../player-terminal/src/features/inventory/inventory-relationships.js) rechecks the relationship on entry, scopes the read to the active item and session, and restores the exact item, list category, position and focus on return. A changed or unavailable relationship removes the linked form. Crafting requirements and commands stay with the existing [Crafting owner](../../../../../player-terminal/src/pages/crafting-page.js) and the paid identity changes remain with [PR #1114](https://github.com/kohnerbouchard-star/Student-Profile/pull/1114), checked open on `807386bfe810fe13884a420386e5ec55f569fa52`.

The Store panel uses the [existing Player purchase history GET](../../../../../backend/src/domains/store/api/playerStorePublicHttpHandler.ts#L139). It displays quantities and recorded times for completed receipts with the exact Store key in the latest 25 purchases returned for the signed-in Player. The evidence supports recent Store records by item. Item-lot attribution and complete acquisition history still need durable references. Business Store, Marketplace and Contracts have distinct owners and are outside this bounded history read. UI text acceptance uses audit blob `f7312441f3d95979e677751abe0afaf23b68e28d`.

## Native Inventory proof

The real Inventory GET and default Player session resolver ran against PostgreSQL 17.6, PostgREST 14.14 and Supabase JS 2.108.2. Two class fixtures shared a canonical key but returned their own Store alias and records. A non-Store holding returned null provenance despite a same-class listing for the same canonical item. The class-and-item Store foreign key rejected a foreign reference. The real handler kept reserved and available quantities separate. A renewed session gave the same result, and an empty Player skipped metadata lookup. Selector-bearing requests, missing or inactive sessions and direct anonymous and authenticated table access were denied. All 12 handler cases passed with 31 service GETs and zero writes. Source and database fingerprints matched before and after.

| Local evidence | SHA-256 |
| --- | --- |
| Native scoped Inventory proof | `2026a9bf39e62b6440de8f1033fab19c2eb7fe65348403a688f032f39c30fca6` |
| Native source manifest | `eb4d7f76b047804da6840deb7abfddbc82c59be22e5c28fe340396fb0507bef6` |
| Native database fingerprint | `72d04cf753cf08ff148732a89ac38c82e0a9393972ebf202944233a2b5351fce` |

## Installed Player verification

The [installed Inventory coverage](../../../../../player-terminal/tests/browser/player-inventory-redemption.spec.mjs) passed all 36 cases in Chromium and WebKit at 320×568 and 1024×540, with zero skips or flaky results. The two repeat runs of each profile's targeted Store case also passed. It opens exact ingredient and output relationships, rejects a Store alias and label decoy, rechecks before revealing the selected Crafting form, and preserves actual shortage and workshop guidance. The related recipe and receipt disclosures recover independently after failed reads. A same-key recipe that loses its item relationship never opens a command form. A held read cannot replace another holding's details. Return restores the exact link and Inventory card, category and scroll measured at activation. The scroll at activation, before navigation, after return and after closing was 1267 px on both desktop profiles, 3234 px in compact Chromium and 3208 px in compact WebKit. All relationship cases make zero writes. The previous redemption review and receipt lifecycle retains its own coverage.

The reviewed captures show a compact drawer with the inspection controls within reach, a Crafting destination with the focused recipe and Back action in the viewport, and a Store purchase record that distinguishes units and recorded time from owned stock. Broader Crafting keyboard coverage remains open. Four cases in the separate WebKit Crafting tab-order regression also failed on the pre-tranche renderer.

| Browser evidence | SHA-256 |
| --- | --- |
| Final 36-case browser log | `6c0da1243c020b71b4a70f1ec2e35aea548d5e96667a808a4da857251f3f51c8` |
| Final structured browser results | `fef6a1c96967c6490ebce203003a420cb3c9e407dd9f5b357e566448e5987f2c` |
| Final 12-capture manifest | `ac3a3167806005cca6710d84acee1eb56f83fdbf6130450c4317bd8679432f9e` |
| Targeted Store repeat | `656ec5bd4294c361e4433ec2419ae92ceb801e5dcd63d4d7aa091db9304f2007` |
| Final installed fixture | `c10f20a28a139d5847fc49d2fd6398eb90e2da30caf37eced3ad07f1bdddd4c3` |
| Chromium 320×568 related recipes | `a9a3bc9d00285b3235b379726910b2eb4ce2c3c78976665a90b814a2f122ce80` |
| Chromium 320×568 Crafting destination and Back | `0aca11efdb989be6e6ed0e4c84b5c621fb1539c7b9e5f4d3edbdbeb523e05e80` |
| WebKit 1024×540 related recipes | `f6b50faad5b72ff7dac6962a91a0fdf7b56ee2b800e8026202355d662cdf88c6` |
| WebKit 1024×540 Store purchase | `eecbb186cf7eced75331d212e260768a1636009f3c4036f2d0da4a25584ad879` |

## Combined candidate gates

The full repository suite, Player verification, Admin v2 suite (424 tests), backend typechecks and smoke suite passed for the bounded runtime candidate. The root suite skipped deterministic release archiving because it requires GNU tar and skipped the dedicated PostgreSQL Marketplace fixture. The architecture ratchets passed with zero oversized runtime source files. The unchanged static migration inventory verified 489 unique versions. Full database replay, schema lint and the Portfolio HTTP probe remain open because both Docker Engine contexts refused connections. [Engine receipt](../frd-016/portfolio-values.md#engine-preflight-following-the-latest-desktop-report).

| Gate | SHA-256 |
| --- | --- |
| Repository suite | `dbb79cb1008459c84d134ece71d32794ef37997e47f7f114f02b05062707d499` |
| Player verification | `dd9c35bdb449cc86dabc97805a4c2ac924f5d2717973b4e497bb20a5647210a7` |
| Admin v2 suite | `db4395a74c07b872e218896bfd998ad228947e696b83336ab1c3fd5395c7ecce` |
| Backend typechecks | `65e7b02f888bb9275fddbb962a2d81d44f589183f213ec4e308fcf4d720194fa` |
| Backend smoke | `6e0ebe00cc56796df63d5188f24deb811b6c1bbe1e1cf1e5dbb68ac06d35f152` |
| Architecture | `b8cea4a3e35a69196a02e96ace1b4e8e9a93bc34abcfbc1e4ac0d6be6012ef71` |
| Static migration audit | `ffb8257d16979623713f8c40e13b55b8cc4e4e6067a3b4b5d4e2c0921fd3dede` |

## Next scoped work

The [current Contracts projection](../../../../../backend/src/domains/contracts/contracts/playerContractPublicListContracts.ts#L94) sanitizes generic reward data and drops private item references. The [Player renderer model](../../../../../player-terminal/src/features/contracts/contract-read-model.js#L93) reads incidental item keys for display. [Availability](../../../../../backend/src/domains/contracts/services/playerContractAvailabilityService.ts) restricts the directory to current Contracts, so it cannot represent older acquisitions. The Contracts owner needs a bounded typed reference derived from the recorded same-class Store and canonical item identity before the Inventory inspector can link an active Contract. Historical acquisition needs a separate read of the recorded issuance and progress identity. FRD-108 retains its existing start dependencies.

The [Store catalog handoff](store-catalog-handoff.md) opens the exact listing after the refreshed catalog and current holding confirm the recorded identity. Broader acquisition coverage, the paid Crafting chain and protected classroom qualification remain open.
