# Business periods and standard FX settlement schedulers

Audit intake `AUDIT-20261208`, task `AUDIT-20261208-04`. The proposed accountable owner is a single Operations-managed external scheduler deployment per environment with one job per responsibility. The proposal is inactive. The repository contains no automated installation or activation path.

## Hosted observations on 2026-12-08 UTC

| Environment | Business operating periods | Standard FX order settlement |
| --- | --- | --- |
| ECON SIM production, `cgiukdjwicykrmtkhudh` | No matching installed Cron job or direct reference in a scheduled SQL wrapper. Three due clocks for active businesses in active games, zero retained claim attempts and zero close receipts. | No matching installed Cron job or direct reference in a scheduled SQL wrapper. Zero standard orders and settlement receipts. The named database verifier and corresponding Vault record are absent. |
| ECON SIM STAGING CLEAN, `hyagywlfurjjscsfxhkr` | No matching installed Cron job or direct reference in a scheduled SQL wrapper. Zero due active clocks, retained claim attempts and close receipts. | No matching installed Cron job or direct reference in a scheduled SQL wrapper. Zero standard orders and settlement receipts. The named database verifier and corresponding Vault record are absent. |

The hosted PostgreSQL inventory showed 13 active jobs in production and six disabled jobs in staging. Both reported `cron.timezone=GMT` and database timezone UTC. The production minute-based autonomous-services job invoked `run_due_autonomous_timed_services_v1`, with 10,080 successful Cron runs in the preceding seven days. Hourly macro progression invoked `run_due_country_economic_snapshot_progression_v1`, with 168 successful runs. Neither routine directly references the target workers. Cron completion records the Cron command, which can enqueue asynchronous HTTP without establishing the Edge or economic outcome.

Targeted Supabase gateway log queries found no matching worker endpoints or direct claim RPCs in the preceding 24 hours in either environment, the prior production 24-hour window, or the staging deployment-day window starting 2026-12-02 21:00 UTC. The retained function-log query also returned no matching worker entries in the preceding 24 hours. These negative log results have limited coverage and cannot prove that no external caller exists. The Econovaria production and clean staging Vercel projects returned no matching grouped worker logs over the most recent 45 minutes. Longer Vercel reads were unavailable under the plan’s log retention. The team's project metadata did not expose a Cron inventory. The source `vercel.json` declares no Cron. GitHub reported no scheduled runs against the audited baseline, and the repository references to the Business worker in release workflows are deployment inventory or unauthenticated security probes. Operations must confirm external account and scheduler ownership before installation.

### Served source

The listed Edge deployments are active with gateway JWT verification disabled. The downloaded entrypoint, handler, worker service, and repository for each target matched the files at audit baseline `580203930b6dca0453cc90bef41c8b18a33f5f44` in both projects, ignoring the final newline. The bundle digests identify the deployments. The precise deployment Git commits remain unverified.

| Environment | Function | Version and last update UTC | Served bundle SHA-256 |
| --- | --- | --- | --- |
| Production | Business | v2, 2026-09-21 04:12:26 | `591c39dedb7a21bb9b407640f35ba857e5667e7f6246f3bf26316086a3fe0a97` |
| Production | Standard FX | v2, 2026-09-21 04:12:26 | `9c43ef05a1264e65f22313e3d670c985e1afd2de2250818e5cb6b7eaf5de57aa` |
| Clean staging | Business | v9, 2026-12-02 22:10:37 | `9559d37f3598888f51abd4eb05d6e8616e69b9034d526b9b4278ebb7d1b809b2` |
| Clean staging | Standard FX | v9, 2026-12-02 21:14:17 | `45c8c60056394f5f24fe110a38581c0cd69ba4af43808de02deb5a515da29d87` |

## Proposed caller and execution rules

The [scheduler manifest](../../ops/worker-schedulers/economy-workers-v1.json) supplies the two job keys, UTC cadence, fixed paths, timeout and receipt counters. A single accountable Operations controller consumes these job keys and cadence after protected approval. Configure at most one live invocation per job and target. The [caller](../../scripts/run-economy-worker-tick.mjs) issues one empty-body POST with a 45-second deadline. It rejects redirects, reports only approved aggregate counters, and exits nonzero on transport errors, malformed success, or any non-2xx response. The supported hosted origins use the [release target contract](../../scripts/release-target/contract.mjs). The disposable target requires an explicit loopback origin and port. The caller takes no game, player, period or order selection.

