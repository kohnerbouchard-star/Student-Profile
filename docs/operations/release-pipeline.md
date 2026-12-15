# Econovaria release operations

This is the current release runbook. The detailed build scope and completion ledger are [release pipeline overhaul v1](../roadmaps/econovaria-release-pipeline-overhaul-v1.md). Repository-wide completion authority remains the beta roadmap.

## One release owner

All schema application, Edge deployment, web deployment/publication, verification, and compatible recovery use `scripts/release-pipeline/cli.mjs`. Target identity comes from `config/release/environments.json`. The Edge catalog delegates target selection to that file. Historical release workflows and dedicated executors have been deleted, including the December-only production route. Their absent paths and original source hashes are recorded in `config/release/retired-code.json`; workflow dispositions are recorded separately in `config/release/workflow-dispositions.json`.

Vercel Git auto-deployment is disabled for every branch. There is no `release/production` publisher and no automatic domain alias list in source. Both environments use the same provider API sequence: build the exact Git source without assigning domains, verify the immutable deployment, run authenticated acceptance, then explicitly promote the verified deployment. The production canonical domain must subsequently serve that source. Normal unchanged Edge source is verified without redeployment.

New web builds request the managed Node 22 runtime line and verify the provider's effective major version. CI uses Node 22.23.1; Vercel manages its own patch within Node 22. Before browser acceptance, the pipeline authenticates the existing exact-origin allowlist against live Supabase secret metadata, preserves its approved baseline and admits the provider-verified immutable candidate origin. It retains the current/previous qualified origins for recovery and removes only obsolete origins previously added by this pipeline. Wildcards and arbitrary dispatch origins are rejected. A failed or uncertain update retains its prior/intended digest evidence.

The only live entry points are:

| Action | Inputs | Result |
| --- | --- | --- |
| **Deploy Staging** | Main push or manual run on main; optional paired failed run/attempt for continuation | Immutable source candidate and a staging release receipt. |
| **Promote Production** | Successful staging run ID; optional paired failed production run/attempt for continuation | The staging candidate applied and published under the protected production environment. |
| **Verify Release** | Environment and release run ID | Read-only database/runtime inspection plus authenticated fixture sessions; no SQL application or publication. |
| **Recover Release** | Environment and operation | `custody` captures a database backup. `controls` authenticates a signed public restore report. `recover` requires both previous and current run IDs for compatible artifact recovery. |

The separate **Release Pipeline CI** workflow supplies the source gate and native database reference. It has no hosted credentials or deployment authority. Normal feature tests and source maintenance workflows remain; they cannot bind a hosted release environment or provider secret.

## Qualification and immutable evidence

Every main candidate requires full repository tests, backend typechecks/smoke, disposable Supabase migration replay, repeatable schema/catalog exports, and native PostgreSQL engine/maintenance checks. Source and native jobs run concurrently after a small path-classification job. Relevant PRs run both native checks; non-database PRs still run the full source suite. Release waits for the candidate's exact successful source run and reference artifact.

Artifacts include the workflow attempt in their names. A consumer validates repository identity, originating workflow, main branch, allowed event, run status, attempt, artifact ID, digest, and expiration before downloading. It then validates manifest/receipt hashes and source identity. A later main commit does not silently replace the chosen candidate. A normal release may not move backward behind the last qualified target source; recovery is explicit.

The release artifact contains `manifest.json`, `receipt.json`, `summary.md`, and its own sanitized evidence. Upstream archives remain temporary inputs and are never recursively copied into subsequent release artifacts.

## Environment setup

Use the existing GitHub environments named `staging` and `production`. Confine live credentials and fixture identities to those protected environments. Configure their allowed deployment branch to main and appropriate required reviewers. Canonical workflows use dedicated `RELEASE_` provider secret names. At activation, rotate/revoke legacy provider credentials and remove their old names at both repository and environment scopes; old workflow reruns must not retain a working credential path. Confirm that provider deploy hooks and external publishers are disabled. Source deletion alone does not revoke credentials or remove old commits from Git history.

