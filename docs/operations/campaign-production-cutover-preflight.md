# Campaign production cutover: protected preflight

**Historical procedure.** The dedicated workflow was retired. Do not execute
the steps below or use their receipts to authorize another release. Follow
the [current release runbook](release-pipeline.md#one-release-owner) for
qualification, deployment and compatible recovery.

The Campaign SQL and replacement worker must ship together. Do not run the retired staging release or push all outstanding migrations. The new workflow is read-only, has no push or PR trigger, and requires the protected production environment. It tests the database session, management-token inventory access and exact current Campaign baseline without pausing jobs or executing DDL.

1. Run **Campaign Production Preflight** from main and confirm its protected job passes, including the live worker fingerprint. Fix missing production environment inputs rather than using personal credentials. The shared release workflow still points at the retired staging project.
2. Before a separate write run, confirm a current clean-staging smoke with the exact worker and Campaign SQL, preserve rollback artifacts for the old SQL and worker, and agree on the scheduled release window. [Pinned worker rehearsal](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/46526161226) is isolated, not hosted acceptance.
3. In the write window, positively hold and drain only Campaign scheduling before changing the worker or SQL. Empty processing rows are a snapshot, not a drain receipt. Record migration `20261009000000` with its canonical identity in the same transaction as the SQL. Confirm exact deployed worker, v2 service-role-only routines, and no stale dispatch before resuming and observing a successful scheduled invocation.

This preflight does not implement or authorize the write run. It does not touch staging, production data, migration history, other workers, Vercel, or credentials. Leave the existing Campaign scheduler alone until the write path and rollback are verified.
