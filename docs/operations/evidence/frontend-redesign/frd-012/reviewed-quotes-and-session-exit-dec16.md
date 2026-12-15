# Market review and classroom session changes

16 December 2026, Asia/Seoul · [Redesign checkpoint](../../../../roadmaps/econovaria-frontend-redesign-master-v1.md) · [UI text acceptance](../../../../roadmaps/econovaria-frontend-redesign-ui-text-audit-v1.md)

## Scope and ownership

The local integration owner is `feat/econovaria-frontend-redesign-freshness-20261210`. The starting pin was `236e3b947eff67c603e5cf2e4ed2272d3430de86`. [Prior evidence](chronicle-and-class-sign-in-dec15.md) remains valid within its recorded limits. These are children of FRD-012, FRD-013, FRD-015, FRD-016 and FRD-020. FRD-100, FRD-300 and FRD-312 receive evidence only. Preserve parent dependencies and all 82 statuses.

| Source | Change |
| --- | --- |
| `584f3fde479f6c2ef822d846ecf964c70beca00f` | Expire a Buy review in place, stop obsolete timers, respect pending and unknown outcomes. |
| `d0971a0068935fa9f2b1e7542d625e5dc5f65893` | Retire Player views before locking and protect the replacement session from the old deadline. |
| `e324e534b062c650e66eec436371127a428b3dda`, tree `a133b18312e1ebc84c99e8b33e21211e5698cf14` | Give sign-out ownership of the redirect, bound the request, preserve an unconfirmed revocation. Market and Overview verification source. |
| `7c7906e8f850fc2d199be010e70bba958d4fb93b`, tree `6e4d8e77501ae3820cc010231301b96d5d6d5aa3` | Only the shared root sign-in hint and its browser smoke changed. Final application. |
| `1eecb7689a2da83fb28e685ad89740f383342cc4`, tree `9e4341047edaa5728bb8d3c2f9dbb7a0762ae715` | Only the active Story browser spec changed. Cover the two actual return outcomes. |

The installed Player subtree is `0d98e194f315ebfd369281b6537a18deaab96b43` at the two application sources. Admin is `eb644c14248b682d9b0515b535ed1616cd572242`, frontend `c332a0de1023d12d83319f87e24683860199a036`, Edge Functions `c67d9d87620eb4c5272db7cd4df4d1ca6869c9f5` and migrations `0fa8ac6b5feb9afef49107ccaf896c5e326c4b1c`. No new financial or identity owner, public endpoint, migration, RPC, scheduler or deployment configuration.

## Player

The Market owners are `player-terminal/src/features/market/market-order-dialog-view.js`, `market-order-flow.js` and `market-receipt-lifecycle.js`. An expired review used to offer confirmation until clicked. It now keeps the dialog, support details and price while retiring the action. Resume rechecks the deadline. An uncertain order stays unconfirmed with a holdings and checking activity instruction. A pending order can settle after its original quote deadline. No confirmation is synthesized.

In a separate installed regression on the starting source, the old review could reappear with its account reference after session loss. A delayed settlement could replace the exit notice. The earlier notice also said that nothing was sent despite the pending POST. Another failure let a retired session deadline interrupt the next session’s bootstrap.

The application now retires subscriptions and API work through `player-terminal/src/main.js`, `src/integrations/player-session-exit.js`, `src/integrations/player-logout-controller.js`, `src/session-timeout-safe-exit.js`, `src/recovery/player-recovery-bootstrap.js` and `host-runtime.js`. The recovery wording and layout live in `src/recovery/player-recovery-contract.js`, `css/player-terminal-recovery.css` and `frontend/src/core/login.js`. The hidden inert mount is emptied. The visible alert lives outside it. The redirect remains owned by the controller that started the exit. An explicit sign-out crossing the prior expiry made one request and one redirect. A failed revocation after cookie removal cannot be proved successful by a new cookie-free request.

### Local Market to Chronicle

