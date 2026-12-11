# FRD-017 and FRD-205 exact Admin Banking account inspection

## Exact source and behavior

Application `36c5e77088ad4079374f87eeb8f0a1f9e2852e7e`. A direct controller reproduction opened Student A’s activity, reordered the same-class roster from A/B to B/A while the read was held, and then received A’s ledger. The earlier code displayed that result beneath Student B’s heading because it matched the render row position.

The [Banking controller](../../../../../admin/v2/src/routes/banking/BankingController.js) now matches the current private player resource ID with the selected account type and currency. Render keys locate the reconciled opener in the DOM. They never decide which student or ledger result is current. On refresh, an ambiguous or removed player or account retires its held read. The wide and compact [catalog](../../../../../admin/v2/src/routes/banking/BankingAccountCatalog.js) and [activity panel](../../../../../admin/v2/src/routes/banking/BankingActivityPanel.js) reuse the existing class-scoped Staff budget and `economy.adjust` authorization with the existing Banking history owner.

Opening a supported account shows the current posted balance and matching Checking or Savings entries for that exact currency. The activity area labels the limited coverage from the existing newest 250 Student ledger rows. The all-accounts activity control stays available. Same-class route return keeps resolved activity, and closing returns to the exact current account control after reorder. Exiting a class retires its selection. Private IDs stay out of the rendered controls and messages.

## Verification

The focused Node suite passed 54 checks. The [installed Chromium Banking suite](../../../../../scripts/admin-v2-banking-browser-smoke.mjs) passed nine groups. The 320×568 touch and 1024×540 keyboard cases each recorded three list reads and two exact same-player history GETs. The new account cases made zero writes. Both verified the reordered original student and currency, the refreshed exact adjacent posted value, one matching entry, route Back without another read, exact opener focus, and retirement on account removal. Existing whole-player, class-switch and correction checks also passed. UI text acceptance uses audit blob `f7312441f3d95979e677751abe0afaf23b68e28d`.

| Local evidence | SHA-256 |
| --- | --- |
| Focused source checks | `319889f0d70f9d0ca670198ad470047ac9294c4bd35073605d3a6764a657266b` |
| Mounted Banking results | `6c0532e9cc57ff34757ceb9f50406ec96e81f26bcf15ba4526f9324953de8413` |
| Exact account heading and balance at 320×568 | `e351d4ba13aec662b601c3be52abcc215f63fdcbc43d7fdcadd71ab2170248b2` |
| Exact account heading and balance at 1024×540 | `5a405241eb17feb565ac4668185f2891a0ee458ef7b4fc42e7110c1440cc62d6` |

## Next scoped work

Verify the exact transaction amounts through the existing [Staff Banking history owner](../../../../../backend/supabase/functions/admin-api/bankingOperations.ts), preserving the currency designation, recorded precision and the current selected account. The current mounted proof covers exact posted balances. Protected Staff qualification remains open.
