# FRD-108/207 connected written Contract review

## Runtime source

Behavior source `3f9dc1e56227930c18b09e65acf61b6a5f089242` (tree `ae100ba803c9eb81f68a751ae5895f09d752e9b2`). UI text audit blob `f7312441f3d95979e677751abe0afaf23b68e28d`. This tranche uses the existing schema, Player acceptance and submission routes, Staff Contracts review and explicit reward authority. [Typed authoring and discovery](../frd-113/staff-listed-item-requirements.md).

A manual submission updates the exact Player, class and Contract progress only if its recorded version still matches the scoped read and its reward has not been issued. Staff review uses the same version condition and accepts the exact timestamp from its review view. Either command returns `contract_progress_changed` after a competing update. Existing Story submission still uses its atomic saved-choice guard and capture trigger. [Player submit handler](../../../../../backend/src/domains/contracts/api/playerContractPublicSubmitHttpHandler.ts) · [Staff review handler](../../../../../backend/src/domains/contracts/api/staffContractProgressHttpHandler.ts) · [Existing repository](../../../../../backend/src/domains/contracts/infrastructure/supabaseContractRepository.ts).

## Connected local evidence

A disposable PostgreSQL 17.6 and PostgREST 14.14 fixture used production SQL excerpts and the actual guarded Staff and scoped Player handlers. The same class published a targeted typed assignment. Its intended Player accepted it, submitted written evidence using the installed form’s `note` field, read the exact Staff revision request, resubmitted and received the final approval and feedback. Same-class peers and a foreign class could not accept the targeted Contract. A foreign Staff owner could not review it. The fixture also verified idempotent acceptance, absence of a progress row before acceptance, and the exact typed item read through revision.

A Staff review with an older observation was rejected. A held Staff review rejected after another submission advanced the row. A held Player submission also rejected after Staff approval advanced the row. The final record retained the latest exact submitted evidence and Staff feedback. Approval itself kept the ledger unchanged. The separate Staff reward action posted one HWC 5.25 checking credit. A second call returned the original issuance time and terms without additional audit or ledger writes. The scoped Player read returned the same reward time and retained the original feedback.

The fixture exercised 25 authoring and scoped Staff catalog scenarios, seven public Player list checks, and 17 acceptance, submission, review or issuance cases. It shut down the disposable processes and removed the scratch database. Player Contract acceptance passed 136 tests and lifecycle passed 25 tests.

| Evidence | SHA-256 |
| --- | --- |
| Connected journey result | `a7fcaf607fb3297c87fc6dd7a4ffed42a0429334c024f73e5d0a1f3c6d337049` |
| Stable runtime source manifest | `8ef1dbcc600b154f29b02738bd661c38765be500fe41b1c9332619d433f93720` |
| Fixture source manifest | `e332a1fe02ba40e444d485a8da338f857cee3b3af8f593829d7c1c28d97e0946` |
| Native run log and teardown | `a54a96b6045726bdc9dd484c54f95c2b7ca3479ebae55588389e7d99f9a77ea2` |
| Contract acceptance | `6472fa081acf3b64a79382cdfcef9cdcea50832ee48b0f4bde170c3a1c23c3ac` |
| Contract lifecycle | `e35afc61dcf0d5f42c2bb653ba21364780082ea9df744711671e3cd64209dced` |

## Remaining qualification

Complete the mounted compact written submission recovery and Staff record comparison on the same behavior source. The protected classroom journey and the prepared 494-version Docker replay remain open.