Each independent classroom used local PostgreSQL, PostgREST and the existing Market, Story, Contracts and Chronicle handlers. All 510 migrations were accounted for with five provider-specific statements inactive. Browser sign-in context, capability data, holdings, balances and media were fixtures. Each run verified 41 source blobs before and after and removed its database. The selected series grew from 32 to 33 observations and reached ELD 8.2502. The directory price was deliberately held at ELD 8.1251. The review of two shares kept ELD 8.1251 and estimated proceeds of ELD 16.25, the original focus, range and draft. Zero trade settlement requests were sent. This is price and review evidence. It does not qualify a financial execution.

The waiting illustrated briefing followed dismissal. Each run recorded one acknowledgement, one saved decision and one trust adjustment. Chronicle retained the choice after the author edited and archived the original, reload and a second session. The foreign session saw no entry.

| Screen | Folder under `work/frd300-quote-exit-dec15` | SHA-256 of `browser-proof.json` |
| --- | --- | --- |
| Chromium 1366 × 768 | `run.WjwUnJ` | `31c7e02df91409e9ec7db3b21e24481d842c30049cfd5ebcc2e9424b17ca34fb` |
| WebKit 768 × 1024 | `run.xJik90` | `b2b96666eab6ac6bb505ce2a668c609f1394f6a3f2798d646f176262f68ccadf` |
| Chromium 320 × 568 | `run.l1ypVv` | `acb7644b0c90257aeec806c081b69f80ca43865df5d594d433af7af00ec8f0a9` |

The `journeys.sha256` digest is `05df95c96e58ed4dc1763124bcaad1f923b270f40b19881cc2a6f9a94f48b9a0` with 89 verified files. The first laptop diagnostic selected the Buy label for a sale. The corrected assertion reads “Expected price per share”. The failed diagnostic is excluded.

## Admin and cross-role results

The existing Overview and class picker ran locally with the existing Admin lifecycle fixture. All 34 checks in `scripts/admin-v2-game-lifecycle-browser-smoke.mjs` passed. Class selection, long choices, 200% text, denial, notification timing and keyboard return used 320, 768 and 1366 CSS pixels. Captures also cover 820 × 1180. This fixture uses synthetic responses.

A separate isolated classroom used mounted Admin Players controls, native credential handlers and protected Player GETs. The teacher changed one Player ID without signing anyone out. Both target browsers displayed the updated ID. The teacher then changed only that learner’s access code. The next protected reads on the phone and laptop returned 401, cleared the old Profile and opened the real local sign-in screen. The classmate’s tablet received 200 and stayed usable. Ten protected reads returned six successes, two 401s and two more successes. The dropped reply after another learner’s update caused no automatic repeat. The concurrent archive returned 404 with the original ID intact. Five denial controls exercised an inactive player, wrong class, wrong learner, missing permission and insufficient assurance.

The final proof is `work/frd016-player-session-card-dec15/run.qagxIB`. The parent folder’s `receipt.json` SHA-256 is `d5114fa3ba2a7e76598e82610e098b2d19825f2e8d234ce40a86ec5b88b0f993`, `evidence.sha256` is `afaddad7dbbd8b1b2e256371860164876075b936371ac54a5203a8375a4fc05e` (31 files) and `installed-runtime.sha256` is `9a8e9569cafc2f92e42f0542806877862010278f80ac33aba094b66c232b872f` (3,132 files). The transfer used synthetic accounts, provider authentication, web ingress, capabilities, Dashboard and sign-in health. No hosted users or credentials. Database teardown succeeded. Earlier diagnostics stopped on a missing health fixture and an initial navigation timeout. The full successful runs used their own disposable databases.

### Return to the same class after a code change

The first test used one mounted Admin Roster on a Chromium tablet with the native Player handlers and a fresh local database. The old credentials admitted the student before the change. Exactly one teacher update revoked the new session and two seeded sessions. The old code, the replacement code with a peer ID and the replacement with the same ID in another class each received 401. The correct combination received 200, created a new session and passed a protected identity read. The classmate’s reads stayed successful. Database checks found no changes to other learners’ sessions or credentials.

