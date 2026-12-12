# FRD-021 Committed stock observation checkpoint

The existing runner accepts an unused explicit tick index below its previous maximum. In the local witness, tick 7 committed a displayed price of 4.0001 while the runtime's maximum stayed at 12. The index identifies a simulation observation and remains useful in its existing contract. The dedicated revision tracks committed changes to the observed Market data. [Runner apply owner](../../../../../backend/supabase/migrations/20260623103000_add_stock_market_runner_apply_rpc_v1.sql) · [Checkpoint migration](../../../../../backend/supabase/migrations/20261212144018_add_stock_observation_revision_v1.sql).

Listing, raw tick and five-minute candle writes record affected classes in one transaction-local queue entry. A deferred database trigger consumes that entry in the same transaction, then increments each class revision once in consistent class order. This revision shares the commit with its observations. The revision lives on the existing class-owned archive state, with a zero revision for an active class before its first observed write. The private queue has no surviving rows on commit and the existing purge owner retires the persistent state. The native test reproduced a lock cycle with a provisional statement-time revision, between verified archiving and hourly retention. Both transactions committed under the final deferred design, in addition to both runner and archiver lock orders.

The Player handler adds `GET /players/me/stocks/checkpoint` under the existing active Player session and Market read rate limit. The Admin handler adds `GET /games/{gameId}/market/checkpoint` under the existing admitted owned class and `market.manage` read rate limit. The two handlers use the same service-only RPC and class reference derivation. The active class is rechecked at the database read. Both return no-store responses. A successful checkpoint contains a version, a stable opaque class reference and an exact decimal revision string. The class reference identifies the class for comparison. Admission continues to come from the existing role guard. If revision data is unavailable after admission, including when the class becomes inactive in the meantime, the scoped read reports unavailable. [Player handler](../../../../../backend/src/domains/stocks/api/playerStockAssetListHttpHandler.ts) · [Admin operation](../../../../../backend/supabase/functions/admin-api/marketAssetOperations.ts) · [Shared adapter](../../../../../backend/src/domains/stocks/infrastructure/supabaseStockObservationCheckpoint.ts).

## Scope and next proof

A handover can certify a fresh set of scoped stock observations by reading the role checkpoint before and after its board and chart reads. An equal before and after class reference and revision, within the same current session and selected resource, certifies the observation dataset across that interval. A mismatch needs bounded reconciliation. This rule applies to the observed listing, raw ticks and five-minute archive only. The snapshot must separately retain each resource's existing ownership, cache policy, request lifetime and error behavior. The future adapter needs to prove this protocol against concurrent commits, delayed and duplicate events, expiry and class switches before it uses the revision as a cursor.

The existing committed publisher remains the owner. The next dependency is protected private topic admission for valid and invalid Player and Staff contexts, using public stock references, minimal payloads, and an explicit expiry and revocation window. Verify admission and connection budgets in the matching environment before a browser joins. The current browser continues its scoped polling. Apply the migration before enabling the additive Edge reads. Full Docker replay, hosted admission and an end-to-end browser snapshot handover are pending. [Realtime authorization](https://supabase.com/docs/guides/realtime/authorization) · [Broadcast](https://supabase.com/docs/guides/realtime/broadcast).

## Local verification

The checkpoint source commit is `0ad5a390e10e59e99b12fd4bca45edd005b32e25` and the migration blob is `5706f4c797f7a5f01d2e05bd61c1342e0175b2e6`. PostgreSQL 17.6 and PostgREST 14.14 ran against selected extracted repository owners in an isolated local database. The exact SQL proved the lower late tick, multi-statement single revision, savepoint rollback, committed cross-transaction visibility, actual archive and retention writes, class isolation, inactive class rejection, purge lifecycle and an unchanged class-owned relation and foreign-key inventory. Concurrent observation readers saw coherent states at revisions 5, 6 and 7. A second class advanced independently. The private queue was empty at the end and its uncommitted rows remained invisible to another transaction. The pinned SDK returned the exact revision `9007199254740993` and distinct references for two classes. Direct anonymous and authenticated RPC calls were denied.

Nine focused Player route and handler checks and 31 focused Admin compatibility and permission checks passed. HTTP tests use synthetic admitted role contexts and controlled database responses. They verify wrong class, expired/missing session, missing permission, inactive class, filter rejection, string precision, response privacy and unavailable data. The Player handler reuses the scope already authorized by the shared dispatch guard. The native SDK proof and HTTP checks cover different boundaries.

| Artifact relative to `work/` | SHA-256 |
| --- | --- |
| `frd021-stock-observations-native/run.Z9f73D/proof.json` | `a7bac90716eb619e3d55efd71b21719d735a334ecb2f87c58d805d9af949b61e` |
| `frd021-stock-observations-native/run.Z9f73D/concurrency.json` | `337c3c72dd9868d91467d3f9297ee93ad1ef1453a43589d441f34cc238133f14` |
| `frd021-stock-observations-native/run.Z9f73D/archive-race.json` | `7b18a5962af88dae3473efa60887b9bd3c5c888a680937919cdd29cc9b10bf98` |
| `frd021-stock-observations-native/run.Z9f73D/sdk.json` | `5172555e0869822a1e322bfcca189ecd88f5e152c8af60b277c2af7f885af771` |
| `frd021-stock-observations-native/run.Z9f73D/inputs.sha256` | `157f38d8a83d69501fcf2eef39975018d55a559ce710337350895752c0baf503` |
| `frd1212-local-gates/player-checkpoint.log` | `0f5c7d7e0f72a4a2a448919150446205778bdeed6fd963aadb8910cc71818189` |
| `frd1212-local-gates/admin-checkpoint.log` | `0e4727bec4250836ddc1c22f15687b62a620c0adbacfd9740c3e179ef7f0b267` |

## Combined verification

On the combined local application `20bce23552c3eb6b8692dbbca0c4966fa32ae626`, repository verification passed with the existing GNU tar archive and opt-in mixed-reservation skips. Static validation counted 499 unique migrations, all 28 Edge entry points typechecked and backend smoke passed. The unchanged UI source at that application revision passed 464 Admin source cases and full Player verification. The role-specific browser and visual evidence is linked from the [Admin reference child](../frd-024/admin-market-reference.md) and [Player queue child](../frd-031/admitted-story-backlog.md).

| Artifact relative to `work/` | SHA-256 |
| --- | --- |
| `frd1212-local-gates/repository.log` | `b9e11dd9a6e0c1cb6515fa10a49a7a730a440b5c695fcf4824204de75d9dd72d` |
| `frd1212-local-gates/backend-final-typecheck.log` | `65e7b02f888bb9275fddbb962a2d81d44f589183f213ec4e308fcf4d720194fa` |
| `frd1212-local-gates/backend-final-smoke.log` | `1eff7a8aab69be8b7a2cb7ac3c81f2543f787b0de8bcf5c00f1393d41b218523` |
| `frd1212-local-gates/admin-v2-loopback.log` | `e94c1ef37e4ef2c93387478712c0129d7c5a0db396e17d27bd97050da2f47d5f` |
| `frd1212-local-gates/player-verify.log` | `e335905a7dceafd3b89f807e7606011e94848060461b6f82938e0f8efa720f48` |
