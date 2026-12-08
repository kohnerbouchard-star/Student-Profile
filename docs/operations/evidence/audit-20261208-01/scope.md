# AUDIT-20261208-01 country snapshot selection

| Field | Record |
| --- | --- |
| Parent intake | `AUDIT-20261208` |
| Status | `IMPLEMENTED_NOT_MERGED` |
| Owner | `fix/audit-20261208-01-country-snapshots`, [draft PR #1104](https://github.com/kohnerbouchard-star/Student-Profile/pull/1104) |
| Implementation commit | `80bceb3b45ad32da888c06c039c85103ea8757e2`, based on `580203930b6dca0453cc90bef41c8b18a33f5f44` |
| Runtime | Disposable verification only. Hosted staging source, migration and request receipt are unverified. |
| Next correction | `AUDIT-20261208-02`, the Crafting claim and Workshop Basics loop. |

This is the Task 1 implementation record for the [ordered remediation plan in the separate documentation draft](https://github.com/kohnerbouchard-star/Student-Profile/blob/15eb1dc055d4eb16eb320d2b107899eb74f82c3c/docs/roadmaps/econovaria-audit-remediation-2026-12-08.md).

The Player country collection at `GET /players/me/world/countries` still derives game and player identity from the authenticated session. The [repository](../../../../backend/src/domains/countries/infrastructure/supabasePlayerWorldReadRepository.ts) calls service-only `list_latest_player_country_state_snapshots_v1`. The [forward migration](../../../../backend/supabase/migrations/20261208002942_select_latest_player_country_snapshots_v1.sql) filters by game, active profile, and inclusive effective-time cutoff. PostgreSQL selects one row per profile ordered by timestamp and sequence, then returns up to 51 rows so the application can reject an oversized collection. The existing detail, news and separate World/travel reads retain their contracts. The operation is read-only.

The [HTTP regression](../../../../backend/src/domains/countries/api/playerWorldReadHttpHandler.test.ts) reproduced the missing five countries on main with 625 uneven histories. The candidate returned all ten with both 400 and 625 histories. The pinned Deno run passed 189 country and World/travel tests. The [transactional SQL regression](../../../../scripts/player-country-snapshot-selection.test.sql) passed on disposable PostgreSQL 17.5 WASM against the relevant schema migrations. It covers service role grants, wrong game, missing, future, disabled, timestamp and sequence ordering, and the 51-row sentinel. The measured plan used a bounded index scan for each active profile. The SQL regression also passed after two full native PostgreSQL replays on Supabase CLI 2.109.1. Schema and routine-catalog exports matched across both replays. Local lint exited successfully and reported findings in other routines. The [Database Replay workflow](https://github.com/kohnerbouchard-star/Student-Profile/actions/workflows/database-replay.yml) includes the SQL regression after both full native replays.

Pinned installs, root `npm test`, backend `typecheck:all` and `smoke`, Player `verify`, and `npm run audit:migrations` passed locally. Hosted exact-head checks and staging acceptance are tracked under [PR #1104](https://github.com/kohnerbouchard-star/Student-Profile/pull/1104/checks). The historical staging-suffix batch retains its boundaries and does not apply this migration. Apply the additive migration before rolling out the Player API source through the approved release path. A server-source rollback can leave the unused read-only database objects in place.
