# Story dependency retry containment

Status: IN_PROGRESS. Base main `9df2064d`. No production or staging action.

## Source diagnosis and bounded scope

A failed Story event retains its frozen plan but can immediately reacquire its
lease. A persistent dependency failure therefore replays earlier idempotent
effects on every scheduler tick. Idempotency protects economic results, but does
not prevent repeated requests. Request counts do not establish billed bytes.

This SQL-only forward migration adds retry delay and persistent holds. Active
leases retain priority. A saved currency-volatility plan is held when canonical
FX is not ready or game lifecycle is incompatible. Other failures use exponential
backoff starting at 60 seconds, capped at one hour, and eight attempts per epoch.
The first-ever plan may execute once before reacquisition detects the dependency.

Holds fence expired tokens, retain the original plan/time/tick and lifetime
attempt count, and never create final resolutions. Existing callers receive
`busy`, an empty plan, no lease token and nullable expiry. Persisted effective_at
and nonnegative attempt_count remain valid. The parser accepts this response and
the resolver exits before side effects. Inspected deployed source matches these
compatibility conditions; the executable local regression checks the matching
parser/resolver and invalid-field rejection. No live invocation is claimed.

No currency bootstrap, fabricated baseline, timestamp repair, FX readiness
change, global scheduler pause or economic write is performed by containment.
Canonical cutover repair remains separate and must preserve economic provenance.
Frozen Story times must not be rewritten to accommodate a dependency.

## Guarded release

The service-role-only release RPC checks game ownership, lifecycle, expected
hold reason, historical attempt count and durable hold generation. It validates
FX readiness when the saved plan needs FX. It records a reason and immutable
idempotent release intent, then permits a fresh bounded retry epoch without
resetting historical attempts or effect identity. Every new hold increments its
generation, preventing stale approval after release/rehold at the same count.
Holds never auto-release.

The trusted service caller supplies an owner staff ID; this is not independently
authenticated by the RPC. An eventual authenticated admin caller must derive its
actor server-side, never forward browser-supplied identity, and own its approval
flow. No browser or admin route is added here.

Audit is caller-append-only, not permanent retention. Claim/game/event deletion
cascades remove associated audit rows; actor deletion remains restricted while
referenced. This preserves existing game deletion behavior and makes no separate
retention promise.

## Ownership and validation

PR #999 owns durable Story adapter/Contract replay. This patch does not edit those
TypeScript files. When stacked after it, its immediate-retry database fixture
must advance only the rollback fixture's retry time before asserting reacquisition;
all replay/ownership/stale-token assertions remain required.

- Eight source/workflow-contract tests, 17 runner safety tests, one executable
  parser/resolver compatibility test and three existing redactor tests pass locally (29 total).
- Migration validation: 463 unique versions; whitespace check passes.
- Rollback-only PostgreSQL proof covers delay boundaries, high historical attempt
  counts, frozen identity, active lease priority, dependency holds, release
  fencing/idempotency/ownership, generation ABA, completed replay and RPC ACLs.
- Multi-session proof observes actual lock waiting. It covers competing claims,
  both finalize/hold orderings, concurrent releases, release/claim, and both
  readiness/lifecycle-change orderings. Expiry alone does not fence finalize:
  finalization that wins the authority lock first is allowed by existing behavior.
- Actual PostgreSQL and concurrency proofs have NOT run locally: Docker and psql
  are unavailable. Source tests are not database qualification or merge readiness.

## Dedicated disposable CI

The prepared workflow is same-repository, named-branch pull-request-to-main only,
with contents-read permission and no persisted checkout credentials. It has no
manual dispatch, secret references, deployment environment, project linking,
remote database command, production/staging access or artifact upload.

Pinned: Ubuntu 24.04, reviewed action SHAs, Node 22.23.1, npm 10.9.8,
lockfile Supabase CLI 2.109.1, and runtime-verified local PostgreSQL image
17.6.1.143. The runner rejects dirty/untracked source and external connections,
checks a fresh local container, resets from the exact PR head and verifies applied
migration versions before running serial and concurrent tests. Sessions have
server/client deadlines and named-backend cleanup. Fixtures are rolled back or
removed within the disposable database; teardown uses --no-backup.

Raw CLI/database output remains in temporary runner files and is never uploaded
or printed. On failure, the existing fail-closed redactor sanitizes and validates
the entire log before a bounded 120-line sanitized tail is printed. The redactor
and its regression test are locked read-only in this PR authority. Independent
source and workflow review found no remaining source blocker; exact-head real
PostgreSQL CI must still pass before a merge decision. No release approval is
implied by a draft PR or passing disposable tests.

## Qualification follow-up

