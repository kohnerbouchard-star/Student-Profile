# Exact-head qualification plan

## December 2 candidate and release order

Two independently initialized local PostgreSQL 17.6 databases replayed the same 464 base migrations and the three follow-ons. The final schema and runtime catalog matched on both. Fatal context-aware lint covered all 533 functions with zero errors. Its negative control detected an injected undefined column. Raw CLI lint without the temporary table context still reports the historical 42P01. The signed stock runner used the locked SDK, real PostgREST and the full database. Two market-open ticks with zero macro snapshots returned `fx_not_ready` before an affected claim, impact or FX call. The ordinary Story finalized. After ten real fixture macro rows became available, bootstrap selected the later cohort, wrote 11 currency values and ten links, and the next tick queued one shock and finalized one affected Story. A fourth tick advanced stock without duplicating an effect. The existing banking initializer created 22 ledger entries during separate bootstrap. None of the four Story ticks added ledger entries. This route used an explicitly signed synthetic game and local PostgreSQL. The orchestrator's scheduler selection and hosted Realtime delivery need their own observations.

1. Verify each target independently against the exact source, expected ownership, grants and function preimages. The reviewed clean staging and production ledgers each contain 464 entries with 39 versions unique to each. The existing production workflow targets the old staging project. An independently verified production target and its protected release route are prerequisites. The rehearsal plan retains roster and private login at positions 15 and 16.
2. In an independently qualified target, use the approved migration path in order: 17 `20261117050144` (name resolution), 18 `20261117050145` (FX temporal provenance), then 19 `20261130085304` (Story readiness). Confirm the service role alone can execute the new claim wrapper, the original claim remains available, and PostgREST can resolve the new signature before deploying callers. The caller still delegates leasing, retries and frozen-plan idempotency to the original claim function.
3. Stage and verify both `stock-market-runner` and `stock-market-orchestrator` from the same reviewed source. Each bundles the Story callback. The stock-runner-only manifest is insufficient for this change. Verify due stock progress and both Story outcomes on staging first. Keep the immediately preceding function versions available for rollback. Returning to either old caller can reintroduce retries while inputs are missing. Use a reviewed forward correction for migrated SQL.
4. Separately authorize one game-scoped invocation of the existing owner-only `initialize_fx_authority_for_game_v1` with policy baseline disabled. Verify target game identity, current fixing/runtime state, legacy pair count, hash/coherence and selected cohort against the approved evidence. Stop if they drift. Preserve the original cohort selection when complete inputs predate the legacy matrix. A later cohort must be complete and within both the requested horizon and current time. A zero-macro game waits for the legitimate upstream inputs. The migration installs definitions; the owner operation can also initialize the existing banking operating buffer and requires explicit review of those effects.
5. Observe actual market-open progress under the deployed sources, including the affected Asia/Seoul game's configured calendar. Require a due event, a successful stock tick with a positive insert count, and execution of the Story hook. Compare traces for the same active interval, normalizing by successful qualifying ticks. On a missing-input game, expect bounded `fx_not_ready`, unchanged attempt count and zero impact POST 409s, duplicate-impact readback GET 200s and FX RPC 400s attributable to that event. On the recoverable game, require a durable once-only resolution and queued shock, then a subsequent successful eligible tick with no repeated effects. Reconcile the attempt and effect counts against database state. Runner v55 and orchestrator v44 previously gated before Story at market close; an off-hours zero cannot satisfy this gate.

The November 29 23:00–23:31 UTC reference interval contained 16 successful stock-tick traces, 1,278 impact POST 409s, 1,277 impact GET 200s and 32 FX HTTP 400s. A separate one-hour sample recorded 2,397 POST 409s and 2,397 GET 200s. Use each sample's own window and denominator. Trace co-occurrence alone establishes neither the FX failure cause nor billed egress. No hosted recovery or observation is part of the local qualification.

## Historical draft qualification

Prior exact-head run `44018032749` passed both migration replays and serial acceptance, but strict whole-schema lint failed on 12 baseline function errors. The expanded tests below are authored, not yet executed. No live/staging project is a test target. Use a disposable local
Supabase/PostgreSQL17 service with the complete ordered migrations, not a toy
schema or mocks. The existing acceptance runner rejects non-loopback targets.

## Single-transaction acceptance

Run migration replay/lint, `node scripts/validate-supabase-migrations.mjs`, then
`node scripts/canonical-fx-authority-database.mjs`. Added rollback-only cases:

- zero macro input remains zero and blocked;
- nine-country cohort cannot satisfy ten-country readiness;
- request horizon before cohort rejects; future cohort rejects even if caller
  supplies a future horizon;
- earliest of two eligible complete cohorts wins;
- coherence tolerance accepts the unchanged 1e-8 boundary, rejects 2e-8;
- 89 legacy pairs remain blocked;
- original rates, complete cohort links and separate provenance preserved;
- existing historical cohort behavior and policy-baseline timestamps unchanged;
- bootstrap replay does not duplicate or rewind authority;
- Story queued with pre-cutover frozen eligibleAt replays once;
- full existing daily load/apply/replay consumes a pre-bootstrap eligible shock
  once, while an authorization newer than the fixing remains queued.

