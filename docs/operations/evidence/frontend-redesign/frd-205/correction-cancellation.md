# FRD-205 and FRD-016 unresolved Banking correction cancellation

## Source and behavior

Application `b380649d1a1ece9e168d3555142a5a1159669d03`, tree `70589f093b3ec9818ec6ac441aeda74d7de2c53e` on `feat/econovaria-frontend-redesign-freshness-20261210`. UI text audit blob `f7312441f3d95979e677751abe0afaf23b68e28d`.

The existing Staff Banking owner accepts explicit cancellation for newly issued opaque references on `POST /games/{gameId}/banking/players/{playerId}/ledger-adjustments/{marker}/cancel`. Both the canonical posting and cancellation use the same class, Student and actor-derived key. The service-only function reserves the existing idempotency row when cancellation wins. That reservation has no expiration. If posting wins, the API returns the original exact amount, currency and recorded timestamp. Older correction references retain the receipt read. [Scoped Staff API](../../../../../backend/supabase/functions/admin-api/bankingCorrectionOperations.ts) · [Service function](../../../../../backend/supabase/migrations/20261211063854_staff_banking_correction_cancellation.sql).

“Cancel original correction?” names the Student and account and gives “Keep checking” initial keyboard focus. The account stays locked through denied or uncertain outcomes. An explicit cancellation can be checked after a lost response and the tab retains only its opaque scoped marker. The mounted Admin and restored receipt paths share the existing account selection, guard and client. [Banking route](../../../../../admin/v2/src/routes/banking/BankingRoute.js) · [Restored correction](../../../../../admin/v2/src/routes/banking/BankingRestoredCorrections.js) · [Journal](../../../../../admin/v2/src/routes/banking/BankingCorrectionJournal.js).

## Verification

- Two PostgreSQL 17.6 transactions demonstrated real contention with `Lock:transactionid` in each order. Cancellation won with the infinite reservation, an idempotent retry, unchanged balances and zero ledger, bank or audit writes. Posting won with one balanced posting, two ledger lines, one bank transaction, two audit rows and the original exact `0.020000000000000000 HWC` receipt on replay. Separate Staff actors could use the same public marker independently. Anonymous and authenticated database roles received SQLSTATE 42501. The local fixture used schema excerpts, the committed function and the canonical writer.
- The mounted Chromium fixture passed 15 groups. The cancellation paths covered 320×568 and 1024×540, with safe initial focus, Escape without a command, denied cancellation, a lost response followed by a terminal GET, and a posting that won before cancellation. The scenario issued one original correction. An unrelated currency account stayed available. Local backend Banking handler tests passed 13 cases and the focused Admin Node suite passed 68.

| Evidence | SHA-256 |
| --- | --- |
| Native SQL contention and role results | `8748a8b379b2899dc0c63c8c7fdab487549ebcdde2d053c9a51e98ffd5f473ed` |
| Exact native source manifest | `dbe43b6729cb6ff56684a4812c9ec3eb63a7d529fd5c1b4fa24f1a15c08991d0` |
| Native rerun and teardown | `d61c1bec2dcf5464ae99b2c081be5b80e1127e2e85231861a36ab5cc8acebefb` |
| Mounted Chromium results | `01196a457b25fc5913a6ae4e76f8b8d6ea8d4941906256188f67538598bcdd78` |
| Mobile cancellation outcome | `1c848bdbf1d6e585ade2867e881aca6c9e8bc742b1eb83b41a215aa45ac3b225` |
| Short desktop cancellation review | `2df013c130aa86e67bcc83c7602198aaf1f8ab367047620a2c5bb13c4bc2b33b` |

## Next scoped work

Run the full replay from migration tree `3073d2afc4015cc91eb51628ebfb5800f76b206e`, including schema lint, the Portfolio SDK probe, and the cancellation function on the migrated schema. The preflight on 11 December prepared 490 versions (manifest SHA-256 `e53561c10ea4b54025a77c6aa95a26c4cd3d9f027925cc8a95879e22165a441a`). Docker Desktop processes were present and the configured and default socket paths both refused the connection. A direct Unix-socket attempt returned Darwin errno 61. The prepared run applied zero migrations and created no Docker resources. Protected Staff and Player qualification still requires the actual authorized write, denial, reload, cancellation or original posting, and paired scoped balance read. [Banking browser tests](../../../../../scripts/admin-v2-banking-browser-smoke.mjs) · [Previous replay investigation](../frd-016/portfolio-values.md#engine-preflight-following-the-latest-desktop-report).

## Combined local gates

The repository suite, full Player verification, 435 Admin v2 tests, all 28 Edge-root typechecks, backend smoke, the 490-version static migration audit and architecture gates passed. The repository suite recorded two conditional skips for deterministic GNU tar release archiving and the dedicated PostgreSQL mixed-reservation case.

| Gate | SHA-256 |
| --- | --- |
| Repository suite | `c8c4492c7a5bb40220c47d39355cfdb1575d057b9ca763a486453de21c1377ef` |
| Player verification | `422e8f99c44af8ebeb17a947d2cc93d32af9e01680e6684787d19e85a0f088e5` |
| Admin v2 suite | `96eb88030af93ec512dbfd0e8b8df334c5b402807992cadefaa04e457be41918` |
| Backend typecheck | `65e7b02f888bb9275fddbb962a2d81d44f589183f213ec4e308fcf4d720194fa` |
| Backend smoke | `9ccea2d74ef0e3752f5beb8620d530a36c4ea6e9426d3dce6cb5011818773ffd` |
| Static migration audit | `056c8cc1bc796cb06a36b8ce52ecec74b1c0c478c2a9c8435e66a85af57ee435` |
| Architecture audit | `dd42f951aa2ae60c28160425c6a67e4489da20173ea49baf8ae71f9e35400f20` |
