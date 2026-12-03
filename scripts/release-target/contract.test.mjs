import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";
import { verifyAuthority } from "../verify-player-cross-cutting-authority.mjs";
import { TARGETS, assertProtectedStaging, cleanManifest, cleanPolicy, evidenceReceipt, assertEvidence, bindEdgeReceipt, assertEdgeReceipt } from "./contract.mjs";

const read = (file) => readFileSync(file, "utf8");
const json = (file) => JSON.parse(read(file));
const now = Date.parse("2026-12-03T12:00:00Z");
const context = { sourceCommit: "a".repeat(40), runId: "123", runAttempt: "2", projectRef: TARGETS.staging };
const payload = { ledger: "[]", schema: "{}" };
const environment = {
  name: "staging",
  protection_rules: [{ type: "required_reviewers", reviewers: [{ type: "User", reviewer: { id: 1 } }] }],
  deployment_branch_policy: { custom_branch_policies: true },
};
const policies = { branch_policies: [{ type: "branch", name: "main" }] };

test("exact protected main environment passes", () => assertProtectedStaging(environment, policies));
for (const [label, mutate] of [
  ["wrong environment", (e) => { e.name = "Preview"; }],
  ["no reviewer", (e) => { e.protection_rules = []; }],
  ["empty reviewers", (e) => { e.protection_rules[0].reviewers = []; }],
  ["unrestricted branches", (e) => { e.deployment_branch_policy = null; }],
]) test("rejects " + label, () => {
  const value = structuredClone(environment); mutate(value);
  assert.throws(() => assertProtectedStaging(value, policies));
});
for (const name of ["*", "m*", "release/candidate"]) test("rejects branch-only policy " + name, () =>
  assert.throws(() => assertProtectedStaging(environment, { branch_policies: [{ type: "branch", name }] })));
test("rejects wildcard even alongside main", () => assert.throws(() =>
  assertProtectedStaging(environment, { branch_policies: [...policies.branch_policies, { type: "branch", name: "*" }] })));

test("release projection changes only exact staging binding; shared historical manifest stays intact", () => {
  const source = json("backend/supabase/edge-function-manifest.json");
  const before = structuredClone(source);
  const result = cleanManifest(source);
  assert.equal(result.environments.staging.projectRef, TARGETS.staging);
  result.environments.staging.projectRef = source.environments.staging.projectRef;
  assert.deepEqual(result, before);
  assert.deepEqual(source, before);
  for (const target of [TARGETS.production, "z".repeat(20)]) {
    const bad = structuredClone(source); bad.environments.staging.projectRef = target;
    assert.throws(() => cleanManifest(bad));
  }
});
test("clean policy retains frozen production baseline and rejects retired-target exemptions", () => {
  const legacy = json("scripts/release-integrity-v2/live-parity-policy.json");
  const policy = cleanPolicy(readdirSync("backend/supabase/migrations"), legacy);
  assert.equal(policy.historicalLedgerBaselines.productionSha256, legacy.historicalLedgerBaselines.productionSha256);
  assert.notEqual(policy.historicalLedgerBaselines.stagingSha256, legacy.historicalLedgerBaselines.stagingSha256);
  for (const key of ["allowedStagingOnlyTables", "allowedStagingOnlyRoutines", "allowedProductionOnlyRoutines", "approvalFiles"]) assert.deepEqual(policy[key], []);
  assert.throws(() => cleanPolicy([], legacy));
});
test("fresh evidence binds exact run attempt, source, target and payload digests", () => {
  const receipt = evidenceReceipt("staging", context, payload, now);
  assertEvidence(receipt, "staging", context, payload, now);
  const prod = { ...context, projectRef: TARGETS.production };
  assertEvidence(evidenceReceipt("production", prod, payload, now), "production", prod, payload, now);
});
for (const [label, change] of [
  ["retired target", { projectRef: TARGETS.retiredStaging }],
  ["production as staging", { projectRef: TARGETS.production }],
  ["wrong source", { sourceCommit: "b".repeat(40) }],
  ["old run", { runId: "122" }],
  ["old attempt", { runAttempt: "1" }],
  ["stale capture", { generatedAt: "2026-12-01T12:00:00Z" }],
  ["future capture", { generatedAt: "2026-12-04T12:00:00Z" }],
]) test("rejects evidence " + label, () => {
  const receipt = { ...evidenceReceipt("staging", context, payload, now), ...change };
  assert.throws(() => assertEvidence(receipt, "staging", context, payload, now));
});
test("rejects changed ledger and schema bytes", () => {
  const receipt = evidenceReceipt("staging", context, payload, now);
  for (const key of ["ledger", "schema"]) assert.throws(() => assertEvidence(receipt, "staging", context, { ...payload, [key]: "changed" }, now));
  assert.throws(() => evidenceReceipt("staging", { ...context, projectRef: TARGETS.retiredStaging }, payload, now));
});
const edge = () => bindEdgeReceipt({
  ok: true, sourceCommit: context.sourceCommit, generatedAt: new Date(now).toISOString(), digestMismatches: [],
  staging: { ok: true, projectRef: TARGETS.staging },
  production: { ok: true, projectRef: TARGETS.production },
}, context);
const run = () => ({
  id: 123, run_attempt: 2, head_sha: context.sourceCommit, head_branch: "main", event: "workflow_dispatch",
  path: ".github/workflows/edge-function-inventory-converge.yml", status: "completed", conclusion: "success",
  repository: { full_name: "owner/repo" }, head_repository: { full_name: "owner/repo" },
});
test("fresh exact workflow Edge attestation passes", () => assertEdgeReceipt(edge(), run(), context.sourceCommit, "owner/repo", now));
for (const [field, value] of Object.entries({ head_sha: "b".repeat(40), head_branch: "branch", event: "push", path: "other.yml", status: "in_progress", conclusion: "failure", run_attempt: 1, id: 122, head_repository: { full_name: "fork/repo" } })) {
  test("rejects Edge provenance " + field, () => assert.throws(() =>
    assertEdgeReceipt(edge(), { ...run(), [field]: value }, context.sourceCommit, "owner/repo", now)));
}
test("rejects retired, stale and mismatched Edge receipt", () => {
  for (const mutate of [
    (v) => { v.staging.projectRef = TARGETS.retiredStaging; },
    (v) => { v.generatedAt = "2026-12-01T12:00:00Z"; },
    (v) => { v.digestMismatches = [{ slug: "player-api" }]; },
  ]) { const value = edge(); mutate(value); assert.throws(() => assertEdgeReceipt(value, run(), context.sourceCommit, "owner/repo", now)); }
});

