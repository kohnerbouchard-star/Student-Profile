# Release clean staging contract — source-only receipt

Item: RELEASE-CLEAN-STAGING-CONTRACT-001. Base: a61559cff558f7071d1a3569c8e1364ba539d832.
Status: IMPLEMENTED_NOT_MERGED in draft #1082. Runtime/source implementation:
 d7a979ca4f5729aaca6056ac8bfec3555a9921ad. No live validation or release claim.
First clean-target publication is explicitly HELD in the publication job.
Removing that hold requires a separately reviewed source change backed by exact-SHA
protected preview Player/Staff acceptance, live parity and Edge convergence.

Main remains disabled for Vercel Git deployment; release/production remains the
only enabled production release branch. The former automatic domain activation
workflow now runs a credential-free source contract. DNS, Auth and CORS activation
code is retired from that workflow; canonical production verification remains in
vercel-git-production-verify.yml.

The existing explicitly authorized release workflows target Supabase clean staging
hyagywlfurjjscsfxhkr through protected GitHub environment staging. Before any staging
capture/deployment they verify the configured project secret, required reviewer and
explicit main branch policy. Missing or stale environment configuration fails closed.
No environment setting or secret is configured by this change.

A temporary release manifest projects only that exact staging binding from the
shared manifest. The shared historical manifest is unchanged, because changing it
would also trigger the automatic license-issuance staging workflow on merge.
Function lists, source-only exclusions, JWT flags and inventory checks are preserved.
Both browser CSP variants replace retired staging with exact clean-staging HTTPS/WSS
origins; production origins and all other directives are preserved.

Database evidence is bound to exact project, source SHA, current workflow run and
attempt, timestamp and file hashes. Edge evidence additionally requires successful
main/dispatch provenance from the exact convergence workflow and same repository.
Retired-target receipts, another attempt/source, mismatched bytes and receipts
older than 24 hours or dated in the future are rejected.

Clean staging uses its canonical repository migration history; the frozen production
historical baseline and post-cutoff manifest checks remain intact. The retired
staging policy and all old approvals remain byte-for-byte unchanged. Their schema
exceptions are not transplanted to the new target. Clean staging comparison starts
with no exemptions and fails on every unreviewed schema/authorization difference.
A passing migration head alone does not certify full runtime/schema equivalence.
This does not reopen the cleared migration backlog.

## No-live-change receipt

- No database connections, SQL, migrations or hosted mutations performed.
- No deployment, workflow dispatch, release-branch push, environment/secret edit,
  branch-protection change, email or password-flow activation.
- Feature branch explicitly opts out of Vercel automatic deployment.
- PR/main execution of changed workflows is tokenless source validation only.
  Existing deployment/capture/publication jobs retain exact main + explicit
  workflow_dispatch + release_authorized gates.
- No changes to #735 or #1077, their Auth origins, recovery flows or owned patches.

## Protected validation still required

1. Review staging environment configuration without printing secrets; its configured
   project must be the clean target and reviewer/main restrictions must remain.
2. Separately authorize an exact-main clean-staging qualification. Review any
   schema/authorization differences individually; add no blanket exemptions.
3. Coordinate #735 canonical-origin and #1077 staging-recovery owners independently.
   This source contract has no dependency on merging either patch.
4. Require fresh exact-source Edge convergence and database evidence before any
   separately authorized production release. No current deployment is certified here.
5. Verify canonical custom-domain health and deployed source only after an
   authorized release; source CI is not a live fix.

## References

- https://vercel.com/docs/project-configuration/git-configuration
- https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments
- https://docs.github.com/en/rest/deployments/environments#get-an-environment
- https://docs.github.com/en/rest/deployments/branch-policies#list-deployment-branch-policies
- https://supabase.com/docs/reference/cli/supabase-link

Pinned Supabase CLI 2.109.1 is retained; current v3 documentation is not an upgrade
instruction for this release.

## Local validation

