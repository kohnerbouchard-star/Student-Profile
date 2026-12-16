# Game lists and Sale handoff

16 December 2026, Asia/Seoul · [Master](../../../../roadmaps/econovaria-frontend-redesign-master-v1.md) · [Previous checkpoint and isolated database results](class-entry-and-buy-handoff-dec16.md)

Local branch `feat/econovaria-frontend-redesign-freshness-20261210` from `3e0c596a9bca0ecd2acb0736ceb0e95efd0e5959`. Application `389b76f85340d0c0f96c717d4ae038881e95af07`, tree `d643f2e4e483232e4ee427b9f89f6d37e5bb75f7`. Browser harness `c313c333ccea2196e7df269d1beec2bb581a12a7`, tree `465073caf26f8ec9a7f0ea0398d9713cfdd58e2e`. Only the Admin test changed between these sources. [UI text audit](../../../../roadmaps/econovaria-frontend-redesign-ui-text-audit-v1.md) blob `f7312441f3d95979e677751abe0afaf23b68e28d` remains mandatory. No API, RPC, route, migration, release or production change.

## FRD-013/016 · Admin

The previous chooser overlapped seven long game names at phone width. Next kept focus when the selected page changed. In `frontend/src/core/login-game-selection.js` paging now resets only the list scroll and focuses its first game. In `frontend/src/styles/admin-mfa.css` each row grows to fit its name and status. A first attempt let the list push the footer below the phone viewport. The final layout constrains the list inside the 336 px chooser and keeps paging and creation controls outside its scroll area.

In `frontend/src/core/login.js` an absent game list after successful password sign-in used to look like an empty class list. Now the form clears the password, focuses email and says “We couldn’t load your games. Sign in again.” No local session is saved. A confirmed empty list still offers game creation. This change checks browser state only.

`scripts/admin-v2-class-entry-browser-smoke.mjs` passed 45 cases across Chromium 147.0.7727.15 at 320 × 568 and 1366 × 768 and WebKit 26.4 at 768 × 1024. Enter moved between pages in both directions. Every row was keyboard reachable, including offscreen games. Plain Tab skipped buttons in this macOS WebKit configuration. Option–Tab reached each row. Chromium used Tab. Checked row containment, focus, visible footer and error text with controlled replies. Classroom keyboard settings and screen readers remain open.

## FRD-012/020 · Player

`player-terminal/tests/browser/player-market-value-meaning.spec.mjs` passed 30 cases, ten per width. Twelve cover a successful or denied Buy or Sale response after class replacement. For Sale the student completes the initial Buy, opens the Sale review, checks price, proceeds and destination, and submits once. A different student then enters 7 before release of the held response. Tap or click, focus, viewport intersection and hit testing protect the new draft. Neither old receipt nor denial replaces it. The request sequence remains one quote, one Buy settlement and one Sale settlement. The other 18 cases cover sub-cent trade reviews and receipts, chart refresh during review and session retirement.

These are installed browser checks with controlled HTTP. The earlier isolated Buy and real teacher code change stand separately. Database-backed Sale handoff, access-code operation receipt DEP-27 and hosted acceptance are open. No new settled Sale is claimed.

## Verification and handoff

All ten local groups passed on the application source. These covered runtime contracts, logout, Player verify, backend typecheck, 81 Stock tests, backend smoke, disposable reservation tests, 508 Admin tests, architecture and repository tests. The repository command skipped the PostgreSQL reservation case. The separate disposable suite passed all five. The staff onboarding contracts passed 12 cases. The browser harness revision only selects the platform keyboard shortcut. The final local gallery `outputs/Econovaria-Game-Lists-Sales-c313c333c.html` passed 21 image, caption and width checks plus zoom. SHA-256 `de37dfbf724f9d876fa2192470dd9e4b47f11dfa0cf0adee6d8e677d9c986873`. Logs and captures are in `work/frd013-paging-sale-dec16`.

The updated 14-file Admin package uses the [previous review base](class-entry-and-buy-handoff-dec16.md) with #1145 plus #1143 login. That launcher needed a chooser-only phone rule. The first extraction also missed the missing-list guard. Restoring it passed the same 45 cases and six targeted contracts. Local `outputs/Econovaria-Admin-paging-entry.patch` SHA-256 `ee08b352264718d06a719376c2750783bda8adda8b36fb86045bd18a130efedf` reapplied in a temporary index from tree `2b4e0dce80384756e8a37a91e3f65ed7f901bb9c` to `77c6fca5d15524da45e1fc624dd4a1df76a481f0`. Reconcile scope, renew the pin and run all checks on the accepted base before submission.

Main remains `6728998b9c7f68f5cbdf1cacc4af155401e236fd`. [#1143](https://github.com/kohnerbouchard-star/Student-Profile/pull/1143) at `e40ac279c` has no submitted review. [Protected staging](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/49474920434/job/152304292936) was waiting on main. Keep the review draft under CONTRIBUTING. [#1144](https://github.com/kohnerbouchard-star/Student-Profile/pull/1144) at `7c7e6dd27` precedes the dependent Stock client. [#1145](https://github.com/kohnerbouchard-star/Student-Profile/pull/1145) at `69685b8d5` keeps Overview. No remote scope change. Next check return to a later-page class after denial and verify Sale effects before and after session replacement in the isolated database.
