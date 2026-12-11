# FRD-205 and FRD-016 Staff Banking correction recovery

## Source and scope

Application `4fd32c64ade9f94eca2d1253df6a0ad9b041b4a7` (tree `5b6ba7166f19754863f97f55458844baf7b9a45a`).

The [Banking controller](../../../../../admin/v2/src/routes/banking/BankingController.js) records the selected class, exact Student resource and account for a submitted correction. The original amount, currency, reason and idempotency key stay together through a lost acknowledgement, a same-class roster reorder and route return. The unresolved correction is available in a dedicated status card and another correction for that account is unavailable until the original outcome is confirmed. Other eligible accounts remain available. The card only offers the original retry while its scoped account and permission remain current.

The [Banking API](../../../../../admin/v2/src/routes/banking/BankingApi.js) checks confirmation against the original amount, type, currency and the stored posting instant. A lost or malformed acknowledgement and a correction still in progress remain unconfirmed. A later denial of access to retry can leave the original outcome unconfirmed. A conclusive first-attempt rejection has its own message. The [correction card](../../../../../admin/v2/src/routes/banking/BankingCorrectionStatus.js) preserves the reviewed terms, the supported next step and the posted UTC receipt. It offers the original retry without editing the correction. Amounts continue through the existing staff correction operation and ledger owner. UI text acceptance uses audit blob `f7312441f3d95979e677751abe0afaf23b68e28d`.

## Local verification

The prior [connected Staff and Player proof](../frd-016/staff-banking-ledger-values.md#connected-staff-correction-and-player-banking) ran the actual existing SQL posting owner. It verified one correction after a dropped acknowledgement, the same recorded microsecond in both role reads, and same-key replay without a duplicate. The mounted Staff fixture independently verifies the accepted response and retry workflow against that contract.

All 64 [focused Node tests](../../../../../scripts/admin-v2-banking.test.mjs) and 11 [installed Chromium groups](../../../../../scripts/admin-v2-banking-browser-smoke.mjs) passed. The recovery case at 320×568 and 1024×540 uses four attempts with one synthetic recorded correction. It verifies the original amount, reason and key after the roster is reordered and after returning to Banking, followed by a denied retry and confirmed replay. The actual receipt heading and selected account receive focus. The class-mount test retires a late failure when the mount is destroyed. The compact visual check found a brief success toast over the page description. The correction receipt and its controls remained in view.

| Local evidence | SHA-256 |
| --- | --- |
| Exact source manifest | `54ea2896a861132046e07c0fcfe74f26762c11b6647b7ff7963f9e9a98406eb1` |
| Focused Node suite | `1f9a67316b60cf0057b7b2d369d99aa1774f8bbf36fde0f2b57b6a2b27b523f4` |
| Installed browser results | `0ddf50f5e78dcb797a99afa0bdb9edd4189251392063ff78a681870748726711` |
| 320×568 unconfirmed review | `5316acf6179dd3836e16b7d64553072372b579a2e0bcf2d1053898fb82487787` |
| 1024×540 unconfirmed review | `10f6df8f26098ad72592ddc79ed4124d49771080282442180094e3f1de4350c1` |
| 320×568 confirmed receipt | `d7d8b5bdbd04caca160a7fcd0f5b3f420c8f577e44726a1c319f3136ad0de79f` |
| 1024×540 confirmed receipt | `50e3de0d37c0546434c20d6649b0309f563e77b341629b624a08f4a44fecd2ab` |

## Next scoped work

Mounted recovery is confined to the current authenticated class mount. An actual document reload retires the in-memory review. Durable recovery needs the existing Staff Banking owner to resolve a scoped prior receipt or restore the original request safely. Protected Staff and Player journeys and release acceptance remain open.