| Secret | Purpose |
| --- | --- |
| `RELEASE_SUPABASE_DB_URL` | Exported only to the canonical CLI as `SUPABASE_DB_URL`. Project-bound connection to database `postgres`, with `sslmode=verify-full`; canonical CA and PostgreSQL client 17 enforced. |
| `RELEASE_SUPABASE_ACCESS_TOKEN` | Exported as `SUPABASE_ACCESS_TOKEN` for exact-project Edge deployment, origin admission and management metadata. |
| `RELEASE_VERCEL_TOKEN` | Exported as `VERCEL_TOKEN` for exact-team/project observation, staged builds, promotion, and compatible rollback. |
| `ECONOVARIA_WEB_ALLOWED_ORIGINS` | Initial exact existing origin-list value. Its raw SHA-256 must match live Supabase secret metadata before the pipeline can add a verified immutable deployment origin. Subsequent state comes from authenticated receipts. |
| `VERCEL_AUTOMATION_BYPASS_SECRET` | Optional protected-deployment access for health and browser probes, scoped to the verified deployment origin. |
| `RELEASE_PLAYER_GAME_CODE`, `RELEASE_PLAYER_ID`, `RELEASE_PLAYER_ACCESS_CODE` | Dedicated Player acceptance fixture. |
| `RELEASE_STAFF_EMAIL`, `RELEASE_STAFF_PASSWORD`, `RELEASE_STAFF_TOTP_SECRET`, `RELEASE_STAFF_GAME_ID` | Dedicated enrolled Staff fixture and its existing test classroom. |

The GitHub token remains read-only. Project refs, team IDs, domain, and Vercel project IDs come from central configuration, not dispatch text. If an optional environment project ref is present, it must agree exactly with configuration. Credentials, fixture values, browser storage, request bodies, and raw provider errors are never written to release artifacts.

## Migration behavior

Canonical SQL lives in `backend/supabase/migrations`. Add a new increasing version and reviewed metadata under `config/release/migration-policy.json`; never edit an applied file. The frozen baseline is data, not an alternative executor. It preserves historical aliases and the retained production correction, so physical staging/production ledger counts need not match.

The engine validates the entire before-state and exact pending set, locks the migration ledger, executes transactional SQL and its raw-byte history record together, verifies the entire after-state, and commits once. Mid-batch failure or lost maintenance guard rolls back both DDL and history. A lost connection after a write attempt is reported as an uncertain commit until a fresh ledger capture resolves it.

Risk A is compatible additive work; B changes data/behavior/permissions; C includes critical economic, authorization, worker, destructive, or incompatible changes. SQL analysis can escalate reviewed metadata. Unsupported nontransactional SQL and scheduler-creating/reactivating SQL stop with a specific strategy error. There is no switch to bypass that result and no legacy executor to fall back to.

Ledger equality is not schema proof. The pipeline separately compares complete effective application schema and authorization, exact routine bodies/overloads, RLS, owners/grants, extensions, views, and scheduler metadata against the immutable native reference. Generated purge-guard names normalize by stable trigger binding while retaining body and permission comparisons. During a verified hold, only the exact saved jobs' active flags normalize to their prior state. Actual catalog parity is checked again after resume.

## Maintenance and recovery status

The implementation inventories all cron rows and rejects an unaccounted-for active job before mutation and during ongoing guards. It captures prior identities and active flags, atomically pauses the configured jobs, drains checked leases/queued work, and restores exactly the previous flags. Unmanaged inactive jobs remain unchanged. It saves the prior-state receipt before the first mutation, and a failed drain retains that receipt.

Imported failure evidence is reconciled against live state. If all recorded jobs are still paused, the original hold is restored without another pause. If they exactly match their original states because resume committed before confirmation failed, a new hold is captured and drained. A mixed or changed state blocks. The authenticated original receipt remains in the evidence chain; paused flags never replace its original active flags.

Before the first cron transition, including a re-hold, the adapter writes the original worker flags and identities with the source, target and workflow attempt to a unique locked R2 object. A failed policy check, object creation, or independent byte readback blocks the write. The ordinary receipt retains the object reference. After total runner loss the protected custodian can locate the object under `maintenance/<project-ref>/` by attempt. The snapshot alone cannot authorize a continuation. Missing authenticated GitHub phase or plan evidence still blocks automatic recovery.

### Custody procedure

Use **Recover Release** on main with operation `custody`, the protected environment and empty recovery run IDs. The separate `recover` operation continues to require both run IDs. No automatic schedule is enabled. The custody job checks merged provenance and exact native qualification and takes a full PostgreSQL 17 custom dump with the dedicated session-mode, read-only `RELEASE_BACKUP_DB_URL`. Configure only the public X25519 recipient in `RELEASE_BACKUP_AGE_RECIPIENT`. Use an ephemeral runner with encrypted scratch space. The dump exists temporarily before age encryption. Only the sanitized receipt goes to Actions.

