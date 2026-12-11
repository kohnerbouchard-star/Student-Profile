# FRD-033 and DEP-12 — Story FX fixing receipts

11 December 2026, Asia/Seoul. Implemented locally at application commit `8d4cb58420dace4550ef050e46d484369b70577d` and tree `296ea336196fa4379bdc8b65931667de2362c7f9`. FRD-033 remains `IN_PROGRESS`.

## Source and authority

The service-only Chronicle read joins an exact class and Player delivery to a completed resolution and its frozen Story execution plan. The indexed authorization must match the Story currency effect, scope, timestamps and recorded normalized adjustments. The original capture timestamp and completion timestamp bound authorization across retries of the same claim. The canonical writer’s stored authorization digest uses its caller’s time zone in timestamp serialization. The read checks the persisted immutable fields directly. [Scoped read and exact command match](../../../../../backend/supabase/migrations/20261211034144_read_story_fx_chronicle_v1.sql#L36) · [Canonical writer](../../../../../backend/supabase/migrations/20260825223806_canonical_fx_authority_v1.sql#L2989)

Queued receipts use the original authorization. Included receipts require the matching same-class, one-time consumption row and its daily engine fixing. The inclusion has the published class-local date, stored time zone and exact effective instant. A consumption that fails verification is omitted. The receipt ID and eligibility cursor remain stable when the authorization is included. Public wording describes the recorded currencies and the fixing event. Legacy matrix publication and per-Player rate attribution require separate evidence. [Qualified inclusion](../../../../../backend/supabase/migrations/20261211034144_read_story_fx_chronicle_v1.sql#L110) · [Public projection and paging](../../../../../backend/src/domains/banking-fx/contracts/storyFxChronicle.ts#L33) · [Scoped route](../../../../../backend/supabase/functions/_shared/storyChronicleRead.ts#L37)

Exact SQL blob `5b657da21c19c2486ab1b8aee3a6f907c312eadf`. Player Chronicle and the Staff selected-Player drawer retain independent disclosure state, keyboard recovery and exact UTC times. [Player view](../../../../../player-terminal/src/features/chronicle/chronicle-delivery-effects-view.js#L55) · [Staff view](../../../../../admin/v2/src/routes/players/PlayerStoryChronicle.js#L82)

## Connected local evidence

Isolated PostgreSQL 17.6 and PostgREST 14.14 executed the exact selected migration sources. The fixture queued an authorization on the initial Story lease, replayed it, reacquired the failed lease, queued a second authorization through a non-UTC writer, and finalized the completed claim. The canonical fixing load and apply published 11 values, consumed the two authorizations once, and wrote zero records on replay. The fixture seeded the first lease near the real clock. The actual following scheduler claim and engine-input load omitted both consumed authorizations and kept the historic receipts identical. That future fixing was left unpublished.

Two independently authenticated synthetic Player sessions and the authorized Staff application handler used the pinned SDK client at each phase. They returned the same receipts and stable tied-time cursor. Same-class nonrecipient, other class, wrong-class Staff reference, missing permission and wrong delivery cursor were covered. Across queue, consumption and next load there were 27 read-only REST operations and identical before and after fingerprints of ten authoritative tables in each phase.

| Phase | SQL assertions SHA-256 | Connected handler SHA-256 |
| --- | --- | --- |
| Queued | `d16f1ed8c61ac2d9763d07be08b4c4ebff4828903eb5ede8eb87c4384ab6c9d5` | `60f75d8d3e148c1746587b2975aa106b051acf981599989fd89e4abc725887d5` |
| Included | `c2bda0f63ca51a6fd09fb65c50b7af64f3bc99c3fcc2d46ec73abfd83f1bb8bd` | `72f9778dc06c8d550dcc1db9f958c9e255982032fb82084eacaa7e50f0c0b386` |
| Next load | `dd396f4a86a9d70ca67a9f9d1f03eac692a38987ab2af03878319783d8854ab4` | `c54ca26ce6a534d3db16cd088066f86292ba88e0bdf635bd87b9307884ec9fda` |

The exact source pin list hashes to `bd9cda90a4db8f04846ba24f61b8a0ce5ff3da2a7df6e4ac58ffd4075376bf86`.

## Player and Staff browser evidence

Player passed 32 mounted cases across Chromium and WebKit at 320×568 and 1024×540. The forced read after reopening showed a queued receipt become included, retained the earlier receipt across a later fixture fixing, preserved focus through paging failure and retry, and retired held reads when a disclosure or filter changed. Separate saved decisions, linked choices, cash, World routes and acknowledgement remained reachable. The screenshots showed the status and facts above compact navigation. The full Player verify passed after temporary fixture inputs were removed. [Mounted cases](../../../../../player-terminal/tests/browser/player-chronicle.spec.mjs#L917)

Staff passed 13 API checks and 18 mounted Chromium groups. The selected Player drawer made six scoped FX GETs and zero writes on each compact fixture. It rendered the class-local date when different from the UTC day, retained the earlier inclusion, focused the older receipt after paging, restored focus on Escape and retired held reads on Player and class switches. [Mounted cases](../../../../../scripts/admin-v2-players-browser-smoke.mjs#L1431)

| Browser or local gate | SHA-256 |
| --- | --- |
| Player mounted | `bdcf3f874f350ed58cf7c363331fb94fd138e03acb1dec70c9242083f1c0d2b8` |
| Player full verify | `48b4e4cf41f1dbd08514c0a9588c4fd48a48805591d22ea5256ab0494dc06156` |
| Player queued, Chromium 320×568 | `59a14d5b5c3dec2927fd873b95bd9e36c6e87011751c62702eb4ae3937fc12a0` |
| Player included, Chromium 320×568 | `8243977f0f6423b7f57bfd8c0fa6a1877a2306909dbc7463198e296ed1ace082` |
| Staff mounted | `465ec8d6d4867df054cd10a58e737dd3eefa608a541f6a6beb94149e9b27329d` |
| Staff queued, Chromium 320×568 | `fe2ddec11bfca567ecf731f3450926ce43563236e8eedca0e1fc845a8df6cf26` |
| Staff included, Chromium 1024×540 | `9141549ae57fc2d4ee50d420ed0291bbf0045265d523abf01eaacd15b464d143` |

Mounted browsers used synthetic API responses. Focused Player capability and Admin API checks passed with the actual request handlers. Backend typecheck covered all 28 Edge entry points, all 485 migration files passed static checks, and the secret scan passed. Protected classroom qualification, clean schema replay, lint and the Portfolio HTTP gate remain open. The exact 484-version Docker candidate also failed preflight after the Engine retry. [Docker details](story-delivery-contract-links.md#local-gates-and-docker-replay)

## Next scoped work

Reconcile the route receipt CASCADE with the registered World command table and exact class-deletion graph. The existing worker and SQL fail closed because the added edge changes the 462-edge fingerprint. Independently reproduce the captured pre-route graph, calculate the exact 463-edge fingerprint, and account for the scoped receipts in the existing approval review. Keep the existing registry and direct deletion order. [Route receipt FK](../../../../../backend/supabase/migrations/20261211024433_read_story_route_chronicle_v1.sql#L27) · [Purge graph calculation](../../../../../backend/supabase/migrations/20260920081600_phase15_reassert_current_purge_contract_v1.sql#L61)
