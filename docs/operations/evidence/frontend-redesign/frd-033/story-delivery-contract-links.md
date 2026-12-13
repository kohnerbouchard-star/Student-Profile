# FRD-033 and DEP-12 — Story choices related to a delivery

11 December 2026, Asia/Seoul. This tranche is implemented locally on `feat/econovaria-frontend-redesign-freshness-20261210`. Tested application commit `2316d89f02431df5405fd5401291b79e9931893b`, tree `9ed556efd75ae1f22c0ce7b6a3070007b8ee7474`, based on main `9ff263893ae5bdd4891c4f4f3539020e35bb2d4a`. FRD-033 and the redesign remain `IN_PROGRESS`.

## Source and authority

| Source | Evidence |
| --- | --- |
| [Delivery origin and shared public choice projection](../../../../../backend/supabase/migrations/20261211032729_read_story_delivery_contract_links_v1.sql#L120) | The service-only read joins the exact scoped cutscene delivery, its persisted Story event and a supported class Contract owned by that event. Class, Player, event and Contract identity all precede the saved choice projection. The same private projection supplies ordinary saved history. Migration blob `c3cfe26bc7aba6dc0b14ed0ce8110589a21847ca`. |
| [Chronicle request](../../../../../backend/supabase/functions/_shared/storyChronicleRead.ts#L25) and [linked adapter](../../../../../backend/supabase/functions/_shared/storyDeliveryContractLinks.ts#L26) | Each existing scoped GET accepts one opaque delivery and sends the resolved class and Player to the database. Staff uses the existing permission and roster checks. The linked response is bounded by the two supported Story Contract keys. It projects saved choices from historical wording and checks accepted first-choice eligibility for exact pending Contracts. |
| [Exact pending check](../../../../../backend/src/domains/contracts/infrastructure/supabasePendingStoryChoicesReader.ts#L31), [opaque reference](../../../../../backend/src/domains/storylines/contracts/storyContractReference.ts#L11) and [scoped Contracts GET](../../../../../backend/src/domains/contracts/api/playerContractPublicListHttpHandler.ts#L154) | Contracts owns targeting, availability, scoped progress and saved-choice checks. The scoped Contracts GET adds the same opaque reference for the exact Story-owned Contract. Contract and Story event IDs stay internal. |
| [Player disclosure controller](../../../../../player-terminal/src/features/chronicle/chronicle-delivery-effects-flow.js#L140), [navigation](../../../../../player-terminal/src/app.js#L349) and [Contracts selection](../../../../../player-terminal/src/pages/contracts-page.js#L161) | Continue opens the existing Contracts route and forces an eligibility read. The response must contain the pending Contract with the matching opaque reference before a choice form can open. A changed source for the same key shows the linked-choice recovery message. |
| [Staff drawer](../../../../../admin/v2/src/routes/players/PlayerStoryChronicle.js#L57) and [Admin protocol](../../../../../admin/v2/src/api/admin-api-protocol.js#L243) | The selected Player’s briefing opens a read-only disclosure with pending dates or saved wording and feedback. Scope changes retire held reads. Older records with insufficient snapshots show the historical wording fallback. |

## Connected local evidence

Isolated PostgreSQL 17.6 and PostgREST 14.14 ran selected pinned migration sources and the pinned Supabase JavaScript client. The connected check imported the actual Player, read-only Staff and public Contracts handlers from the source above. Synthetic sessions exercised the handler ports. Two independently hashed Player sessions and the authorized Staff roster read returned the same linked records. The same-class nonrecipient and foreign Player returned empty. The wrong-class Staff reference and missing permissions were denied. The public Contracts GET returned the same pending reference and omitted the archived Contract.

The saved record older than the first 51 ordinary choices retained its original title after a current author retitle and retained the exact UTC timestamp, feedback, reward and trust evidence. An archived origin without a saved decision yielded no pending action. Cases rejected wrong class, Player, origin, source type and same-key release-owned Contracts. A same-time decision fixture excluded unrelated progress and adjustment evidence. Legacy choices missing a snapshot remained readable. The ordinary Chronicle pages were byte-identical before and after the shared projection. The connected handlers performed 35 reads, including eight link RPCs, and zero writes. Twelve authoritative tables had identical before and after fingerprints. Service-role SQL access passed and both `anon` and `authenticated` were denied.

| Receipt | SHA-256 |
| --- | --- |
| Selected SQL | `a3afc69cac2692acbe2e01a25ce203d1e91a840a1868ff036d871ff762ad45fa` |
| Pinned SDK | `9f2002f5cdfe574acdeb6c7d6e4efd601c8aa17a9581c4797a990bb76d7f510a` |
| Handler assertions | `7ecbbeb186c4a6e63870e4e9d9fa1f038df2eceb57f9f5df723d24cd17bba161` |
| Equal 12-table fingerprints | `8994a334c60fc5893cbf88175c07a05366d5ffb1f99ad500d21fd9aa97cf0692` |
| Equal ordinary Chronicle pages | `a6a6c644c2936c11f76861a7dfe0edce83ab1fe5cd9fc9fb2f64b01c3e5216db` |
| 26 SQL and eight handler source pins | `0b40de0055838ea58c99f9492b28949120f19366ee131b0ec735c8863f120fb1` |

## Admin browser and wording

All 12 protocol checks and 16 mounted Chromium groups passed. At 320×568 and 1024×540, the authorized roster drawer made three scoped linked GETs per fixture and zero writes. Keyboard retry recovered the failed read and showed the scope-specific empty state. Separate reads preserved acknowledgement, pending history, cash and routes. Held requests were retired across both a Player change and a class change. Captures were visually inspected with long bilingual titles and multi-paragraph feedback. The selected drawer retained its scroll and retry controls. [Focused coverage](../../../../../scripts/admin-v2-players-browser-smoke.mjs#L1243)

| Admin fixture | SHA-256 |
| --- | --- |
| Mounted result | `63806cd797676843c0d0ebedfabb060a30c0c58e15795e6dc4a792774187e3a2` |
| Pending, Chromium 320×568 | `b5c1388dccc23c82ece7497c53816b5b2f6337af10f7ceed0fe7f89dc1b55e18` |
| Saved, Chromium 320×568 | `4e8bb8c69b1c23e775bfccee44680e5fa595d451c211bd6d9fb55724c8c7c07b` |
| Saved, Chromium 1024×540 | `c9d639ff8603dc4e783ae34abb5c34856472d71e0874c51a1985c8e61fbc82f6` |

## Player browser and wording

The focused group passed all 28 mounted cases in Chromium and WebKit at 1024×540 and 320×568. Pending and saved views remain independent of delivery acknowledgement, cash and route detail. Keyboard activation and shell repaint retain focus. A failed read is recoverable and late reads retire with their disclosure. The mounted case held the fresh Contracts GET, verified no form opened during the wait, and returned a same-key replacement that kept the form closed. Returning the exact pending reference opened the existing reviewed Story form. The tests issued zero writes for discovery and navigation. Inspected WebKit captures showed the Continue control above the fixed mobile navigation and the saved explanation and review feedback in the scrollable content. [Focused coverage](../../../../../player-terminal/tests/browser/player-chronicle.spec.mjs#L436)

| Player fixture | SHA-256 |
| --- | --- |
| Mounted result | `0b34834575c0a3b6d681a5cf56e7172d87e5eddbf987bdd3f98fe257149eddae` |
| Pending, WebKit 320×568 | `85a0d7743f73a1ad356b8178e5df1ef7d9ae9fdfdc6ff86e9ce7d51c27d3f0e6` |
| Saved review, WebKit 320×568 | `d5f4a80c8dcbcddc38b1f93e0a9830e05290356a8ea111ae31c70e9f0ef2ac58` |

## Local gates and Docker replay

Root `npm test`, Player `verify`, Admin `test:admin-v2` (419 checks), Admin API (411 checks), Player capability (22 checks), scoped Contracts list (five checks) and Backend smoke and typecheck passed locally. The migration audit passed all 484 versions, and the secret scan passed. The root gate skipped the GNU tar deterministic release archive and the dedicated PostgreSQL Marketplace case. Architecture inventory reported 1,735 source files, 68 cross-domain deep imports, 210 compatibility markers and zero oversized sources.

| Aggregate | Receipt SHA-256 |
| --- | --- |
| Root | `cb84c91ac33796132e50623675424b3e061f74225ba43d11506f642c686ffa47` |
| Player | `afd68a87699e0202434886f4e51586017df93ce596618abb6aca1ed7134d46ec` |
| Admin | `61c5c6f927c0f3cbbddbf2146161192c036235546cc37ef504a4b1287f31eece` |

The exact migration tree `26b6f25b8cb8dd7193f101c242be8355d7464b32` prepared successfully with 484 migration versions and the frozen Portfolio HTTP adapter. After Docker Desktop was reported back up, the isolated replay against baseline `761ca671d4044cb423145c4a8fb35a771b6844d6` and a separate host check could not connect to the Engine. At 12:32 KST, the configured Desktop socket and the default symlink both returned `ECONNREFUSED`. The Desktop raw socket was absent. The other local Docker control sockets returned HTTP 404 for the Engine health check. The preflight created zero resources and applied zero migrations. Clean replay of the final migration tree, schema lint and the Portfolio HTTP proof still require the local Engine. The prior 480-version Docker baseline and native Portfolio inspection remain recorded. [Previous Docker evidence](../frd-016/portfolio-values.md#engine-recovery-through-the-local-raw-socket)

Mounted browsers used synthetic responses from the scoped API boundary. The protected classroom journey and release gates remain open.

## Exact Story assignment at submission

Local application `db251c88fe436e90703c4b010f63a2627b37b7ee`, tree `cf56d04273ca17b9927834310d9083a0f10d9926`, carries the public assignment reference from the rendered review to the existing scoped submit command. The shared handler checks it before writing and returns a typed conflict for an assignment that has changed. A concrete replacement forces a new selection and preserves the explanation. The draft key includes the assignment reference, including when two assignments have identical wording and the same public key. Direct success and read-only reconciliation require the exact reference when supplied. Manual Contracts and the historical explanation revision retain their existing command shapes. No database migration was added. [Scoped submit owner](../../../../../backend/src/domains/contracts/api/playerContractPublicSubmitHttpHandler.ts#L132) · [Player recovery](../../../../../player-terminal/src/features/contracts/story-decision-flow.js#L236).

The exact local PostgreSQL 17.6 and PostgREST 14.14 fixture replayed all 510 application migrations with five local provider substitutions. Real Player and Classroom entry handlers rejected an old reference and a foreign-class reference against a same-key replacement. Before and after fingerprints proved zero progress, decision or trust changes for those cases. From a fresh accepted assignment, the exact replacement posted one decision, one +10 trust adjustment and zero economic reward. Both handler roots used the exact replacement Contract when reading stored roleplay. Another signed session read the same receipt. The versionless first submission was rejected, and versionless revision kept the original choice and trust. The fixture stopped and removed its database, socket and listener.

| Native receipt | SHA-256 |
| --- | --- |
| Exact native proof manifest | `52a0f3aa82cdbc4573ea9d488e4df78efe17bfa13fce9990567003ef12d3f1c6` |
| Baseline Player and Classroom assertions | `806f5a238f9f9eb5e5c0712cdedf54f516d343e6fe430ecb5fda884d95d90d35` |
| Exact replacement and stored receipt assertions | `8609c10922faba7b33d759f37278d1681827bf47ccae222cba7429e48f67abea` |

Artifacts are in `work/frd032-bound-story-contract-native/run.K1Y80B/`. The first fixture run stopped at optional narration because its Deno allowlist omitted the renderer's environment variable names. Exact runtime used naturally absent variables after the fixture admitted the names, and returned the stored fallback with zero external calls. The replacement run passed. This source is a separate local child of the redesign. Both apps' protected class journey and release acceptance still need their qualifying source and approval. Deploy the matching Edge owner before a browser build that sends the optional reference.

The final mounted Player suites passed 29 Chromium cases with 15 input-profile skips, and four focused WebKit cases with four input-profile skips. At 320 × 568 and 1024 × 540, keyboard focus reached the fresh question, the old radio cleared, and the explanation returned after explicit reselection. The update-read failure returned focus to the enabled retry button. The Market-to-Story direct save and recovery cases passed. Player `verify` and the architecture suite passed, including 92 architecture cases and the runtime source-size guard. These browser tests use local controlled responses. Their logs and captures are sealed in `work/frd032-story-instance-binding-proof/`, evidence manifest SHA-256 `1cd8b31b28fd2b918122d68dde875318fba8f76aced5e4ae123e5039372e4911`.

A visual check found WebKit could focus the new question while leaving it above the phone viewport. The Player-only follow-up centers the fresh question and puts the replacement message immediately beneath it. Exact source `8ccfad52b67565f5152487ae7d1c339e3be3ed6d`, tree `ebb28d4d25f7c97a8f41ac67469ec2c871f98a2a`, passed all eight focused Chromium and WebKit phone and laptop cases, with eight input-profile skips. The browser asserted the question and replacement message are fully visible together. The complete backend tree is byte-identical to the native `db251c88` source. Evidence manifest SHA-256 `60e57609a70e438796d7ca3a161e55c38a805c8eebf344873965af0bdf7a6581` is alongside the earlier proof.

## Next scoped work

FRD-033 and DEP-12 can give each briefing a read-only FX fixing receipt. Join its completed frozen Story effect to the exact canonical authorization and the optional immutable fixing link. Show “Queued for an eligible FX fixing” or the recorded fixing time when inclusion is confirmed. Verify a newer cycle leaves the historical receipt intact. The records establish when an authorized shock was included in a fixing. They supply no per-Player outcome or standalone rate contribution. [Story effect identity](../../../../../backend/src/domains/storylines/services/storyGameEffectExecutors.ts#L136) · [Canonical FX authorization and fixing records](../../../../../backend/supabase/migrations/20260825223806_canonical_fx_authority_v1.sql#L311) · [Actual-clock fixing check](../../../../../scripts/canonical-fx-authority-database.mjs#L2909)
