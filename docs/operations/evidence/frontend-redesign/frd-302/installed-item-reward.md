# FRD-108/113/207/302 Installed Contract item reward

The installed Staff and Player terminals completed the same written Contract and its configured Store item reward. Player saw the exact listed item before accepting, recovered a persisted submission after its acknowledgement was interrupted, revised it using recorded Staff feedback and reopened the final approved response. Staff issued the original configured reward from the installed review drawer. Player Inventory showed the new holding totals and the retained grant after a full reload. [Installed scheduling and cash reward](installed-authoring-and-reward.md).

## Configured item and installed review

The installed Staff editor offers a cash reward. Its **Listed items** fields declare items for review and its summary displays the number of item rewards on an existing plan. The fixture created the item plan through the existing authorized Staff Contract create command, with one exact same-class Store listing and a quantity of two. Mounted Staff review and issuance used the original item plan. An existing Staff API accepts an item reward, while the installed authoring form has no item reward selector. [Staff editor](../../../../../admin/v2/src/routes/contracts/ContractForm.js#L38) · [Existing reward normalization](../../../../../backend/supabase/functions/admin-api/storeMutationNormalization.ts#L146) · [Staff reward confirmation](../../../../../admin/v2/src/routes/contracts/ContractsRoute.js#L358).

The original installed Player listed **2 × Item reward**, even though the scoped DTO recognized the exact Store association. The scoped Contracts read now takes the item name from the same authorized Store listing and passes it to the existing listed-reward display. The corrected screen displayed **2 × Workshop sensor board**. The change preserves each listed quantity and order. Hidden, foreign or unverifiable associations supply no Store name, and the public result strips internal identifiers. Listed terms stay separate from the recorded grant. [Scoped Store association](../../../../../backend/src/domains/contracts/infrastructure/supabasePlayerContractItemReferences.ts#L34) · [Public Contract projection](../../../../../backend/src/domains/contracts/contracts/playerContractPublicListContracts.ts#L101) · [Player listed item reward](../../../../../player-terminal/src/pages/contracts-page.js#L62).

## Original grant and retained Inventory

Player recovered the exact note and evidence link without a duplicate submission. Staff requested a revision, and Player resubmitted once and received the recorded approval. An intervening review of the obsolete revision returned 409. A same-class Player outside the targeted country and a Player from a second class could not see the assignment or submission. Staff from the second class received 404. [Player written recovery](../../../../../player-terminal/src/features/contracts/manual-contract-submission.js#L55) · [Staff review](../../../../../backend/supabase/functions/admin-api/contractReviewOperation.ts#L127).

Staff used the installed **Issue rewards** action. PostgreSQL recorded one successful issuance and one item-grant audit record. In the first profile, Store stock fell from 50 to 48. The original Inventory holding rose from 8 to 10 owned and from 5 to 7 available with 3 still reserved. The retry reused the original Staff request identity and returned the same recorded reward and issuance instant. The stock, holding, cash posting fingerprint and second class's stock stayed the same on replay. The player’s balances and activity were unchanged by this item-only reward. [Atomic reward owner](../../../../../backend/supabase/migrations/20260816090000_add_contract_story_flag_rewards_v1.sql#L265) · [Scoped Inventory read](../../../../../backend/src/domains/inventory/infrastructure/supabasePlayerInventoryReadRepository.ts#L83).

Player returned to Inventory, reloaded and opened the original item. **Find issued rewards** opened the retained record, displayed **2 units granted**, focused the section heading and retained the exact stored issuance instant in the time element. The targeted assignment kept its neutral **Contract reward** receipt label under the existing independent publication rule. **Related Contracts** continued to show the named visible assignment as a **Listed reward**. A same-class peer and a Player holding a similar item in another class retained their original quantities and received empty reward history. Closing the inspector restored focus to the same item. [History scope and title policy](../../../../../backend/src/domains/contracts/infrastructure/supabasePlayerContractRewardHistory.ts#L123) · [Inventory inspector](../../../../../player-terminal/src/features/inventory/inventory-inspector.js#L128).

## Qualification boundary

The browser fixture used synthetic sessions and mounted production screens. Local requests reached verified existing class- and Player-scoped handlers and selected exact repository SQL in disposable PostgreSQL 17.6 and PostgREST 14.14. The fixture supplied the browser session envelopes and rate-limit response. Protected entry, an installed Staff item reward authoring control, remaining authoring modes and broader release checks stay open.

## Verification receipts

Chromium 147.0.7727.15 and WebKit 26.4 both passed at 320 × 568 and 1024 × 540. The inspected compact captures showed the Staff confirmation, exact listed name and readable retained Inventory grant. The source receipt pins `446a9d0ab6c09472269297fef1f0d0476f319d17`, tree `87b65e8c1454236102617e3dee7e21324392f19d`, with four exact Contracts source and test blobs applied to the archived baseline. The runner verified all 3,117 archived files before and after the matrix, stopped the local services and removed the local database. The 26 focused backend checks and backend type check passed. The existing Player Contracts flow, public list and reward wording checks passed.

| Artifact relative to `work/` | SHA-256 |
| --- | --- |
| `frd302-installed-item-reward/baseline-item-proof.log` | `10f40bceb67047aa6e0873cdcf609d9c2ade43799483cd66d3227febcc101b57` |
| `frd302-installed-item-reward-final/candidate.patch` | `6ffac9cf7c88bd1a0217328e15dbea13cc1349a18ff5078f7ee0269880a5694a` |
| `frd302-installed-item-reward-final/connected-item-four.log` | `a7c82bd1ececb4a1208a1f8363ce448313a60bd3b852a062eb1cfdc23e0da958` |
| `frd302-installed-item-reward-final/run.UuZfa5/source-after.git-blobs` | `a66bc876b2e62dddb51e8f023da6aede4e5a7404402e7c511922a895fac4cef5` |
| `frd302-installed-item-reward-final/run.UuZfa5/fixture-sha256.txt` | `3a9758f9b05defef04b7e86b9cae97fee04470726267063b871d16ceebf725b9` |
| `frd302-installed-item-reward-final/run.UuZfa5/native-receipts.sha256` | `bb095015b399156a3935be18e91adc738ebc6444db785832c9ca8a47f1f7936b` |
| `frd302-installed-item-reward-final/run.UuZfa5/visual-captures.sha256` | `338317829b9bce8073d70d4da3ef4e6b38d60a3fdecb6ee31afd7ad23f93a9a0` |
| `frd302-installed-item-reward-final/focused-backend.log` | `d07a935df3ba792bdb308e4f0f71772c1ff0aed5a3d4fab6e903d8d47537f5f7` |
| `frd302-installed-item-reward-final/backend-typecheck.log` | `f076bbb902bfebbd0ab1456aeda8cf8391544f080e47a2c45a5f7e2e9283fe19` |
