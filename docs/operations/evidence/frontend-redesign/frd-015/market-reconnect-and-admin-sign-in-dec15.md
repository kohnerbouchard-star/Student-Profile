# Market reconnect, Admin sign-in review and quick class selection

15 December 2026, Asia/Seoul · [Master](../../../../roadmaps/econovaria-frontend-redesign-master-v1.md) · [UI text audit](../../../../roadmaps/econovaria-frontend-redesign-ui-text-audit-v1.md) · [Previous local checkpoint](selected-player-detail-and-market-overlap-dec15.md)

**Local evidence only.** The branch is `feat/econovaria-frontend-redesign-freshness-20261210`. The existing 82 tasks, dependencies and status totals are unchanged. FRD-015, FRD-016, FRD-020, FRD-303 and FRD-312 remain in progress. FRD-013 remains implemented locally. The route and cross-role parent gates remain open.

| Revision | Evidence boundary |
| --- | --- |
| `c5b5d33dced250a1d49d30f8a586d56aeb47141f` | Previous checkpoint, including the WebKit clipping report |
| `aa06a8b2b07b14f3b3d0ca3d71a291c1fce9da13` | Player recovery controller and mounted Market tests |
| `d6ef786227bd1bf15e84394c1171a445250d86de` · tree `492b07992667c13d2951681f5cf06c0779a629e7` | First joint application. All six native Market runs, two native Story runs, first three classroom runs, 14-image gallery and supplementary WebKit checks used this build. |
| `b9cd9c4d5883967190edfe752a4ed47ac41fca15` · tree `e3781c894f7508fb8857a1ce32eb28c74cf912a1` | Final application. Only AdminShell.js and its navigation test changed since the joint run. Three more native classroom runs, the previously failing class switch and final browser checks used this revision. Player, backend and migration trees matched the preceding application. |

## Player · FRD-020 and FRD-312

