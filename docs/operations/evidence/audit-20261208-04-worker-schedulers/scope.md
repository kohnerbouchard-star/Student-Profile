# AUDIT-20261208-04 worker-schedulers

Task status `BLOCKED` while external caller ownership, runtime receipts and approved activation remain unresolved. The source-only correction is in [draft PR #1109](https://github.com/kohnerbouchard-star/Student-Profile/pull/1109), owner `feat/audit-20261208-04-worker-schedulers`, implementation commit `fb8c9fadb163e146c153d3b0d649dee7f586fd45`. Parent intake `AUDIT-20261208`.

`AUDIT-20261208-04`. Source-controlled staging-only systemd timers and an authenticated one-shot caller for Business operating periods and standard FX orders. The caller uses each deployed handler's existing authentication and a bound target, request and timeout. Daily FX fixing stays independently owned.

Read-only hosted inspection found no active target schedule or matching recent receipts in the available sources. External ownership remains unverified. The draft includes a forward lifecycle fence for standard FX so paused and archived games cannot receive new claims or settlement effects. Tests preserve committed receipt replay and expired-lease recovery after resume.

The pinned root suite, backend typecheck, backend smoke and the caller, authentication and Business worker suites passed. The isolated PostgreSQL FX regression passed against the real claim and transition SQL. Full native caller-to-due-work, owner recheck, staged receipts, independent Phase 15 migration approval and separate activation approval remain release gates.

A fresh hosted preflight found no eligible staged work, no configured FX verifier, and no applied lifecycle fence. The existing clean-staging workflow verifies evidence and holds apply. Deployed Business returned `500 internal_runner_secret_not_configured`. Deployed standard FX returned `401 invalid_scheduler_token` for the deliberately invalid probe. Seven pinned timer and caller tests passed, including a real loopback transport test with the required signed empty POST. The staging units need a named Operations host. Both recurring timers remain inactive.

[Exact-head verification](https://github.com/kohnerbouchard-star/Student-Profile/pull/1109/checks) and applicable staged evidence remain required.
