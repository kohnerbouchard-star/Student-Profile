# FRD-205 and FRD-016 Banking correction receipt after reload

## Source and scope

Application `d72611d0b2cfbe6b2f7a9c142f2bd07e69303c81` (tree `1525c25667c99fd5b2b385b988ffbea03d3821a5`).

The [Banking correction journal](../../../../../admin/v2/src/routes/banking/BankingCorrectionJournal.js) verifies a write to tab-scoped session storage before sending a new correction. It saves only an opaque marker and digests for the authenticated actor, class and selected account. Student names, private IDs, amounts and reasons stay out of tab storage. A full document reload in that tab resolves the saved account against the fresh authenticated roster. A matching unconfirmed marker locks the original account and offers a receipt check. Other accounts retain their existing controls. A restored marker uses read-only reconciliation. Same-mount recovery retains the original reviewed command and the existing retry behavior.

The existing [Staff Banking owner](../../../../../backend/supabase/functions/admin-api/bankingOperations.ts) answers `GET /games/{gameId}/banking/players/{playerId}/ledger-adjustments/{marker}`. It checks the exact completed idempotency row, follows its recorded ledger result, and requires the same class, Student, Staff creator and Banking correction provenance. It returns only the posted account type, currency, signed amount text and recorded instant. An absent, incomplete or out-of-scope receipt stays unconfirmed. Database errors keep the marker available for a later read. The handler uses the existing Staff permission and read budget, and Banking persistence remains on the server. [Supabase Data API security](https://supabase.com/docs/guides/api/securing-your-api)

The [restored correction presenter](../../../../../admin/v2/src/routes/banking/BankingRestoredCorrections.js) checks that the posted account and currency match the resolved target. A confirmed receipt refreshes the selected account and releases the marker. Storage failure prevents a new correction from being sent without its recovery marker. The relevant UI text audit is blob `f7312441f3d95979e677751abe0afaf23b68e28d`.

## Connected local receipt evidence

The exact Staff Banking handler and Staff guard ran against PostgreSQL 17.6 and PostgREST 14.14 with pinned Supabase JS 2.108.2 and production SQL excerpts. The same scoped receipt was unconfirmed before the actual correction. After the existing correction owner committed and the acknowledgement was deliberately dropped, the receipt reported Checking, `HWC 0.010000000000000000` and the original instant `2026-12-11T15:27:19.798357+09:00`. The next receipt GET returned the same result. Wrong eligible class, wrong Player, unknown marker, a marker owned by another operation and a different Staff producer returned the same unconfirmed response. The outer guard separately rejected missing grants, stale claims, an unowned class and a malformed marker. The receipt body exposed no UUIDs, note or marker.

Twelve guarded receipt cases and one direct ledger-producer check made read-only requests. SQL confirmed exactly one balanced transaction, and fingerprints were unchanged across the receipt read batches. The disposable environment was removed. It used real route and persistence guards with synthetic authentication context and a local rate-budget fixture.

| Native evidence | SHA-256 |
| --- | --- |
| Connected receipt result | `235b52b92662eb4fd586aea55402ac8853dd6c7ddef60565fec2e3e97fa91a26` |
| Native verification and teardown | `cfdfcaae3cbbbd18b420217e1edb114d06422c4f78f70099bd74e637fe489b56` |
| SQL posting receipt | `efac6de83a8b1a53327ea4210130ed7566e71e36f27c2076cdde2fcd7d4af779` |
| Exact source manifest | `9c347d860ddef7b545159c86e78ce0e9b53dd546c0268e89569a73bc017caa55` |

## Mounted Staff verification

The [focused Banking suite](../../../../../scripts/admin-v2-banking.test.mjs) passed 66 tests on the committed source, including the read API envelope and the actor/class journal boundary. All 13 [installed Chromium groups](../../../../../scripts/admin-v2-banking-browser-smoke.mjs) passed. The reload cases at 320×568 and 1024×540 issue a single POST and reload while its reply is held. They check an absent receipt, a failed read, a mismatched account and a confirmed exact receipt. On the short layout, the fixture also returns a missing account and then restores the matching account. The case retains the original lock when outcome is unconfirmed, resumes the exact account after confirmation and checks that the storage never contains the correction amount, reason or private identifiers. Both receipt screens kept the amount, UTC time and actions in view.

| Local evidence | SHA-256 |
| --- | --- |
| Committed-source 66-case Node suite | `f75cf31a54ca43188172a1f87ee83a1d898e1427bdd1a43741d5b3c7475d73e2` |
| Browser run | `087b0c6b510f44babbd6d24e8c55b83b7b274a112af58b156973024045682bae` |
| Structured browser results | `aceb9d4551fb2a7576df4e13013ebb8538c1eda26c85737640185bb6ce24ceaa` |
| 320×568 restored status | `2b50e5c44435044569ed1e6b5fe2425d75d0ef7ed399d939dfa194a5564fb56e` |
| 1024×540 restored status | `bbe41b74010710dd3adf5a103d19a79665f8bfd36df94405f7ed70c868e75719` |
| 320×568 conditional receipt | `8987546cfad0be321995642b7a7369ce163a0c7a83373125bd7ff1328210eae1` |
| 1024×540 conditional receipt | `ec991dabcd06ea41b7108c8a2f3636103ef10baac0c5c54278dfadfd3c72da49` |

## Next scoped work

Protected Staff and Player verification needs a real authorized correction with a lost acknowledgement, subsequent document reload and exact receipt readback. A closed tab or a separate browser session has no saved marker. An unresolved marker can still need evidence when the server has no completed receipt. A safe terminal resolution for that case requires an authoritative server outcome.
