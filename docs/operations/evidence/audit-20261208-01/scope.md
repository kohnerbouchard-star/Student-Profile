# AUDIT-20261208-01 country snapshot selection

| Field | Record |
| --- | --- |
| Parent intake | `AUDIT-20261208` |
| Status | `IMPLEMENTED_NOT_MERGED` |
| Owner | `fix/audit-20261208-01-country-snapshots`, [draft PR #1104](https://github.com/kohnerbouchard-star/Student-Profile/pull/1104) |
| Implementation commit | `42e6c28a7dd1644828bb66a5bd0f30227fc11c0d`, based on `580203930b6dca0453cc90bef41c8b18a33f5f44` |
| Runtime | Disposable native PostgreSQL/PostgREST. Staging source and request receipts are unverified. |
| Next correction | `AUDIT-20261208-02`, the Crafting claim and Workshop Basics loop. |

This is the Task 1 implementation record for the [ordered remediation plan](https://github.com/kohnerbouchard-star/Student-Profile/pull/1103). The authenticated `GET /players/me/world/countries` [repository](../../../../backend/src/domains/countries/infrastructure/supabasePlayerWorldReadRepository.ts) uses a PostgREST inner embed to select one eligible snapshot per active country. The database applies the request's server-derived game and effective time, orders by descending effective timestamp and sequence, and only then applies the country collection limit. The 51st eligible row still triggers the unavailable response. Public country identifiers, the country detail contract and the separate World/travel reads retain their existing behavior.

The [HTTP regression](../../../../backend/src/domains/countries/api/playerWorldReadHttpHandler.test.ts) reproduces five countries from 625 uneven histories on main and returns ten with the fix. A native disposable PostgreSQL 17.6 and PostgREST v14.14 request used real session resolution and the real repository. It returned all ten across the skewed histories despite 60 active reference profiles with no eligible snapshots, and returned at most one embedded row per country. It also exercised timestamp/sequence ties, future and wrong-game exclusion, missing data, and the 51-country fail-closed threshold. `EXPLAIN ANALYZE` showed a per-country `LIMIT 1` with the existing game/country/effective-time index and a sequence tie sort.

The first draft's RPC migration passed native replay but triggered the independent Phase 15 suffix gate. The current PostgREST correction uses existing schema, relationships and indexes. [Exact-head source checks](https://github.com/kohnerbouchard-star/Student-Profile/pull/1104/checks) and staging acceptance remain required.