test("domain workflow is a credential-free contract and cannot activate hosted settings", () => {
  const workflow = read(".github/workflows/econovaria-custom-domain-activation.yml");
  assert.match(workflow, /node --test scripts\/vercel-git-release-contract.test.mjs scripts\/release-target\/contract.test.mjs/u);
  assert.doesNotMatch(workflow, /secrets\.|environment:|curl |fetch\(|supabase |contents: write|repository_dispatch:/u);
  assert.doesNotMatch(workflow, /deploymentEnabled\?\.main !== true/u);
});
test("release target code is registered and every hosted job stays dispatch-only", () => {
  const release = read(".github/workflows/production-git-release.yml");
  const edgeWorkflow = read(".github/workflows/edge-function-inventory-converge.yml");
  assert.match(release, /STAGING_PROJECT_REF: hyagywlfurjjscsfxhkr/u);
  assert.match(edgeWorkflow, /STAGING_PROJECT_REF: hyagywlfurjjscsfxhkr/u);
  assert.match(release, /release-target\/cli.mjs verify "\$RUNNER_TEMP\/parity"/u);
  assert.match(release, /release-target\/cli.mjs verify-edge/u);
  assert.match(edgeWorkflow, /release-target\/cli.mjs bind-edge/u);
  assert.match(release, /SUPABASE_PROJECT_REF: \$\{\{ secrets.SUPABASE_PROJECT_REF \}\}/u);
  for (const workflow of [release, edgeWorkflow]) {
    const jobs = [...workflow.slice(workflow.indexOf("\njobs:\n")).matchAll(/^  ([a-z-]+):\n([\s\S]*?)(?=^  [a-z-]+:\n|$(?![\s\S]))/gmu)];
    for (const [block, name] of jobs) {
      if (name === "static-contract") continue;
      assert.match(block, /if: github.event_name == 'workflow_dispatch' && inputs.release_authorized == true && github.ref == 'refs\/heads\/main'/u);
    }
  }
  assert.equal(json("vercel.json").git.deploymentEnabled["fix/release-clean-staging-contract-20261203"], false);
});

test("both CSP variants allow exact production and clean staging only", () => {
  const headers = json("vercel.json").headers.flatMap((entry) => entry.headers);
  for (const name of ["Content-Security-Policy", "Content-Security-Policy-Report-Only"]) {
    const value = headers.find((entry) => entry.key === name).value;
    assert(value.includes("https://" + TARGETS.production + ".supabase.co"));
    assert(value.includes("https://" + TARGETS.staging + ".supabase.co"));
    assert(value.includes("wss://" + TARGETS.staging + ".supabase.co"));
    assert(!value.includes(TARGETS.retiredStaging));
    assert(!value.includes("https://*.supabase.co"));
  }
});
test("first clean-target publication stays held until separately reviewed acceptance", () => {
  const workflow = read(".github/workflows/production-git-release.yml");
  const publish = workflow.slice(workflow.indexOf("  publish-release-branch:\n"));
  const hold = publish.slice(publish.indexOf("      - name: Hold publication"), publish.indexOf("      - name: Check out"));
  assert.match(hold, /protected clean staging acceptance/u);
  assert.match(hold, /Player and Staff entry/u);
  assert.match(hold, /exit 1/u);
  assert.doesNotMatch(hold, /if:/u);
  assert(publish.indexOf("      - name: Hold publication") < publish.indexOf("git push origin"));
});

test("source contracts cannot occupy the serialized live release concurrency group", () => {
  const workflow = read(".github/workflows/production-git-release.yml");
  assert(workflow.includes("github.event_name == 'workflow_dispatch' && 'production-git-release' || format('production-git-release-contract-{0}', github.event.pull_request.number || github.ref)"));
  assert.match(workflow, /cancel-in-progress: false/u);
});


test("release PR1082 authority is exact, fail-closed and selected for current-side C4 verification", () => {
  const manifestPath = "docs/operations/contracts/player-cross-cutting/pr-1082.json";
  const manifest = json(manifestPath);
  // Reviewed scope is explicit: tokenless/shallow source jobs need no base ref.
  const changedPaths = [
    ".github/workflows/econovaria-custom-domain-activation.yml",
    ".github/workflows/edge-function-inventory-converge.yml",
    ".github/workflows/production-git-release.yml",
    "docs/operations/evidence/release-clean-staging-contract-v1/scope.md",
    "docs/roadmaps/econovaria-beta-completion-roadmap-v1.md",
    "scripts/live-runtime-attestation-contract.test.mjs",
    "scripts/operations/staging-suffix-qualification/contract.test.mjs",
    "scripts/release-target/cli.mjs",
    "scripts/release-target/contract.mjs",
    "scripts/release-target/contract.test.mjs",
    "scripts/roster-connected/sources.json",
    "vercel.json",
    "docs/operations/contracts/player-cross-cutting/pr-1082.json"
  ];
  const input = { manifest, manifestPath, changedPaths, pullRequestNumber: 1082, baseRef: "main" };
  assert.equal(verifyAuthority(input).changedPathCount, changedPaths.length);
  assert.deepEqual([...manifest.requiredFiles].sort(), [...changedPaths].sort());
  assert.deepEqual([...manifest.allowedPaths].sort(), [...changedPaths,
    "scripts/verify-player-cross-cutting-authority.mjs", "scripts/player-cross-cutting-authority.test.mjs"].sort());
  assert.throws(() => verifyAuthority({ ...input, pullRequestNumber: 1083 }), /not bound/u);
  assert.throws(() => verifyAuthority({ ...input, baseRef: "release/production" }), /base ref/u);
  assert.throws(() => verifyAuthority({ ...input, changedPaths: [...changedPaths, "backend/supabase/migrations/unreviewed.sql"] }), /does not allow/u);
  for (const flag of ["productionDeploymentAllowed", "productionMutationAllowed", "secretValuesAllowed"]) {
    assert.equal(manifest[flag], false);
    assert.throws(() => verifyAuthority({ ...input, manifest: { ...manifest, [flag]: true } }), /must deny/u);
  }
  for (const name of ["Verify C4 source, public contracts, and retained application boundaries", "Verify C4 database, replay, isolation, rollback, and concurrency", "Verify C4 Player exact-money, accessibility, desktop, and mobile Chromium"]) {
    assert(manifest.requiredChecks.includes(name));
    assert(manifest.criticalJobChecks.includes(name));
  }
});