The full-consumption fixture is direct rollback-only historical authorization
setup, not evidence that a newly queued production shock has already executed.
The dedicated draft-PR-only `--real-clock-story-proof` extension now connects an
actual queue RPC to a real future named-zone 08:00 boundary, waiting at most
65 minutes without rewriting authorization timestamps. It uses actual-clock
claim/apply, validates the exact +75-bps NRC movement and one consumed link,
replays without writes, and checks the next input omits that authorization.
The result uses the existing SQL renderer and canonical database validation;
it is not JavaScript-engine end-to-end evidence. The default historical harness
retains its 150-second timeout. The opt-in client watchdog is 90 minutes and
this dedicated workflow is bounded at 100 minutes; disconnect rolls back the
fixture. No production clock or time guard is changed.

## Required multi-session races

The new `fx-temporal-cutover-concurrency.mjs` harness uses an exact-head, fresh, pinned local Docker database, independent connections, bounded barriers and cleanup. Its implemented subset is not full race completion.
Do not label serial savepoint tests concurrency evidence. Use independent
connections; preserve all existing timeout guards and reject hosted URLs.

1. Implemented for a policy-baseline fixture, not yet executed: two bootstraps, same fresh fixture, overlapping transaction windows. Assert
   one initialized/one replayed, exactly one bootstrap and11values/10links,
   identical returned canonical pointer. The fixture has zero legacy rows; concurrent preservation of 90 legacy source rows remains pending (serial preservation already exists).
2. Implemented, not yet executed: bootstrap replay vs daily worker. Hold runtime row lock in worker, start
   replay, publish daily fixing then commit. Replay must return latest fixing,
   never restore bootstrap or replace next_due_at with an earlier boundary.
3. Implemented, not yet executed: reverse order of race2: bootstrap acquires its locks first; worker waits and
   then operates on the canonical pointer. Check no deadlock, lost lease or
   skipped/duplicated fixing.
4. Implemented, not yet executed: lifecycle pause/resume vs bootstrap/replay in both orderings, plus initially paused bootstrap. Paused runtime
   must not become scheduled through a replay accidentally; resumed scheduling
   must respect lifecycle authority and retain the latest fixing pointer.
5. Held Story release vs lifecycle pause/teardown and FX readiness change, with
   the separate retry-containment owner. Assert exact game/attempt fencing and
   preservation of plan, effectiveAt, attempts and idempotency. No fixture may
   bypass lease ownership or mark failed claims completed to finish a race.

Static review exposed pre-existing replay rescheduling paused games. This
unmerged candidate now locks the game lifecycle before bootstrap advisory and
runtime locks, matching lifecycle-trigger order. The game lock is `FOR NO KEY UPDATE`, compatible with the worker foreign-key `KEY SHARE`, and retains a null due time
in all three paused bootstrap/replay schedule paths. Active scheduling and
latest-fixing pointer selection remain unchanged. This bounded correction
requires the new actual PostgreSQL race proof; it is not a waived test. Candidate is not rollout-ready until
these outcomes have actual PostgreSQL evidence.

## CI/publication

Existing canonical-FX workflow is historical PR671/base-branch restricted.
Do not weaken it or pretend it runs on a new main-target PR. Prepare a separate
exact-head scoped draft-PR workflow/authority with the approved PR number after
publication is authorized; include this migration and acceptance script in its
path triggers. Pin actions/dependencies and use local DB only. Run full required
root/backend checks and independent final-head review. Retain existing release,
U1, migration-parity and production-denial gates.

## Recovery boundary

Passing tests qualifies code only. Recovery still needs an explicit approved
release manifest and exact-game operational guard: expected blocked reason,
no existing fixing, expected matrix timestamp/hash, source rate count/coherence,
expected cohort timestamp/hash, lifecycle and policy. Acquire appropriate locks
and fail if those inputs changed. Never run against all games: the genuine
zero-macro game must remain blocked. Resolve quota and missing migrations as
separate release prerequisites. Observe actual future fixing and Story claims
before declaring the incident recovered.


## Run 44029739972 follow-up

Both complete replays passed, then the new receipt assertion failed parsing an
unquoted reserved `authorization` alias before the real-time wait. The alias is
corrected without changing its predicates. Generated default and opt-in SQL were
parsed with PostgreSQL parser pglast7.23; restoring the old alias reproduces the
syntax rejection. No runtime success is inferred from parsing.

Two additional baseline games exercise daily worker/bootstrap replay in both
orderings with real claim/load/apply and idempotent apply, exact cardinalities,
lease release and pointer/schedule preservation. Worker-first deliberately holds
runtime, waits for bootstrap to block, then inserts the validated daily fixing.
This exposed the implicit FK game-row lock hazard: `FOR UPDATE` would deadlock;
`FOR NO KEY UPDATE` retains lifecycle serialization and permits FK `KEY SHARE`.
See PostgreSQL17 [lock compatibility](https://www.postgresql.org/docs/17/explicit-locking.html).
Quick races run between the two full replays, so the second replay clears their
committed fixtures before the long rollback-only proof. Concurrent legacy90-row
preservation remains pending: the canonical schema rightly forbids inserting
historical rates. A separate pre-canonical seeded replay is required; immutable
triggers are not disabled. New exact-head hosted qualification remains required.


Run `44037890405` confirms both worker/bootstrap orderings and lifecycle races
passed on PostgreSQL, plus both replays. Long-proof qualification failed before
its wait because timezone cannot change after bootstrap. The revised extension
creates a dedicated game with timezone set before bootstrap; it does not bypass
the immutability trigger or mutate the earlier serial fixture. Its real-clock
proof remains unqualified until the corrected exact-head run passes.
