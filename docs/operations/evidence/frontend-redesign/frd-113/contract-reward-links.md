# FRD-113 and FRD-017 Inventory to Contracts reward links

## Source and scope

Application `d72611d0b2cfbe6b2f7a9c142f2bd07e69303c81` (tree `1525c25667c99fd5b2b385b988ffbea03d3821a5`).

The [existing Player Contracts read](../../../../../backend/src/domains/contracts/api/playerContractPublicListHttpHandler.ts) projects optional typed `itemReferences` for the currently visible Contracts. The [scoped resolver](../../../../../backend/src/domains/contracts/infrastructure/supabasePlayerContractItemReferences.ts) uses the exact stored Store item reference recognized by Contract issuance, then matches its same-class active, visible Store row and canonical game item. It returns the public Store and canonical item keys and labels them `listed_reward`. An invalid or foreign stored reference supplies no link. The bounded auxiliary lookup can omit references while the existing Contract content remains available. Unsupported requirements and historical acquisition still need independent evidence.

The [Inventory relationship controller](../../../../../player-terminal/src/features/inventory/inventory-relationships.js) discovers related contracts from those typed canonical keys. It opens the exact Contract after a fresh scoped read confirms that Contract still lists the item. A partially verified directory can show its confirmed matches. Empty data, unavailable data and a removed relationship have separate states. The [Contracts detail](../../../../../player-terminal/src/pages/contracts-page.js) opens the current status tab and preserves the supported actions, which are still explicit. The link never accepts, submits or rewards a Contract. Back returns to the originating Inventory item and Browse exits the linked view. The relevant UI text audit is blob `f7312441f3d95979e677751abe0afaf23b68e28d`.

## Connected local evidence

The actual `GET /players/me/contracts`, default session resolution, participant scope and typed lookup ran against PostgreSQL 17.6, PostgREST 14.14 and pinned Supabase JS 2.108.2 using exact schema excerpts. Seven handler cases covered two classes, renewals, a same-class player who was not the reward recipient, and inactive or missing sessions. Each class could share the same canonical item key and Contract key while returning only its own Store alias. The fixture excluded a foreign, hidden and disabled reference and an untyped requirement. Player progress remained scoped and reported no issuance across the listed-reward checks. All 38 transport GETs made zero writes. Four direct role attempts were denied, fingerprints matched and the fixture was removed.

The backend passed 132 Contract acceptance tests, 21 lifecycle tests and frozen typechecks for both Player and classroom API entry points.

| Native evidence | SHA-256 |
| --- | --- |
| Connected handler cases | `297f3a2e829faf4ce268f7f4fbe7ae8acce14c8938ebab6625d8d831126370e` |
| Native verification and teardown | `d1fe9e2b25d437f82673452862c3593a97276476e2700e1a162164bf14175510` |
| Backend source manifest | `8ed4fbcd61d8adf34b1bbc2e6301833b81c35f1377956e53b7589110e2a6a59c` |
| Matching read-only fingerprint | `cdf28a6ec31857d116cd20ada3beba77c50addc81ce2600ee6ef0576d8da9092` |

## Mounted Player verification

The [Inventory browser fixture](../../../../../player-terminal/tests/browser/player-inventory-redemption.spec.mjs) passed 12 reward-link cases in installed Chromium and WebKit at 320×568 and 1024×540. The held forced read kept the old form offscreen. A same-key Contract with a removed relationship could not select another Contract or show its form. Omitted metadata, confirmed empty results and partial data with a proven match had separate states. Opening a proven link selected the current Contract and its existing explicit action, with two scoped reads and zero automatic writes. Activation, return and close offsets matched at 1267 px on both desktop profiles, 3211 px on compact Chromium and 3209 px on compact WebKit.

The same 24-case run preserved existing empty Contract tabs, reviewed detail and Chronicle’s pending Story handoff. All 24 cases passed with no retries or skips. The final visual review covered compact and wide detail, visible Back and the related Contract list.

| Mounted evidence | SHA-256 |
| --- | --- |
| Qualified browser run | `5e08819bfff96ef686ca9240c2752a5321981c62c8d23c3b005743dea4639a34` |
| Structured results | `e2c7dcb43de3871c892efa67373c7973e02700e119f09976257cc73e81393e03` |
| Exact browser fixture | `138322b01c360838eece0f5fdf23bf908ff6b4eba16255bb878cf2675d2c1001` |
| Eight visual captures | `4f314cce56aa49e77d01d87d1827bc89c92bf71ccee009472f980aa620a47b3f` |

## Combined candidate gates

The repository suite, full Player verification, 433 Admin v2 tests, backend typecheck and smoke, and architecture and runtime size ratchets passed. The repository suite retained two conditional skips for GNU tar release archiving and the dedicated PostgreSQL Marketplace fixture. The migration tree remains `82bb2b7f4d5689c1580f1ebb7f4689edb5e63ce2` with 489 unique versions. Docker Engine preflight refused connections again. The full migrated replay, lint and Docker-based Portfolio proof remain open.

| Local gate | SHA-256 |
| --- | --- |
| Repository suite | `1a2e17e928e3e84714697c72c77986e94c6ed67225082c6d39c7610aa0a14da5` |
| Full Player verification | `7870b56d8dab98a6f6da19068cfb1448e653ebe76a41650b7c5ab153a93c8f19` |
| Full Admin v2 suite | `24a63bc0a91a34c77a24b8a5b0a6e8b5aeff72a835653247eb0ac1bbbe62b9c2` |
| Backend typecheck | `65e7b02f888bb9275fddbb962a2d81d44f589183f213ec4e308fcf4d720194fa` |
| Backend smoke | `3a98f4e70edb28d281953f0570e7400cfb0800f769872668d315e2716af2e658` |

## Next scoped work

The [existing issuance record](../../../../../backend/supabase/migrations/20260713194500_issue_contract_rewards_atomic_v1.sql#L3) retains the class, Player, Contract, granted Store item, quantity and issuance time. The next scoped step is a bounded read of retained issued item rewards for the exact Store reference from an Inventory holding, including retained archived Contracts. A typed at-issue canonical identity and complete historical retention need separate evidence. Required-item links need an owned, typed Contract requirement reference. The paid Crafting chain and protected classroom verification remain open.