The old presentation could lose keyboard focus when a manual read failed offline, announce a generic connection recovery behind an open review or keep a stale recovery notice after a successful poll. The [existing recovery controller](../../../../../player-terminal/src/recovery/player-recovery-controller.js#L46) now checks the current scope and successful Market read. Updating a chart alone leaves the stale quote warning intact. A restored connection returns focus to the retry control only if the user has not moved it. A scheduled recovery transfers focus from the retiring action to the refreshed asset.

The [mounted checks](../../../../../player-terminal/tests/browser/player-business-market.spec.mjs#L406) interrupted a manual read, restored the network and opened another sale review. The price and latest chart point advanced from NRC 2.5 to NRC 3.5. The review still showed NRC 7.5 for three shares, with its original destination, focus and accessible content. No extra order was sent. A separate case kept an edited quantity of four. All three cases passed at 320×568 Chromium, 768×1024 WebKit and 1366×768 Chromium. The initial two cases had failed on all three profiles at the prior checkpoint.

**Isolated Market data.** At those widths, stale quotes returned HTTP 409 with zero orders, trades, bank entries or debits. One explicit read per profile refreshed the directory. Three lost-confirmation journeys advanced the live price and chart to ELD 999999999999.9998 while preserving the reviewed ELD 999999999999.9997. Same-key recovery kept the original receipt. Each SQL check found one order, trade and checking debit and a balanced ledger. All 15 focus samples passed. Synthetic extreme values test exact decimals. The gallery uses the installed captures because a separate emulated Pixel capture briefly showed an offset despite stable DOM bounds.

**Market through Chronicle.** At 320×568 Chromium and 1024×540 WebKit, the chart advanced from 32 to 33 observations and showed 8.2502 while the review retained 8.1251. The draft survived the illustrated fixture briefing. There were zero Market settlement posts in this path. The existing Story and Contracts handlers recorded one acknowledgement, one choice and one trust adjustment. A second session read the same choice after archive and an author edit. An unrelated session saw none. The isolated media and local identities establish neither production artwork approval nor hosted transport admission.

## Admin · FRD-013, FRD-015 and FRD-016

- [Mobile menu](../../../../../admin/v2/src/components/AdminShell.js#L73). Two runs on the joint source timed out opening the second class. An immediate End selected Logs, then the menu’s opening frame sent focus back to Overview. The [same-frame test and normal keyboard path](../../../../../scripts/admin-v2-responsive-navigation.browser.mjs) failed on the prior behavior. Opening focus now runs only if the original element still owns it. The corrected class transition, three mobile sizes, breakpoint checks and six doubled-text Overview layouts passed on the follow-up.
- [Roster focus](../../../../../admin/v2/styles/routes/players.css#L395). The original 320×568 WebKit edge overrun was 0.359375px. Six pixels of end scroll margin on the compact action preserve the entire four-pixel outline. The [keyboard and touch checks](../../../../../scripts/admin-v2-player-detail-browser-check.mjs) measured WebKit clearance of 21px and 1.640625px at ordinary and doubled text, with the same result after Escape. Chromium measured 21px and 24.5625px. The original CSS still failed the paired control. The supplemental macOS WebKit 26.4 run used Option+Tab and the installed Playwright 1.59.1 adapter. Chromium tested touch. This does not qualify a physical touchscreen.
- [Refresh placement](../../../../../admin/v2/styles/shell-ux.css). The ready indicator used to cover Active. Scrolling now moves it out of the way. At 820×1180 WebKit the badge ended at −249.625px and Active began at 80.546875px. Overview and Players retained reachable header actions in both engines. The laptop roster still has two existing Refresh controls. Review their purpose with the freshness owner.
- [Discard dialog](../../../../../admin/v2/src/components/AdminDialog.js). At 320px and doubled text the Keep editing button extended below 602px on a 568px screen. One concise explanation and a wrapping footer now keep both Keep editing and Discard changes visible. Keeping the edit preserves its value. Discard returns focus to the opener with no write.

### Mandatory wording review

Audit blob `f7312441f3d95979e677751abe0afaf23b68e28d` matches main from [#1132](https://github.com/kohnerbouchard-star/Student-Profile/pull/1132). The active [execution prompt](../../../../prompts/econovaria-frontend-redesign-execution-v1.md) retains the additional copy gate.

| State | What was verified |
| --- | --- |
| [Account privacy](../../../../../admin/v2/src/routes/players/PlayerRoutePresentation.js#L136) | Replaced the internal UUID and credential explanation with “Private sign-in details”. The roster explains what it hides and identifies the existing action. Only an active player can open it. The previous test fixture incorrectly simulated a successful reset for an inactive player. |
| [Selection and scope](../../../../../admin/v2/src/routes/players/PlayersRoute.js#L94) | “Sign-in details” gives the player, class and roster label. A long description can be read with the keyboard at doubled text. The editor checks the current account before submitting. |
| [ID and code](../../../../../admin/v2/src/routes/players/PlayerForms.js#L273) | ID-only changes preserve the code and existing sessions. Setting a code signs this player out of this class on every device. Hints remain available to assistive technology. Blank fields keep their values and both blank prompt for a change. |
| [Confirmation and recovery](../../../../../admin/v2/src/routes/players/PlayersController.js#L262) | The form distinguishes “Sign-in details updated”, “Sign-in details unchanged” and “Change unconfirmed”. A lost reply previously triggered “Player change was not saved”. The new result removes the fields and submit action from that review, explains how to check privately and allows Close without another write. |

The class scope and consequences follow the [scoped operation](../../../../../backend/supabase/functions/admin-api/playerAccessCodeResetOperation.ts#L15), [active-account check and two write paths](../../../../../backend/src/domains/players/api/playerAccessCodeResetHttpHandler.ts#L138) and [session revocation for this player and game](../../../../../backend/supabase/migrations/20260726094000_add_versioned_player_access_credentials_v2.sql#L125). The [mounted sign-in scenarios](../../../../../scripts/admin-v2-player-sign-in-browser-check.mjs) and [Players suite](../../../../../scripts/admin-v2-players-browser-smoke.mjs#L398) used intercepted replies. They covered permission-independent account status, blank validation, a masked code, ID-only update, conflict, cancellation, lost reply and focus return. They do not prove an actual hosted sign-in change or durable deduplication of a second request.

## Cross-role · FRD-303

On both application revisions, the local class chooser selected the assigned class and filtered 32 players. The selected borrower remained identified after the read-only drawer closed. A real teacher approval of ECO 200 reached the Player. One repayment of ECO 20 left ECO 180 outstanding. Each run verified one approval audit entry, 19 staff and six Player successful reads or actions and four denied scoped reads. The sign-in note was read only. The 320×568 Chromium phone, 820×1180 WebKit tablet and 1366×768 WebKit laptop all passed. The roster return screenshots match across builds at each width.

The isolated runs used synthetic identities, loopback handlers, PostgREST and disposable local PostgreSQL. They replayed 510 application SQL files with the documented provider exclusions and inert scheduler. All disposable servers stopped. No production service, hosted caller, password, actual student, scanner or physical device was used. No migration, API route, RPC, authority owner or release trigger changed.

## Verification and limits

- Both revisions passed Player verify, 507 Admin tests, 92 architecture checks, root npm test, backend typecheck, 81 Stock tests and backend smoke using the installed dependencies. The repository suite skipped its opt-in PostgreSQL reservation check. Both explicit isolated reservation runs passed all five tests. Docker’s local socket was unavailable. No SQL changed.
- Overview passed 54 checks with eight expected legacy exceptions and 26 captures on both. The [class picker](../../../../../scripts/admin-v2-game-lifecycle-browser-smoke.mjs) passed 46 dual-engine checks on both. Report-only WebKit warnings and the intentional denied request remain recorded. On the navigation revision Players passed 26 groups and 69 captures. Store, Marketplace, Banking, Loans, 50 Admin Market checks and 34 default lifecycle checks passed on the first joint revision.
- Initial concurrent runs had two WebKit timeouts in 279 Player tests, one phone Chronicle timeout in six Story tests, and Admin navigation and second-class timeouts. The two affected tablet files then passed 17/17 and Story passed 6/6 serially. A separate early Market run passed 74/75. Its WebKit case passed five repeats and the file passed 75/75. The 36 chart, 57 loan and nine review-guard checks passed. On the navigation revision the full Player matrix passed 279/279 in one run with two workers and no retries. Do not infer a single timing cause for the separate Player failures.
- No minimum browser or OS versions, physical device list or assistive configuration were supplied. Browser profiles and DOM assertions are separate from device acceptance. The browser checks leave protected staging and the full copy audit open.

## Local evidence identities

The local directories are beside the repository under `work/`. The offline gallery in `outputs/` contains the first joint source. It excludes the navigation follow-up. The hashes below allow the evidence to be checked independently of the git history.

| Receipt or manifest | Items | SHA-256 |
| --- | ---: | --- |
| `frd020-viewport-live-dec15/journeys.sha256` | 159 | `775bf5fc025c2e23dd91fab5258f0839d98484dc7a059c394c10d03bae9b81f0` |
| `frd020-viewport-live-dec15/installed-runtime.sha256` | 3129 | `7a63220460f5fca56cefb3d4903082e4559a681b80bdee71ab5a306a0da79c69` |
| `frd303-viewport-class-dec15/journeys.sha256` | 129 | `873122142f70ab2b7965832474b3ab078aba7b84da7c92ddb3a58c69c5316d80` |
| `frd303-viewport-class-dec15/installed-runtime.sha256` | 3129 | `7a63220460f5fca56cefb3d4903082e4559a681b80bdee71ab5a306a0da79c69` |
| `frd303-navigation-class-dec15/journeys.sha256` | 129 | `7bfb8736948a625482afd7f6e3af003a645e457330d9de1943288c4a887697ce` |
| `frd303-navigation-class-dec15/installed-runtime.sha256` | 3129 | `047c409ccc8a4c404aa1ba4b0feaca5974a4a3dfc1a2b40cb3204f181e9b393e` |
| `frd020-viewport-live-dec15/refusals.sha256` | 159 | `9ea3debf5fca54f70ef470e710ad0bf64d0450d249c08417c287cce790f101fd` |
| `frd020-viewport-live-dec15/comparison/helper-identity.sha256` | 24 | `b1708916968d17e71c97cd35dfa8bfb658cf1695d2042a836e80fe6a9ce4ca0e` |
| `frd020-viewport-test-dec15/mounted.sha256` | 46 | `2374e29dab0cb5deaa0faa6c365d796db845f4f49f8d0490d4dd0eb7013afffb` |
| `frd015-viewport-focus-dec15/exact/evidence.sha256` | 24 | `a4db25be299cc5d8c0aa116422cd6eed2b1da8bb10d0e488a28550357fed4d4d` |
| `frd300-viewport-story-dec15/story.sha256` | 61 | `e1e5f17fdcc8070393139467c11203e27b2c283ff07c0a5ee4656337da4466f3` |
| `Econovaria-Market-and-Overview-d6ef78622.html` | 1 | `ed82d571f7354d285063c3b07d8c496ef333c48c287c0e98874769df381c9215` |
| `frd015-viewport-gallery-dec15/gallery.sha256` | 10 | `7f5d7dcf898f63b46b95e419743e1ae1183de9009635ee198e95e53f13914f16` |
| `frd015-viewport-review-dec15/application.sha256` | 1189 | `b7b5e9cb02e5dfcd3d90d01fe4ab38bcd695ab159da32278dfaabb3623e5c4fa` |

## Integration and next action

At 15:56 KST, [main](https://github.com/kohnerbouchard-star/Student-Profile/commit/6728998b9c7f68f5cbdf1cacc4af155401e236fd) still had a successful [build](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/49474920434/job/152304043406), a pending [protected job](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/49474920434/job/152304292936) and a waiting [earlier job](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/49462709349/job/152264020170). [#1143](https://github.com/kohnerbouchard-star/Student-Profile/pull/1143) at `59ffc0b2f`, [#1144](https://github.com/kohnerbouchard-star/Student-Profile/pull/1144) at `8c39c7652` and [#1145](https://github.com/kohnerbouchard-star/Student-Profile/pull/1145) at `5a20f9d52` were drafts with 22, 14 and 24 successes respectively and one skipped workflow each. The Vercel lookup found no deployment matching main, the three draft heads or the joint application. A 16:08 KST recheck found the same job states and no matching deployment for main or either local build. The local commits were never pushed.

Keep the existing trigger and preserve the separate production ref `196b88e6dec9fc951ae0e690fe96057d67bf7bf5`. The complete Player client still needs the existing inventory and Roster checks. [First staging qualification](https://github.com/kohnerbouchard-star/Student-Profile/blob/6728998b9c7f68f5cbdf1cacc4af155401e236fd/docs/operations/release-pipeline.md#first-main-qualification) requires a matching integrated main candidate, independent custody, a signed restore result, enrolled fixtures and valid protected controls.

Next, exercise rapid Work → Chronicle activation with the first Contracts read still pending. Verify the route, selection and keyboard focus across handover. Independently qualify actual ID-only and code changes in disposable class sessions, including an inactive account, a denied class and a lost response.
