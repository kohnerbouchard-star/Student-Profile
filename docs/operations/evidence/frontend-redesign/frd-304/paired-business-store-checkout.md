# FRD-304 Fresh Business Store checkout in Player and Staff

On `f1757bb9e831676d840d7c7d8ad749bc1caf6c76`, the actual Player Store quote and settlement owners bought two units at `120.0000 ECO` each. The Buyer receipt and Staff Sales record returned the same class-scoped purchase, offer, canonical item, exact `240.0000 ECO` total, and `2026-12-12T16:05:40.653142Z` completion. The Buyer Inventory gained two units of that exact item and seller stock went from ten to eight. Staff Sales also read the recorded cost of `5.0000 ECO` and margin of `235.0000 ECO` with Staff scope. [Player Store operation](../../../../../backend/src/domains/store/api/playerStorePublicHttpHandler.ts) · [Sales authority](../../../../../backend/supabase/migrations/20260918034225_business_reporting_adapters_v1.sql).

PostgreSQL retained one funding receipt, one bank transaction with one Buyer debit and one seller credit, one linked inventory transaction and one sale. An actual same-key replay returned the original receipt and left the scoped database facts unchanged. The negative controls kept a foreign class unchanged and denied wrong Staff, wrong Player, revoked and anonymous access. The fixture used real Player session resolution and a preauthorized synthetic Staff actor against the same migrated PostgreSQL and PostgREST instance. [Full local replay](../frd-400/local-database-replay.md).

This receipt covers a fresh same-currency checkout. Protected browser authentication and the newly provisioned paid Store-to-Crafting journey still have their existing owners. [Paid Crafting owner](https://github.com/kohnerbouchard-star/Student-Profile/pull/1114).

| Artifact relative to `work/` | SHA-256 |
| --- | --- |
| `frd304-store-sales-connected/evidence.sha256` | `68536fb1bd855e24c7814869ca2f6c37b53d789300d4391ce71ab3fbbadab833` |
| `frd304-store-sales-connected/candidate/settle.json` | `548b216700dca0cef9e9d9dc76006bd5797bc891f39b4bda1d8e39fe3995236a` |
| `frd304-store-sales-connected/candidate/verify.json` | `2dfe35da4d5b166666a0ddd8b955bad13eee8ca2ee2c389133eefd6c2252fe96` |
| `frd304-store-sales-connected/candidate/fact-verdict.json` | `0c0c09c98f4d652684d9ded0a0ce112eaecd17b9879bdcb8289c2794fffa2562` |
