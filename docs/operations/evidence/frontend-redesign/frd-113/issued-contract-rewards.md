# FRD-113 and FRD-017 issued Contract rewards in Inventory

## Source and behavior

Application `b380649d1a1ece9e168d3555142a5a1159669d03`, tree `70589f093b3ec9818ec6ac441aeda74d7de2c53e` on `feat/econovaria-frontend-redesign-freshness-20261210`. UI text audit blob `f7312441f3d95979e677751abe0afaf23b68e28d`.

The existing Contracts domain now reads `GET /players/me/contracts/item-rewards?storeItemKey=…` through both the Player and classroom dispatchers. The manifest advertises the read independently and the existing guard applies the dedicated `player.contracts.item_rewards.read` budget. The repository scopes Store, positive holding, issuance, Contract and progress to the signed-in class and Player as applicable. It projects documented applied quantities, orders by exact issuance time and stable tied record order, and returns up to 25 receipts. A retained Contract title appears only when it is currently public to the Player. The row otherwise says “Contract reward.” [Handler](../../../../../backend/src/domains/contracts/api/playerContractRewardHistoryHttpHandler.ts) · [Scoped repository](../../../../../backend/src/domains/contracts/infrastructure/supabasePlayerContractRewardHistory.ts).

“Issued Contract rewards” is an explicit read in the held-item inspector. It distinguishes retained history, a capped list, a confirmed empty result and a failed read with a retry. The separate “Related Contracts” lane still verifies a currently listed reward before opening the Contract. Each issued row displays granted units and recorded time. [Inspector](../../../../../player-terminal/src/features/inventory/inventory-inspector.js) · [Relationship controller](../../../../../player-terminal/src/features/inventory/inventory-relationships.js) · [Mounted tests](../../../../../player-terminal/tests/browser/player-inventory-redemption.spec.mjs).

## Verification

- PostgreSQL 17.6 and PostgREST with the existing issuer and canonical Inventory trigger passed 12 real handler cases through 52 service GETs. Exact granted quantities, archived title privacy, a classmate’s confirmed empty result, cross-class isolation, malformed data, stable tied order and an offset timestamp with six fractional digits were verified. Direct anonymous and authenticated role calls were denied. A fingerprint matched across the read batch. The fixture used production SQL excerpts and no Docker dependency.
- The mounted tests passed 12 cases with Chromium and WebKit at 320×568 and 1024×540. The tests exercised the exact Store alias, the 25-record cap, long Korean and English content, an archived title, focus and close, failed read and retry, confirmed empty history, an item without a Store alias, and the existing Contracts handoff. The read produced no command.

| Evidence | SHA-256 |
| --- | --- |
| Native connected case results | `bcf624c90652383e934d5c0e07398441b53cf4a3c76e3e4cf82cc366556a77a9` |
| Native exact source manifest | `967f94607a97e3d110e1a9a9390cbcf2cb89dcf53e8fe5fbe99a9739062a8fac` |
| Native read-only fingerprint | `ec7e4b65af428f404e0c569a4958782bbbf928444a3eafed0e2d53e976578c14` |
| Mounted results | `b2942bd83487f3db222ba79248ea878d14dc9c407ec88a3bc8df876ffa5c887b` |
| Four mounted capture hashes | `7228698477bdea267ea99184c29e307436d511deac904638b80c86c3b7eaa88c` |

## Next scoped work

The current Staff form writes free-text requirements. The optional stored `requiredItemIds` field lacks a production author, a defined item namespace and acceptance or review behavior. A typed relationship needs a validated same-class canonical item reference owned by Contracts. Separately, FRD-108 can show the exact existing manually authored submission requirements. Wider item acquisition history and protected Player qualification remain open. [Staff Contract form](../../../../../admin/v2/src/routes/contracts/ContractForm.js) · [Existing requirements payload](../../../../../backend/src/domains/contracts/contracts/contractContracts.ts) · [Canonical item scope](../../../../../backend/supabase/migrations/20260806120000_add_economic_asset_identity_and_accounts_v2.sql).
