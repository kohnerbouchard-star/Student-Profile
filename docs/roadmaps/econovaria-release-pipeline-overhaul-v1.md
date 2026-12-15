# Econovaria release pipeline overhaul v1

**Authority:** repository-wide completion remains governed by [the beta completion roadmap](econovaria-beta-completion-roadmap-v1.md). This document is the detailed scope, task ledger, and resume checkpoint for `RELEASE-PIPELINE-OVERHAUL-20261214`.

**Owner direction, 2026-12-14:** implement the agreed RP-00–RP-10 plan. Completely rebuild the release pipeline; remove historical release workflows and executable bypasses. There must be one source of release authority. Preserve applied migration SQL and ledger provenance, which are database upgrade inputs rather than alternative release entry points. Upload and maintain this plan in the repository.

## Intended result

Four operations, all using one implementation and one central target configuration:

| Operation | Behavior |
| --- | --- |
| Update Staging | Build an immutable merged candidate, wait for its source/native qualification, plan and apply forward migrations, compare effective schema and permissions, deploy the specified Edge/web source, and verify Player and Staff access. |
| Promote to Production | Consume that exact qualified staging candidate and trusted receipt, enter the protected production environment, apply the same reviewed migration set to production's own ledger, publish the exact source, and record the actual outcome. |
| Verify Environments | Read target identity, migration history, effective schema, Edge source, served web identity, and authenticated runtime acceptance without applying SQL or publishing artifacts. |
| Recover Release | Use a saved failure/maintenance receipt and qualified compatible prior artifacts. Preserve database history; schema correction is forward-only. Restore only the previously active worker states after verification. |

Source validation, committed database application, deployed runtime, served publication, and completed acceptance are separate receipt fields. A green source check is never a release certificate. No workflow may claim success when a required operation was skipped, held, cancelled, unavailable, or unverified.

## Non-negotiable implementation rules

1. `config/release/environments.json` is the central environment authority. Staging is Supabase `hyagywlfurjjscsfxhkr`; production is `cgiukdjwicykrmtkhudh`. Retired project `eecvbssdvarfcykcfrny` is never a release target.
2. Promote an immutable, merged source commit and its verified artifact manifest. New commits on main must not silently change the selected release. Verify upstream run repository, workflow, branch, event, attempt, artifact identity, and source before trusting evidence.
3. Discover migrations from canonical source. Preserve the reviewed historical aliases and stored statements without renumbering, repairing, or rewriting applied history. Unknown history, changed applied bytes, duplicate versions, partial guarded batches, and unapproved schema/authorization drift fail before publication.
4. Apply transactional migrations and their exact raw-byte ledger records in one transaction, with target binding, a database lock, before/after assertions, and maintenance guards where required. Nontransactional changes need a separately implemented reviewed strategy; they are not silently executed.
5. Serialize every mutating release operation per environment with cancellation disabled. CI cancellation must never cancel an active database application or publication.
6. Use risk classes A/B/C. A is reviewed compatible additive work; B changes behavior, data, or permissions; C affects incompatible/destructive behavior, authorization, economic ownership, or workers. Reviewed metadata cannot downgrade an unsafe SQL construct. Unknown runtime predecessor requires bootstrap qualification.
7. Capture recovery and maintenance evidence from actual operations. Provider backup availability is not proof of an independently recoverable backup. Preserve prior cron identities/states before mutation, drain in-flight work, and verify exact compatible runtime before resuming.
8. Retain no historical release fallback. Delete superseded workflow entry points and dedicated executable release scripts/tests after moving required checks into the canonical implementation. Keep normal application validation, genuine domain operations, immutable migration SQL, and historical audit records when they do not offer a deployment route.
9. Never upload database contents, credentials, TOTP seeds, cookies, access codes, request bodies, or raw provider error output into public workflow artifacts. Receipts contain sanitized identities, hashes, counts, outcomes, and bounded failure codes.
10. Source implementation and hosted qualification are different completion states. Live gates must be exercised before marking the corresponding task `VERIFIED_COMPLETE`.

## Task ledger

