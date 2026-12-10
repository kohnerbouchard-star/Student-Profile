# FRD-016 Admin Banking balance meaning

Implementation commit `b6a124ab5ee3f5e01236797928e00e92ac731fe9`. [Account catalogue](../../../../../admin/v2/src/routes/banking/BankingAccountCatalog.js) · [Classroom note](../../../../../admin/v2/src/routes/banking/BankingViewHelpers.js) · [Mobile row labels](../../../../../admin/v2/styles/routes/banking.css) · [Mounted fixture](../../../../../scripts/admin-v2-banking-browser-smoke.mjs)

The [Admin Banking read](../../../../../backend/supabase/functions/admin-api/bankingOperations.ts#L50) projects `account_balances.balance`. The [Banking holds migration](../../../../../backend/supabase/migrations/20260826091000_banking_transaction_holds_v1.sql#L2363) uses that column for posted balance and computes held and available separately. The Admin table and stacked mobile rows now identify Checking/Savings values as posted. The read boundary note explains that holds can reduce spendable funds. Display preserves the existing amounts, class currency labels, adjustments, history and API scope.

- All 49 Banking source tests passed. The extraction fixture retains its existing full-function assertion and updates the two changed presentation hashes.
- Pinned Chromium 159.0.8154.6 mounted 1280×800 and 390×844. Both showed `1,250.5 LOC`, `0 LOC`, `−12 ALT` and the distinct `Savings not available` state; both mobile pseudo-labels explicitly identify posted balances.
- DEP-04 still owns exact decimal representations at the common read boundary. The current Admin route has no scoped held/available values to display. Time-zone consistency and wider route coverage remain open under FRD-016.
