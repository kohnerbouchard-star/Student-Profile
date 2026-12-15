# Market review and classroom session changes

16 December 2026, Asia/Seoul · [Redesign checkpoint](../../../../roadmaps/econovaria-frontend-redesign-master-v1.md) · [UI text acceptance](../../../../roadmaps/econovaria-frontend-redesign-ui-text-audit-v1.md)

## Scope and ownership

The local integration owner is `feat/econovaria-frontend-redesign-freshness-20261210`. The starting pin was `236e3b947eff67c603e5cf2e4ed2272d3430de86`. [Prior evidence](chronicle-and-class-sign-in-dec15.md) remains valid within its recorded limits. These are children of FRD-012, FRD-013, FRD-015, FRD-016 and FRD-020. FRD-100, FRD-300 and FRD-312 receive evidence only. Preserve parent dependencies and all 82 statuses.

| Source | Change |
| --- | --- |
| `584f3fde479f6c2ef822d846ecf964c70beca00f` | Expire a Buy review in place, stop obsolete timers, respect pending and unknown outcomes. |
| `d0971a0068935fa9f2b1e7542d625e5dc5f65893` | Retire Player views before locking and protect the replacement session from the old deadline. |
| `e324e534b062c650e66eec436371127a428b3dda`, tree `a133b18312e1ebc84c99e8b33e21211e5698cf14` | Give sign-out ownership of the redirect, bound the request, preserve an unconfirmed revocation. Market and Overview verification source. |
| `7c7906e8f850fc2d199be010e70bba958d4fb93b`, tree `6e4d8e77501ae3820cc010231301b96d5d6d5aa3` | Only the shared root sign-in hint and its browser smoke changed. First three-size sign-in check. |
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

## Shared sign-in follow-up

Local commit `0650ffe6cf12989cad4db04d0beef42d32bb3c20`, tree `f5168c9e12110836c4485af5f62940870228eac9`, follows the first evidence commit `b33069e7de9bf7b1f80d36477b0ff1fdc38cdb04`. It changes the root sign-in page, the connection indicator and two test files. The installed Player source tree is `bc255da0f3cae0841720c2b64f8fd13059665084`. Admin, Player application code, database and release inputs are unchanged from the Market and Overview runs. The shared frontend tree is `d2c5285c9a7da512938cc4af724d0723e123262d`.

A rendered check found a deployment label and an initial green connection claim before any check. The sign-in footer now starts neutral. `frontend/src/core/constants.js` addresses a stable element in `index.html` and changes its accessible status in place. `frontend/src/styles/screens/login.css` gives it readable text and a cue beyond color. The same-origin check, deadline and separate proxy behavior remain unchanged. The confirmed status describes connectivity only. It cannot confirm an account, payment or sign-out.

| Condition | Shared wording |
| --- | --- |
| No check in this mode | Connection not checked |
| Check in flight | Checking connection… |
| Healthy response and ready body | Connected |
| Response failed validation or reported degraded service | Service may be limited |
| Network check failed | Connection check failed |

In `work/frd012-login-connection-dec16` all 27 checks passed at 320 × 568 and 1366 × 768 in Chromium 147.0.7727.15 and 768 × 1024 in WebKit 26.4. The test held the check while the Player form was visible and observed four outcomes on both Player and Admin. Each status matched its announcement, fit the footer, left the controls clear and showed green only on confirmation. These were local simulated health responses. The first attempt stopped before the tablet because the default WebKit binary was missing. The full run used the installed WebKit 2311 executable. `status02/receipt.json` SHA-256 is `0e9fb49e7c013175aa92f2ac33ff7d7b4fb65b9b3abd9413bffa17147546b951`. The manifest `status02.sha256` is `407f4c9e0051ee1e9defcf660cd5e049ee7545667c2c05ae935241c1d65103b0`.

