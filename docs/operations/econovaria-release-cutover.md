# Econovaria release candidate

Local source candidate for REF-032 / OPS-STAGE-001. Hosted qualification, policy activation and release are on hold. The preparation starts at `3b4d70093b15d178ecb343d964b0f441de4fe042`. All 191 earlier workflow definitions remain in place. The existing production change control governs deployment.

## Normal operation

| Entry point | Reviewed input | Evidence |
| --- | --- | --- |
| Verify | A pull request, merge-group commit, or exact commit on protected `main` or `release/candidate`. A manual trusted build can name the installed base SHA. | The checked release.tar, SHA-256 ID and retained test results. A separate restricted job signs trusted builds after the application and disposable replay jobs succeed. |
| Release to Staging | One reviewed request-file change on protected `release/staging-request`. The service environment is `econovaria-release-staging`, and the Supabase project is `eecvbssdvarfcykcfrny`. | The staging request and approval, package and worker graph, observed schema/permissions, transaction outcome, Edge inventory, deployment ID and smoke results. |
| Promote to Production | A separately reviewed manual request on protected current `main` for the exact package accepted by the cited staging run. The service environment is `econovaria-release-production`, and the project is `cgiukdjwicykrmtkhudh`. | The observed backend, prepared production-configured deployment ID, routing observation and post-promotion smoke for that same deployment. |

The request fields, workflow commands and protected service configuration are documented in the [operator guide](../../tools/econ-release/deploy.md).

The package includes the source and comparison commits, full Git tree, ordered migration identities and raw hashes, worker inventory changes and frontend source digest. Use the verified SHA of the previously installed release as the base. A Git parent supplies a convenient default only when it matches the target. A GitHub artifact ID locates a container. The package ID hashes the actual tar file inside it.

The required job is `Econovaria required result`. It runs on PR and merge-group events without path filters. Its declared dependencies must succeed. Signing is skipped for PR and merge-group input. While this candidate is shadowed, independent legacy checks, security scanners, game schedules and recovery lanes continue with their own identities. The exact rules and App IDs still require owner verification before any substitution.

Routine compatible migrations take the reviewed, target-locked path. Exact source, target and prior ledger are checked again after acquiring the lock. A release records an attempt before applying migrations and records the committed ledger in the migration transaction. An uncertain result stops later operations. Inspect the recorded attempt and actual ledger before a new decision. A frontend rollback changes routing only after confirming compatibility with the observed backend.

## Current 15-file maintenance case

The order and bytes of all 15 files remain fixed. The ordered filename and raw-hash digest is `2cc38d29b36772f41416c9be02dea1b010846b89ad1305d47ffdb0696c6fb602`. This staging operation expects the audited 468-row ledger to become 483 in a single transaction. The baseline Git directory contains 464 source migrations. The existing noncanonical ledger requires its reviewed mapping. Checking only a count or last version would lose that distinction.

The separate cleanup worker can follow only after the 15 ledger entries and their postconditions are observed. Recheck the disarmed switch, absent active claims and the two historical claims under their own completion predicates while holding fail-fast locks. Preserve request records and the scheduler. The dedicated rehearsal establishes disposable behavior only. Old untracked v20 reset requests still lack independently verified cutoff and settlement.

The reserved Business branch is `chore/staging-suffix-permission-preflight-20261126`. Its attach commit `8f18124f40baddcbccc69de94a789ab52cf7ddcf` is the direct child of `9cf72d54287c3039cf4496d16543a35300fac045`. The next commit can change only `scripts/operations/staging-business-attachment/request.json` for the exact `detach-open` operation. Its inverse SQL SHA-256 is `86a823ace20f457aab9c238bfb316b52206a69e6fc34059033114b18a9fbef8b`. That inverse checks the original 468-row ledger and absence of the Campaign, non-Campaign, writer-hold and writer-admission schemas. Installing overlapping controls could invalidate it before any historical migration runs. Resolve the original attachment through its reviewed independent disposition or qualify a replacement recovery contract before changing those preconditions. A fresh hold needs tested reopen behavior at both the prior and committed ledger. [Original protected attach](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/45935607910)

## Local qualification and the switch

Run the candidate tests with Python 3.11+, PyYAML, psycopg2, OpenSSH, the repository's pinned Node and native PostgreSQL binaries available. The ordinary native suite uses a fresh local PostgreSQL cluster with two independent sessions. A single-user run selected with `ECON_TEST_PG_SINGLE=1` explicitly skips the concurrent-session cases. Set `PG_TEST_BIN` to the PostgreSQL binary directory if needed.

```sh
/usr/bin/python3 -m unittest discover -s tools/econ-release -p 'test_*.py' -v
node --test tools/econ-release/test_writer_exception.mjs
npm test
npm --prefix backend run typecheck:all
npm --prefix backend run smoke
npm --prefix player-terminal run verify
bash tools/econ-release/replay.sh
```

