# FRD-000 scope adoption

On 2026-12-10 (Asia/Seoul), GitHub's `refs/heads/main` and the fetched `origin/main` both resolved to `c4caaef8150196cf58f1c044bfff34b9c06e4b64`. The checkout tree is `cfb09eb5f47f5d75050b4ca39b2ebac271ee514b`. The planning anchor matches. [Main commit](https://github.com/kohnerbouchard-star/Student-Profile/commit/c4caaef8150196cf58f1c044bfff34b9c06e4b64)

The isolated local branch is `docs/econovaria-frontend-redesign-20261210`. The existing timed-services checkout contained an untracked migration draft. Its work and the other named capability branches were left in place. This branch carries the installed [master](../../../../roadmaps/econovaria-frontend-redesign-master-v1.md), [execution handoff](../../../../prompts/econovaria-frontend-redesign-execution-v1.md), and [one Scope Intake parent](../../../../roadmaps/econovaria-beta-completion-roadmap-v1.md#scope-intake).

The direct request establishes the redesign scope and the sequence to start it. The attached master supplies the detailed requirements. The attached execution prompt is preserved as a reusable repository handoff. The attached master SHA-256 was `15bb563e8c262147c0c36a43d425d3810e88b4a2aea1338e16dc7a1f1af92129`; the execution prompt SHA-256 was `92f44df8e45bd05b8508ffbfec4382e3b01a6a0a1cc2431ed935edb613ee4f0c`.

## Existing owners

| Capability | Branch, exact head and status | Redesign disposition |
| --- | --- | --- |
| Paid Store → Crafting ingredient identity | [Open draft #1114](https://github.com/kohnerbouchard-star/Student-Profile/pull/1114), `fix/paid-crafting-store-identity-20261208` at `a07c7b795f747919b723ae588ea9eb48fb6e0acb` | DEP-01 stays with the existing owner. Current proposal covers newly provisioned classes. Existing-class assessment stays open. |
| Admin pending-loan notices | [Open draft #1118](https://github.com/kohnerbouchard-star/Student-Profile/pull/1118), `feat/admin-loan-review-notifications` at `c3ceb21b880d5ef48f947d19f250d7b98c1b7287` | DEP-02 reuses its authoritative queue, exact count and bounded list. |
| Superseded PR checks | [Open draft #1119](https://github.com/kohnerbouchard-star/Student-Profile/pull/1119), `ci/cancel-superseded-pr-checks` at `ff8933778e937ef76df9c4347f57f52f4c38effc` | CI ownership stays with #1119. |
| B3, FX and workforce refresh | Local `fix/player-background-resource-freshness` at `d0bfd8221dd6a9f9d430933f7c8b34883aa7d190`, parent current main. Remotely visible open PR inventory had no matching draft. | DEP-03 uses this existing owner. Main still omits both resources from the generic freshness allowlist. |
| C2, Banking exact decimals | `BANKING-FX-DISPLAY-PRECISION-001` / T027, [#1084 merged](https://github.com/kohnerbouchard-star/Student-Profile/pull/1084) as `9e836247fb0d420ac6295273cf5a5f2ece4b8df2`, an ancestor of main. | DEP-04 starts from that quote/display work. Exact posted, held and available balance DTO precision remains a separate question for FRD-006. |
| B6, Campaign audiences | `AUDIT-20261208-05` bounded effect support merged via [#1107](https://github.com/kohnerbouchard-star/Student-Profile/pull/1107). Existing release-ledger Campaign audience checkout contains local source and migration `20261210011414_align_campaign_effect_audiences_v1.sql` at base c4caaef. | DEP-06 preserves the bounded closure and coordinates the existing audience work. Draft changes have no main or runtime credit. |
| B2/B4, timed-service fairness and observation | `AUDIT-20261208-04` merged scheduler ownership via [#1109](https://github.com/kohnerbouchard-star/Student-Profile/pull/1109). Existing local `fix/shared-timed-services-isolation-20261210` at c4caaef has an untracked migration; `ops/economy-worker-observation-20261210` at `53a70da7c490e8f51529ebb9908e5ee39a053a04` has a read-only observation draft. | DEP-07 reuses the existing lanes. No duplicate timer or outcome writer. |
| B7, skill benefit support | `AUDIT-20261208-02`, [#1105](https://github.com/kohnerbouchard-star/Student-Profile/pull/1105), proved a bounded Crafting → XP → Workshop Basics path. | DEP-05 requires broader capability/consumer mapping in FRD-006. An open successor was not identified in the refreshed PR inventory. |
| C3, historical thread reply availability | `PLAYER-MESSAGING-FRIENDSHIP-001`, [#1116](https://github.com/kohnerbouchard-star/Student-Profile/pull/1116), merged at `2e44eb1098f2b1549c13743fd0926c4b4398a089`. | DEP-08 preserves server-side reply denial and thread history. FRD-006 verifies the current read model and available affordances before assigning any missing contract. |
| B8, funded-dispute refund | `AUDIT-20261208-06B`, [#1113](https://github.com/kohnerbouchard-star/Student-Profile/pull/1113), merged the funded-sale canonical writer. | DEP-09 audits refund separately under Marketplace settlement. An open refund successor was not identified in the refreshed PR inventory. |
| B9, mixed activity and restore | Beta `REF-032` / `OPS-STAGE-001` historical staging controls and [#731](https://github.com/kohnerbouchard-star/Student-Profile/pull/731) restore work are the repository references. | Active mixed-load/restore owner and exact receipts still require reconciliation in FRD-006/FRD-305. |

GitHub listed exactly six open PRs at adoption. The other three were dependency updates #1100, #1101 and #1102. There was no matching redesign parent, master, branch, or open PR in the inspected main and GitHub branch/PR inventory. The attached master has 82 unique task cards and 82 matching ledger rows in the same order.

## Preserved corrective work and release boundary

The anchored beta ledger has all six `AUDIT-20261208-01` through `AUDIT-20261208-06` rows at `VERIFIED_COMPLETE`. Main contains their merge commits. The changes to the beta roadmap add one Scope Intake record and preserve those rows and their evidence byte for byte. [Anchored beta roadmap](https://github.com/kohnerbouchard-star/Student-Profile/blob/c4caaef8150196cf58f1c044bfff34b9c06e4b64/docs/roadmaps/econovaria-beta-completion-roadmap-v1.md#current-source-reconciliation--2026-12-08)

GitHub's observed `release/production` ref was `196b88e6dec9fc951ae0e690fe96057d67bf7bf5`. Existing local preflight `ops/production-release-preflight-20261210` at `f9bec2089828070f46e630357a24a3f53a61d714` and ledger-provenance work at `36d52e8b2f5967ccd687dcf4c4a8f9025fe8e522` are separate operations candidates. The beta header's historical production hold and the separate exact-candidate approval rule govern release. The current redesign request concerns implementation and evidence, so it adds no production authorization. Promote only after separately reconciling the approved source, environment, migration parity, artifact identity and operating controls under DEP-10. [Production change control](../../../production-change-control.md)

## Verification

- Current main and relevant remote refs verified using `git ls-remote`, `gh api repos/kohnerbouchard-star/Student-Profile/commits/main` and an actual `git fetch` into the isolated checkout.
- Open owners verified using `gh pr list --state open`. Base ref, draft state and exact heads matched the three named branches.
- `git diff --check` and a structured comparison verified the single parent addition, scope links, preserved beta text and matching stable task IDs.
- Status is `IMPLEMENTED_NOT_MERGED`. FRD-001 is the successor on the same candidate. This tranche has no application routes, RPCs, migrations or release actions.

## Session-end owner refresh

The later 2026-12-10 check returned the same main `c4caaef8150196cf58f1c044bfff34b9c06e4b64` and production ref `196b88e6dec9fc951ae0e690fe96057d67bf7bf5`. The table above records opening state. Eight capability, CI and operations drafts were open on main at the later check.

| Draft | Current head and scope |
| --- | --- |
| [#1114](https://github.com/kohnerbouchard-star/Student-Profile/pull/1114) | `807386bfe810fe13884a420386e5ec55f569fa52`, new-class Store identity migration `20261210011643`. |
| [#1118](https://github.com/kohnerbouchard-star/Student-Profile/pull/1118) | `c3ceb21b880d5ef48f947d19f250d7b98c1b7287`, Admin pending-loan notices. |
| [#1119](https://github.com/kohnerbouchard-star/Student-Profile/pull/1119) | `b1ba4376183f2a1c6808f13959d86ab00be0186a`, existing PR-only CI cancellation. |
| [#1120](https://github.com/kohnerbouchard-star/Student-Profile/pull/1120) | `31cba3f050dfed3bf5bb9461629c82f428a67e5e`, `FOLLOWUP-20261210-00` production preflight and cutover. |
| [#1121](https://github.com/kohnerbouchard-star/Student-Profile/pull/1121) | `e97dce81343e01f4287bf6537687e6cb02c70f06`, B2 timed-services isolation, migration `20261210011510`. |
| [#1122](https://github.com/kohnerbouchard-star/Student-Profile/pull/1122) | `0957ef624cc95cabb1dc232a6586d8b9301142ec`, B3 FX/workforce. All ten tested Player files match the locally tested predecessor. |
| [#1123](https://github.com/kohnerbouchard-star/Student-Profile/pull/1123) | `fd77c26e72580c22b2aeb45ccd8d6189117c2b6c`, B4 worker observation. |
| [#1124](https://github.com/kohnerbouchard-star/Student-Profile/pull/1124) | `83d71e12f80b8b2c0afde900a465ed3db38ebc09`, B6 Campaign audience, migration `20261210011414`. |

The #1120 handoff records authorization for the frozen December application SHA `c4caaef8150196cf58f1c044bfff34b9c06e4b64` and holds publication for exact staging, recovery, independent review, migration compatibility and maintenance gates. That recorded scope excludes the later redesign. The main beta header still records the historical production hold. [Exact draft cutover handoff](https://github.com/kohnerbouchard-star/Student-Profile/blob/31cba3f050dfed3bf5bb9461629c82f428a67e5e/docs/operations/december-2026-production-cutover.md)

## Integration owner refresh

On 10 December 2026, GitHub main still resolved to `c4caaef8150196cf58f1c044bfff34b9c06e4b64` and the production branch still resolved to `196b88e6dec9fc951ae0e690fe96057d67bf7bf5`. #1118 remained at `c3ceb21b880d5ef48f947d19f250d7b98c1b7287`. #1122 moved to `e8f0229b05bea6ce5dd394ae6d03874942f5e8aa` and #1124 to `438ded8a80afa008a66625ede30b6d563bed1356`. Each moved through owner qualification scripts or manifests. Existing runtime source was identical across each pair of draft heads.

The redesign carries #1122's original implementation `d0bfd8221dd6a9f9d430933f7c8b34883aa7d190` as `644617355a3538d4aafa3202e13ec86dca506125`. Owner-specific qualification and hosted preview changes stay on the drafts. See the [Player requalification](../frd-014/player.md#integration-requalification) and [Admin Loans evidence](../frd-014/admin.md#loans-re-entry-implementation). #1124 stays with its existing Campaign owner.

The redesign also carries the #1118 Admin frontend and backend owners as `e3f1ba81b34c3ccf383d73a9a8ce7181fae35853` and `d481856e336983ca575cc4ad3d79dbf9a220946e`, with their scoped fixture/test adjustments. [Admin integration receipt](../frd-014/admin.md#existing-loan-notice-owner-integrated).

The final ref check confirmed the same main, production and #1118 heads. #1122 advanced to `48e4db551067dc451dedc1995f3e9e56a81662e0` and #1124 to `69507c3b26cfb0ab2538b4f7fe702ffa3badf2ca`. The fetches changed only the per-draft qualification contracts and Roster source manifest. `git diff --exit-code d0bfd8221 origin/review/1122 -- player-terminal` and the #1124 comparison of `backend/` against the previous draft both passed. The existing local runtime evidence remains tied to the exact installed source.

## Integrated local verification

Runtime and test source is pinned by local commit `f79e6024455c54c59562d58150243e75bb09bc0e` on GitHub main `c4caaef8150196cf58f1c044bfff34b9c06e4b64`. Node 22.23.1 passed `npm test`, `npm run test:admin-v2` (399 cases), the Admin build fixture (nine cases), `npm --prefix player-terminal run verify`, `npm --prefix backend run typecheck:all` (28 Edge roots), and `npm --prefix backend run smoke`. The receipts above identify exact mounted slices, known skips and synthetic data limits. The existing owners retain merge and release qualification. Connected staging and production acceptance remain open.

## Paired layout and data verification

The local runtime and test source at `980a8e711af8c0d9b4714ee35b6492c8dc3f6408` passed `npm test`, `npm run test:admin-v2` (402 cases), the Admin Chromium smoke (36 checks, eight expected legacy cases), `npm --prefix player-terminal run verify`, and backend `typecheck:all` and `smoke`. Focused mounted receipts cover independent Admin notices, Inventory reflow, Player inbox, Store and Crafting, exact Banking, and time presentation on Contracts. These runs use pinned local synthetic fixtures.

The ref check reconfirmed main `c4caaef8150196cf58f1c044bfff34b9c06e4b64`, production `196b88e6dec9fc951ae0e690fe96057d67bf7bf5`, #1118 at `c3ceb21b880d5ef48f947d19f250d7b98c1b7287`, #1122 at `48e4db551067dc451dedc1995f3e9e56a81662e0`, and #1124 at `69507c3b26cfb0ab2538b4f7fe702ffa3badf2ca`. Exact Player balances belong to #1129 at `327f28dc870c93b3e70e17f7f20a73898fe709b2`. Its existing runtime is integrated locally as `9d49cc99d3590d46576f29a066dc01fbcdbc2db4`. Draft, package, database, staging and release acceptance remain with the existing tracked owners. [Player balance receipt](../frd-016/player-balances.md) · [Admin notice receipt](../frd-014/admin.md#independent-overview-notification-refresh)

## Logs, Market, Inventory and Attendance verification

Candidate source `647b0dac5085e8a396ee229d58db1ba7410d05ee` includes the paired Logs and Market responsive changes, concurrent Inventory and Store evidence, and Attendance timestamp presentation. Node 22.23.1 passed `npm test`, all 404 Admin source checks, Player `verify`, all 28 backend Edge typechecks and backend `smoke`. Admin Chromium passed 37 scenarios with eight existing legacy exceptions. The Player Store/inbox Chromium run passed all 86 cases, and the final shared date formatter passed the 10 inbox cases again. Separate receipts cover Admin Logs, Player Market Chromium and WebKit, native 200% zoom on both surfaces and locale cases. [Logs and Market](../frd-011/admin-logs-and-player-market.md) · [Admin Inventory](../frd-014/admin.md#inventory-review-while-reads-are-in-flight) · [Player Store](../frd-014/player.md#store-settlement-while-an-older-stock-read-is-in-flight) · [Attendance](../frd-016/attendance-time.md)

The final read-only GitHub check confirmed main `c4caaef8150196cf58f1c044bfff34b9c06e4b64`, production `196b88e6dec9fc951ae0e690fe96057d67bf7bf5`, #1118 `c3ceb21b880d5ef48f947d19f250d7b98c1b7287`, #1122 `48e4db551067dc451dedc1995f3e9e56a81662e0`, #1124 `69507c3b26cfb0ab2538b4f7fe702ffa3badf2ca` and #1129 `327f28dc870c93b3e70e17f7f20a73898fe709b2`. #1120 moved to `c29d9efcd2e15b351e7e233cce0a23ece278dc60`. #1131's Task 9 test draft moved to `d271e321bda38bfb7bf9c17ab13467e37c5ed923`. Existing owners retain those changes. The repository deployments query returned zero records for the exact redesign SHA. Connected acceptance needs the staged candidate and an approved Staff and Player fixture with an isolated operation and cleanup path. The existing Golden Five browser journey is read-only. [Release owner](https://github.com/kohnerbouchard-star/Student-Profile/pull/1120) · [Task 9 test owner](https://github.com/kohnerbouchard-star/Student-Profile/pull/1131) · [Staging fixture rules](../../../staging-golden-five-testing-v1.md)

## Players, World and Business verification

Candidate source `4cb71ba01dc6c12c491caa282cdefa27acac8706` passed `npm test`, all 405 Admin source checks, and Player `verify` under Node 22.23.1. The generated architecture inventory matched the checked-in inventory. Backend source is identical to `647b0dac5085e8a396ee229d58db1ba7410d05ee`, whose typecheck and smoke passed above. Both role surfaces have new mounted evidence, including 17 Admin Business cases, the four Admin Players smoke groups, native Players enlargement, six local World browser runs and eight mounted Player Business cases. [Players and World](../frd-011/admin-players-and-player-world.md) · [Admin Business re-entry](../frd-014/admin.md#admin-business-directory-re-entry) · [Stockroom costing](../frd-016/stockroom-unit-cost.md)

Read-only GitHub verification returned the same main, release, #1118, #1120, #1122, #1124, #1129 and #1131 SHAs listed above. The new candidate also has zero deployment records. The connected operation and exact production release acceptance remain open.

## Attendance, Marketplace and scoped contract verification

GitHub main advanced to `9ff263893ae5bdd4891c4f4f3539020e35bb2d4a` with merged [#1119](https://github.com/kohnerbouchard-star/Student-Profile/pull/1119). Its source changed three CI workflows, their evidence and scope intake, Roster test source references and a Vercel branch flag. The only merge conflict was at the shared Scope Intake heading. The local merge `8826d32bf9f895122a64815815ffe1f316378950` retains both scope records and matches upstream CI and deployment configuration.

Local source `182eeccde6bd62d3e087644857fdab8415821b74` passed `npm test` and backend `typecheck:all` (28 Edge roots) and `smoke` with the new Attendance cases registered through the existing Player privacy suite. The application sources match `ca6b037e2535a80311a9e54f13d9c74211c8febe`, whose 406 Admin source cases, 37 Admin browser smoke checks with eight expected historical exceptions, and full Player `verify` passed. The separate mounted receipts cover narrow/short layouts on both tracks, Admin Crafting re-entry, Player Profile and the paired Stockroom boundary. [Admin Attendance and Player Marketplace](../frd-011/admin-attendance-and-player-marketplace.md) · [Admin Crafting](../frd-014/admin.md#admin-crafting-route-re-entry) · [Player Profile](../frd-016/attendance-time.md#scoped-player-profile-attendance) · [Stockroom migration](../frd-016/stockroom-unit-cost.md#full-range-scoped-read)

The final read-only check found no deployment records for the exact candidate and confirmed production `196b88e6dec9fc951ae0e690fe96057d67bf7bf5`. Existing referenced heads #1114 `807386bfe810fe13884a420386e5ec55f569fa52`, #1118 `c3ceb21b880d5ef48f947d19f250d7b98c1b7287`, #1120 `c29d9efcd2e15b351e7e233cce0a23ece278dc60`, #1122 `48e4db551067dc451dedc1995f3e9e56a81662e0`, #1124 `69507c3b26cfb0ab2538b4f7fe702ffa3badf2ca`, #1129 `327f28dc870c93b3e70e17f7f20a73898fe709b2` and #1131 `d271e321bda38bfb7bf9c17ab13467e37c5ed923` were unchanged. Docker Desktop had no reachable engine socket. Full migration replay/lint, hosted PostgREST proof and the connected Staff and Player class journeys remain separate release evidence.

### Docker replay follow-up

After Docker became available, the local stack replayed 477 migrations twice at `049f4f29778ee55c648dfebda0f40d07aa8d0f2a` and reproduced identical schema and routine catalogs. The rollback-only native Stockroom and Crafting checks passed. Standard lint matched clean main exactly. The existing #1128 transaction-scoped check covered 537 routines with zero error-level findings and detected both negative controls. The follow-up deployment query still returned zero results. Hosted PostgREST and connected class journeys remain open. [Native replay receipt](../frd-016/stockroom-unit-cost.md#native-supabase-replay)