The existing owners are `backend/supabase/functions/_shared/dispatchPlayerEconomyRoutes.ts` and `backend/src/domains/players/api/{playerAccessCodeResetHttpHandler,playerLoginHttpHandler}.ts`. Throttle, credential upgrade, scoped login, issue and revocation ran locally. The first four diagnostic seeds lacked current campaign or timezone settings. Another attempt stopped at the pre-auth rate limit operation. The completed fixture supplied the required settings and used the installed pre-auth rate limit. All databases were removed.

In `work/frd016-replacement-entry-dec16`, the SHA-256 of `run.jdlMzI/summary.json` is `ea3e4a044ca56262f971eccda20cdd168fb00ca3ae098398f628cfd53380df94`, `receipt.json` is `b44133faef0f78d89f1fd9af604ff2126638fb62b55a67125aaceffc311f3daf` and `evidence.sha256` is `16827c57e173f95f6ac0458c8b53e604aebd8b07d49c660c144c2b83b446189d`. The 24-file manifest covers the direct Player service test, separate from any browser sign-in.

In three additional local classrooms, Chromium 147.0.7727.15 ran the real three-field form from `index.html` and `frontend/src/core/login.js`, mounted the protected Profile and returned to the same class. The teacher used the installed 820 × 1180 Admin Roster per classroom. Each run went through `backend/supabase/functions/player-web-session-api/playerSessionActions.ts` login, status and proxy handlers. A loopback relay supplied ingress and origin context. Staff authentication, readiness, capabilities and Dashboard remained fixtures. The test used real local cookie sealing, login, throttling, revocation, protected reads and database owners. No hosted edge, real classroom credentials or physical devices were involved.

In each run the previously working code admitted the student. One teacher change ended access at the next Profile refresh. The form returned empty with Game Code focused. All three incorrect combinations showed “Check your Game Code, Player ID or card, and Access Code.” without identifying the incorrect field or issuing a cookie. The correct combination restored the intended Profile using a fresh HttpOnly SameSite Strict cookie. The first cookie still returned 401 after the new session opened. The classmate remained active. The submit control remained usable at all widths. The first diagnostic wrongly expected auto-focus on an ordinary first visit. A second combined two cookie expiry headers in the test relay. The completed relay forwarded both separately. Neither failed diagnostic counts as a pass.

| Player size | Run in `work/frd016-replacement-browser-dec16` | SHA-256 of `summary.json` |
| --- | --- | --- |
| 320 × 568 | `run.zbDAv8` | `98acaafe8fd1fcecbafcb93fc79d14cf80c85f647d19501cc0c465ef4449fb01` |
| 768 × 1024 | `run.FPSmKO` | `488a28a4641521308192e6a0f5d57d4ecf474b7a1b3eca4011c9c5b2047821f1` |
| 1366 × 768 | `run.nQ24v5` | `c5cbaab2da012a473b81f77ca59678de0c87428d6f9970101ab2ce66c52568b8` |

All three share the 3,132-file install at `7c7906e8f`. The 52-file manifest `evidence.sha256` has SHA-256 `79b05da5fc4fa3261ba0055141090f566a7e31f8cac392dbf41239508a4aa5c7` and `receipt.json` has SHA-256 `7bfbac7183a471a027e79c80da3407894e38273a1f4792d7aff28081bdb1182c`. Reviewed the six masked denial and return captures. All databases stopped and were removed.

## UI text acceptance and verification