Reran all three isolated teacher reset and Player return journeys on this commit with the same fixture boundaries. In each, the five login attempts and the separate check of the old cookie matched the previous results. Runs were `run.tam62Y` at 320, `run.fJAEAo` at 768 and `run.MRWvgC` at 1366. All databases were removed. The SHA-256 of `receipt.json` is `10ad16d351fcfec2f95ee60c31f96e92ed6270d63274b699b878eb255d67806e`, `evidence.sha256` is `022d26893a27e97a97310271b3c35c5169d8e77fe7d9833e452a4e8b8d674efb` and the 3,132-file `installed-runtime.sha256` is `4c7ddc27cd387434755b4811e38fed356b7f10e4253117869e655f30f5d0aaf3`.

The local gates passed on `0650ffe6c`. The connection contract ran six tests, including unhealthy HTTP responses, malformed bodies, an unreachable service and an unchecked connection. The logout unit verified that two requests to sign out share one result when a secure request ID is unavailable. It confirmed zero outgoing requests, local cleanup and one unconfirmed redirect. Other passing commands were Player verify, Admin v2 (507 tests), architecture audit, repository tests, backend typecheck, Player Market asset tests, backend smoke and the three-field browser smoke. The default reservation case was skipped in the repository suite and passed separately on isolated PostgreSQL (five of five). The log manifest `gates.sha256` is `ea178cf42ec8846667543fd5db92376d37cc327051dfed418e878d99d78cab60`.

The updated `outputs/Econovaria-Classroom-Review-0650ffe6c.html` contains 36 local captures with per-view source identifiers. SHA-256 is `383315bc0b76ed98bf434b465a4706de021ab9007277d5a87e4797e4d5d85d61`. All 36 images, device navigation, zoom and width checks passed. The Admin sign-in page still calls the recovery action “Forgot Access Code?” below a “Password” field. Reconcile the field, link and response language through the Admin recovery owner under FRD-013/016. No recovery email was requested.

## Request identity draft review

The unmodified #1143 source is `38cd942189f9acbde9573e0a510c8b1494be08f2`, tree `005b80670aa8e576d963dee44908853e5ef34d32`. It stops weak request identifiers. When a secure ID cannot be created, `player-terminal/src/api/request-context.js:4` throws before the draft controller's error handling at `player-terminal/src/integrations/player-logout-controller.js:186`. The terminal locks before cleanup and never redirects. In another case, the gateway clears both cookies with a 502 in `backend/supabase/functions/player-web-session-api/playerSessionActions.ts:236–248` and `playerSessionHttp.ts:156–171`. The old controller repeats the request and can display success without confirming the first revocation.

The integrated application already handles both cases. A separate review candidate reproduces the minimum changes on the isolated draft. Its files are `frontend/src/core/login.js`, `player-terminal/src/integrations/player-logout-controller.js`, `player-terminal/tests/player-logout-revocation.mjs` and `scripts/login-storage-allowlist.test.mjs`. All four fall outside `docs/operations/contracts/player-cross-cutting/pr-1143.json`. No branch, scope, review or workflow has been changed on GitHub. This candidate cannot count as a passing PR check.

The new Node regressions failed on the unmodified draft. The initial cleanup-only candidate still led to a success message. The next candidate still sent a second request after the cookie-clearing 502. The corrected retry behavior passed the logout and landing suites on a fresh archive, including both bounded 503 controls. Under `work/frd020-request-exit-final-dec16`, SHA-256 for `pr-1143-unconfirmed-sign-out-final.patch` is `117f4d192e0f0f5665031c43476b0264ab95c01f453c1fa2bef298ecb56ed023`, `receipt.json` is `1be49b29406504aaf8c17378d72cac1d10901f8c2a6bb78c1e3020a64828a3d8` and `evidence.sha256` is `2fac38a3026df5624bfa1f1ae5f44e3349a63f31c707c6d23480bf7bcc3024d6`.

