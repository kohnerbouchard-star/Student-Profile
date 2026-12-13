# FRD-215 Admin conversation search before paging

Admin Messages searches the selected class before counting and paging its matching conversations. Staff can use literal text from conversation fields, visible participants and the latest 100 messages in each conversation, which is the existing moderation review window. A match in a hidden message remains available to the owning Staff member through that review. Result ordering follows stored update time and public conversation reference. The existing list and public response retain their shape and use the same class and status rules.

## Exact source

- Integrated Admin source `b5b67327146cb917e3392294fc6e5eaf7fadf706`, tree `041dba9f778a88eaa6b6ecfdd1359cf6ee05e613`. Its four changed blobs match the independently verified `921a7841038b262f005fc5e5e05afd9bcc04b93f` candidate. The migration tree is `d8ec182563ef24f5309eca0af83e46e3c01070f1`.
- The [existing Admin Edge read](../../../../../backend/supabase/functions/admin-api/messagingOperationsCore.ts) now passes the term, status and page parameters to the scoped database search. The [forward migration](../../../../../backend/supabase/migrations/20261213011358_filter_admin_message_threads_before_paging.sql) provides service-only `read_admin_message_threads_v2`. Its v1 wrapper keeps the existing signature, permissions and ordinary browse behavior. The database still checks the selected class against the Staff owner. Private participant UUIDs stay out of the searchable public fields.

## Native and mounted evidence

The earlier Edge filtered only a raw page of up to 51 rows. The baseline missed a known older match and repeated entries on adjacent pages. On PostgreSQL 17.6 and PostgREST 14.14, the 507-file application replay passed with recorded hosting-provider exclusions. Fourteen real Staff Edge cases found a sole authorized hidden-body match at raw position 85 and returned two disjoint pages of 25 and four results. Cases also covered literal percent and underscore, mixed-case and bilingual search, status, visible participant and roster fields, the private UUID exclusion, authorized switch to an owned second class, wrong-owner rejection, and service-only database execution.

Installed Admin Messages passed in Chromium at 320 × 568 and WebKit at 1024 × 540. Both showed the older match, navigated matching pages forward and back, and retired Class A terms and results on switching to Class B. The second page displayed results 26–29, Previous was reachable, and Next was disabled. Both browsers recorded zero writes, page exceptions and horizontal page overflow. The Admin Edge typecheck and nine focused Deno cases passed. [Admin Edge cases](../../../../../backend/supabase/functions/admin-api/messagingOperations.test.ts).

| Local receipt | SHA-256 |
| --- | --- |
| Native Staff Edge result | `3ba12312bf53d777cd9c732bb16032f42811b0d45bd33ac884d1e5030ac04297` |
| Mounted Admin result | `49ba4ab23e990eda67999270012e06e22989602cb66b000a06f497522b740d3d` |

Standard Docker replay, database lint and protected Admin acceptance remain open. If a different term fails to load, the current Admin controller retains the earlier results. Qualify a clear label for the displayed terms and an exact retry before closing the recovery portion of FRD-215. See [Player conversation search](../frd-114/conversation-search.md) for the participant-scoped read and moderated-content exclusion.