The merged registration [#1132](https://github.com/kohnerbouchard-star/Student-Profile/pull/1132) includes audit blob `f7312441f3d95979e677751abe0afaf23b68e28d`. The working [execution prompt](../../../../prompts/econovaria-frontend-redesign-execution-v1.md) retains the newer copy requirements at `bd8937e2ca7628888df12067293c213eb08afe44`. The affected language distinguishes expired, pending, declined and unknown trades, completed sign-out and inability to confirm it. A returning Player is asked to check recent actions before repeating them. The tablet warning was opened directly on the real sign-in page. Separate browser cases verified the redirect target for both outcomes. The warning’s `tablet/receipt.json` digest is `d15c32d113ebb340db4d3b02dce1966f680d989ac2e81365122b573a6ac44ca5`.

The previous root `index.html` card hint clipped on all three devices. “Scan card or enter ID” measured 171.88 CSS pixels in 200, 256 and 256 available pixels. The accessible label remains “Player ID or card”. Game Code focus, empty credential fields, warnings and the submit action were checked. At 320 the decorative logo extends above the viewport when the form has focus. Physical scanners, assistive technology and supported minimum browser versions remain unverified.

The local evidence directory is `work/frd016-revocation-review-dec15`.

- At `7c7906e8f` the Player verify suite, Admin v2 checks, architecture audit, repository tests, backend typecheck, Player Market asset tests and backend smoke passed. See `card-{player,admin,architecture,repo,typecheck,stocks,smoke}.log`. The default repository suite skipped the mixed reservation PostgreSQL case. The isolated run at `e324e534b` passed all five cases in `verified-reservations.log`. No backend file changed afterward. The three-field synthetic login and HttpOnly handoff in `scripts/player-login-identity-smoke.mjs` passed.
- Player units include `tests/market-order-flow.mjs`, `tests/session-timeout-safe-exit.mjs`, `tests/player-logout-revocation.mjs` and `tests/player-recovery-states.mjs`. In `serial-session.log` all 36 selected Market history, value and Profile cases passed on the three profiles. They include a held receipt, a 401 on submission, bootstrap across an old deadline, explicit sign-out crossing expiry and live history under review. Two laptop attempts initially reported offline. A separate run hit an occupied local port before startup.
- The broader `serial-review.log` run passed 146 of 150, including 138 outside the active Story file. A first Story read timed out and the old test expected confirmed sign-out after holding the reply for 20 seconds. The actual request deadline is 15 seconds. The revised file tests both the confirmed and timed-out paths, requires the correct redirect and keeps the one-write and no-late-briefing assertions. Offline and timed-out attempts remain recorded. The complete `player-story-active-delivery.spec.mjs` rerun passed 15 of 15 at `1eecb7689` in `final-story.log`. The earlier combined run remains a failed run.
- `outputs/Econovaria-Classroom-Review-7c7906e8f.html` SHA-256 `e9263eddea5eece64ce3a500dd1aa130c6c8a0464260d89f68dd60d24ee33f89` is an offline review of 27 local captures. Each view identifies its actual source. All images decoded and the width and zoom checks passed. It contains no live application.

## Hosted review and next action

The three drafts are independent slices against main `6728998b9c7f68f5cbdf1cacc4af155401e236fd`. None contains the full integrated application.

| Owner | Head | Successful PR workflows |
| --- | --- | --- |
| [#1143](https://github.com/kohnerbouchard-star/Student-Profile/pull/1143) request identity | `38cd942189f9acbde9573e0a510c8b1494be08f2` | 22 |
| [#1144](https://github.com/kohnerbouchard-star/Student-Profile/pull/1144) Stock transport | `7c7e6dd27398ad0591a43962abf2a2859a9e32e3` | 14 |
| [#1145](https://github.com/kohnerbouchard-star/Student-Profile/pull/1145) Overview | `69685b8d510afcc19779351e36a15d1f4274b8a7` | 24 |

FX Temporal Cutover Qualification was skipped on all three. For #1145, two required checks did not match its pull request filters. Verification-only dispatches at the same head passed [Admin Business Supervision](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/49500233934) source, database and browser jobs and the [Vercel Deployment Contract](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/49500239915). No deployment was requested.

No matching hosted preview was found. [The immutable main build](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/49474920434/job/152304043406) succeeded. [Protected deployment](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/49474920434/job/152304292936) was waiting and [the previous job](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/49462709349/job/152264020170) was cancelled. Main excludes these three drafts. Keep the signed restore, staging controls, enrolled callers, copy and review gates open. Production `196b88e6dec9fc951ae0e690fe96057d67bf7bf5` and its release trigger remain unchanged.

Hold #1143 for the request identifier and logout interaction. Reconcile each remaining owner’s Roster pin after any accepted merge, then rerun its checks. Keep the exact client and its required inventory and Roster scope with that owner. Recheck the complete sign-in and revocation sequence on the actual staged candidate. DEP-27 still needs a scoped credential operation receipt before any lost response can be reconciled by replay.
