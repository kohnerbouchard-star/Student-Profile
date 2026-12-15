# Selected Market prices and scoped Overview actions

15 December 2026 · FRD-012–015 and FRD-020. Bounded evidence for FRD-024, FRD-104, FRD-201, FRD-303, FRD-310 and the FRD-400/401 prerequisites. [Earlier paired verification](trade-outcomes-and-overview-reflow-dec15.md) remains valid for its recorded sources.

**Local result.** Nine database-backed journeys passed before the release pipeline merge and nine passed again on the updated base. The second run used the same application trees and new release configuration. The phone, tablet and laptop tests used browser viewports and synthetic classroom identities. No physical devices or hosted acceptance are claimed.

## Player Market

**FRD-020 child — refresh the selected price during an open review.** The selected chart advanced while its headline still showed the old price. The existing detail read now updates the selected row, headline and position value only for a matching instrument, ticker, currency and session. Its newer tick must agree with the latest individual observation, including the exact decimal. An archive bucket cannot supply this price. The ticket explains the older estimate until the directory catches up. The display update leaves the draft and reviewed command alone.

**FRD-015 child — show settlement before balances return.** Retire late reads on route exit. An accepted order makes its receipt available immediately. Until current holdings arrive, show “Updating your balances and holdings.” and keep Sell unavailable. Failed or superseded reads cannot restore a cached sale. The pending, unconfirmed and committed outcomes retain separate wording and behavior. Reopening a result never submits another order.

- Real Stock handlers and SQL moved ARC from tick 42 to 43 during Buy review. The chart grew from 32 to 33 observations and both chart and headline read ELD 8.25. Two shares remained quoted at ELD 8.125 each, ELD 16.25 total. The quote fingerprint, chart element, inspected point, range, dialog, funding and confirmation focus survived.
- The stale submission returned 409 with unchanged economic state. A fresh two-share purchase debited ELD 16.50 once, leaving ELD 983.50. The fixture held the real response after SQL commit, closed the review, delivered the confirmation and held the Portfolio response separately. Sell became available after the refreshed two-share position arrived. Replaying the original key left one order, trade and bank debit with balanced entries.
- A second class used ELD and NRC for a split purchase. Selling one share produced one ELD 8.13 credit and left one share. Replay against the later tick created no second effect.

The existing client on `fix/player-stock-decimal-transport-client-20261213` is `a19634061e12a7df3cbfbce1459f3b11a8faa1c9`. The 24-path Player change follows the request-context fix and needs the exact Stock transport. It has a separate patch, SHA-256 `dfe077b4ea8dfe5f2f0c819ca332a296695b84270bc353bdccd483772390e2d8`. It excludes the Loans styling change. It is outside the three draft scopes. Give that follow-up its own PR-bound path list and connected Roster evidence after both prerequisites. Keep #1143 narrowly scoped.

## Admin Overview and the Player result

**FRD-015 child — identify the class and keep focus on the result.** A valid Dashboard class name is required before status changes. Denial retires the name. Confirmation describes the class and the effect. “Applying change…” receives focus during a held write. Escape cannot cancel it. The confirmed outcome survives the Dashboard refresh. A conflict or an unconfirmed response focuses the alert. The keyboard Pause test uses a simulated response and remains separate from the database journey.

**FRD-303 child — follow the original loan notice.** In each isolated class a teacher opened the Overview alert, reviewed the selected application and approved ECO 200. The selected class count fell from two to one. The intended Player saw the loan and repaid ECO 20 once, leaving ECO 180 principal. Transaction keys and currency matched, with both unrelated applications still pending. This uses the existing #1118 flow.

Market ran in Chromium at 320 × 568 and 1440 × 900 and WebKit at 768 × 1024. The loan journey used Chromium at 320 × 568 and WebKit at 820 × 1180 and 1366 × 768. Each had a fresh PostgreSQL 17.6 database, PostgREST 14.14, Deno 2.9.3 and 476 migration files with five provider-specific statements excluded. Admission and tick timing were controlled. The tests used scoped reads and real application handlers. All nine final databases and temporary service configurations were removed. This qualifies local polling only. FRD-021/DEP-11 still needs managed admission, trusted issuer, handover and reconnect.