| Concern | Business operating periods | Standard FX order settlement |
| --- | --- | --- |
| Caller | `business-operating-periods`, proposed once per UTC minute. | `standard-fx-settlement`, proposed once per UTC minute. |
| Authentication | Supply the target publishable key as `apikey` and use the existing signed internal-runner protocol. The runtime reads `STOCK_MARKET_RUNNER_SECRET` and claims the signed nonce through `claim_internal_runner_nonce_v2`. The caller creates a fresh nonce per tick and sends no raw runner secret. | Send the target scheduler token as `x-econovaria-scheduler-token` from `ECONOVARIA_FX_SCHEDULER_TOKEN`. The handler hashes it and uses `verify_runtime_scheduler_token_v1` with `econovaria-fx-runtime-scheduler-v1`. The target's named verifier needs separately approved provisioning. |
| Scope and bounds | Global across active games, with due work for active, restructuring, or distressed businesses. The worker caps payroll recovery, tax recovery, clock provisioning and new period claims at 25 each per invocation. | Global across eligible active games and includes both Player and Business standard orders. Claims at most 25 orders at a time with a 300-second lease. |
| Leases and idempotency | Oldest due clocks first. Row locks skip simultaneous claims. Each claim uses its game’s policy lease, 300 seconds by default and allowed from 30 to 900. Close retries identify the claim. Unique period and receipt identities prevent another attempt from duplicating payroll, tax, or transfers. Failed closes attempt lease release. | Due pending orders and expired claims can receive new leases. Settlement and terminal failure require a valid lease. Existing order and settlement receipt identities make replay safe. Retryable failures leave the order eligible after lease expiry. |
| Missed ticks, pause and recovery | A later tick rechecks due clocks, recovers eligible liabilities, and processes a bounded backlog. Closing a missed period advances from its recorded due boundary. Paused and archived games are fenced. | A later tick finds due pending or expired work in due order. Paused and archived games are fenced. Disabling the caller leaves the database responsible for existing reservations and lease recovery. |

The daily FX fixing configurator in `20260825223806_canonical_fx_authority_v1.sql` schedules the separate `fx-orchestrator` endpoint when explicitly invoked. Both hosted projects had zero rows for its named Cron, verifier, Vault metadata, and canonical FX fixings during this audit. That configurator only accepts the fixing endpoint and cannot install standard settlement. Provisioning the standard worker's authentication needs release review independently of activating daily fixing.

The audited standard-order database commands lacked an active-game fence. The [forward migration](../../backend/supabase/migrations/20261208005833_fence_standard_fx_worker_game_lifecycle_v1.sql) filters inactive games from the claim and holds a compatible game-row lock through lease writes. New settlement and terminal failure require an active-game lock before posting or releasing funds. Durable terminal replays retain their prior behavior. A lease spanning a pause remains subject to its original expiration and can be recovered after resumption. This migration is an activation prerequisite and was not applied to either hosted project during the audit.

## Qualification and activation

1. Recheck current hosted Cron jobs, scheduled wrappers, external automation accounts, and recent target receipts for the selected environment. Record the accountable operator and unique caller, exact repository commit and bundle hashes, environment, and approved configuration before installing anything. Pause the proposed activation if an incumbent is discovered until Operations reconciles ownership.
2. Replay the database in a disposable stack and serve the exact worker source there. Provide disposable credentials to the worker and caller through the environment. Seed a due Business clock and a due standard FX order with valid reserved funding using the normal database fixtures and command paths. Seed an inactive-game counterpart for each. The existing [Business database acceptance](../../scripts/business-store-sales-convergence-database.mjs) and [Banking FX SQL fixtures](../../scripts/banking-fx-database-acceptance.sql) are starting points for preparing and checking these cases.
3. Run each caller entrypoint against the disposable stack and record its sanitized receipt. Verify the Business clock advances exactly once with one close receipt, payroll and tax evidence. Verify the standard order reaches one settlement receipt with authoritative journal posting and reservation disposition. Repeat, overlap, pause and resume the invocations, expire a lease, and simulate missed ticks so both workloads demonstrate bounded recovery and preserve game isolation. A successful HTTP response with no due work cannot satisfy this gate.
4. Obtain staging qualification and protected approval under the [production change control](production-change-control.md), using an authorized method for the target’s authentication configuration. Activate at most one approved caller per responsibility and verify a real hosted invocation and due outcome using safe receipt counts. No live worker invocation or schedule modification was performed for this tranche.
5. To roll back, disable the external timer for the affected job and retain the successful economic receipts. Inspect leases and due work, then resume the single owner at the reviewed cadence after correction. Do not reverse ledger entries or rerun missed POSTs as a rollback mechanism.

```sh
node scripts/run-economy-worker-tick.mjs business-operating-periods disposable
node scripts/run-economy-worker-tick.mjs standard-fx-settlement disposable
npm run test:economy-worker-ticks
```

The command tests use the actual authentication validators and worker handlers with disposable transport and repository doubles. They cover the caller contract, nonce replay, wrong FX credentials, repeat invocations, strict target binding and redacted failures. Authenticated hosted execution, PostgreSQL-backed caller integration and per-environment activation remain unverified.

The [disposable PostgreSQL acceptance harness](../../scripts/economy-workers-disposable-acceptance.mjs) runs the same caller and authenticating handlers against the actual PostgREST repositories. It requires a fresh migration-replayed Supabase project named `econovaria-worker-schedulers-<six lowercase alphanumeric characters>` and verifies that the supplied loopback origin serves that container's database before signing or settling any work. Supply its disposable service key through `TASK4_SUPABASE_SERVICE_KEY`.

```sh
node --experimental-transform-types scripts/economy-workers-disposable-acceptance.mjs \
  "$disposable_container" "$disposable_origin"
```
