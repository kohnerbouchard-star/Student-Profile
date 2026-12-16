# Returning to a class and verifying a Sale

16 December 2026, Asia/Seoul · [Master](../../../../roadmaps/econovaria-frontend-redesign-master-v1.md) · [Previous checkpoint](game-pages-and-sale-handoff-dec16.md) · [Isolated Buy and review order](class-entry-and-buy-handoff-dec16.md)

Branch `feat/econovaria-frontend-redesign-freshness-20261210`. [UI text audit](../../../../roadmaps/econovaria-frontend-redesign-ui-text-audit-v1.md) blob `f7312441f3d95979e677751abe0afaf23b68e28d`. [Execution instructions](../../../../prompts/econovaria-frontend-redesign-execution-v1.md) blob `bd8937e2ca7628888df12067293c213eb08afe44`. No API, migration, RPC, deployment or release changes.

## FRD-012/020 · Player Market

At `78d1075ff3e9456b7f8e32142a6732f4a57d26f4`, tree `d5e264565c21023f6c8f431d214b86f716a73b8c`, checked 3,131 installed Git blobs before and after each fixture. The later application change only affects Admin sign-in and its browser suite. Local PostgreSQL 17.6, PostgREST 14.14, Deno 2.9.3, 510 migrations, five provider-specific statement exclusions and an inert scheduler. The bridge controlled identity, bootstrap, class replacement, clock and reply timing. Actual Stock handlers and local SQL performed the transactions.

For each fresh classroom, a wrong Buy price failed without business effects. The installed Player bought 0.0001 ARC and reviewed the full position for Sale at ELD 999999999999.9997 per share on tick 42. The browser submitted one quote, one Buy settlement and one Sale. The database recorded the Sale before a second student opened Market in another class. Hold the successful Sale response until the second student enters 7. Then release it and check the UI and SQL independently.

| Observation | Before Sale | Committed | After release |
| --- | ---: | ---: | ---: |
| Original holding in ARC | 0.0001 | 0.0000 | 0.0000 |
| Seller checking in ELD | 1 | 100000001 | 100000001 |
| Market liquidity in ELD | 100000000 | 0 | 0 |
| Sale orders, trades and bank transactions | 0 each | 1 each | 1 each |
| Classmate and both other-class balances in ELD | 1000 each | 1000 each | 1000 each |

The ledger balanced. The Sale order linked to the returned transaction and destination. Snapshots before and after response release matched byte for byte. The new listing remained ALIEN. Quantity 7 remained focused and visible with no previous review, receipt, duplicate request or session exit.

The first scratch script accidentally included Sale fields in the pending Buy quote check. Separated those queries and preserved the exact quote assertion. A programmatic focus trial in WebKit left the field offscreen. All three final runs tapped or clicked the second order and checked its visibility both before and after release. Keep the programmatic focus limitation separate. The narrow Sale review shows proceeds and destination first. The exact price is in the scrollable details. Verify discoverability and keyboard access to all terms next.

Local `work/frd020-sale-transfer-dec16` contains `paired-market.mjs`, `assert-sale.py`, `state.sql`, `sale-state.sql`, `run.Ga7ca2` (phone), `run.DE17kO` (tablet) and `run.Nlvwis` (laptop). Shared input manifest SHA-256 `eb59f7b984e3e4d5c174a09f806ab641be328dd6da35cd3fb21339aa1a4d9757`. Verified 81-file evidence manifest `sale.sha256` SHA-256 `4dd4aa1065055ef3e24db630658eecc4167b435194b3714539b3af704ab92649`.

## FRD-013/016 · Admin

Application `4832ab4fb7ac5348a74ef0ab24bfb279a27af8bc`, tree `862e53a6cf3d38930c3ab7b71a4736cb87dc65cd`. Files `frontend/src/core/login-game-selection.js`, `frontend/src/core/login.js`, `scripts/admin-v2-class-entry-browser-smoke.mjs`. The installed browser used controlled HTTP responses. No license was redeemed and no hosted game was created.

