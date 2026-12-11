# FRD-213 setting a missing Campaign checkpoint

## Source and authority

Application `2ffcc4c417d1688494720821c079839446950f46` and tree `2e2caf2b665d7369729e77438cba01b52c7a91c5` on the local redesign branch. UI text audit blob `f7312441f3d95979e677751abe0afaf23b68e28d`. Forward migration `20261211110000_set_missing_campaign_checkpoint_v1.sql`, blob `27fbde6ca149966c574a1851bde85a541c682c22`. The existing Staff World route still derives the class, actor and `world.manage` permission before dispatch and applies the existing MFA requirement to the control write.

The earlier Pause erased its recorded schedule. The reviewed **Set checkpoint time** action lets the Staff member enter a future UTC instant and a reason for the selected paused Campaign when its time is missing. The service-only RPC checks the active class, public Campaign key, reviewed revision, absent checkpoint and server time under its transaction locks. It records the new schedule and one audit entry atomically. The Campaign remains paused, and the separate Resume action restores scheduler eligibility. The exact prior historical time is unavailable. [Staff review](../../../../../admin/v2/src/routes/world-management/WorldCheckpointReview.js) · [Staff command](../../../../../backend/supabase/functions/admin-api/campaignOperations.ts) · [Migration](../../../../../backend/supabase/migrations/20261211110000_set_missing_campaign_checkpoint_v1.sql) · [Earlier Pause preservation](reversible-campaign-checkpoint.md).

The audience draft at `69507c3b26cfb0ab2538b4f7fe702ffa3badf2ca` bypasses schedule-only changes in its validation trigger and still applies active, due-time and audience predicates before selecting an execution. That draft retains ownership of audience delivery. [Campaign audiences #1124](https://github.com/kohnerbouchard-star/Student-Profile/pull/1124).

## Verified local behavior

The isolated PostgreSQL 17.6 and PostgREST 14.14 fixture applied the exact migration. It drove the existing Staff guard and World HTTP operation, saved the UTC-equivalent instant through microsecond `.123456`, and verified the exact actor, reason and time in one audit row. The 58 existing execution rows and two queued effects stayed unchanged by setting the time. The Campaign became due at the exact saved instant after the separate Resume. Wrong class, permission, assurance level, selector, stale revision, duplicate, active or already scheduled state and a past time were denied. Anonymous and authenticated roles could not call the RPC directly. The proof used production SQL excerpts.

The mounted Chromium run passed 52 checks and recorded eight previously accepted exceptions outside this change. The two compact profiles were 320×568 and 1024×540. Opening the review focuses the UTC input, keyboard navigation reaches the reason and actions, Escape returns focus to the opener, invalid data produces no write, and successful save retains Pause until Resume. The filled visual captures show the class and phase, UTC value, bilingual reason and both actions. Admin UI ran 440 tests, the focused World suites ran 43 source and 21 backend cases, and full Admin Edge ran 434 tests.

| Evidence | SHA-256 |
| --- | --- |
| Native combined result | `950772db945aaf226dda54787dc0599d79f2d49dc80dd22a905768403b06abbc` |
| Application source manifest | `cf56b579f657e5c3382b268ab7d5c6967ab270ecd46ad7199d73d7448faecddb` |
| Mounted result | `5039a71b65be3014c3aa7e4d596e301b7921d0b3b1fd0b27c8e8c572acd9f872` |
| Filled 320×568 review | `a311b9f1023d933a45706923a9d72a49767e687173d3f67dacd2a1f57d54d0df` |
| Filled 1024×540 review | `af508c2d46906e0e53a915da5642282e708798526e34ee51c17224af6967125c` |

## Next scope

Use the existing scheduler and publication owners to qualify a protected classroom from teacher schedule and Resume through the recorded checkpoint and downstream Player World and News. The local command covers paused missing-time Campaigns. Previously resumed active Campaigns whose older time was erased can reach the reviewed workflow after the Staff member pauses them. Full Docker-backed replay and schema lint remain required. [Publication evidence](../frd-214/recorded-campaign-publication.md).