- Root npm test passed (one existing conditional database skip).
- Full backend typecheck passed, including all 28 Edge roots.
- Backend smoke passed.
- Focused release/Edge inventory and mocked deployment checks: 74 passed.
- Final target/CSP/build/runtime checks: 62 passed.
- Changed workflow YAML parsed; git diff check clean.
- No protected staging or production workflow was dispatched.

Source contract concurrency is separated from the serialized manual release group;
PR tests cannot occupy the live release lock. All deployment jobs remain dispatch-only.

## Exact-head CI contract repair (2026-12-03)

Continue existing #1082 at `ec788ba99ca3803f4bdfe24cb3c3648f9c05d533`, already normally integrated with current main `edd76e93d47c53aa064802a91ab6b806ea48d702`. Vercel Deployment Contract run `47061939240` exposed a stale retired-staging expectation. The live-runtime attestation test now checks both CSP variants against the exact production/clean-staging HTTPS/WSS origin set, with denial cases for retired, unrelated, wildcard, lookalike and additional origins. The source-only suffix test adds only this branch's named preview opt-out and projects only the two reviewed CSP fields from its immutable baseline; whole-config restrictive equality remains.

Only contract expectations/tests change in this repair: runtime CSP, release workflows, protected settings and applying paths remain byte-identical to the predecessor. The 51 focused CSP/build/runtime/suffix checks pass, including a red predecessor reproduction. Repository `npm test` and core backend TypeScript pass on Node22.23.1/npm10.9.8. Aggregate Edge typecheck stops at the unchanged frozen Supabase SDK import from esm.sh with connection refused; no lock or TLS/dependency substitution. Backend smoke and fresh exact-head hosted CI remain unqualified locally. Existing release hold remains. The complete public carrier will include this evidence and all contract inputs; its follow-up attestation child changes only the four Roster SHA/tree values, preserving policy. No hosted system, deployment or release branch was changed.

## Current-side Treasury authority repair (2026-12-03)

On exact published head55559778e020343381f63cca5de6017832d053b2, Treasury run47066513480/job144114782580 fails PR identity because no pr-1082.json exists and the unchanged CLI falls back to a legacy authority bound to another PR. The same failure is reproduced locally before the repair. Add the conventional exact PR1082/main manifest, locking only this draft's actual changed paths plus the required unchanged verifier/regression guard. Retain the current-main minimum checks and explicit C4 source/database/browser jobs; every deployment/mutation/secret grant remains false. The existing release contract test now rejects wrong PR/base, extra migration paths and weakened grants, and checks exact required/allowed path sets. No fallback, verifier, workflow, runtime or production hold is changed.

Before repinning, the same Treasury authority and C4 source-contract family passes locally on #1083 head01b06b46d9a4f0ba33624659479dc7397062f34b, including retained purchasing/cutover/recovery/procurement, Player funding cases and migration-source validation. Its hosted Treasury run47066522165 is pending; this is not a hosted pass. That branch is left unchanged. Only #1082 receives the required source-scope manifest and a fresh complete-carrier pin child after local qualification. No BFF code/artifact is included; the revised BFF patch remains local-only.

Qualification for this authority-only repair: the default CLI now accepts13 changed paths under15 locked paths without an explicit manifest override. The109 focused manual-context/authority/release/CSP/suffix cases, exact Treasury retained source-family commands, migration-source validation, Player marketplace funding cases, backend core TypeScript and repository npm test pass on Node22.23.1/npm10.9.8. The unit test uses a literal reviewed scope so shallow tokenless jobs do not require origin/main; the actual C4 CLI separately verifies the real main diff. Workflow, verifier, CSP, backend/Player/Admin runtime and production-hold bytes match55559778 exactly. Full Edge/smoke retain the prior frozen-SDK qualification limitation; no runtime/dependency change is included. Fresh exact-head hosted C4 and Roster results remain required. The public source carrier includes this complete authority/test/evidence input set; its final child changes only the four Roster SHA/tree values.