- An access denial on page three returns to the refreshed four-game list on page one. Only the active memberships appear across both remaining pages. Focus returns to the first eligible game. No Overview read or write occurred for the denied game.
- Before the change a confirmed seventh game opened page one. Now the existing POST /games response supplies the ID. The chooser checks refreshed membership, computes the correct page in display order and focuses that exact button. The teacher sees “Game created. Select it to open Overview.” The game is never selected by name.
- Missing membership, delayed visibility and HTTP 503 after confirmation preserve the result. The license field resets and stale access is cleared. The teacher sees “Game created. Sign in again to see your updated games.” Only one creation request was observed. Verify ambiguous creation replies and retry identity next.
- Installed app and reduced owner package each passed 60 cases at 320 × 568 and 1366 × 768 in Chromium 147.0.7727.15 and 768 × 1024 in WebKit 26.4. The keyboard path used Enter, Tab and macOS WebKit Option–Tab. School hardware and assisted navigation remain unverified.

The local 14-file patch `outputs/Econovaria-Admin-game-return.patch` updates the earlier #1145 plus #1143 login rehearsal. SHA-256 `3e16aaaa43c25e55a06eab471f73675e9b53723fc2ee7c6c3cce8a780feb3459`. A temporary index reproduced tree `074a04c211f90e924c1a403502b774276c3fc58b` from `2b4e0dce80384756e8a37a91e3f65ed7f901bb9c`. Six focused contracts passed. Reconcile scope and connected pin and run the full checks on the actual accepted base before submission.

## Local verification and release boundary

`outputs/Econovaria-Game-Return-Sale-4832ab4fb.html` SHA-256 `7547b05026995cbf09260d379ae7f24c97673c04045b8f3bd606c70354f288b1` passed 30 image and caption checks with zoom at three widths. Logs under `work/frd013-return-sale-dec16`. The prior real classroom access-code change and open DEP-27 receipt requirement stand separately.

Ten local check groups passed on the application source. These covered runtime contracts, logout, Player verification, 508 Admin tests, backend typecheck, 81 Stock tests, backend smoke, architecture and repository tests plus the separate five-case disposable PostgreSQL reservation suite. The repository command itself skipped the PostgreSQL reservation test.

Before #1151 merged, fetched main `6728998b9c7f68f5cbdf1cacc4af155401e236fd`. [#1143](https://github.com/kohnerbouchard-star/Student-Profile/pull/1143) at `e40ac279c` is clean with no submitted reviews. [Protected staging](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/49474920434/job/152304292936) was waiting on main. CONTRIBUTING keeps the draft open for applicable review and staging evidence. Retain [#1144](https://github.com/kohnerbouchard-star/Student-Profile/pull/1144) at `7c7e6dd27` before the exact Stock client and [#1145](https://github.com/kohnerbouchard-star/Student-Profile/pull/1145) at `69685b8d5` for Overview. No matching hosted verification or production action.

## Main reconciliation

[Main #1151](https://github.com/kohnerbouchard-star/Student-Profile/pull/1151) advanced to `dd052015b1b0f579a74bd47a1db73a793b9c2fa7`. [Repository Quality](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/49693641449) and [Release Pipeline CI](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/49693641274) succeeded. [Deploy Staging](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/49693641358) was pending. GitHub reported all three drafts conflicting. Git found one shared changed file per owner, `scripts/roster-connected/sources.json`. Prior CI belongs to the prior base.

Rehearsed each existing draft separately on #1151 in disposable local copies. Preserved upstream release files and each owner’s exact changed paths. Regenerated both pin entries against that composition. Checked the new tree from disk with the existing runtime verifier, checked the locked path manifest and verified each local Git bundle. A sparse owner lacked checkout files on the first attempt. Reconstructed them from Git with identical blobs for unchanged paths. These are local rehearsal identities only. No branch was pushed or merged.

| Draft | Source commit | Source tree | Rehearsal with pin | Paths | Runtime inputs |
| --- | --- | --- | --- | ---: | ---: |
| #1143 | `5bf71435c57d1f1a8a5c4f9b44e49bddcfd63e12` | `13c12c2bfd43d7ea24d677e1366bc2e78dad2c1c` | `3ca78074a9b421dfe536637decf1f5a744896743` | 9 | 5306 |
| #1144 | `5366fc4f7a7bedefbde5067f61ac018c20ae15e4` | `f7e0f97a8db839604c0bebbae7d2d1d09d22137c` | `3873c105ea7492359567d1cb3d2500fc375c956e` | 9 | 5306 |
| #1145 | `7f4c866af311bc7ad5bada94cc7da47713d60ac7` | `8eb1cfc6ada325dbbe4f5ff7bbc636854a1a6cf9` | `356157c7e18cfb2873dec28489f91c60bb5d1182` | 15 | 5307 |

Per-owner bundles and results are stored in the corresponding numbered folder under the local evidence directory. Apply only through the existing owners, retest on their actual current bases and retain the protected release checks.
