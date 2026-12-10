# Econovaria December production cutover

Roadmap `FOLLOWUP-20261210-00`. The owner approved the scope of the merged release on 2026-12-10. The current decision is **held**. Record independent review, recovery, exact staging acceptance and a maintenance window before any production change.

## Candidate and targets

| Item | Observed identity |
| --- | --- |
| Frozen application commit | `c4caaef8150196cf58f1c044bfff34b9c06e4b64` |
| Frozen Git tree | `cfb09eb5f47f5d75050b4ca39b2ebac271ee514b` |
| Clean staging | Supabase `hyagywlfurjjscsfxhkr`, Vercel `prj_QPRd2543XxG322QQPc0ldpZ4egNY` |
| Production | Supabase `cgiukdjwicykrmtkhudh`, Vercel `prj_xdyYj6NclqUD8XwTrXX6ueXJseV9` |
| Candidate Preview | `dpl_8rCRW7yaZ7a6vmEUGxHbA9GsfVz8`, Ready, Preview, exact Git SHA. [Vercel deployment](https://vercel.com/econovaria/econovaria-staging-clean/8rCRW7yaZ7a6vmEUGxHbA9GsfVz8) |
| Baseline production | `release/production` at `196b88e6dec9fc951ae0e690fe96057d67bf7bf5`, serving from `dpl_HdaQC3VvDaxwzxXBU8eU1VRNCUuw`, public health 200 |

PRs #1114, #1118, #1119 and the other follow-up capabilities are outside the frozen application commit. Rebind every release receipt to the resulting exact main commit after control changes merge. Require a fresh build and fresh protected evidence.

The normal protected release uses a non-force fast-forward of `release/production` after its evidence gates. Vercel creates a production-target Git build with the production configuration. Record that new deployment and its release identity. The clean-staging Preview supplies acceptance evidence for the same source and its own configuration.

## Observed prerequisites

Clean staging has 199 canonical post-cutoff migrations. Production has 192 entries after the cutoff. Its 24 missing and 17 additional versions include eight forward files and 16 canonical equivalents to the historical production records. The older 273-entry production baseline plus exactly 18 independently recorded Phase 15 additions accounts for all 291 current pre-cutoff identities. The [ledger provenance policy](december-2026-ledger-provenance.md) verifies these facts without changing recorded rows.

Fresh production observation found 13 active Cron jobs, including the one-minute autonomous wrapper and the five-minute game-data purger. The deployed autonomous wrapper lacks the manufacturing integration. Business and standard FX have deployed Edge endpoints and no identified direct database schedule. The Business monitor found three eligible overdue periods, with zero observed active or expired leases, retries or completed closes. Stage had six configured jobs disabled. Refresh all schedule, caller, active-job and lease evidence immediately before cutover. Record the external caller check and maintenance owner. Leave the separate Business and standard-FX ownership work in Task 4.

Use the protected staging environment to prove the full browser journeys from the exact Preview with synthetic identities and existing deployment protection. A credential-free check of the candidate origin received 403 from the Player web-session and Staff web-session functions. The exact origin requires admission through the reviewed staging allowlist procedure, with a recorded prior digest, narrow grant and teardown. Prior Admin and Player API results are supporting evidence for their own candidates. [Staff browser](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/48235176728) · [Player and Classroom API](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/48228962151)

## Required cutover receipts in order

1. **Capture and restore.** Run the independently reviewed read-only evidence workflow from exact main. Capture provider backup availability, database schema, statement digests, Edge versions and archive custody. Use the [isolated restore runbook](backup-restore-runbook.md) to record the database, Auth, storage, artifacts and configuration recovery package. Verify recoverability and measured RPO and RTO in an approved isolated target. Rehearse rollback with the baseline Vercel and Edge artifacts against the upgraded schema. Record the operator, rollback owner, window, backup timestamps and compatible rollback decision.
2. **Rehearse the eight forward migrations.** Use the exact raw SQL digests in the ledger policy, in ascending order, against the protected restored baseline. Capture failure rollback and a clean rehearsal before reviewing a production apply workflow. Keep all 17 recorded historical identities. Confirm the Story and Campaign effects, the five generated purge guard routines and four platform role memberships in effective schema parity. Any normalization needs a separate narrow reviewed rule with drift detection.
3. **Qualify both browser entry points.** Bind one source commit, Preview deployment, protected configuration and stage schema/Edge receipts. Verify authenticated Staff and Player, country reads, public metadata, Business/Crafting, Store/Inventory, friendship and notification support. Verify manufacturing finished goods, authoritative Player refresh and recovery on replacement lease. Use distinct synthetic Players for friendship request, acceptance, send, removal, rejection in both directions and readable prior history.
4. **Apply through protected main.** Require the reviewed exact-source apply workflow, a named approver, a current backup and rehearsal, and verified current schedules and leases. Pause only the affected authenticated callers in the approved window. Apply the reviewed forward files as Git content. Pair the two friendship migrations with the matching purger bundle. Check database compatibility, registry coverage/order and backlog before restoring the purge caller. Verify the post-apply ledger projection and the effective schema. Resume each paused responsibility only after its compatibility check.
5. **Converge Edge and publish.** Run the guarded exact-main Edge convergence after the compatibility receipt. Require fresh staging and production parity, combined protected browser acceptance, and a separately reviewed change to the publication hold. Publish through Production Git Release and confirm a production-target build serves the canonical domains. Compare the served SHA, function identities and release configuration. [Current Git release workflow](https://github.com/kohnerbouchard-star/Student-Profile/blob/c4caaef8150196cf58f1c044bfff34b9c06e4b64/.github/workflows/production-git-release.yml)
6. **Verify and observe.** Exercise Staff and Player sign-in and the authorized journeys from step 3 with approved production synthetic identities. Monitor per-domain error rate, economic receipts, oldest due work, lease/retry counts and worker failures against the preflight baseline. A rollout is complete only after successful observations and owner sign-off.

## Proposed observation thresholds for release review

- Record the production baseline, then check at publication and at 5, 15 and 30 minutes. Require all critical synthetic journeys to pass at the end.
- Hold at any failed authority, balance or inventory invariant, duplicate economic receipt, migration or function mismatch, incompatible purger, or new critical overdue work. Hold after two consecutive failures of a required entry point or worker health check.
- For each BFF, investigate a sustained five-minute 5xx rate above 1% or 0.5 percentage points above the observed baseline, whichever is greater, once at least 100 requests are available. Use consecutive synthetic checks at lower volume.
- Require the enabled autonomous timer to succeed within two expected intervals and the synthetic manufacturing fixture to produce its single completion receipt within the qualified deadline. Record oldest due work and observed time-to-drain independently of successful timer invocations.
- On a hold, stop publication or halt the affected caller, capture evidence, and have the named rollback owner gate a tested compatible artifact rollback or forward correction. Keep production data and Auth identities in place. An isolated restore is a separate recovery operation.
