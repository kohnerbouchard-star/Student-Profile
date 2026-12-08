# AUDIT-20261208-03 timed-manufacturing

Status `IMPLEMENTED_NOT_MERGED` in [draft PR #1112](https://github.com/kohnerbouchard-star/Student-Profile/pull/1112), owner `feat/audit-20261208-03-manufacturing`, implementation commit `b1f8d01aa0e483d4ea6a6593954822cb3f9d6f81`. Parent intake `AUDIT-20261208`.

`AUDIT-20261208-03`. The existing autonomous timed-services DB entry point calls a bounded manufacturing owner. It advances active and ready games, leases due work, completes through the canonical Inventory poster, and applies existing recovery and exhaustion rules. The source changes no Cron job, cadence, Player route, or Crafting lifecycle.

Read-only hosted inspection tied the production every-minute DB caller to exact current-main source and 10,080 successful seven-day tick receipts. Clean staging's equivalent caller is inactive. Those receipts are for the prior source and have no manufacturing result. Two native disposable migration replays and lint ran. A fixture-only correction addresses a pre-existing labor-intent collision on distinct identically shaped starts. The final native scheduler-path fixture and separate-session test are pending because the local Docker daemon stopped responding. Independent Phase 15 suffix approval is a release gate.

The PR-only Manufacturing Timer Disposable workflow replays the reviewed source into its own PostgreSQL stack on a Linux runner. It calls the production timed-services function, checks the authoritative Player job read and finished stock, and runs independent `psql` sessions. It uses a loopback connection and an exact PR commit, with sanitized native proof retained by the check. This qualification does not use or change hosted staging.

[Exact-head verification](https://github.com/kohnerbouchard-star/Student-Profile/pull/1112/checks) and applicable staged evidence remain required.