In the first browser comparison, the original draft locked when request ID creation failed. The original draft also sent two requests when the fixture returned a cookie-clearing 502 followed by apparent success. The correction made zero and one requests respectively, then opened the unconfirmed sign-out page. The integrated application did the same. Both still showed confirmed sign-out on a valid response. The initial two comparisons stopped at an unnormalized local fixture directory. With that corrected, all 21 behavior assertions passed. The receipt in `work/frd020-request-browser-dec16/trial3/receipt.json` has SHA-256 `5152d534cdfe74a31f9f02782600258fb4bef338b377e559651b5dea8a968517`. Visual inspection still found the lower part of the warning outside the phone viewport on the review patch.

The latest review-only patch, `work/frd020-request-visible-dec16/pr-1143-unconfirmed-sign-out-visible.patch`, focuses Game Code and brings the form into view only after an unconfirmed Player exit. Its SHA-256 is `5be0328ff899b3327e9016ebedcd1b465d381ac88e753093bc237dec92c59e72`. Use this candidate for review. The preceding patches document diagnostics only. Its `receipt.json` digest is `26fae6ee648cd96ebe94748a93baf08810ade3cd54d981caf869bf4e56d57b4e` and `evidence.sha256` is `b518bc4aec595d1c656fd6d2817cae32a1d8854c93049e7ffb174e6987b936ba`. Both Node suites and seven focused checks passed.

A separate Chromium run compared the real Profile and landing form against a synthetic scoped session and synthetic logout responses. All 624 selected draft inputs and the four patched blobs were matched against their expected identities. All 21 observations matched. Three laptop controls reproduced the draft’s two defects and one normal exit. On both the corrected archive and integrated `0650ffe6c`, all nine cases per build passed across 320, 768 and 1366 pixels. Game Code received focus and the entire warning was in the viewport in all 12 unconfirmed cases. Normal exits showed confirmation. The draft’s longer ID hint still clips at 320. The integrated shared sign-in hint handles that separately. The SHA-256 of `work/frd020-request-visible-browser-dec16/check1/receipt.json` is `72fde9eee6277fdb995ebbaf7cb3824617d3307fcf00281ab5e9e61e7a91d48d` and `evidence.sha256` is `68cab76ab2f7b4edb03046c0c8f824f9d3def18baf57fb4f57714cc0209799e8`.

## Hosted review and next action

The three drafts are independent slices against main `6728998b9c7f68f5cbdf1cacc4af155401e236fd`. None contains the full integrated application.

| Owner | Head | Successful PR workflows |
| --- | --- | --- |
| [#1143](https://github.com/kohnerbouchard-star/Student-Profile/pull/1143) request identity | `38cd942189f9acbde9573e0a510c8b1494be08f2` | 22 |
| [#1144](https://github.com/kohnerbouchard-star/Student-Profile/pull/1144) Stock transport | `7c7e6dd27398ad0591a43962abf2a2859a9e32e3` | 14 |
| [#1145](https://github.com/kohnerbouchard-star/Student-Profile/pull/1145) Overview | `69685b8d510afcc19779351e36a15d1f4274b8a7` | 24 |

FX Temporal Cutover Qualification was skipped on all three. For #1145, two required checks did not match its pull request filters. Verification-only dispatches at the same head passed [Admin Business Supervision](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/49500233934) source, database and browser jobs and the [Vercel Deployment Contract](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/49500239915). No deployment was requested.

No matching hosted preview was found. [The immutable main build](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/49474920434/job/152304043406) succeeded. [Protected deployment](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/49474920434/job/152304292936) was waiting and [the previous job](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/49462709349/job/152264020170) was cancelled. Main excludes these three drafts. Keep the signed restore, staging controls, enrolled callers, copy and review gates open. Production `196b88e6dec9fc951ae0e690fe96057d67bf7bf5` and its release trigger remain unchanged.

Route the four-file correction through the existing review owner before integrating #1143. Do not use the earlier verification to approve a changed source. Reconcile each remaining owner’s Roster pin after any accepted merge, then rerun its checks. Keep the exact client and its required inventory and Roster scope with that owner. Recheck the complete sign-in and revocation sequence on the actual staged candidate. DEP-27 still needs a scoped credential operation receipt before any lost response can be reconciled by replay.