Exact-head dedicated run 44016740068 passed all 24 initial local-contract tests,
migration validation and disposable PostgreSQL startup. Acceptance failed before
its diagnostic could be observed because the original workflow suppressed raw
output. A reviewed sanitized diagnostic path is added without relaxing any gate;
the underlying acceptance cause is not yet claimed or guessed.

A separate scratch Git regression reproduces a freshness-check defect: clean
`git status` updates the `.git` directory mtime while the immutable checkout HEAD
file stays unchanged. The harness now uses the HEAD file marker rather than that
mutable directory. Exact SHA, clean-tree, Docker identity/image, and stale-container
rejection remain enforced. This is a reproduced defect consistent with the early
CI failure, not confirmation of the original suppressed exception. Sanitized CI
diagnostics and exact-head database rerun remain required.

## Separate bounded suffix accounting

Existing database replay rejected the new migration because its immutable suffix
registry did not include it. The local follow-up appends exactly this migration
with raw and normalized SHA-256 digests and order 15, retains all 14 predecessor
identities, and adds a prefix-hash regression. Strict total-count assertions move
to 15; no wildcard, digest bypass, certificate rewrite or U1 workflow change is
introduced. All 27 existing-plus-new source/ledger/suffix tests pass locally.

The expanded source scope selects 34 workflow families: 60 active job tuples and
10 guarded templates. The additional Phase15 source contract runs, while all four
live convergence jobs remain literal-false guarded. Authority retains earlier
checks and adds that source gate (96 required / 61 critical), with all production
and secret prohibitions unchanged. Independent review precedes publication.


## Disposable reset identity correction

