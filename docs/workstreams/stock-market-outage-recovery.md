# Stock-market missed-minute recovery (offline qualification)

Tracks #1090. This draft does not enable recovery. Run
`node --test scripts/stock-market-outage-plan.test.mjs` with the repository's
Node 22+ runtime. It uses the existing Stock exchange calendar and has no
database, scheduler, worker, migration, or network dependency.

## What the repo does today

The orchestrator dispatches a game to the existing runner. Its runtime
repository calls `get_next_stock_market_tick_index` for the next sequential
game tick. That index is not a wall-clock watermark and cannot tell us which
open exchange minutes were missed. A cold archive checkpoint similarly means
data through a boundary was archived; it is corroboration, not a license to
recreate cold data or advance the gameplay cursor. Keep both meanings intact.

## Smallest safe shape

1. **Prove why the gap exists.** Persist separate, per-game/exchange progress
   in UTC whole minutes, plus immutable calendar version, game timezone and
   a durable activation/eligibility epoch. A missing cursor means no replay.
   Read authoritative historical eligibility/maintenance/config transitions and
   the tick ledger, not just today's flags or lack of logs. A verified outage
   must cover an uninterrupted interval while the game was active, licensed,
   and intentionally unpaused. If history is missing or boundaries disagree,
   hold that game. Do not bridge a pause, expiry, game reset, timezone/calendar
   change or unsupported calendar. The prototype requires one proven interval;
   its fixture uses the current calendar defaults, not an approved holiday
   calendar for a new exchange.
2. **Plan without side effects.** The planner scans elapsed UTC minute keys in
   chronological order through the last fully elapsed minute, applying the
   game-configured IANA timezone and the same close-exclusive open predicate
   as live trading. Prototype ceilings: 1,440 scanned minutes and 60 proposed
   open minutes per call, and operator review above seven wall-clock days.
   Each ceiling is independent: weekends still consume a bounded scan budget.
   A resumed batch starts from the last **committed** watermark. A plan's next
   scan position is only a proposal; do not jump past uncommitted candidates.
3. **Start with price/chart recovery only.** The existing worker may eventually
   call a separate, explicit chart-repair transaction, never the full live
   tick path for old minutes. Do not match orders, move money, issue ledger
   entries, or enqueue Story/news/notifications on replay. Require original
   versioned market inputs and continuity from an existing checkpoint; if the
   historical state needed for a truthful price cannot be reconstructed, leave
   a marked gap rather than inventing a price or using current inputs. Repair
   must not alter sequential gameplay indices, current prices, or historical
   rows owned by the live runner. If the schema cannot express a chart-only
   projection without changing those meanings, stop and qualify that change
   separately before enabling anything.
4. **Commit once.** For a future writer, reuse the existing per-game
   serialization boundary against live processing. Validate expected watermark
   and epoch inside the write transaction. Commit one receipt per game,
   exchange and UTC minute and one bar per game, exchange, instrument and UTC
   minute, with uniqueness enforced in storage. Use all-or-nothing receipt,
   bars and watermark advancement (or an explicit reviewed gap/hold rule).
   Reconcile an already-present live/cold result by verified identity rather
   than replacing it. Retrying, concurrent dispatch, a crash after commit,
   and a changed activation epoch all need a real database test before rollout.
   Use the existing scheduler only; no second cron job.

## Verified now versus later

The offline tests cover Friday close through Monday open across DST, Seoul
opening, closed-minute scan bounds, cap/resume, stable identities under a
simulated duplicate, absent or uncertain provenance, changed history scope,
long-backlog hold, and exclusion of a still-forming minute. They do not prove
database-level deduplication, the existence of suitable historical inputs, or
the deployment's outage/eligibility evidence. Next: a write-free inventory of
the recorded tick timing, archives and eligibility history before designing
any storage or worker change.

## Checkpoint-based acceptance gate

- The full-tick persistence hook evaluates a V3 capture every 60 sequential
  ticks. V3 carries a versioned configuration, seed/engine, as-of macro
  snapshots, the event/regime cohort active at capture, and asset state.
  Require a complete V3 result from the recovery-chain verifier, including
  its input/state/config/aggregate hash and complete-tick checks. It is an
  anchor for that tick, not proof of subsequent minute-level inputs.
- Do not reuse the live runner's latest-snapshot query for reconstruction.
  It ranks the snapshots but does not constrain them to a historical instant.
  The checkpoint capture does use `effective_at <= last_tick_at`. For any
  proposed historical instant, require a trustworthy input cohort available
  at the time, including audit evidence for later edits/backdated entries.
  Include a future-snapshot negative fixture: a later snapshot must not
  affect the target tick. In an offline sanity check, identical price (100),
  tick (61) and seed with the existing bullish vs stressed macro fixtures gave
  prices 102 vs 97.53 and volumes 15,286 vs 16,312. The 90 retained-engine
  regression cases passed; this example is not observed-tick parity.
- Before testing an outage, use a disposable game to capture a complete V3
  checkpoint at tick N and independently persist the uninterrupted next
  authoritative tick using the ordinary runner. Compare the reconstructed
  N+1 rows against what was actually persisted (same asset scope, previous
  price, price, volume and both volatility fields). Preserve the exact
  input and source revisions; do not generate both expected and actual from
  the same reconstruction path.
- In a separate outage fixture, compare the proposed repair boundary with
  the first observed resumed bar. The engine compounds from prior price, and
  reads order hot/cold rows by sequential tick index; valid synthetic prices
  can still splice incorrectly. Keep repair separate from authoritative
  ticks and include a visible-gap case when provenance or continuity fails.
  Do not renumber or change observed bars to force a match.

The repository demonstrates checkpoint capture and verification semantics;
it does not demonstrate hosted completeness or that a specific historical
gap can be recovered. No hosted reads or writes were used for this check.

## Observed restart and Player chart (issue #1090)

The disposable restart test ([run 47481603879](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/47481603879))
skipped one open minute and then persisted tick 2 normally. Both assets had
a price discontinuity and an index collision at the splice. No stored state
changed during the reconstruction probe.

The Player Market chart therefore breaks its line and shaded fill between
loaded observations at least two minutes apart. Isolated real observations
remain visible as dots, and the chart reports gaps in the selected range.
It does not infer the cause: market closures, sparsely sampled history, and
interruptions can all leave gaps. Smaller intervals are not classified.
Admin charts, stored prices, orders, balances, scheduling, APIs, and database
migrations are unchanged. This is presentation, not automatic outage recovery.

Local Player source, Market flow, and local-control tests passed. The existing
Player Terminal Verify workflow is the desktop/mobile browser gate; it has a
fixture for a single skipped minute and both chart range buttons. The local
Chromium installation was incomplete. No staging or production change.

## Archive cadence correction

The Player history read already supplies both one-minute ticks and verified
five-minute archive buckets. The chart now carries the archive resolution as
an optional read-only field. Consecutive archived bucket starts connect; a
missing archive bucket, or a full missing raw minute after the boundary,
leaves a gap. Unmarked rows keep the conservative raw-tick behavior.
Older API responses remain accepted. Qualify the Player Edge read and chart
together so the UI receives the new field. No SQL, schedules, price data,
orders, or release configuration change.
