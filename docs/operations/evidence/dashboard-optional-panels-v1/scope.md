# Dashboard optional panel isolation

Item: DASHBOARD-OPTIONAL-PANELS-001.
Status: IMPLEMENTED_NOT_MERGED in draft #1083. Initial implementation source
2021f3e1; current main normally integrated. Source-only; no live fix or release claim.
Actual PR 1083 has an exact-path verification manifest; no inherited CI receipt or
Roster source pin is claimed as fresh qualification.

Only Dashboard Store listing and Contracts convenience reads are isolated.
A failed read returns bounded optionalPanels availability metadata; empty arrays
under an unavailable panel are explicitly unconfirmed. Successful empty reads
retain the existing healthy response shape. Every healthy snapshot and query-trace
golden remains unchanged.

Game/session/ownership, cash, stock holdings, orders, trades, inventory/purchase
reads and market reads retain their original fail-closed behavior. Optional reads
also propagate 401/403 authorization failures. No permissions, identifiers, routes,
economic writes or database definitions change.

The Player projection retains previously loaded dedicated route data when a
Dashboard convenience read fails. Counts and inventory estimates become unknown,
and Contracts guidance reports unavailable until its dedicated read succeeds.
Dedicated ready/loading/unsupported resource states retain their authority.

## Verification

- New frontend regressions failed on the predecessor and pass on the candidate.
- Native Deno repository and authenticated HTTP suite: 64 pass; financial snapshot
  hashes and exact scoped query traces remain unchanged.
- 50 focused frontend normalization/readiness characterization checks pass.
- Full Player verification and full backend typecheck (28 Edge roots) pass.
- Backend smoke passes.
- Mounted real adapter/shell desktop/mobile qualification: 10/10 pass on pinned
  Chromium 147. All external requests are blocked. Optional failures preserve entry
  and Banking navigation; core 401 produces the existing signed-out waiting state
  and core 503 an error, with no authenticated Dashboard or retained terminal data.
- Root npm test passes on the committed union with main edd76e93, including the
  regenerated architecture inventory and exact currency assembly guard.
- Financial/finite-source/actual-PR authority guards: 106 pass. No checks, source
  readers, allowlist scopes or thresholds are weakened.
- Final implementation/verification source: 8a401175 (documentation receipt follows).

## No-live-change receipt and merge order

No hosted settings, credentials, databases, deployments, emails, password flows,
branch protection or release/production changes. The feature branch opts out of
Vercel deployment. No live mutations or authenticated production sessions used.

Merge dependency: #1082 must land first so vercel.json source changes no longer
trigger the retired automatic production domain-activation workflow. Normally
integrate actual main and rerun exact-head qualification before merge; this draft
does not contain or duplicate that release patch.

Protected staging validation and release authorization remain separate. Banking
money precision and the existing #735/#1077 ownership are outside this patch.

## Exact-head CI contract repair (2026-12-03)

Continue existing #1083 at `eb19afdc2cafe06d1ccafb6e8efe64887f4ef553`, preserving actual main `edd76e93d47c53aa064802a91ab6b806ea48d702`. Runs `47061078120`, `47061077976` and `47061077637` exposed a missing exact preview opt-out assertion and a replay guard bound to the old projection signature. The suffix assertion now adds only this branch's exact opt-out, retaining whole-config equality. The historical replay helper accepts two exact paired signatures (old/old or optionalPanels/optionalPanels); mixed, replaced or duplicated inputs and removal of `&& marketOpen` remain rejected. Existing inline historical upgrades, ownership counts and inactive-state denial remain intact. Runtime Dashboard/projection, core reads/errors and trace bytes are unchanged from the predecessor.

Validation: 39 layout/suffix cases, 146 native calendar tests, eight synthetic Staff timezone cases, Create Game timezone smoke, migration-source audit and 86 native Dashboard handler/repository cases pass. The actual predecessor fails the installed-layout regression. The complete six-script historical generator sequence leaves installed source/migrations unchanged, and a second full replay produces a byte-identical patch. Repository `npm test`, core backend TypeScript and 41 retained authority/currency/layout tests pass on Node22.23.1/npm10.9.8. Aggregate Edge typecheck stops on unchanged frozen esm.sh Supabase SDK connection refusal; dependency/lock policy is unchanged. Full smoke and fresh hosted exact-head CI remain unqualified locally. The exact PR authority retains prior requirements and adds these guarded replay paths/jobs plus its own Roster attestation. The complete public source carrier includes all code, authority and evidence; its pin child changes only four SHA/tree values. No workflow/verifier/runtime predicate, hosted setting, database, deployment or financial write change. Merge remains held behind #1082 and fresh actual-main integration.