Dedicated run 44022030220 at exact head `50c54bb3` passed 29 local-contract
tests, migration validation and disposable startup. Its sanitized failure was
`Disposable database identity changed during reset`, before serial SQL acceptance.
The [official CLI reference](https://supabase.com/docs/reference/cli/supabase-db-reset)
documents that local reset recreates the Postgres container. The harness now
revalidates the replacement's exact-head invocation, local Docker context,
running state, project label, pinned image reference and immutable image digest,
and requires a new container created after reset started. All SQL sessions target
that verified replacement ID; source cleanliness and exact migration-version
checks remain mandatory. No workflow, migration or SQL acceptance assertion was
changed. Fourteen replacement/wiring regressions bring local containment tests
to 43 passes. Real serial/concurrent PostgreSQL acceptance remains unqualified
until a fresh exact-head disposable run passes. No live/staging action occurred.

Independent review reran all 43 tests and cleared the four-file correction.
The local full root aggregate stopped at five unrelated security-metadata tests
because `@supabase/supabase-js` is absent. Locked installation is blocked by the
executor's Node 24/npm 11 versus the required Node 22/npm 10; no engine guard was
bypassed. Exact-head hosted CI uses the pinned toolchain and remains required.


## Fixture lifecycle projection correction

Exact-head disposable run 44024484351 at `6e3b482a` passed all 43 local
contracts, the fresh reset guard and migration-version verification, then failed
serial fixture setup at `game_sessions_lifecycle_status_projection_check`.
The canonical lifecycle migration and transition RPC project draft and paused to
status `disabled`, not `active` or `paused`. Existing Story claim/release guards
therefore fail closed for a canonical paused game. Broadening production guards
to make a fixture pass would change gameplay semantics and is out of scope.
The serial fixture now explicitly proves paused/disabled claim and release denial
with no audit write, then resumes active/active for unchanged success cases.
Concurrency starts active and exercises both draft and paused transitions in both
lock orderings, resuming active between cases. No prior assertion is removed;
constraints, trigger behavior and production SQL remain unchanged. A regression
checks all six lifecycle-update sites, explicit paused denial coverage and both
concurrency lifecycle states. 44 targeted tests pass locally; exact-head real
PostgreSQL/concurrency CI must rerun. No live/staging action occurred.

## Reconciliation with main on 2026-11-26

The original draft head was `025b868f0b78761edd37105268a374fecb222540` and its
[disposable Story run](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/44026115963)
passed. Four database jobs rejected an unregistered game-scoped table.
Three other jobs rejected the resulting foreign-key or prospective registry
fingerprint. Disposable PostgreSQL reproduced both mismatched hashes from the
old audit-table DDL. Applying the nonce migration by itself left all three
purge fingerprints unchanged.

The existing draft integrates main `b62f10ffda169fd6f884cc3a254c136fbd6b862d`.
The unmerged Story migration registers its audit table and orders it ahead of
its claim and resolution. The database batch, finalizer and purge worker agree
on exactly 208 registered tables, 461 foreign keys, 207 ordered deletes and
finalize cursor 208. The transition checks the previous table, order and FK
hashes and both prior purge function definitions. It rejects active DB-stage
purges and in-flight cursors. The prior worker API and request, game, token,
authorization and physical zero-row checks retain their behavior. The worker
source changes only seven fingerprint and cursor literals. The previous 16
suffix entries and all applied SQL remain byte-identical. Story is item 17.

The actual serial acceptance SQL passed on a disposable PostgreSQL 17 catalog
reconstruction with the native claim, fail, release, finalize and purge batch
functions. The held RPC returned before the effect writer could run. The
batch removed the target game's audit rows and preserved its claim and all
comparison-game audit rows. A bare baseline, in-flight cursor and changed
function definition failed closed. The 98 focused source, runner, authority
and release contract cases, Business source contracts and repository-wide
tests passed. Full Docker replay and the final GitHub checks remain pending.

The production preflight reported 464 ledger rows, with all 15 pending
predecessors and the Story version absent. Two recently active claims each
had 8,981 attempts. The existing worker claims before entering plan
execution, and a held claim returns the established `busy` result. The
observed impact POST conflict and success read pair remains a writer replay
path for any admitted execution. The reviewed change limits admission.
Fresh deployed worker identity and incident recovery remain to be witnessed.

Production requires reviewed contiguous convergence and a coordinated purge
worker release. The historical exact Story release pattern pins the
migration, checks the ledger and commits DDL and ledger together. Its old
source pins and trigger do not authorize this migration. No production
workflow, release gate, migration apply or hosted database access is part of
this repair. The separate protected staging evaluation remains tied to its
original source and prior 16-entry plan.

## Separate Story follow-on after the 15 pending migrations

At main `3b4d70093b15d178ecb343d964b0f441de4fe042`, the rehearsal plan
counts the previously recorded nonce `20260921044500` first. Its 15 pending
migrations run from `20261004145731` through `20261113025003`. The Story
migration `20261117180000` is the sixteenth pending migration, entry 17 in the
full suffix history. Its Git blob is `cab79a67e43cfe6ad53126e2c3e47f13f4e3405f`.
The protected 15-migration release keeps its own source and scope.

| Purge contract | After the 15 predecessors | After Story |
| --- | ---: | ---: |
| Registered tables | 207 | 208 |
| FK edges | 460 | 461 |
| Ordered deletes | 206 | 207 |
| Finalize cursor | 207 | 208 |
| `game-data-purger/index.ts` Git blob | `40af2cd76bdb59cac0ca99a1222482943459b977` | `fcd7e27d74d0e91f01b1c84188900f46fb2f9764` |

1. Verify completion of the contiguous predecessor ledger in the target and
   attest the deployed worker to the predecessor source. `20261004202506`
   checks the actual 460-edge graph and updates the batch and finalizer. The
   Story migration checks the exact registry, graph and delete-order hashes and
   both predecessor function definitions. The worker source changes seven
   fingerprint, count and cursor literals.
2. Before the separately approved Story release, hold new armings and
   confirmations. Drain any existing destructive work using the matching
   predecessor pair or stop the release pending operator reconciliation.
   Keep the global lever disarmed via the authorized `disarm_game_data_purge_v1`
   operation, which clears `arm_id` and `armed_until`. The claim RPC checks
   that lever under the singleton row lock. Verify prior worker invocations
   have finished, including asynchronous R2 operations, and hold rearming
   throughout the cutover. A worker can already have passed preflight when
   the lever is disarmed. The migration's transaction lock ends at commit.
3. With that hold in force, apply the exact Story SQL and its ledger receipt
   atomically through the approved follow-on release. Under the control-row and
   request/registry/order locks it rejects every nonterminal request with a
   nonzero `db_delete_cursor` or status `db_deleting`, including cursor zero.
   Leave any blocked cursor intact for operator reconciliation against its
   original delete order. The new audit child precedes its claim and resolution.
4. Keep the hold until the target database returns all three exact successor
   counts and hashes and the matching worker artifact and runtime binding are
   attested. A mixed worker/database pair rejects the fingerprint checks after
   the worker has already claimed a request. Use read-only attestations. Resume
   ordinary operator-controlled arming and fresh confirmations only after both
   sides match. Missing evidence of drain, a safe cursor, or the paired release
   keeps this follow-on blocked.

Draft head `e57d843305b580703487ffbdf1b28ef878b20e2e` passed the disposable
schema rebuild, serial and concurrent contracts, and cleanup in
[run 45764631190, job 139722461826](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/45764631190/job/139722461826).
That receipt belongs to that commit. The local reconciliation needs its own
verification. A quieter production request rate cannot establish the deployed
worker identity, database contract, or completion of this transition.