Run replay only on a disposable Docker host. It invokes the locked Supabase CLI, resets the local database twice, compares the effective schema and catalog, then lints the rebuilt database. Hosted branch protection, publisher grants, external queues, live schema, Vercel aliases and service approvals each require their own observations.

For the exact file decisions, use the checksum-pinned CSV. The switch plan compares the candidate against each original workflow, job definition and known consumer. The forward and inverse routing diffs operate on the audited Vercel config. Apply the companion old-publisher patch in the same change. It disarms only the legacy release job, removes its write grant and updates its existing Node contract. Both halves of the switch and the inverse were rehearsed together in disposable Git. The initial switch parks legacy publishing before enabling the new identity. During fallback the order is reversed, with queue inspection and backend compatibility confirmed before routing. Permanent removals follow verified post-switch operation and the individual conditions in the matrix. [Switch and retirement procedure](../../tools/econ-release/cutover.md) · [191-path matrix](../../tools/econ-release/cutover-matrix.csv)

```sh
python3 tools/econ-release/cutover.py plan --repo . --candidate "$(git rev-parse HEAD)"
python3 tools/econ-release/recovery.py publisher-patch forward
python3 tools/econ-release/recovery.py publisher-patch reverse
python3 tools/econ-release/cutover.py legacy-publisher-patch --repo . forward
python3 tools/econ-release/cutover.py legacy-publisher-patch --repo . reverse
```

A verified GitHub policy export must cover both effective branch rules and classic protection, including required contexts and expected App IDs. The connected branch summary reported protection off and empty contexts. The classic protection endpoint returned HTTP 403 and the connector could not read the effective branch-rules endpoint. The required result and publisher identity must be observed on the service before retirement. [GitHub required-check behavior](https://docs.github.com/en/pull-requests/how-tos/merge-and-close-pull-requests/troubleshooting-required-status-checks)

The source implements separate build provenance and release acceptance controls. A build attestation establishes origin. Backend verification and observation of the routed production deployment establish distinct release outcomes. [GitHub artifact attestations](https://docs.github.com/en/actions/how-tos/secure-your-work/use-artifact-attestations/use-artifact-attestations) · [Vercel staged production promotion](https://vercel.com/docs/deployments/promoting-a-deployment)

## Evidence needed before activation

- A trusted control-plane collector or verified owner export must establish each target's selected branch, reviewer identity, bypass policy, deployed database and worker history, effective publisher grants, all triggers and outstanding writes. The normal path consumes a short-lived signed observation and target-side admission. An automated independent issuer may furnish them under the approved policy. Staging and production each have one native approval for the operation. Historical provider gates must be reconciled before the first write. [Configured policy fields](../../tools/econ-release/cutover.md) · [Database roles and admission](../../tools/econ-release/writer-contract.md)
- The reviewed OCI build image needs an immutable digest in that policy, offline build qualification, and a distinct Vercel project for each target. The application build receives only public inputs. Production prepares a production-tier deployment with domain assignment suppressed, verifies its health, required checks and exact output, then routes its immutable deployment ID. The acceptance record includes the observed alias, backend checks, smoke samples and elapsed window. [Builder recipe](../../tools/econ-release/frontend-builder.Dockerfile)
- Compare actual old and new hosted outcomes against the reviewed per-job mapping. Include PR and merge-group success, failure, cancellation and skip cases. The plan SHA, exact run attempts, workflow blob IDs, checks, steps and GitHub App identities are inputs. The audit found 18 download selectors whose producers need runtime evidence. Local fixture comparisons leave those cases open. [Read-only comparison CLI](../../tools/econ-release/compare_runs.py)
- If a connection drops, inspect the original release using its preserved package, request and run ID. The historical inspector uses independent read-only identities and the original journal. Incomplete or inconsistent evidence stops recovery. [Historical inspection CLI](../../tools/econ-release/inspect_release.py)
- Keep the 71 suspend decisions recoverable in Git. Disabling a mixed workflow requires retaining its independent checks. Each of the 13 possible permanent removals requires the corresponding matrix conditions, consumer evidence, verified post-switch runs and completion of the fallback window.

The release controls follow DORA's versioned database change guidance, final NIST SSDF 1.1 release-integrity outcomes, SLSA provenance-verification principles and Google SRE staged-release practices. The transaction boundary, target grants and publisher switch are specific to Econovaria. [DORA database change management](https://dora.dev/capabilities/database-change-management/) · [NIST SP 800-218](https://csrc.nist.gov/pubs/sp/800/218/final) · [SLSA artifact verification](https://slsa.dev/spec/v1.2/verifying-artifacts) · [Google SRE release engineering](https://sre.google/sre-book/release-engineering/)
