# Shared timed-services ownership

The existing `econovaria-autonomous-timed-services-v1` Cron job owns the shared Marketplace expiry and Player loan service loop. Its database timer uses one transaction-scoped lock and admits up to eight active, ready games in round-robin order. It stops admitting games once the 15-second admission window elapses. An individual game’s canonical operation can run beyond that window. Game lifecycle locks fence admission against pause and archive, and a later invocation can pick up after a locked game. Manufacturing uses its existing bounded runner and leases within the same entrypoint.

Each game’s Marketplace and loan operations are individually atomic. A failure returns null counters for that operation and rolls back its writes. The timer records the domain and SQLSTATE in the game-scoped audit log and retries the game in a later sweep. A subsequent success records recovery. Repeated failures with the same SQLSTATE share one open audit state. The caller’s database logs still record each failed attempt, including errors encountered while saving a status event.

Operations can read the latest `autonomous_timed_service_failed` or `autonomous_timed_service_recovered` system audit event per game and `target_type` (`marketplace_expiry` or `player_loan_service`) through an approved database observation path. Cron delivery timestamps track execution of the enclosing call. Confirm domain outcomes using the existing Marketplace, loan and manufacturing records. A disconnected or terminated backend rolls back unfinished work and releases the transaction lock. The next invocation resumes from the last committed cursor. Existing manufacturing leases remain subject to their own expiration and recovery rules.

## Qualification and release

- Scope: `AUDIT-20261217-03` / `FOLLOWUP-20261210-02` ([PR #1121](https://github.com/kohnerbouchard-star/Student-Profile/pull/1121)).
- The unpublished draft was appended as migration `20261217050906` without changing its SQL. The prior draft migration was absent from both hosted migration ledgers when checked. The existing Manufacturing Timer Disposable workflow exercises the normal Cron entry point, failure isolation, backlog rotation, independent sessions and lease recovery on disposable PostgreSQL.
- PostgreSQL exception blocks isolate a failed operation's changes, but successful work and the cursor still commit with the enclosing timer call. The 15-second limit controls admission of additional games, not how long an already admitted operation may run.
- This is a maintenance-class migration. Keep the existing release pipeline, scheduler identity and worker gates. A passing disposable run is not staging or production qualification.