| ID | Scope | Required evidence | Current status |
| --- | --- | --- | --- |
| RP-00 | Inventory workflows, dependencies, target bindings, and release authority | Classified inventory and source authority checks pass; 97 old workflow files and 143 dedicated release code files removed | MERGED |
| RP-01 | Centralize environment configuration and credentials interface | Distinct staging/production identities; wrong-target and retired-target rejection; duplicate Edge target configuration removed | MERGED |
| RP-02 | Build the dynamic migration engine and history reconciliation | Reviewed stage/prod captures project to canonical history; exact pending set; native atomicity, rollback, stale-history and schema-drift fixtures pass | MERGED |
| RP-03 | Consolidate release CI and runner usage | Canonical qualification workflow, native replay reference, conditional PR replay, separate live concurrency, and workflow contract checks implemented; initial hosted source/native CI passed | MERGED |
| RP-04 | Implement canonical staging deployment | Source provenance, atomic application, schema comparison, deployment, acceptance and durable receipt orchestration implemented; first hosted run awaits RP-07 | MERGED |
| RP-05 | Implement production promotion | Trusted staging receipt/attempt, protected target, ledger projection, exact source publication and after-state checks implemented; hosted qualification remains due | MERGED |
| RP-06 | Integrate Supabase Edge and Vercel | Canonical Edge catalog/source checks and one Vercel API publisher implemented; Git auto-deployment disabled in source; hosted controls still require verification | MERGED |
| RP-07 | Recovery, maintenance, worker pause/drain/resume | Verified recovery custody/rehearsal, complete caller inventory, crash-safe prior cron state, transactional quiescence guards, compatible recovery | IN_PROGRESS |
| RP-08 | Release receipts and operational status | Durable phase evidence, commit uncertainty, failure/recovery receipts, attempt-specific artifacts and recovered-source provenance tested | MERGED |
| RP-09 | Disposable and hosted qualification | Native database transaction/replay tests; blocked-path tests; exact protected staging exercise with Player and Staff acceptance. Production activation is separate | IN_PROGRESS |
| RP-10 | Delete superseded release authority and update handoff | Historical executors deleted, tombstone/inventory checks added, retained domain checks updated, one runbook and this plan registered | MERGED |

## Release sequence

```mermaid
flowchart TD
  M["Merged immutable source"] --> C["Source and native database CI"]
  C --> S["Staging preflight and recovery"]
  S --> D["Atomic migration and schema proof"]
  D --> R["Edge and web deployment"]
  R --> A["Player and Staff acceptance"]
  A --> E["Qualified staging receipt"]
  E --> P["Protected production promotion"]
  P --> V["Production verification and resume"]
  D -->|"failure"| H["Save receipt and preserve hold"]
  R -->|"failure"| H
  A -->|"failure"| H
  P -->|"failure"| H
  H --> F["Forward correction or compatible recovery"]
```

## Audit baseline and December transition

The implementation began at main `087b292820ec04a557ecaec53f92c9987871f76b`. The audited clean staging ledger had 476 rows. Production had 483 physical history rows, projecting to 468 canonical applied migrations, with eight December migrations pending. The projected complete production physical ledger has 491 rows. Different physical counts alone are not drift: the reviewed production history includes 16 aliases and a retained Story correction.

The eight pending versions are `20261208003418`, `20261208004252`, `20261208005701`, `20261208005833`, `20261208010231`, `20261208032433`, `20261208220400`, and `20261208220500`. The canonical engine must accept the exact reviewed before-state or exact after-state and reject a partially applied December batch. Refresh actual live captures before any application.

PR #1141 merged during implementation at `1394ff410d912152dcf5cf3dbc50b865a51c5dcb`. Its source and documentation were reconciled into this branch before publication. The owner's later one-path instruction supersedes coexistence: the new engine incorporates the guarded December batch, and the separate executor and historical workflow are deleted. The merge itself does not prove that the production batch was applied; the next protected run must read actual history.

## Current checkpoint after merge

