# Economic worker observation

Use this read-only snapshot with an approved database connection to observe Business operating periods, standard FX settlement and manufacturing. The connection must already be bound to the intended environment and use verify-full TLS. The query returns a single JSON object with aggregate counts and timestamps.

```sh
psql -X -w -qAt -v ON_ERROR_STOP=1 -f ops/worker-schedulers/economy-worker-observation.sql
```

The newest economic outcomes come from completed period-close receipts, settlements of standard FX orders, and manufacturing jobs completed with consumed resources. The oldest outstanding due timestamp retains the original economic deadline while the work is leased or waiting to retry. The snapshot reports overdue work after five minutes and flags a recorded failure in the past 24 hours when no later successful outcome exists. A newer success leaves the earlier failure timestamp visible for investigation. Paused games are excluded from the due-work counts. Manufacturing also requires the game to be ready.

`idle_unverified` means the reported queues contain no due work and no recent unresolved failure. Confirm healthy idle operation with a fresh successful, zero-work receipt from the accountable caller. A missing caller receipt leaves liveness unknown. For manufacturing, the autonomous-services Cron result records the enclosing call and cannot establish whether its separately caught manufacturing phase succeeded. An emitted work error can also precede a durable failure record, so keep the caller failure stream alongside the database snapshot.

Compare `dueCount` and `oldestDueAt` across samples from the same target to observe backlog drain after a restart. An active lease or a retry wait is still outstanding work. The snapshot covers existing operating-period clocks, standard FX orders and manufacturing jobs. Business clock provisioning and payroll or tax liability recovery remain separate signals in the existing Business caller receipt.
