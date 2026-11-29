# Econovaria staging cutover coordinator

Review candidate, not installed. Pins existing staging, the exact 15-file source, and the observed 468-row predecessor digest. It does not read live credentials, open a network connection, change the original migrations, issue native approval, or replace the reusable release workflow.

`node --test coordinate.test.mjs` runs the fixture through preflight, durable single attempt, pause, settlement, one apply, independent terminal outcome, and distinct commit/abort reopening. An unknown outcome stays held; a lost response never causes a second apply. No path rearms cleanup. An aborted operation is not reported as a migrated database.

## Remaining service wiring before an actual run

1. Read protected approval, exact maintenance window and reversible restore readiness from the existing staging control plane before any pause. Persist one attempt ID in a trusted journal.
2. Implement the real pause and inspection service methods. Verify the active staging Staff endpoint admission cutoff, positive settlement for prior Auth and R2 requests, the Campaign drain, and the no-apply reopen conditions. Do not turn empty logs or zero tracked requests into an authorization.
3. Invoke the unchanged guarded renderer once through its protected writer identity; verify the terminal outcome independently from the exact database ledger and recovery seal. Verify reopening of only the original paused components while leaving cleanup disarmed. The existing verification-only issuer must remain fail-closed until these real service methods and recovery paths are installed.

The 11 tests exercise the coordinator with fixtures; they do not prove hosted providers, grant a write, or rerun the 15 SQL bodies. The independently completed guarded SQL rehearsal is GitHub run 45904364138.

The proposed GitHub workflow is deliberately review-only. It has no staging
environment, deployment credential, push trigger, or write action. Hosting it
on the protected candidate branch does not register a manual workflow on main
or approve a migration. Keep the existing signed package and the request for
this one-off 15-file migration distinct.

The read-only observer passed against the actual staging predecessor and
GitHub reviewer policy while refusing the missing main workflow and uninstalled
writer controls. Tests: `node --test *.test.mjs` (13). The provider and live
writer checks must be implemented and qualified before converting the review
workflow to an operational one.

The exact source handoff is checked by `source-integration.mjs` against immutable
Campaign and migration Git snapshots. It verifies the install/inverse blobs and
all 15 migration bodies, plus the expected Campaign drain, writer checks and
transaction seals. It explicitly reports that the existing verifier has not issued
live writer authority. It does not render production SQL, connect to Supabase,
or turn successful source verification into permission to pause or apply.
