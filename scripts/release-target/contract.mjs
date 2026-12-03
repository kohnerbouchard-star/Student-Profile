import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { stable } from "../release-integrity-v2/live-parity-lib.mjs";
import { validateManifest } from "../edge-function-inventory/validate.mjs";

export const TARGETS = Object.freeze({
  staging: "hyagywlfurjjscsfxhkr",
  production: "cgiukdjwicykrmtkhudh",
  retiredStaging: "eecvbssdvarfcykcfrny",
  githubEnvironment: "staging",
  releaseBranch: "release/production",
});
const SHA = /^[a-f0-9]{40}$/u;
const ID = /^[1-9][0-9]*$/u;
const MAX_AGE_MS = 24 * 60 * 60 * 1000;
export const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");

function identity(context) {
  assert.match(context.sourceCommit, SHA, "Exact source commit required");
  assert.match(String(context.runId), ID, "Run ID required");
  assert.match(String(context.runAttempt), ID, "Run attempt required");
  return { sourceCommit: context.sourceCommit, runId: String(context.runId), runAttempt: String(context.runAttempt) };
}
function fresh(timestamp, now) {
  const value = Date.parse(timestamp);
  assert(Number.isFinite(value) && value <= now && now - value <= MAX_AGE_MS, "Receipt is stale or future-dated");
}
export function assertProtectedStaging(environment, policies) {
  assert.equal(environment.name, TARGETS.githubEnvironment, "Wrong protected environment");
  assert(environment.protection_rules?.some((rule) => rule.type === "required_reviewers" && rule.reviewers?.length > 0), "Staging reviewer protection required");
  assert.equal(environment.deployment_branch_policy?.custom_branch_policies, true, "Explicit staging branch policy required");
  const branches = policies.branch_policies || [];
  assert.equal(policies.total_count ?? branches.length, branches.length, "Incomplete staging branch policy response");
  assert(branches.some((rule) => rule.type === "branch" && rule.name === "main"), "Staging must allow exact main");
  assert(branches.every((rule) => !/[*?\[\]]/u.test(rule.name)), "Wildcard staging branches are not accepted");
}
export function cleanManifest(source) {
  validateManifest(source);
  assert([TARGETS.retiredStaging, TARGETS.staging].includes(source.environments.staging.projectRef), "Unexpected source staging binding");
  assert.equal(source.environments.production.projectRef, TARGETS.production, "Wrong production binding");
  const result = structuredClone(source);
  result.environments.staging.projectRef = TARGETS.staging;
  validateManifest(result);
  return result;
}
export function cleanPolicy(filenames, historicalPolicy) {
  // The retired target's exemptions and receipts are not authority for a new target.
  assert.equal(historicalPolicy.historicalLedgerCutoff, "20260816120013");
  assert.equal(historicalPolicy.historicalLedgerBaselines.productionSha256, "3d3ef73cad648d4d9d89ec142aca5c823c0c469064e663cbf4dead8bb676c0e3");
  const rows = filenames.filter((name) => /^\d{14}_.+\.sql$/u.test(name))
    .map((name) => ({ version: name.slice(0, 14), name: name.slice(15, -4) }))
    .filter((row) => row.version <= historicalPolicy.historicalLedgerCutoff)
    .sort((a, b) => a.version.localeCompare(b.version) || a.name.localeCompare(b.name));
  assert(rows.length > 0 && new Set(rows.map((row) => row.version)).size === rows.length, "Canonical historical ledger required");
  return {
    schemaVersion: historicalPolicy.schemaVersion,
    policyId: "econovaria-clean-staging-release-v1",
    historicalLedgerCutoff: historicalPolicy.historicalLedgerCutoff,
    historicalLedgerBaselines: {
      stagingSha256: digest(stable(rows)),
      productionSha256: historicalPolicy.historicalLedgerBaselines.productionSha256,
    },
    allowedStagingOnlyTables: [], allowedStagingOnlyRoutines: [], allowedProductionOnlyRoutines: [], approvalFiles: [],
  };
}
export function evidenceReceipt(environment, context, files, now = Date.now()) {
  assert(["staging", "production"].includes(environment));
  assert.equal(context.projectRef, TARGETS[environment], "Evidence target mismatch");
  assert.equal(typeof files.ledger, "string");
  assert.equal(typeof files.schema, "string");
  return {
    schemaVersion: 1, kind: "release-database-evidence",
    ...identity(context), environment, projectRef: context.projectRef,
    generatedAt: new Date(now).toISOString(),
    ledgerSha256: digest(files.ledger), schemaSha256: digest(files.schema),
  };
}
export function assertEvidence(receipt, environment, context, files, now = Date.now()) {
  assert.equal(receipt.schemaVersion, 1);
  assert.equal(receipt.kind, "release-database-evidence");
  for (const [key, value] of Object.entries(identity(context))) assert.equal(receipt[key], value, "Evidence " + key + " mismatch");
  assert.equal(receipt.environment, environment);
  assert.equal(receipt.projectRef, TARGETS[environment], "Retired or wrong evidence target");
  assert.equal(receipt.ledgerSha256, digest(files.ledger), "Ledger digest mismatch");
  assert.equal(receipt.schemaSha256, digest(files.schema), "Schema digest mismatch");
  fresh(receipt.generatedAt, now);
}
export function bindEdgeReceipt(receipt, context) {
  assert.equal(receipt.sourceCommit, context.sourceCommit);
  assert.equal(receipt.ok, true);
  assert.equal(receipt.staging?.projectRef, TARGETS.staging);
  assert.equal(receipt.production?.projectRef, TARGETS.production);
  assert.equal(receipt.staging?.ok, true);
  assert.equal(receipt.production?.ok, true);
  assert.deepEqual(receipt.digestMismatches, []);
  return { ...receipt, ...identity(context) };
}
export function assertEdgeReceipt(receipt, run, sourceCommit, repository, now = Date.now()) {
  assert.equal(run.head_sha, sourceCommit);
  assert.equal(run.head_branch, "main");
  assert.equal(run.event, "workflow_dispatch");
  assert.equal(run.path, ".github/workflows/edge-function-inventory-converge.yml");
  assert.equal(run.status, "completed");
  assert.equal(run.conclusion, "success");
  assert.equal(run.repository?.full_name, repository);
  assert.equal(run.head_repository?.full_name, repository);
  const context = { sourceCommit, runId: run.id, runAttempt: run.run_attempt };
  bindEdgeReceipt(receipt, context);
  for (const [key, value] of Object.entries(identity(context))) assert.equal(receipt[key], value, "Edge receipt " + key + " mismatch");
  fresh(receipt.generatedAt, now);
}
