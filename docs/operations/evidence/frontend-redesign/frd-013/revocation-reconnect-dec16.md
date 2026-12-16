# Class access after retry and Market recovery on reconnect

16 December 2026. Local branch `feat/econovaria-frontend-redesign-freshness-20261210`, parent `b2c740d3aef35c9170fdd0514f886d5b5e37a8ea`. Application `6e4228f397e3d38ca7c742f88cdd82ecd71eee4a`, tree `3cd8ec0aa72523c41d45c26d178090a85ab90989`. No API, database, release or scheduler changes.

## FRD-013 and FRD-016

The [class-entry fixture](../../../../../scripts/admin-v2-class-entry-browser-smoke.mjs) opens Settings, types 7.25 in Present reward and opens Notifications. A returning teacher receives a temporary failure and retries by keyboard. The second bootstrap removes a permission for that game. The existing guard discards the draft and drawer without writing, removes the previous composition root, focuses “Back to games” and returns focus to the game list. When permissions are unchanged the edit remains available. The phone rendering showed “Your access changed. Choose your game again.” above the focused control.

## FRD-012, FRD-016 and FRD-020

The [installed Sale scenario](../../../../../player-terminal/tests/browser/player-market-value-meaning.spec.mjs) holds a price read after a server refusal, simulates offline and online events in the same class, interrupts the held response and keeps subsequent reads temporarily unavailable. The initial test incorrectly assumed automatic recovery. After allowing for the existing two transport retries, six directory requests exposed competing refreshes. Suppressing the duplicate reconnect alone still allowed the poll to replace the retry control during a tap.

The [lifecycle](../../../../../player-terminal/src/core/player-terminal-lifecycle.js) tracks the current single-resource Market request. The [live controller](../../../../../player-terminal/src/realtime/player-invalidation-controller.js) leaves it in charge during reconnect and applies a minimum delay after a failed price read. An initial attempt restarted an old wait on session replacement. Keeping the identity of the previously observed status while clearing the timer corrected that regression. [Freshness tests](../../../../../player-terminal/tests/realtime-freshness.mjs) require independent portfolio updates, real Market invalidation, server wait expiry and session turnover.

The [terminal](../../../../../player-terminal/src/app.js) previously encouraged retrying pending actions. The [recovery notice](../../../../../player-terminal/src/recovery/player-recovery-controller.js) also implied all actions were available. Both now ask the Player to check the result. The [offline purchase check](../../../../../player-terminal/tests/browser/player-recovery-states.spec.mjs) uses browser offline mode. The Market test requires three bounded directory reads, one explicit successful read, a retained quantity of 100, a fresh review at NRC 0.0051 for NRC 0.51 and no second Sale submission.

## Evidence boundaries

Chromium phone 320 × 568, touch WebKit tablet 768 × 1024 and Chromium laptop 1366 × 768 passed 102 Admin class-entry scenarios and 69 selected Player browser scenarios. The isolated Admin files also passed 102 class-entry cases and the account controls tests. Browser results used controlled local fixtures.

All ten local groups passed. They covered runtime health, logout, Player verify, backend type checks, Stock, backend smoke, disposable reservations, Admin v2, architecture and repository tests.

The [copy audit](../../../../roadmaps/econovaria-frontend-redesign-ui-text-audit-v1.md) at `f7312441f3d95979e677751abe0afaf23b68e28d` and [prompt](../../../../prompts/econovaria-frontend-redesign-execution-v1.md) at `bd8937e2ca7628888df12067293c213eb08afe44` remain in force. Check assistive announcements and physical network loss before closure.

Two patches apply separately to main `8485d0b620891ec1bf844750c64d4180aac5d8fb`. The Admin patch `Econovaria-Admin-return-revoked.patch` (SHA-256 `f5fc5b40de868f31badfe2718ad5095d907db0f5b19c13cbc82a94e4e754ba76`) produces tree `7b9db60f78801edc42507e653c91453bb64b7f6a`. The smaller `Econovaria-Player-reconnect-copy.patch` (SHA-256 `97757d18ae9c79a3555f758495a1196a639bec459be80eceb0928bfd1adf2db6`) produces tree `826ea04867c412e76aa50d9637b67e591879d5ae`. It covers wording and the recovery test only. It passed 12 isolated browser cases. The full Market change needs the downstream lifecycle, live controller and Market client integrated together. Both candidates need a current Roster binding and normal PR checks.

[Main release CI](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/49721542149) passed. [Staging](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/49721542089) built that main revision and was pending at the protected deployment step when checked. Neither local candidate is part of that build. Preserve [previous evidence](return-during-signout-dec16.md), including the distinction between isolated cross-role checks and hosted qualification.
