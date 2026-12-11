# FRD-033 and DEP-12 — Story route receipt class deletion

11 December 2026, Asia/Seoul. Local application candidate `46132d32afef3c79c4c0ba3bf98ec3531e95b2b4`, tree `7aeaa11b93375b655f1d38baa1f2497855da0029`. The original route receipt migration adds a composite class-and-command CASCADE into the registered World commands table. The existing worker and SQL expected the preceding graph, so the class-deletion guard would reject the redesign schema before erasure. [Original FK](../../../../../backend/supabase/migrations/20261211024433_read_story_route_chronicle_v1.sql#L27) · [Exact graph routine](../../../../../backend/supabase/migrations/20260920081600_phase15_reassert_current_purge_contract_v1.sql#L61)

Two independent reconstructions of the canonical ordered edge stream from the earlier Docker schema export at source `049f4f29778ee55c648dfebda0f40d07aa8d0f2a` reproduced the prior 462-edge fingerprint. The exact schema export hashes to `cbe113ed952534a9007c8d081d06742b4a5c13329ae3a30039ca887c29d7e71a`. Auditing the subsequent migration sources found one added edge in this graph.

| Mechanism | Previous | Candidate |
| --- | --- | --- |
| Registered tables | 208 | 208 |
| Registry SHA-256 | `046cd887c46dfeed8717a91abfd9d206dda74e0a77cb2cf886123ef9bb1c0aeb` | `046cd887c46dfeed8717a91abfd9d206dda74e0a77cb2cf886123ef9bb1c0aeb` |
| Foreign-key edges | 462 | 463 |
| Edge graph SHA-256 | `9c4643bb713a4a09191ad266eaef8004baebd8fc1e8fa3c5be0eb4f207557f9c` | `8f62e3bf0efbde61a10ca77f1be619ea3d6a24cf11a8dafbef76cffe477d70d0` |
| Direct deletion tables and final cursor | 207 and 208 | 207 and 208 |
| Direct deletion order SHA-256 | `26b15c9652af53373379caafbb8d0ebbaa46dfeb0a4f41312c9b0d57b2668748` | `26b15c9652af53373379caafbb8d0ebbaa46dfeb0a4f41312c9b0d57b2668748` |

The forward migration checks the full prior routine definitions and exact expected catalog before changing only the reviewed fingerprint and adding the scoped route receipt count to the existing class deletion review. It serializes against confirmation, claims and execution. A confirmed or already advancing deletion blocks migration so an earlier approval cannot gain a new reviewed cascade. A waiting confirmation must still satisfy the existing review hash. The class-correct parent command deletion accounts for the route records through its original FK. The worker accepts the same exact count and digest. [Repair](../../../../../backend/supabase/migrations/20261211035000_qualify_story_route_receipt_purge_v1.sql#L6) · [Worker](../../../../../backend/supabase/functions/game-data-purger/index.ts#L18) · [Runbook](../../../econovaria-storage-lifecycle.md#current-deterministic-schema-contract)

## Local verification

Isolated PostgreSQL 17.6 recreated the exact reviewed catalog inputs and production SQL owners from the captured schema. It applied migration blob `9981039a3167b160ea0e5f47c3fc340f3e168551` and preserved all three routine ACLs. The migration rejected a missing edge and a confirmed request. The production confirmation routine rejected the old saved challenge and accepted the refreshed review with two scoped route receipts. The actual claim, 11 bounded batches and finalizer removed the selected class, its World command and its two receipts. A same-key command and receipt in a different class survived. The batch and finalizer both rejected a separate unexpected FK. Object-storage completion was simulated for the isolated request. This fixture qualifies the SQL path with the reconstructed catalog and selected exact routines.

| Receipt | SHA-256 |
| --- | --- |
| Native proof | `816ae8874264c7388f9d20f558c57d08ab5734aecc388255d5ec24fbc42139cb` |
| Migration apply | `f37f575503715f7b7f3d8685e0491600ff77d2c6e04af85553b471bf0133fdea` |
| Missing-edge rejection | `e3a2172e95eb4ed934e2095c83bd79825a01fcd6de6b36aa9e6f36a82041b449` |
| Active-request rejection | `4b087a0d2a106cd1fb7e51cf0fedcb9ddef59c18d791acf1322704f347a26503` |
| Root test | `30ff11a3c0e0a1392adaeaf54d425f7d032d3e02ba075ef6b1d412e7a5e6407a` |
| Backend smoke | `abcc33ac8120f66b680e20dce7e2a90be34ae79b4a8fe6616d513b153433aa63` |
| Backend typecheck | `65e7b02f888bb9275fddbb962a2d81d44f589183f213ec4e308fcf4d720194fa` |
| Admin full suite | `64db51857115748a192a53dd4ee0bd5b0c0e2e5464e6866fdf6d79a03dc09d7d` |

The final candidate passed root tests, Backend smoke and the 28 Edge entry points, Admin frontend (419 checks), the eight storage-lifecycle source checks, Business Store convergence source checks, secret scan and the 486-version migration audit. Admin API passed 412 checks. Root skipped the GNU tar deterministic archive and dedicated PostgreSQL Marketplace cases. Player’s full gate and mounted Chromium and WebKit results remain tied to its identical frontend source. [Player and Staff evidence](story-fx-chronicle.md#player-and-staff-browser-evidence)

The exact 486-version migration tree `6cde94aef56e4462e424882388f77922ecb9cab5` and frozen Portfolio HTTP adapter prepared successfully. The Engine still refused the final isolated replay connection before starting any resources. A clean full replay, schema lint, Portfolio HTTP and the protected classroom journey remain open. Qualify the class-deletion migration and matching worker together on that release candidate.

## Next scoped work

FRD-033 and DEP-12 can qualify the class location outcomes that affect travel even when a route remains open. The existing Story command supplies an exact event and effect index, and the World location writer owns the applied revision and terms. Capture the supported location receipt on forward writes through that owner and verify a later revision of the same location. Preserve the audited deletion contract and treat older location commands as historical only where an exact receipt exists. [Story location write](../../../../../backend/src/domains/storylines/services/storyGameEffectExecutors.ts#L103) · [World location writer](../../../../../backend/supabase/migrations/20260812114500_fix_world_runtime_revision_ambiguity_v1.sql#L95) · [Travel endpoint eligibility](../../../../../backend/src/domains/world/services/worldRouteGraph.ts#L233)
