# Switching tabs during sign-out and changing classes during Market recovery

16 December 2026. Local integration branch `feat/econovaria-frontend-redesign-freshness-20261210`, parent `074852af33ce90925a3767c64c61cc7bea257705`, tested source `5370b8412a03764f77941e896096e097a324fe15`, tree `5f20d1a82cd79171c2faa263cb7031b59bf26469`. No database, public API, release workflow or scheduler change. Keep the [consolidation checkpoint](github-consolidation-dec16.md) and earlier hosted evidence limits in force.

## FRD-013 and FRD-016

The [class-entry test](../../../../../scripts/admin-v2-class-entry-browser-smoke.mjs) found two issues on the phone. When access was confirmed after a retry, the page behind Notifications became interactive. When returning to a tab during sign-out, the class check instead treated a pending request as session expiry.

The [return guard](../../../../../admin/v2/src/main.js) now joins the existing [dialog stack](../../../../../admin/v2/src/components/dom.js). The underlying class must stay inactive until Notifications closes. The teacher’s unsaved Present reward of 7.25 must remain editable. A temporary access failure must still allow keyboard retry.

The [session manager](../../../../../admin/auth-session-manager.js) tells the console immediately when sign-out begins. The console retires the private view. The existing sign-out handler chooses the destination when the server responds. “Signing out…” describes the wait. A confirmed reply shows the signed-out message. A failed or timed-out reply warns that sign-out could not be confirmed. The fixture checks exactly one logout and no extra session check on return. The ten-second limit uses the browser’s AbortSignal timeout where available. Older browser support remains unqualified.

## FRD-012 and FRD-020

The [installed Market scenario](../../../../../player-terminal/tests/browser/player-market-value-meaning.spec.mjs) holds the directory request after a Sale price refusal, simulates connectivity loss, replaces the Player and class, reconnects and interrupts the old read after the new trader enters a quantity of seven. Check that the quantity, focus and unobscured input survive, the previous account and price warning do not reappear, and no additional order is submitted. The initial test missed the intercepted request. Holding the directory read in the existing fixture made the ordering observable. The existing runtime passed without a Player implementation change.

## Verification and handoff

Local only. Chromium at 320 × 568 and 1366 × 768 and touch WebKit at 768 × 1024 passed 99 Admin class-entry cases and 45 selected installed Market cases, including history refresh during review. The Admin rehearsal below independently passed the same 99 cases. Sign-out timeout used a real ten-second wait. No hosted staging result is implied.

All ten local checks passed at the tested source. These covered the runtime health contract, Player logout revocation, Player verify, backend type checks, Stock asset and trade tests, backend smoke, isolated reservations, Admin v2, architecture and repository tests. The separate Admin session manager smoke also passed.

[PR #1143](https://github.com/kohnerbouchard-star/Student-Profile/pull/1143) merged from `7aaac93ea131c9b6a51b7df197172e189c4cf7dd` into main at `0bdd8608229108b145517d58fde07af16b0baa5b` with 52 successes and five skips after promotion. [Stock #1144](https://github.com/kohnerbouchard-star/Student-Profile/pull/1144) was reconciled at `6d3aad80520dc6ff9158535a3d8529747b12a587`. Only the Roster binding conflicted. The scoped path check, 75 Stock tests, clean runtime comparison and secret scan passed. At this checkpoint its new GitHub checks are pending. Reconcile [Overview #1145](https://github.com/kohnerbouchard-star/Student-Profile/pull/1145) after Stock and repeat all applicable checks. Keep staging and production qualification separate.

The [copy audit](../../../../roadmaps/econovaria-frontend-redesign-ui-text-audit-v1.md) at `f7312441f3d95979e677751abe0afaf23b68e28d` and [execution prompt](../../../../prompts/econovaria-frontend-redesign-execution-v1.md) at `bd8937e2ca7628888df12067293c213eb08afe44` apply. Confirm sign-out and warning announcements with assistive technology and real background suspension before release. Browser events and responses here are controlled local fixtures. Cross-role evidence remains the separate earlier isolated Roster trial.

The 14-file Admin follow-up `Econovaria-Admin-return-signout.patch` has SHA-256 `e57809ff066c2a7bd2cd404a600708d69c3c744393e8a2693a4e17e5280b01f6`. It applied from the three-owner rehearsal tree `e9ec78644fea11cc54957b2895ffb64e925f4034` to `e79053dedfc9aab7b55706d8aacd6414796522ae`. This provisional tree still needs a real Roster binding after integration. The cumulative Player patch `Econovaria-Player-retry-handoff.patch` has SHA-256 `8511172ef14ea1bedfe18cd47293d09e028569970b2d309affc5b2a9db34c434` and exactly reproduced the Player subtree from `72bf5ca687d16050b369e51d2d760600fb31149f`. It needs the existing downstream Market client changes before it can apply to the three-owner rehearsal. Both packages remain separate from the three PRs.
