# December 2026 migration ledger provenance

This policy covers the migration roster at Git commit `c4caaef8150196cf58f1c044bfff34b9c06e4b64`. It verifies ledger evidence for clean staging and production. A passing result covers migration identity and the pinned statement hashes. Protected capture, effective schema parity, recovery, runtime qualification and release approval remain separate requirements.

## Historical evidence

- The frozen 273-row production history through `20260816120013` is preserved inside the current 291-row history. All 18 additions belong to the Phase 15 production prelude. The protected production job verified recovery and completed the rollback rehearsal and atomic convergence. [Protected production job](https://github.com/kohnerbouchard-star/Student-Profile/actions/runs/35551077276/job/106186000457)
- After the cutoff, 16 canonical names correspond to earlier production versions. Ten stored production statements equal their canonical Git source bytes, four equal the source with one trailing line feed removed, and two have documented follow-up corrections.
- Production Story migration `20260818055229` used two different trim calls. Retained migration `20260818055351` contains the canonical replacement definition and its privilege restriction. Current production and staging agreed on all seven covered Story routines and grants, including that replacement.
- Production Campaign migration `20260818063320` omitted Lumenor Starfall in two terminal scarcity lists. The recorded correction `20260818083110` matches the canonical correction `20260818122200` apart from its trailing line feed. Current production and staging agreed on the corrected stored, embedded and calculated digest `sha256:ded8e2bb638c609553cbbd70b26ba6577109e570856edd503043e8d054877567`, both location lists, zero stale pins and the one-Campaign-per-active-ready-game invariant for the beta pack.

The policy retains the recorded production identities. The verifier maps the pinned version/name and statement pairs to a canonical projection in memory and checks the complete result against the repository roster.

## Read-only command

Collect each full ledger through its independently authenticated and protected project connection. Keep the project reference from the verified connection binding, and use the following projection for the `migrations` array. The projection omits SQL text.

```sql
select
  version,
  coalesce(name, '') as name,
  cardinality(statements) as "statementCount",
  encode(sha256(convert_to(array_to_string(statements, E'\n'), 'UTF8')), 'hex') as "statementSha256"
from supabase_migrations.schema_migrations
order by version;
```

Provide each capture as a JSON object with `projectRef` and `migrations`. Use the capture from `hyagywlfurjjscsfxhkr` for staging and `cgiukdjwicykrmtkhudh` for production.

```sh
node scripts/release-target/ledger-provenance.mjs before staging-ledger.json production-ledger.json
node scripts/release-target/ledger-provenance.mjs after staging-ledger.json production-ledger.json
node --test scripts/release-target/ledger-provenance.test.mjs
```

The `before` state requires all eight December migrations in staging and none in production. The `after` state requires production to record all eight canonical identities with one statement per row containing the raw Git source, including its final line feed. A partial apply, altered payload or unexpected identity fails either state check.
