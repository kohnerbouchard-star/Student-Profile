# GitHub consolidation, 16 December 2026

The local integration owner remains `feat/econovaria-frontend-redesign-freshness-20261210`. Its prepublication source is `62942a973ed258747ff0610cf09537c56e12fd47`. Commit `40558e229df0963d6582c0a45ce0d6ba42348198` adds the branch to the [preview opt-outs](../../../../../vercel.json) and the [exact configuration test](../../../../../scripts/operations/staging-suffix-qualification/contract.test.mjs). This applies only to the older integration branch. Preserve main’s global Git deployment disablement and release pipeline when moving changes over.

## Main and owner branches

[Read-only worker observation #1123](https://github.com/kohnerbouchard-star/Student-Profile/pull/1123) merged as `85a6963ce840cdbdcc919781384c91b2dafaf4bd`, tree `03296049a780e9498c40cc0a5999bc69c8d9b18c`. The reviewed query and its instructions are unchanged from `fd77c26e7`. The resolution kept main’s release settings and removed no active test. The earlier branch had edited a test since retired on main. The final PR head `6553d0d40b37aaf50043de1557a6342a878cfd50` passed source equivalence and secret scanning. GitHub reported 11 successes and four skips with no pending jobs. No production scheduler was installed. [Staging](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/49710809837) built the merged candidate and was pending deployment when checked.

Each existing frontend owner incorporated that main revision and regenerated its own [connected Roster reference](../../../../../scripts/roster-connected/sources.json). The scope verifier, runtime comparison and secret scan passed on each. The branches remain separate.

| Work | GitHub source | Local verification |
| --- | --- | --- |
| FRD-012/020 request identity and sign-out | [#1143](https://github.com/kohnerbouchard-star/Student-Profile/pull/1143) `7aaac93ea131c9b6a51b7df197172e189c4cf7dd` | Nine paths. All 30 Market pagination and receipt cases passed at 320, 768 and 1366 px. Runtime contracts, logout, Player verification, typecheck, Stock, backend smoke, isolated reservations, Admin V2, architecture and repository groups passed. |
| FRD-020/303 exact Stock API | [#1144](https://github.com/kohnerbouchard-star/Student-Profile/pull/1144) `91cfaf56eb5baa6585882e218c4eed3068d88c4b` | Nine paths. All 28 Edge roots typechecked and 75 Stock tests passed. The exact-price client remains dependent on this change. |
| FRD-013/201 class leaderboard continuity | [#1145](https://github.com/kohnerbouchard-star/Student-Profile/pull/1145) `e5884df77576bc9b8e178bdfe96376e13e26d4f4` | Fifteen paths. 399 Admin tests, four leaderboard viewports, 22 lifecycle cases and responsive navigation including 200% text passed. |

These are local results. GitHub checks run against each new head. Hosted acceptance, classroom use and the [earlier cross-role evidence](resume-and-price-retry-dec16.md) are separate. No copy changed. The [mandatory text audit](../../../../roadmaps/econovaria-frontend-redesign-ui-text-audit-v1.md) remains at `f7312441f3d95979e677751abe0afaf23b68e28d`, and the [execution prompt](../../../../prompts/econovaria-frontend-redesign-execution-v1.md) remains at `bd8937e2ca7628888df12067293c213eb08afe44`. Keep unsaved Admin draft restoration and interrupted Player retry in the next browser pass.

## Integration restrictions

The local integration contains 579 earlier commits outside main. A merge simulation identified 50 conflicting paths. Review each capability on its existing branch. The preview contract and deployment checks passed except for the migration integrity guard, which rejected tree `0fa8ac6b5feb9afef49107ccaf896c5e326c4b1c` against `5c3260f3112b2f2b51281ff6e7080930cbfd345f` (27 passed, one failed). The integration branch contains 34 additional migrations relative to its common ancestor. Do not transfer the old pipeline over main or classify this source as qualified. The reviewed frontend PRs introduce no migrations. The three non-draft dependency PRs #1100, #1101 and #1146 had failing checks.