Use a separate private bucket per environment. The production name is `econovaria-prod-db-backups`. Staging uses `econovaria-staging-db-backups` for qualified nonproduction data only. Disable public domains. Set [bucket locks](https://developers.cloudflare.com/r2/buckets/bucket-locks/) covering both `database/` and `maintenance/` for at least 30 days and configure reviewed lifecycle expiry after retention. Supply the account identifier as `RELEASE_R2_ACCOUNT_ID`. Restrict the object key pair (`RELEASE_R2_ACCESS_KEY_ID`, `RELEASE_R2_SECRET_ACCESS_KEY`) to that bucket. Keep policy inspection read-only and separate (`RELEASE_R2_POLICY_READ_TOKEN`). No bucket configuration writes or stock-history storage are used. The adapter requires conditional creation and byte readback and fails closed for archives at or above 5 GiB.

On an isolated custodian machine, authenticate the protected attempt and receipt, independently fetch that exact object with read-only access and check out the receipt commit. Supply an owner-only identity file via `RELEASE_AGE_IDENTITY_FILE` and a vetted local image digest via `RELEASE_RESTORE_IMAGE`. The image must have PostgreSQL 17, the source extensions and a reviewed `/opt/recovery/bootstrap.sql` for matching roles and prerequisites. Run `node scripts/release-pipeline/cli.mjs restore-offline --receipt <receipt> --archive <ciphertext> --output <private-directory>`. It checks both hashes and uses a fresh networkless local container, preserving ownership and grants and stopping on restore errors. Dispose of the isolated host after use. A database receipt alone cannot certify application invariants, deployed Edge source, configuration names or persona acceptance.

For local synthetic testing with PostgreSQL and age tools on PATH, run `node scripts/release-pipeline/cli.mjs rehearse-synthetic --output <directory>`. This generates and removes an ephemeral identity and socket-only cluster. [Synthetic evidence](evidence/release-pipeline/synthetic-restore-2026-12-15.json) covers the full fixture dump and independent copy. Cloud storage, hosted roles, extensions and hosted data remain untested.

### Local staging traffic rehearsal

Run `node scripts/release-pipeline/cli.mjs rehearse-ingress --output <directory>` from this local checkout with Node 22.23.1. The command accepts no target, URL or identity inputs. It generates a temporary signing key, simulated bindings for all 26 staging callers, two synthetic principals and a disposable SQLite database. It opens no network listener, uses no cloud credentials and writes only `local-ingress.json` to the output directory. Its temporary file checkpoint tests ordering and readback only. It cannot establish immutable R2 storage or authorize deployment.

[The local controller](../../scripts/release-pipeline/staging-controller.mjs) serializes admission and pause using SQLite transactions. Each handler must finish its work before returning. The hold remains closed across timeout or restart. A matching receipt permits the same attempt to continue. Missing state, a different attempt or an orphaned request blocks automatic recovery. Never discard a lease merely because its process died. Independently reconcile any external effects before further action.

[The tests](../../scripts/release-pipeline/staging-controller.test.mjs) exercise the existing signed release client and reject replay, wrong scope, changed requests, early resume, mismatched inventory and incomplete drains. The fixture handlers do not intercept Vercel traffic, direct Supabase calls or scheduled workers. Real ingress coverage, independent authentication of enrolled principals, protected cross-attempt recovery, hosted durability and denial of routes around the controller still need qualification. No live workflow invokes this rehearsal.

### First main qualification

The owner authorized merging after green source checks and holding the first protected staging deployment for qualification. Main push builds the candidate and runs Release Pipeline CI. Keep the mutation job unapproved. If it occupies the staging lock, reject the pending deployment before execution and verify its mutation step never started. Never cancel a running release to free the lock. A source change requires fresh qualification. No production operation is part of this exercise.

1. Use only qualified staging data. Confirm the exact project, release-only environment credentials, original web origin, provider bindings, enrolled Player and Staff test fixtures, and the current cron and ingress inventories. The December 14 staging inspection found only six of seven required jobs. Reconcile the missing purge scheduler under reviewed change control before approval. Never treat a missing job as disabled. Do not enable the purger for testing.
2. After exact native CI succeeds, use `custody` and perform the independent disposable recovery described above. Verify actual data, role and permission fidelity, the candidate migrations, Edge and configuration provenance, and both authenticated journeys. Retain the underlying sanitized evidence off-runner. Destroy the disposable instance. The isolated database receipt alone cannot satisfy these requirements.
3. Use **Recover Release** with `controls`, the same environment and main SHA, empty release run IDs, and the independent custodian's signed public report in `restore_report`. Configure `RELEASE_RESTORE_PUBLIC_KEY` as base64 DER SPKI Ed25519 in the protected environment. Keep signing and age identities offline and distinct. The input is public metadata only. The operation downloads and reauthenticates the original immutable custody attempt, checks the signature and the full recovery policy, and emits only `<environment>.json` in `econovaria-release-controls-<attempt>`. It cannot pause traffic.
4. Dispatch **Deploy Staging** on the identical SHA and approve only with the actual controller, backup, fixtures and provider controls qualified. The controls envelope lasts 15 minutes. If it expires, repeat the protected verification against current evidence. The 24-hour backup and restore limits still apply. Preserve attempt receipts and verify publication, both journeys, prior caller and cron states and schema before declaring success.

### Independent report and traffic controller contracts

The custodian signs the UTF-8 bytes of `stable(report)` from `common.mjs` using Ed25519 and supplies JSON containing `report` and a base64 `signature`. The report schema is checked in [controls.mjs](../../scripts/release-pipeline/controls.mjs). It binds the GitHub custody run, attempt, artifact ID and digest, canonical receipt digest, candidate and configuration digests, both archive hashes, isolated instance, image, timings and destruction. Every required scope in `COVERAGE` needs a complete observation with an independent evidence SHA-256. Every `RESTORE_CHECKS` entry needs a passing observation and evidence SHA-256. A corrective continuation also needs the signed exact ledger and plan rehearsal. Never sign a partial result or an invented observation. The [contract tests](../../scripts/release-pipeline/controls.test.mjs) use disposable keys and synthetic data only.

The protected job needs an independently operated traffic controller. Configure its reviewed HTTPS origin as `RELEASE_INGRESS_ORIGIN` and its dedicated environment-specific 32-byte lowercase hex HMAC key as `RELEASE_INGRESS_HMAC`. [ingress.mjs](../../scripts/release-pipeline/ingress.mjs) implements the client only. No provider was found in the inspected staging Edge or Vercel inventory. Keep deployment closed until the service controls all configured routes, direct calls and external workers. Verify ordinary traffic denial, draining and probe-only admission against the actual infrastructure before approval.

- POST `/v1/release/callers` accepts a payload and hex HMAC-SHA256 over `request`, newline and the stable JSON payload. Reject expired, reused or mismatched requests. Enforce repository, environment, source, run, attempt, nonce, complete inventory and atomic comparison with the original snapshot. Responses contain the observation and its hex HMAC using the separate `observation` prefix. Bind the observation to the request digest and measured time.
- `snapshot` is read-only. The CLI saves the exact original enabled flags, identities and attempt to locked R2 and checks readback before requesting `pause`. Fence ordinary ingress durably through runner loss, drain to zero, and report each observed caller. Repeated `inspect` must confirm the same hold. Never expire a fence automatically. A continued attempt must prove the authenticated prior checkpoint. `resume` restores only the original flags after verified publication and must return new measurements before cron resumes.
- Allow only pre-enrolled test principals through the exact deployment origin during a hold. Verify the short-lived one-use proof in [acceptance.mjs](../../scripts/release-pipeline/acceptance.mjs) using the separate `probe` prefix, nonce, run, persona, source, origin, method and path/body hashes. Reject replays, other routes or identities, strip the headers before forwarding and do not log them. Normal application authentication and authorization still apply.

The owner-supplied backup is recorded in [the sanitized backup inspection](evidence/release-pipeline/backup-inspection-2026-12-14.json). Its checksum, encryption and independently observed restore status are distinct from its bundled historical receipt claims. A historical upload is not automatic current backup custody or a passing release-control artifact.

On 2026-12-14 the owner confirmed that no workers run on their Mac. This removes that machine from the known scheduler inventory. It does not establish a provider-enforced pause of Player/Staff ingress or reconcile the observed Supabase scheduler differences. Keep those remaining controls tied to actual provider state.

Compatible web recovery is implemented conservatively: current and predecessor migration contracts, Edge source, and API authorization source must match; trusted native references and the live schema must agree; the old immutable deployment must pass current Player/Staff acceptance before publication changes. Recovery verifies the actual current publication belongs to the authenticated current or predecessor release. Other changes require a qualified forward correction. The recovery path never runs down migrations or automatically restores the live database to an earlier data snapshot.

Provider publication has an immediate predecessor check and subsequent verification. GitHub concurrency serializes this pipeline's mutations. Vercel does not expose a transactional compare-and-swap token for promotion; external dashboard/API writers must be eliminated or controlled during activation.

## Reading failures and resuming

Read the run summary and `receipt.json`, then the affected phase's sanitized evidence. The receipt distinguishes source qualification, preflight, recovery, maintenance, database, schema, Edge, web build, served runtime, authenticated acceptance, publication, and worker resume. `databaseWriteAttempted`, `databaseApplied`, `databaseCommitUncertain`, `published`, and `workersResumed` are independent.

Never infer that a failed command made no changes. If application succeeded but final capture failed, inspect the actual ledger before retrying. If workers were paused, use the original saved identities and active flags. If runtime is published but acceptance/resume fails, the run is not qualified. Successful recovery writes a canonical environment receipt so the next normal release uses the recovered source as its predecessor.

Normal staging and production inspect authenticated operational history, including earlier attempts of a rerun and overlapping runs. A newer unresolved mutation, interrupted mutation phase or missing evidence after a started release command blocks another normal release. GitHub job/step evidence can prove that the operation never started; a missing artifact alone cannot. The pre-operation receipt preserves harmless qualification failures without certifying completion.

### Continue an interrupted candidate or apply a forward correction

Use the existing **Deploy Staging** or **Promote Production** operation with both `continue_from_run` and `continue_from_attempt`. The corresponding internal CLI options are `--continue-from-run` and `--continue-from-attempt`; neither can be supplied alone. Production still consumes the successful staging run for the exact candidate being promoted. A correction must be merged, descend from the failed source, and preserve every existing migration's version, name, order, path and raw bytes. New migration versions append to that prefix. This selects an authenticated failed attempt; it does not waive another release gate.

The loader authenticates the selected artifact, all inherited failed attempts, the original worker-state anchor, and the last qualified baseline. A completed continuation resolves only those exact attempts. An unrelated failed or active run remains a blocker, including an earlier attempt of the same GitHub rerun.

Before a new mutation, the pipeline compares the live ledger with the selected attempt's complete saved before/after states. An exact before-state is replanned and applied once. An exact after-state is replanned without replaying committed SQL. A partial batch, changed historical statement, unknown row or inconsistent plan is rejected. The previous release's risk and worker/caller requirements cannot be downgraded merely because its SQL already committed. Appended corrective migrations require an authenticated restore rehearsal bound to the failed plan, fresh observed ledger, new plan and exact candidate, in addition to ordinary backup/restore qualification.

The current publication must match an authenticated candidate or predecessor deployment identity. The origin allowlist is recovered from the unchanged failed receipt and its authenticated phase checkpoint; the last qualified origin remains available for compatible recovery. During a maintenance continuation, every candidate Edge function is converged, then schema, runtime identity, real Player/Staff acceptance, publication and worker resume are verified again.

Preflight or recovery-check failures record `requestedContinuation` only and leave the original mutation attempt unresolved. Once the new plan and recovery checks pass, the receipt saves its operative lineage and proof before entering maintenance. An inherited worker checkpoint retains its original identity in `inheritedMaintenanceHold`; it is never relabeled as a new successful hold. An adopted hold preserves the original job identities and active flags, including when the first hold was taken during a later corrective attempt. The live state must be entirely paused or exactly match the original state after an uncertain resume; mixed or changed state blocks continuation. Failure receipts and provider phase checkpoints remain available for the next exact-attempt reconciliation.

## Build verification and remaining qualification

Local implementation checks include the complete root test command, canonical pipeline tests, meaningful PostgreSQL 17 transaction/maintenance fixtures, strict schema tests, and YAML/shell validation. Native local fixtures use single-user PostgreSQL and synthetic cron APIs; they do not claim concurrent-client lock behavior, running hosted schedulers, complete application replay, or live acceptance.

On December 15 the locked aggregate backend typecheck and smoke commands passed locally. [Canonical hosted CI for initial commit `a45d500b`](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/49223434525) passed the full repository suite, all backend typechecks, backend smoke, disposable application replay and native PostgreSQL checks. Subsequent source changes require their own exact-commit CI. RP-09 requires protected staging and both personas. Production activation is a separate decision; passing source CI does not certify a hosted release.
