# FRD-108/113/207 Staff-listed Contract items

## Source and behavior

Application `47b378797caf4cc2a05f686d49c53365906a3a88`, tree `dd4c6215cb83650c005acfc72065f3c22f7e2d15`, on the existing local redesign branch. Forward migration `20261211110100_add_staff_contract_item_requirements_v1.sql`, blob `cd231e978cb77be480d43ada07d8ec8995be0c60`. UI text audit blob `f7312441f3d95979e677751abe0afaf23b68e28d`.

Staff use the existing manual-review Contract editor to search the selected class’s active catalog by name and list up to 20 distinct items and their positive whole quantities. The scoped catalog read pages through actual Game Items and resolves saved labels, including retained unavailable items. Create and edit use the existing protected Contract mutation and idempotency record. The transaction verifies each exact public item reference and current class, saves the typed declaration, and preserves the original written instructions. Omitted requirements stay saved. Staff can clear them explicitly. Publication preserves the declarations and a duplicate starts with an empty list. [Staff item selector](../../../../../admin/v2/src/routes/contracts/ContractItemRequirements.js) · [Staff catalog read](../../../../../backend/src/domains/contracts/infrastructure/supabaseStaffContractItemOptions.ts) · [Staff mutation](../../../../../backend/src/domains/contracts/application/adminContractMutation.ts) · [Migration](../../../../../backend/supabase/migrations/20261211110100_add_staff_contract_item_requirements_v1.sql).

Dedicated persisted declarations carry public references and quantities. The database retains existing generic column writes and rejects direct writes to the typed column, along with reparenting a Contract that has typed declarations. The Player projection drops reserved lookalike typed fields from generic requirements JSON while preserving written requirements and legacy material labels. The first connected run detected the nested generic reference in the public payload. The corrected projection passed the same end-to-end proof.

Player Contracts shows listed item names and quantities separately from the written submission requirements. A catalog item that has been retired keeps its verified name and quantity with an unavailable label. A missing catalog match keeps the quantity and shows that details are unavailable. Inventory opens a visible Contract after matching the exact held item and relationship through a fresh scoped read. The return keeps the prior item and focus. Reads group requests in batches and preserve proved coverage if another batch fails. The declarations support Staff manual review. Inventory possession, reservation, consumption, submission and reward commands retain their existing authorities. [Player scoped declaration read](../../../../../backend/src/domains/contracts/infrastructure/supabasePlayerContractRequirements.ts) · [Player Contract view](../../../../../player-terminal/src/pages/contracts-page.js) · [Inventory relationship](../../../../../player-terminal/src/features/inventory/inventory-relationships.js).

## Local verification

The connected PostgreSQL 17.6 and PostgREST 14.14 proof exercised the actual guarded Staff write, catalog read and Player listing in two classes with real fixture session resolution. Among 25 Staff scenarios, each of the ten successful writes committed one audit and one idempotency record. An unchanged replay returned the original result. Foreign, disabled and absent items were refused, duplicate started empty and explicit clear succeeded. The same public Contract key in the second class returned that class’s own name and quantity. An individually targeted declaration appeared only to its intended Player. Three scoped Player reads and an anonymous denial produced zero writes, with progress and ledger unchanged. Exact typed identity could not be moved through a generic write, and class deletion retained its established path. The proof used production SQL excerpts.

Admin mounted Chromium passed 32 checks with 18 captures. The new typed editor tests at 320×568 and 1024×540 include a failed search, empty result, exact item, keyboard focus, refusal of a fractional quantity, a server-rejected item retaining the draft, omission and explicit clear. The Player matrix passed 16 mounted Chromium and WebKit checks at the same viewport sizes. The typed Inventory handoff confirms the relationship again, preserves focus on return and sends zero command writes. Compact visual review checked long bilingual item names, readable quantities, the unavailable-item label and the Staff save error and action reachability. Admin focused source tests passed 35, Staff catalog Edge tests passed four and the exact Admin local mutation suite passed 97.

| Evidence | SHA-256 |
| --- | --- |
| Combined Staff-to-Player result | `5d7ff2dafe4cb0061addb15a7df72f1f792c3ca72173228ec1bfe4f9599b5dbb` |
| Combined native source manifest | `c9920d6edc21e9c96ec94e699d69ee777b7eb0053bbd5002e4df8e02acb8c9c0` |
| Recorded scope fence | `48a3a4d8dbaf2f6d8513cbd730916fa32596439b632deff4269b3126fa3ea6a6` |
| Staff mounted result | `abd1d830fb814d4d83393844078195d372c40416d8ac1639df520346b7f21dda` |
| Staff compact screenshot | `889ed663bc24e94ab3bc171a5306e4c3a31800f177f93bf0c9048359c483eb40` |
| Player mounted result | `a03f4936e59bc64d9e69c7d37e000318692915dce98b7aa17566cb2b323e6aba` |
| Player WebKit compact screenshot | `16513e71aa18657ac040e71d9674c6c0257132fac41899d8bed1174dc30d1ae2` |

## Assembled gates and next scope

The assembled source `2821cc2d34706b7bd241d4ac50191e82c5699575` passed the repository suite, all 28 Edge entrypoint type checks, backend smoke and Player verification. The registered Player Contract suite passed 134 cases. GNU tar release determinism and the opt-in PostgreSQL Marketplace reservation check were skipped by the repository suite. The architecture and static 494-version migration gates passed.

| Evidence | SHA-256 |
| --- | --- |
| Root `npm test` | `46add9f6a311e2223ed83c0efa74605ba6492b526da9f9c7dc8360cd65d6cdc1` |
| Backend `typecheck:all` | `65e7b02f888bb9275fddbb962a2d81d44f589183f213ec4e308fcf4d720194fa` |
| Backend `smoke` | `d2c7e2f01856bcb3779fd62c37ab3137b97caa0589e56ec7bd627b878bf849cf` |
| Player `verify` | `08799030b2f5c591400103acc2bc5fb65d9906c70cb99882b18b260ba684eb60` |
| Player Contract acceptance | `41fc0f3355bde1947371af709a5fcffb4ffa2749a00efa31484f7c78f3df168a` |

The disposable Docker replay prepared all 494 versions from migration tree `7f596372c21108de5e02341f7d8c38f55c6c4d38` of application `47b378797caf4cc2a05f686d49c53365906a3a88`. The ordered versions manifest SHA-256 is `df039d1c7698299e744d65f0818176f5a70a237c0defe1edcbc0b4edfcf52857`. The Engine connection refused before creating any replay resources or applying migrations. Full replay and schema lint remain open.

Qualify the protected Staff draft, publish, intended Player discovery and existing submission/review together. Continue wider retained acquisition sources independently where recorded item identity is available. [Issued Contract rewards](issued-contract-rewards.md) · [Written Staff requirements](../frd-108/staff-authored-requirements.md).