[PR #1142](https://github.com/kohnerbouchard-star/Student-Profile/pull/1142) merged at `c27dd79a893afc4342c93ddbd6dfd7a3c285f19e` after 79 passing checks and two expected skips. [Main CI](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/49437794747) passed. [Staging](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/49437795114) built `release-c27dd79a893a-9fc5215ea5cab77c` and stopped at protected approval with zero deployment steps. MERGED describes source status only. RP-07 precedes RP-09. The owner authorized merging the offline controller rehearsal after green checks with staging approval withheld.

**December 15 · Staging Staff confirmation.** [#1149](https://github.com/kohnerbouchard-star/Student-Profile/pull/1149) merged at `3c92c1543ed5c5cd247f782673e131eebedde6cb`. [Release CI](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/49462709258) passed. [The protected candidate](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/49462709349) reached approval without deploying. The earlier staging preview accepted signup but returned a plain-text confirmation document and a separate Staff session 503. [#1150](https://github.com/kohnerbouchard-star/Student-Profile/pull/1150) at `16cba6553156d774831b736c7cfa5e2083f11f7c` binds clean staging signup and resend in `backend/src/domains/auth/application/staffSignupVerificationEmail.ts` to the existing `auth/security-review.js` page and `api/password-reset.js` verification operation. The 66 local email, API and browser tests passed with synthetic providers. Commit `c291438a3d48683a59bfd06536fb04904b78d84d` in `scripts/release-pipeline/acceptance.mjs` and `cli.test.mjs` blocks automatic Staff enrollment, checks the enrolled secret format and requires dashboard reads including the selected Staff classroom. All 11 CLI tests passed. No new workflow, route, migration or RPC.

Keep RP-07 and RP-09 IN_PROGRESS. Obtain fresh CI evidence on the selected main commit. The new web and Edge digests need a protected release. Before requesting a fresh email, verify that the two signup callers and the protected web handler are active together, that `ECONOVARIA_BROWSER_ORIGIN` pins that exact generated web origin and that any verification override matches. Updating the origin allowlist alone cannot move the email destination. Check session configuration separately. Next complete RP-07 custody, disposable restore and real caller control. RP-09 still needs an in-path first-enrollment design, approved content and a test entitlement, both test identities, disabled scheduler registration and the full protected staging journeys.

**Staging history update, December 15.** [#1148](https://github.com/kohnerbouchard-star/Student-Profile/pull/1148) merged as `b6778e02f1144a3e0dc7845abff60cda295a898d` after 34 passing PR checks. [Native replay](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/49459640719/job/152253345592) passed. [Deploy Staging](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/49459640720) built its candidate and waited without executing deployment steps. GitHub automatically cancelled the preceding queued deployment with no runner. [#1149](https://github.com/kohnerbouchard-star/Student-Profile/pull/1149) at `e4a7cec35883ffc896b020d2a5ab5e0dd9cd7c96` corrects that history check in `scripts/release-pipeline/github.mjs` and `github.test.mjs`. Both new tests reproduced the failure. All 82 targeted tests passed after the correction. The guard recognized all three unstarted GitHub attempts. No workflow, migration, RPC or route changed. Attach fresh CI and release evidence to the resulting main commit. RP-07 and RP-09 remain IN_PROGRESS pending protected backup, restore, real traffic controls, disabled registration and both staging journeys.

### December 15 staging scheduler correction

[#1147](https://github.com/kohnerbouchard-star/Student-Profile/pull/1147) merged at `7ff95917a78a4bfcdfc2e9f34769152349c997c5` after 34 passing checks. [Main CI](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/49451024511) passed and [the candidate](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/49451024547) built without a staging deployment. The local controller rehearsed 26 simulated callers.

[PR #1148](https://github.com/kohnerbouchard-star/Student-Profile/pull/1148) implementation `7730f4478bd1f8e785dd2c777d7c8aec4de15e9f` reconciles the exact six-job native reference and the seven-job staging target. Read-only inspection on December 15 found six disabled staging jobs with matching hashes, schedules and owners. No hosted registration ran. See [the guarded procedure](../operations/release-pipeline.md#staging-scheduler-registration). Local release tests, migration audit, synthetic encryption and restore, seven native migration checks and sixteen maintenance checks passed. PostgreSQL 17.12 used a synthetic cron API. Check the PR for exact CI and merge evidence.

**RP-07 remains IN_PROGRESS.** Provide independent ingress enforcement and scoped protected credentials, capture a fresh staging backup, complete the independently signed full restore, and qualify the guarded disabled registration. **RP-09 remains IN_PROGRESS.** Verify the exact merged staging deployment, both authenticated journeys and post-resume state. No production action is required.

## Historical resume checkpoint before merge

Working branch: `chore/release-pipeline-overhaul-v1`, [draft PR #1142](https://github.com/kohnerbouchard-star/Student-Profile/pull/1142). Initial published implementation: `a45d500b374c57684d3c2b2150862f0ea65acf12`. Read this checkpoint, the task ledger, the beta roadmap, `AGENTS.md`, and `CONTRIBUTING.md` before resuming. Inspect the working tree and active PR before changing branches. Continue this owner; do not regenerate the plan or introduce another release orchestrator.

Current tranche: source implementation, local verification and repository publication. The central CLI integrates migration/provenance, provider, maintenance, compatible artifact recovery, authenticated same-candidate continuation and append-only forward correction, workflow inventory, real persona acceptance and native schema comparison. There are five canonical workflow files: source/native qualification and the four operator operations. The classified repository inventory contains 111 workflows: 104 source/validation workflows and seven bounded operational workflows, including the four canonical release operations. The other three perform source/branch maintenance and cannot deploy. No hosted application or deployment has been performed by this overhaul tranche.

**Next exact items: RP-07, then RP-09.** Connect and qualify actual backup custody/restore and all external caller controls. The implementation authenticates control artifacts but does not yet produce those observations. A first canonical deployment deliberately requires bootstrap recovery/maintenance qualification, so it cannot activate from this source alone. Do not manufacture a controls artifact, mark a manual assertion as a provider observation, or enable a legacy executor to pass that gate. The initial published commit passed canonical hosted CI and full disposable application replay. Every subsequent source commit needs its own qualification. After the controls exist, run protected staging with real Player and Staff fixtures, then report readiness without promoting production.

The owner supplied an encrypted backup ZIP and its passphrase on 2026-12-14. Integrity and age authentication/decryption succeeded; the private passphrase file was deleted after use. Independent restore qualification is recorded separately in the [sanitized inspection](../operations/evidence/release-pipeline/backup-inspection-2026-12-14.json). The archive is a data-bearing PostgreSQL dump with Supabase-specific extensions, and its bundled historical restore receipt is older than the 24-hour release freshness limit. The backup is not committed to the repository and does not by itself establish ongoing immutable custody, a current candidate restore, or external caller control.

The [read-only hosted prerequisites inspection](../operations/evidence/release-pipeline/hosted-prerequisites-2026-12-14.json) found six disabled staging cron jobs and thirteen active production cron jobs. The configured purge scheduler is absent from staging, and several active production schedules are outside the initial reviewed hold policy. The owner confirmed on 2026-12-14 that no workers run on their Mac; that statement does not verify hosted ingress controls. The pipeline correctly blocks those scheduler discrepancies; reconcile them against canonical source before activation instead of widening the policy blindly. Hosted Vercel runtime majors also differ from the repository CI major; the canonical adapter must request and verify its supported runtime line.

## Implementation evidence and limits

- The complete root `npm test` command passed on the final implementation. All **273 canonical pipeline tests** passed. Combined canonical/workflow/context/action-pinning checks passed **279 tests**. The PR-specific authority/context/action-pin checks passed another **26 tests**. Coverage includes migration provenance/atomicity, strict schema normalization, target isolation, provider identities, exact-origin admission, maintenance, receipt failures, GitHub attempt history, recovered staging promotion, repeated corrective attempts, pre-adoption interruption, later first-hold anchors, exact observed-state rehearsal, bootstrap publication absence, and inherited required-worker enforcement.
- Real PostgreSQL 17.12 fixtures passed **seven migration checks and twelve maintenance checks**, exercising SQL execution, ledger insertion, transaction rollback, stale plans, effective-schema drift, maintenance hold/drain guards, unknown schedulers and uncertain committed resume. The fixtures use single-user PostgreSQL and synthetic cron; they do not certify concurrent clients or the live scheduler.
- Backend core TypeScript passed. Aggregate backend typechecking and smoke stopped when the pinned `https://esm.sh/@supabase/supabase-js@2.108.2` import was refused by this execution environment. Pins and guards remain intact. [Hosted canonical CI on initial commit `a45d500b`](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/49223434525) subsequently passed both checks, the complete root suite, credential scan, full disposable application replay, and native migration/maintenance jobs. Later commits require their own exact-source CI.
- All 111 workflow files parsed, all 67 canonical shell steps passed shell syntax validation, and the workflow inventory reproduced without an unclassified historical release writer. Required domain tests were retained or redirected to canonical source; tests dedicated to removed executors were removed with them.
- No schema migration file was changed. Historical ledger aliases, the retained Story correction and raw SQL are preserved as upgrade/provenance inputs. The engine rejects unknown histories and partial guarded batches.
- Vercel promotion checks the current deployment immediately before and after the operation under serialized environment workflows. The provider API has no atomic compare-and-swap; this does not prove that a separate dashboard/API actor cannot race publication. Hosted credentials and provider permissions must be reconciled at activation.
- No protected staging deployment, production promotion, external caller pause, hosted restore, or browser acceptance was performed by this implementation tranche. Source checks are not live release evidence.
- The uploaded backup independently passed age authentication and gzip integrity. Its original migration-ledger COPY data was restored unchanged in isolated PostgreSQL and accepted by the canonical provenance planner, yielding the expected eight pending December versions. Whole-database restore and batch rehearsal remain unverified: the available runtime cannot reproduce the original role/grant bootstrap and lacks `pg_cron`, `pg_net` and `supabase_vault`. No requirements were stripped or stubbed. Private decrypted data and the passphrase were removed after recording sanitized evidence.

## Completion record

Update this section at the end of each tranche with source commit/PR, changed scope, validation commands and outcomes, runtime evidence, unresolved blockers, and the next exact RP task. Never mark a task complete solely because its files exist.

- 2026-12-14: Owner approved implementation of RP-00–RP-10 and strengthened RP-10 to require one release path with historical executable routes deleted. Plan registered during the implementation tranche. Hosted changes: none.
- 2026-12-14: Integrated main through merged #1141 and published the replacement in [draft #1142](https://github.com/kohnerbouchard-star/Student-Profile/pull/1142) at `a45d500b374c57684d3c2b2150862f0ea65acf12`, tree `b1188df4287d9389cb1c283adb8a2e7a3ce4c688`. The remote tree exactly matched the local publication snapshot. The clean published checkout built candidate `release-a45d500b374c-be7542e55e8dbec0` with 476 canonical migrations and 22 deployed Edge functions; this is source-build evidence, not a merged/hosted qualification. Source files: `scripts/release-pipeline/`, `config/release/`, five canonical workflows, Edge catalog target delegation, `vercel.json`, package commands, retained domain tests and the runbook. No application routes, RPC contracts or migration SQL changed. RP-07 authenticated continuation is implemented in the same PR, using the existing staging/production operations and exact failed run/attempt inputs. It retains original worker-state identity and repeats current qualification; actual backup/caller-control producers and durable off-runner checkpoints remain unfinished. Initial hosted checks identified missing PR-specific cross-cutting scope registration and stale Roster composite pins; retain those gates and bind them to the actual published owner before final qualification.

- 2026-12-14 continuation follow-up: added authenticated attempt-chain resolution, complete before/after ledger classification, append-only correction with exact rehearsal evidence, explicit current/inherited/adopted holds, publication and origin reconciliation, and required-worker enforcement. The complete root suite passed, the final combined release suite passed 279 checks, and native maintenance passed twelve checks. Registered PR #1142 with an exact changed-path allowlist; the intended Roster metadata update was missing from published head `29eea87e546f6827121dd7372bdbc83754205fc0`. Both pins still referenced the December predecessor, causing [runtime projection drift](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/49227640364/job/151443735200). This remains source implementation in a draft PR. Next exact work is RP-07 backup/caller-control integration and scheduler reconciliation, followed by RP-09 protected staging and production qualification.

### December 15 continuation on draft #1142

RP-07 and RP-09 remain IN_PROGRESS. The [runbook](../operations/release-pipeline.md) covers the protected custody operation, locked checkpoint and isolated restore command. PostgreSQL 17.12 passed seven migration and twelve maintenance checks. The [synthetic round trip](../operations/evidence/release-pipeline/synthetic-restore-2026-12-15.json) exercised age encryption, ciphertext and dump hashes, full fixture restore and data checks. No database migrations, routes or RPCs changed.

The environment policies pin schedule and SHA-256 from the named canonical migrations. The December 14 observation fingerprints were used only for comparison. All six disabled staging jobs match. The required purge scheduler remains missing. Ten production commands and schedules match. Stock tick archive, purge and cron history differ, including 03:47 observed versus 03:41 in source for cron history. Reject discrepancies pending current provider inspection. The 22 deployed Edge surfaces plus the four previously named callers require live observations. The catalog is a lower bound on external inventory.

Next, qualify dedicated private custody and real ingress controls. Staging needs protected release credentials, enrolled nonproduction fixtures and the exact merged main workflow. The draft cannot provide that run under the current guard. A merge would retire 97 workflow files and 143 release code files, disable Git publication and trigger staging. Do not merge, remove the legacy branch, or promote production to manufacture evidence. See the beta ledger and PR for implementation and CI identifiers.

### December 15 first-main handoff

The owner authorized merging [#1142](https://github.com/kohnerbouchard-star/Student-Profile/pull/1142) after green CI with the first staging approval withheld. The existing Recover Release workflow authenticates a separate custodian signature against the exact database-custody attempt. The canonical CLI checks the full scheduler inventory before any external pause, checkpoints caller state, and requests fresh authenticated provider observations under the deployment lock. See the [first-main procedure](../operations/release-pipeline.md#first-main-qualification). The staging-only private R2 bucket was created with an all-object 30-day lock. The 22 deployed staging Edge functions match the named inventory. No dedicated external controller was visible in the staging functions, Vercel projects or repository history inspected.

RP-07 and RP-09 remain IN_PROGRESS. Next verify actual controller enforcement, scoped protected credentials, isolated full recovery, the missing staging purge job and test identities. Only then qualify the exact main candidate through protected staging with both personas. No other release executor, production change, application route, RPC or migration was introduced.

### Local RP-07 controller rehearsal after #1142

The initial rehearsal at `73daf922cd82e509a826d16d179811dd63f95fb6` adds `staging-controller.mjs`, `ingress-rehearsal.mjs`, `staging-controller.test.mjs` and the CLI's [local-only exercise](../operations/release-pipeline.md#local-staging-traffic-rehearsal). No new release workflow is involved. The initial root tests, backend typecheck and smoke passed. All 296 release tests passed, including eight controller cases. Rehearsal covered 26 simulated callers, actual request draining, a persisted hold, same-attempt checkpoint recovery, denial without a checkpoint, two synthetic fixture probes, replay prevention and exact restoration of prior flags. Killing a separate handler process preserved the outstanding request and blocked resume. No migrations, application routes, RPCs, cloud credentials or hosted runtime changed.

[PR #1147](https://github.com/kohnerbouchard-star/Student-Profile/pull/1147) invalidates stale inspections on restart, probe activity and hold changes. A ninth controller test reproduced early resume with an old inspection and now requires a new inspection after verification. First-main replay also exposed a [scheduler mismatch](../operations/release-pipeline.md#first-main-qualification). Six enabled replay jobs cannot directly satisfy the staging policy for seven jobs and the earlier staging observation of six disabled jobs.

RP-07 is IN_PROGRESS. The local controller does not intercept direct hosted traffic or authorize cross-attempt adoption. Next qualify independent enforcement on the actual staging surfaces, scoped credentials, scheduler reconciliation, backup custody and full disposable recovery before RP-09 protected deployment and authenticated acceptance. The deployment approval remains closed.
