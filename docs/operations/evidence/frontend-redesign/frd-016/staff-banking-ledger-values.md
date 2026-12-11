# FRD-016 and FRD-205 Staff Banking ledger values

## Source and scope

Application `9628c129a7525961bdce00df6493e5e1c24b766d` (tree `23103061001211ca45af4c6c22943a9ada1fb3f1`).

The existing [Staff Banking history operation](../../../../../backend/supabase/functions/admin-api/bankingOperations.ts#L107), blob `2c12ac8b610409bcd89892ce40e9f030915a9374`, projects the stored PostgreSQL amount as text in the same class- and Player-scoped ledger query. The historical numeric `amount` remains in the response. The additive `amountDecimal` preserves the signed value of the existing `numeric(38,18)` field with its stored scale. The current inspector treats an explicitly unavailable amount separately from a legacy response that only carries the numeric field. History still reads the newest 250 entries for the selected Student, and the exact account view limits these entries to the selected type and currency.

The [Admin amount formatter and sorter](../../../../../admin/v2/src/routes/banking/BankingLedgerValues.js) converts exact decimal strings to integer units for sorting, and the [activity table](../../../../../admin/v2/src/routes/banking/BankingActivityPanel.js) identifies currency groups in mixed activity. The table displays the recorded timestamp in UTC and retains stored fractional seconds. The selected account, failed refresh, retry and return focus continue through the existing Banking controller. UI text acceptance uses audit blob `f7312441f3d95979e677751abe0afaf23b68e28d`.

## Native and mounted verification

The existing Admin guard, class ownership gate and actual Banking operation ran against disposable PostgreSQL 17.6 and PostgREST 14.14 with Supabase JS 2.108.2. Synthetic authorization scoped three Players across two classes. Adjacent positive and negative 38-digit amounts survived separately even though the numeric projections of the adjacent pairs collapsed. Both signs of one unit at scale 18, multiple currencies and the recorded instant survived. Wrong-class and wrong-Player lookups returned 404. Permission, stale claims, read-budget, anonymous and authenticated direct-read denial cases retained the existing guard behavior. All 44 calls were read-only and initial and final database fingerprints matched. The real ledger constraint rejects a committed zero entry. The mounted DTO fixture separately covers display of a supplied zero, explicit unavailable and the older numeric response.

All 26 [focused backend tests](../../../../../backend/supabase/functions/admin-api/bankingOperations.test.ts) and 57 [focused Admin Node tests](../../../../../scripts/admin-v2-banking.test.mjs) passed. All nine installed [Chromium Banking groups](../../../../../scripts/admin-v2-banking-browser-smoke.mjs) passed. The 320×568 and 1024×540 views retained the exact account through refresh failure and retry, sorted adjacent positive amounts in both directions from the keyboard, and displayed the original UTC microsecond instant. Screenshot review checked long signed values wrapping inside the Amount cell and reachability of the account controls. The exact mounted cases made zero writes.

| Local evidence | SHA-256 |
| --- | --- |
| Focused backend checks | `8fd12cebf5416d12af98705dab656abee268b4b9d7041e09bd6c26cb30381e23` |
| Native scoped proof | `21cf659599f171c965308ed4af92360ff1de54248d706e3f4e67365f4e69afe7` |
| Native source and tool manifest | `fd2d7a3d7a2326da85c394f820036b2719f3c1f62a85f738ff1aadfcd75af47c` |
| Native before-and-after database state | `c8d737c7defddd08e5c702ed3460ef2a7e435b8b52d48120904ec6a8b5c871fc` |
| Mounted result summary | `7058aa5a30af502db8777424847780682ce47cd58dd602384441a007f43ffe24` |
| Chromium 320×568 ledger | `e507a4d0ea25e77b04debc0c12c5e7cf2af747fcadb2d6130a90b4468a158e8e` |
| Chromium 1024×540 ledger | `cda8f06e7c7ec5bcbf446002e01ec983b67b7c1cf7d90662c96a5579af012fd3` |

## Connected Staff correction and Player Banking

On application `200e2888e65f0daefb11e6bf967f6055ac755e7b`, the actual Staff guard and correction operation ran against the existing posting routine in disposable PostgreSQL and PostgREST. The test dropped the acknowledgement after the correction committed. The scoped Staff history showed exactly `0.010000000000000000 HWC`, and the Player activity read returned the corresponding single entry at the same stored microsecond. Both current posted-balance reads moved from `9007199254740992.123456789012345678` to `9007199254740992.133456789012345678`. The active hold remained the same, and the Player read increased spendable funds from `0.05` to `0.06 HWC`.

An identical retry with the original key returned the original instant, a changed reason conflicted, and a debit that would consume held funds was rejected. Wrong class, foreign Student, missing permission, missing MFA and unsupported account inputs remained guarded. The paired transaction had one Player line, one opposite non-spendable offset and both intended audit entries. No duplicate or rejected-attempt entries appeared. This connected test used synthetic auth and rate-service ports and removed its disposable database. Mounted recovery and protected classroom qualification remain open.

| Connected local evidence | SHA-256 |
| --- | --- |
| Scoped paired handler receipt | `ce9a2db0241746f5b99e7436e53ace8a3d6f9120e2f15b0448b537de6a743600` |
| Exact SQL transaction receipt | `1bd4c29fcb638aa5f842a02cf7f1bc93dd4bbc3315392e77e4719ebc7470368f` |
| Matched source manifest | `78949a7912ec75056cef8be1ecc0b353558d9a63d603176301444223afa52b34` |
| Extracted production SQL | `d8edacab5068e095e59ddc2176dc99e4b58eadc48029b4b302893509be3c7c1b` |

## Next scoped work

The [Banking controller](../../../../../admin/v2/src/routes/banking/BankingController.js#L178) identifies a pending retry with a render row key and reports a failure even when the outcome is unconfirmed. Keep the request bound to the exact Student, account and reviewed terms. Verify same-key retry after a lost acknowledgement and roster reorder, and distinguish a confirmed rejection from an unconfirmed correction in the review and notification. Keep the separate posted-balance owner [PR #1129](https://github.com/kohnerbouchard-star/Student-Profile/pull/1129) in the ownership record. Protected qualification remains open.
