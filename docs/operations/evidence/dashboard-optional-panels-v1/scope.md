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
