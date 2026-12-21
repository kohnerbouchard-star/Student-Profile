# Protected production Loan/purge cutover

**Historical procedure.** The dedicated workflow was retired. Do not execute
the steps below or use their receipts to authorize another release. Follow
the [current release runbook](release-pipeline.md#one-release-owner) for
qualification, deployment and compatible recovery.

Qualification is read-only against the database and bundles both the reviewed replacement and captured v30 rollback without deployment. Apply uses the exact successful qualification run on the current main commit and the production environment. No push triggers production.

The immutable first two SQL files ran populated isolated purge tests: [IPO](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/37233788403/job/111528851188) and [Market](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/37233788331/job/111528775484), both with comparison-game isolation through final cursor 207. Staging v5 independently deleted exactly two synthetic R2 objects in its reviewed prefix, leaving the unrelated control in place; all temporary test privileges were removed.

Apply holds the existing schedule, checks the request queue and disarmed state, waits beyond the worker lifetime, and deploys the exact tested replacement. The identity and graph migrations commit together; the final three run individually in order. The schedule only resumes after verifying all five, the new graph and binding, and the worker receipt. Check the next scheduled response after resume.

If any step fails after the hold, do not retry blindly or resume. Check the exact ledger, graph and installed worker. Only restore the v30 source while the legacy 456 graph remains; when 460 has committed, keep the 460 worker and repair forward. Never arm cleanup or create a production purge request to test this release.
