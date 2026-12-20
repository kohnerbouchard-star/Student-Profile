# Campaign production cutover

**Historical procedure.** The dedicated workflow was retired. Do not execute
the steps below or use their receipts to authorize another release. Follow
the [current release runbook](release-pipeline.md#one-release-owner) for
qualification, deployment and compatible recovery.

Only Campaign is in scope. The existing [protected production preflight](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/47026950839) verified the exact current v1 database and deployed v9 worker. The signed clean-staging run returned HTTP 200 with no eligible commands and cleaned up its test credential. The [disposable worker CI](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/46526161226) covers behavior that the empty staging run cannot.

1. On `main`, run **Campaign Production Cutover** using the default **qualify-bundles**. It must compile both pinned worker payloads with Supabase's `bundleOnly=1` mode and verify v9 remains active. That mode does not install a function or write to Postgres. The rollback payload uses only Git blobs matching the exact formerly exported production source; those blobs must be available in the checkout or the run stops before pausing anything.
2. Once bundle qualification is green and the Campaign window is approved, run **apply-campaign**, supply the successful bundle qualification run ID for the same `main` commit, and enter `CAMPAIGN 20261009000000 PRODUCTION`. It repeats preflight, then pauses only the named Campaign scheduler, verifies Cron/HTTP dispatch quiet, waits out the worker lifetime and installs the verified replacement while the schedule remains held. The atomic SQL writes the canonical migration ID with its source pin and checks the live worker again before resuming.
3. Verify function logs on the exact Campaign pathname after the recorded resume time. Expect an HTTP 200 on the new version and no stale v9 invocation. Also check the exact ledger ID and eligible effect outcomes independently. No Vercel, Auth, R2, or other schedule change is part of this run.

If anything fails after the hold starts, **do not rerun or re-enable the scheduler blindly**. Check the schedule, exact deployed version and canonical ledger first. If the SQL did not commit, restore the verified v9 source before resuming only if the old v1 schema is intact. If SQL did commit, do not reintroduce v1; fix forward with the qualified v2 worker. The workflow does not automatically run a rollback against uncertain hosted state.

References: [Supabase function deploy and bundle-only mode](https://supabase.com/changelog/33720-deploy-and-update-edge-functions-using-the-management-api) and [worker limits](https://supabase.com/docs/guides/functions/limits).