[UI text audit](../../../../roadmaps/econovaria-frontend-redesign-ui-text-audit-v1.md) `f7312441f3d95979e677751abe0afaf23b68e28d` is unchanged from main after [#1132](https://github.com/kohnerbouchard-star/Student-Profile/pull/1132). Inspected rendered estimates, price and chart, pending holdings, receipt, class identity, confirmation and keyboard outcome states. The remaining routes, full state matrix, supported OS/browser floors, assistive technology and hosted role checks remain open. No parent acceptance follows from this sample.

## Code and review boundaries

| Working source | Exact revision |
| --- | --- |
| Local development on `feat/econovaria-frontend-redesign-freshness-20261210` | Admin `bed0b9345bd985e1e0096cb59fc2e21dcb884559` and Player `e2532521fe8a37f656c8bc0be25fe49147652389` from `ee9a45ebb6c830236c22ab1e395d4b2b1bdd315b`. The separate 510-migration stack remains a development source. |
| Earlier paired source on `1394ff410d912152dcf5cf3dbc50b865a51c5dcb` | `5084b8b2d03510e9669f0a22f225c8b286b6d7ba`, tree `b5fe00b0d0a93d0e0e7acc98b1cfdd904f6d6a64`. Historical pre-merge packaging only. |
| Current main after [#1142](https://github.com/kohnerbouchard-star/Student-Profile/pull/1142) | `c27dd79a893afc4342c93ddbd6dfd7a3c285f19e`, tree `072f6ccd710a224246d47e98633c75eb5b17fef6` |
| Paired local proof on current main | `b6df5b11487ea0303f14eb03867f8a2350bf5166`, tree `da0be3641fbd18397855ffa737d18af5e5862b64`. Only the Roster pin changed after `68286b63094522e4469d96a29cda0e6deb1af9ef`. |
| Admin and Player trees on both proofs | `cd3a5f32a5dbc5d743a4eebe2e2da68d4f91422a` and `7ab402aeba083858462ab14ca4607602c7ee22d9` |
| Backend source, functions and migrations on both proofs | `85a3c743dfef73f0f9c242b2266ef13f09061545`, `2d132b72061293d782c107a68b6f1a2c8fd9f2bc` and `5c3260f3112b2f2b51281ff6e7080930cbfd345f` |

Player changes are in `player-terminal/src/features/market/` under `market-history-flow.js`, `selected-market-history.js`, `market-quote-publication.js`, `market-order-flow.js` and `market-receipt-lifecycle.js`, plus `src/integrations/student-profile-api-call.js` and `src/pages/market-page.js`. Coverage is in `tests/market-price-history.mjs` and the browser specs for value meaning, business Market, realtime review and receipt lifecycle. Admin changes are in `admin/v2/src/routes/overview/GameLifecyclePanel.js` and `OverviewController.js` with `scripts/admin-v2-game-lifecycle-browser-smoke.mjs`. The Admin draft also carries the earlier navigation, filter, status, model and reflow work. No new route, RPC, migration, browser database writer or release executor was added.

### Existing draft PRs after the main change

All three drafts had conflicts in `vercel.json`, `scripts/operations/staging-suffix-qualification/contract.test.mjs` and `scripts/roster-connected/sources.json`. Keep main’s Git deployment setting and retired file deletion. Remove both obsolete branch exceptions from each path list. Rebind both Roster roles to the corresponding integrated parent. All required check names, denial flags and verifier coverage remain. The only workflow change relative to main adds Admin browser coverage. The three updated heads were pushed together as fast-forwards. They remain separate from the paired proof.

| Draft owner | Previous remote → published head | Local checks |
| --- | --- | --- |
| [#1143](https://github.com/kohnerbouchard-star/Student-Profile/pull/1143) `fix/player-market-security-followup-20261215` | `23190790eaf43e9973e914ce5fcb05f72c7a8ac0` → `c16b3d4f3b718146aa296a403fe8c31427bba861` | 5 changed paths within 7 allowed, 5,296 Roster inputs, 25 authority and scheduler tests, order-flow and nine directory browser cases |
| [#1144](https://github.com/kohnerbouchard-star/Student-Profile/pull/1144) `fix/player-stock-exact-trade-transport-20261213` | `87869728b99a9a74cbdf8b836bcf9a0690fbc022` → `f95ec508bf002eaf2f0c79ca6e6c83a2ea160abf` | 9 paths within 11, 5,296 Roster inputs, 25 authority and scheduler tests and 75 Stock tests |
| [#1145](https://github.com/kohnerbouchard-star/Student-Profile/pull/1145) `fix/admin-overview-leaderboard-refresh` | `9d9d0cfd942d82d9a48a8aa563b01eb70b14613e` → `73caa4466533e658213780bd5dfe10cc1734cefc` via `adffd4dac19c92ffaae5fd9dd694907e5bc0f68e` | 15 paths within 17, 5,297 Roster inputs, 19 lifecycle, four leaderboard, ten navigation, 399 Admin Node, 163 focused contracts, 92 architecture and 41 Vercel contract checks |

## Which checks ran

- Before the base changed, the development stack passed Player verification, 92 architecture tests, 57 mounted Market cases, 84 receipt and recovery cases and 108 focused Admin tests. The decimal client passed 87 receipt and review cases. The isolated 24-path patch against the original #1143 passed 99 browser cases. The Admin outcome fixture passed 19 cases twice. These sets overlap.
- The `5084b8b2` proof used offline locked installs. Its local deterministic build matched all 29 archives, 972 browser files matched source and 28 extracted Edge entry points passed. Both local manifests correctly failed hosted provenance. This historical builder has been retired on main. The first broad Admin run on `adffd4dac` reported an early session gate under concurrent load. An unchanged repeat passed 36 checks with eight documented legacy exceptions. No assertion or gate was suppressed. One earlier native timing assertion assumed an instant position after confirmation. The revised harness holds the actual Portfolio response separately and waits for current holdings before expecting Sell.
- The `b6df5b11` proof reused the locked installs with unchanged lockfiles. Node 22.23.1 ran `npm test`, `npm --prefix player-terminal run verify`, `npm run test:admin-v2` (399), migration audit, database replay lint, secret scan, connected Roster (5,301 exact inputs), backend typecheck including 28 Edge roots and backend smoke. The default test command skipped the opt-in PostgreSQL reservation case. Its isolated rerun passed all five. The scheduler contract passed 5/5 on the new base. Main’s corrected test checks the delegated Story call and retirement of the old workflow, superseding the previous 4/5 observation.
- The current [canonical CLI](https://github.com/kohnerbouchard-star/Student-Profile/blob/c27dd79a893afc4342c93ddbd6dfd7a3c285f19e/scripts/release-pipeline/cli.mjs#L403-L410) validated the local source and built a local manifest. The 993 web and 1,404 Edge inputs were independently hashed. Twenty-two functions are in its deployment plan. Candidate digest `882380785dd6a57f79b6ebd825442983305004967ec80e2c1c4fa3ec9db54cbf`, configuration `a7d7fb9ce7ea053842694c925c5bfdcd476219b1a07f7f667f52691949fc3c7f`, web `6435ffdb9adf382ecaafd9f2ac55d49a51ba326c798ac73ddf692f4262fa2d1c` and Edge `6889de4bee22ae50ee58009fe2faf1727047b7fa184bc9f579882772ffff2d2c`. Source validation explicitly reports `hostedReleaseVerified=false`.

The 24-path patch applied and reversed cleanly on `c16b3d4f3`. The first post-merge browser rerun stopped with a full disk. Generated installs in three earlier disposable clones were cleared and the clean verification checkouts made sparse. All Git objects, proof bundles, lockfiles and capture records were retained. The unchanged repeat passed 99 of 99 cases across the three profiles. No post-merge Player patch was added to the security draft.

At 10:39 KST GitHub confirmed all three heads against `c27dd79a` as open drafts without merge conflicts. [#1143 CI](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/49439398674), [#1144 CI](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/49439399737) and [#1145 CI](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/49439396888) were queued. Each PR had one skipped workflow. These partial observations are recorded in `github-snapshot.txt`. No final PR check or approval is inferred.

## Hosted staging and DEP-10

The separate [#1142 merge](https://github.com/kohnerbouchard-star/Student-Profile/pull/1142) at 10:23 KST retired the former [Stock release workflow](https://github.com/kohnerbouchard-star/Student-Profile/blob/c27dd79a893afc4342c93ddbd6dfd7a3c285f19e/config/release/workflow-dispositions.json#L3090-L3114). No hold PR or release trigger change was made by the redesign. Preserve current main’s single release owner. No conclusion about a running production job follows from a source workflow change. The frozen December release remains separate.

[Release Pipeline CI](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/49437794747) passed all five jobs on `c27dd79a`. The [main build](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/49437795114/job/152179150958) produced artifact `16832506020`, archive SHA-256 `13f8033449867d9de6476d38bbf21b3e99ef3d7e5d2ef636bbbed6ea398c94a1`. The [protected staging job](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/49437795114/job/152179540483) was waiting without an executed deployment step. This source predates the three corrected draft heads. At 10:32 KST Vercel returned zero deployments matching either `c27dd79a` or `b6df5b11` in the configured staging project.

**Next action.** Finish exact-head review on the three existing drafts. Review the 24-file Market follow-up after #1143 and #1144 without expanding their scope. For hosted acceptance the release owner must qualify RP-07/09 under the [first-main procedure](https://github.com/kohnerbouchard-star/Student-Profile/blob/c27dd79a893afc4342c93ddbd6dfd7a3c285f19e/docs/operations/release-pipeline.md#L76-L89). Required evidence includes protected credentials, an independent full recovery, working ingress and caller controls, reconciliation of the missing staging purge scheduler and enrolled test identities. Keep staging unapproved until qualified. Rerun qualification for the actual merged redesign source and repeat the three device profiles on the matching hosted application. The pipeline’s desktop sign-in and read probes alone cannot verify the quote or class action.

## Local evidence

Under `work/frd020-merged-pipeline-dec15/`, `classroom-review.html` opens 20 captures per profile and two additional keyboard captures. All decoded and the selectors fit each width. Enlarged text and keyboard images use the matching Admin subtree on #1145. The three native journey directories use the paired proof. `git-source.txt`, `paired.paths`, `excluded.paths` and `paths-vs-main.txt` describe exactly which code ran. Recheck each manifest with `shasum -a 256 --check` from its directory. The bundle requires the recorded main commit.

| File under `work/` | SHA-256 |
| --- | --- |
| `frd020-merged-pipeline-dec15/current-main.bundle` | `2d4d77487bbf57ed20a089ff0b39df66f36caa3243f76a3d09b6903ccfd33563` |
| `frd300-pipeline-live-dec15/journeys.sha256` | `66da29b0b8d1abadb84a5f3784fc7dc7338064deb108812b0477b80f8583a96d` |
| `frd300-pipeline-sale-dec15/journeys.sha256` | `c36ff3580e48e766a0d6f25e377f81077a96e11075c0f791ce1a0e7f50b7b2f5` |
| `frd300-pipeline-class-dec15/journeys.sha256` | `0a4b9bc028e8174a3051b5bdf27e3fcb7dc5fe978e9e50fe6fa89029d52b2d4b` |
| `frd020-selected-listing-dec15/checkpoint.sha256` | `344992b66a157e9bbd5dc87f2a8c49f57026008a356f0410b38755f98800079e` |
| `frd020-selected-listing-dec15/post-main-admin/evidence.sha256` | `99b52ac686e2d095ca0054355fd9e866e7dc1503336ab9af779f418741845c20` |
| `frd020-merged-pipeline-dec15/checkpoint.sha256` (108 files) | `e604522168ffa0cc3e50acefebccb37ecc1977836e322e32e6c0c65fc0065030` |
