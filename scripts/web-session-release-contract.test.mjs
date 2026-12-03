import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ENTRYPOINT = "backend/supabase/functions/web-session-api/index.ts";
const CANDIDATE_WORKFLOW = ".github/workflows/production-web-session-hotfix.yml";
const DEPLOY_WORKFLOW = ".github/workflows/production-web-session-deploy.yml";
const SECRET_WORKFLOW = ".github/workflows/production-web-session-secrets.yml";
const RETIRED_TRUSTED_IP_REPAIR_WORKFLOW = ".github/workflows/production-web-session-trusted-ip-repair.yml";
const DATABASE_WORKFLOW = ".github/workflows/production-web-session-database-reconcile.yml";
const AUTHORIZATION = "docs/operations/evidence/production-web-session-recovery-v1.json";
const DATABASE_AUTHORIZATION = "docs/operations/evidence/production-web-session-database-reconciliation-v1.json";
const CANONICAL_PRODUCTION_ORIGIN = "https://www.econovaria.com";
const PRODUCTION_ORIGIN_WORKFLOWS = [
  CANDIDATE_WORKFLOW,
  DEPLOY_WORKFLOW,
  ".github/workflows/production-web-session-final-verify.yml",
  ".github/workflows/production-web-session-post-deploy-verify.yml",
  SECRET_WORKFLOW,
  ".github/workflows/production-web-session-vercel-proxy-verify.yml",
];
const RELATIVE_IMPORT = /(?:from\s+|import\s*)["'](\.{1,2}\/[^"']+)["']/gu;

function read(relativePath) {
  return fs.readFileSync(path.join(ROOT, relativePath), "utf8");
}

function normalizeModulePath(fromFile, specifier) {
  const resolved = path.normalize(path.join(path.dirname(fromFile), specifier));
  assert.ok(!resolved.startsWith(".."), `module import escapes repository: ${fromFile} -> ${specifier}`);
  return resolved;
}

function moduleGraph(entrypoint) {
  const pending = [entrypoint];
  const visited = new Set();
  while (pending.length) {
    const current = pending.pop();
    if (visited.has(current)) continue;
    const absolute = path.join(ROOT, current);
    assert.ok(fs.existsSync(absolute), `missing local module: ${current}`);
    const source = fs.readFileSync(absolute, "utf8");
    assert.doesNotMatch(source, /raw\.githubusercontent\.com/iu, `private remote import in ${current}`);
    assert.doesNotMatch(source, /data:text\/javascript/iu, `data URL module import in ${current}`);
    assert.doesNotMatch(source, /await\s+import\s*\(/u, `top-level dynamic import is prohibited in ${current}`);
    visited.add(current);
    for (const match of source.matchAll(RELATIVE_IMPORT)) {
      pending.push(normalizeModulePath(current, match[1]));
    }
  }
  return visited;
}

test("web-session source is a complete repository-local module graph", () => {
  const graph = moduleGraph(ENTRYPOINT);
  assert.ok(graph.size >= 8, `unexpectedly small web-session graph: ${graph.size}`);
});

test("staging candidate is main-bound and built from the tracked Git tree", () => {
  const workflow = read(CANDIDATE_WORKFLOW);
  assert.match(workflow, /workflow_dispatch:/u);
  assert.match(workflow, /test "\$GITHUB_REF" = "refs\/heads\/main"/u);
  assert.match(workflow, /git archive/u);
  assert.match(workflow, /"\$source_commit:backend"/u);
  assert.match(workflow, /trackedGitTreeOnly:\s*true/u);
  assert.match(workflow, /SOURCE_FUNCTION_NAME:\s*web-session-api/u);
  assert.match(workflow, /CANDIDATE_FUNCTION_NAME:\s*web-session-api/u);
  assert.match(workflow, /test "\$SOURCE_FUNCTION_NAME" = "\$CANDIDATE_FUNCTION_NAME"/u);
  assert.doesNotMatch(workflow, /web-session-api-repair-candidate/u);
  assert.match(workflow, /environment:\s*staging/u);
  assert.match(workflow, /--project-ref "\$EXPECTED_STAGING_PROJECT_REF"/u);
  assert.match(workflow, /\/health/u);
  assert.match(workflow, /Invalid input: `400 controlled`/u);
});

test("production deployment is manual, protected, reproducible and bounded", () => {
  const workflow = read(DEPLOY_WORKFLOW);
  assert.match(workflow, /workflow_dispatch:/u);
  assert.doesNotMatch(workflow, /^\s*push:/mu);
  assert.match(workflow, /test "\$GITHUB_REF" = "refs\/heads\/main"/u);
  assert.match(workflow, /environment:\s*production/u);
  assert.match(workflow, /EXPECTED_PRODUCTION_PROJECT_REF:\s*cgiukdjwicykrmtkhudh/u);
  assert.match(workflow, /DENIED_STAGING_PROJECT_REF:\s*eecvbssdvarfcykcfrny/u);
  assert.match(workflow, /candidate_run_id:/u);
  assert.match(workflow, /candidate_digest:/u);
  assert.match(workflow, /git archive/u);
  assert.match(workflow, /cmp --silent/u);
  assert.match(workflow, /trackedGitTreeOnly:\s*true/u);
  assert.match(workflow, /sha256sum\s+--check/u);
  assert.match(workflow, /Verify deployed production source equals staging candidate/u);
  assert.match(workflow, /\/functions\/\$FUNCTION_NAME\/body/u);
  assert.match(workflow, /canonicalSourceDigest/u);
  assert.match(workflow, /Production deployed source equals staging/u);
  assert.match(workflow, /supabase functions deploy "\$FUNCTION_NAME"/u);
  assert.match(workflow, /--project-ref "\$EXPECTED_PRODUCTION_PROJECT_REF"/u);
  assert.match(workflow, /--no-verify-jwt/u);
  assert.match(workflow, /--use-api/u);
  assert.match(workflow, /\/health/u);
  assert.match(workflow, /api\/admin-session\/login/u);
  assert.match(workflow, /Unexpected Vercel proxy status/u);
  assert.match(workflow, /Real administrator login: `required before incident closure`/u);
});

test("production secret provisioning is main-bound, missing-only and uses the verified internal IP header", () => {
  const workflow = read(SECRET_WORKFLOW);
  assert.match(workflow, /workflow_dispatch:/u);
  assert.doesNotMatch(workflow, /^\s*push:/mu);
  assert.match(workflow, /test "\$GITHUB_REF" = "refs\/heads\/main"/u);
  assert.match(workflow, /environment:\s*production/u);
  assert.match(workflow, /ECONOVARIA_RATE_LIMIT_HMAC_SECRET/u);
  assert.match(workflow, /ECONOVARIA_WEB_SESSION_ENCRYPTION_KEY/u);
  assert.match(workflow, /ECONOVARIA_WEB_ALLOWED_ORIGINS/u);
  assert.match(workflow, /ECONOVARIA_TRUSTED_CLIENT_IP_HEADER/u);
  assert.match(workflow, /TRUSTED_CLIENT_IP_HEADER:\s*x-real-ip/u);
  assert.match(
    workflow,
    /test "\$TRUSTED_CLIENT_IP_HEADER" = "x-real-ip"/u,
  );
  assert.doesNotMatch(workflow, /cf-connecting-ip/u);
  assert.match(workflow, /if ! grep -q 'ECONOVARIA_RATE_LIMIT_HMAC_SECRET'/u);
  assert.match(workflow, /if ! grep -q 'ECONOVARIA_WEB_SESSION_ENCRYPTION_KEY'/u);
  assert.doesNotMatch(workflow, /echo\s+"?\$rate_key/u);
  assert.doesNotMatch(workflow, /echo\s+"?\$session_key/u);
});

test("retained manual web origins are exact and the obsolete Cloudflare repair workflow is retired", () => {
  const expected =
    "https://econovaria.com,https://www.econovaria.com,https://econovaria.vercel.app,https://econovaria-econovaria.vercel.app,https://econovaria-git-main-econovaria.vercel.app";
  const workflow = read(SECRET_WORKFLOW);
  for (const workflowPath of PRODUCTION_ORIGIN_WORKFLOWS) {
    const productionWorkflow = read(workflowPath);
    assert.equal(
      productionWorkflow.includes(`PRODUCTION_ORIGIN: ${CANONICAL_PRODUCTION_ORIGIN}`),
      true,
      `${workflowPath} must use the canonical production origin`,
    );
    assert.equal(
      productionWorkflow.includes("PRODUCTION_ORIGIN: https://econovaria.vercel.app"),
      false,
      `${workflowPath} must not target the retired Vercel alias`,
    );
  }
  assert.equal(
    workflow.match(/^  PRODUCTION_ALLOWED_ORIGINS: (.+)$/mu)?.[1],
    expected,
  );
  assert.match(
    workflow,
    /ECONOVARIA_WEB_ALLOWED_ORIGINS=\$PRODUCTION_ALLOWED_ORIGINS/u,
  );
  assert.doesNotMatch(
    workflow,
    /ECONOVARIA_WEB_ALLOWED_ORIGINS=\*/u,
  );
  assert.equal(
    fs.existsSync(path.join(ROOT, RETIRED_TRUSTED_IP_REPAIR_WORKFLOW)),
    false,
  );
});

test("database reconciliation is main-bound, atomic, digest-bound and non-destructive", () => {
  const workflow = read(DATABASE_WORKFLOW);
  assert.match(workflow, /workflow_dispatch:/u);
  assert.doesNotMatch(workflow, /^\s*push:/mu);
  assert.match(workflow, /test "\$GITHUB_REF" = "refs\/heads\/main"/u);
  assert.match(workflow, /environment:\s*production/u);
  assert.match(workflow, /SUPABASE_DB_URL/u);
  assert.match(workflow, /execFileSync\('git', \['hash-object'/u);
  assert.match(workflow, /web-session-reconciliation\.sql/u);
  assert.match(workflow, /'begin;'/u);
  assert.match(workflow, /'commit;'/u);
  assert.match(workflow, /supabase_migrations\.schema_migrations/u);
  assert.match(workflow, /on conflict \(version\) do nothing/u);
  assert.doesNotMatch(workflow, /on conflict \(version\) do update/u);
  assert.match(workflow, /Migration ledger conflict/u);
  assert.match(workflow, /ledgerRecordedOnce/u);
  assert.match(workflow, /psql\s+"\$SUPABASE_DB_URL"/u);
  assert.match(workflow, /Application-data SQL rejected/u);
  assert.match(workflow, /authenticatorDenied/u);
  assert.match(workflow, /relforcerowsecurity/u);

  const manifest = JSON.parse(read(DATABASE_AUTHORIZATION));
  assert.equal(manifest.schemaVersion, 1);
  assert.equal(manifest.targetProjectRef, "cgiukdjwicykrmtkhudh");
  assert.ok(manifest.deniedProjectRefs.includes("eecvbssdvarfcykcfrny"));
  assert.match(manifest.reconciliationVersion, /^\d{14}$/u);
  assert.match(manifest.reconciliationName, /^[a-z0-9_]{1,96}$/u);
  assert.equal(manifest.productionDataWritesAllowed, false);
  assert.equal(manifest.migrationLedgerWriteAllowed, true);
  assert.equal(manifest.destructiveChangesAllowed, false);
  assert.equal(manifest.orderedCanonicalMigrations.length, 6);
  for (const item of manifest.orderedCanonicalMigrations) {
    assert.match(item.path, /^backend\/supabase\/migrations\/[0-9]{14}_[a-z0-9_]+\.sql$/u);
    assert.match(item.gitBlobSha, /^[a-f0-9]{40}$/u);
    const actual = execFileSync("git", ["hash-object", item.path], {
      cwd: ROOT,
      encoding: "utf8",
    }).trim();
    assert.equal(actual, item.gitBlobSha, `migration digest mismatch: ${item.path}`);
  }
});

test("authorization manifest denies staging and limits production scope", () => {
  const manifest = JSON.parse(read(AUTHORIZATION));
  assert.equal(manifest.schemaVersion, 1);
  assert.equal(manifest.targetProjectRef, "cgiukdjwicykrmtkhudh");
  assert.ok(manifest.deniedProjectRefs.includes("eecvbssdvarfcykcfrny"));
  assert.equal(manifest.functionName, "web-session-api");
  assert.equal(manifest.stagingFunctionName, manifest.functionName);
  assert.equal(manifest.verifyJwt, false);
  assert.equal(manifest.customAuthenticationRequired, true);
  // The active release authorization stays coupled to its unchanged held request.
  assert.equal(manifest.productionOrigin, JSON.parse(read("docs/operations/release-requests/production-web-session-release-v1.json")).productionOrigin);
  assert.equal(manifest.databaseChangesAllowed, true);
  assert.deepEqual(manifest.allowedDatabaseChanges, [
    "canonical web-session request-rate-limit contracts",
    "canonical authentication-throttle contracts",
  ]);
  assert.equal(manifest.otherFunctionsAllowed, false);
  assert.equal(manifest.productionDataWritesAllowed, false);
  assert.equal(manifest.secretValuesRecorded, false);
  assert.equal(manifest.productionDeployRequiresManualApproval, true);
});


test("source-only origin preparation preserves the exact held active release packet", () => {
  const record = JSON.parse(read("docs/operations/evidence/production-web-session-source-only-v1/disposition.json"));
  assert.equal(record.activeReleasePacketChanged, false);
  assert.equal(record.deploymentAuthorized, false);
  assert.equal(record.mergeAuthorized, false);
  assert.equal(record.reviewedMain, "edd76e93d47c53aa064802a91ab6b806ea48d702");
  assert.deepEqual(record.files.map(item => item.path), [
    ".github/workflows/production-web-session-release.yml",
    "docs/operations/release-requests/production-web-session-release-v1.json",
    "docs/operations/evidence/production-web-session-recovery-v1.json",
  ]);
  const heldPatch = read("docs/operations/evidence/production-web-session-source-only-v1/held-release-packet.patch");
  assert.equal(createHash("sha256").update(heldPatch).digest("hex"), record.deferredPacketPatchSha256);
  for (const item of record.files) {
    const reviewedBlob = execFileSync("git", ["rev-parse", `${record.reviewedMain}:${item.path}`], { cwd: ROOT, encoding: "utf8" }).trim();
    assert.equal(item.reviewedMainBlob, reviewedBlob);
    const blob = execFileSync("git", ["hash-object", item.path], { cwd: ROOT, encoding: "utf8" }).trim();
    assert.equal(blob, item.reviewedMainBlob, `${item.path}: held packet changed`);
  }
  const authority = JSON.parse(read("docs/operations/contracts/player-cross-cutting/pr-735.json"));
  assert.equal(authority.sharedWorkflowOwnership.mergeAuthorized, false);
  for (const item of record.files) assert(authority.readOnlyPaths.includes(item.path));
});


test("automatic route probe correction stays inert and exact-main-locked", () => {
  const record = JSON.parse(read("docs/operations/evidence/production-web-session-source-only-v1/disposition.json"));
  const review = record.currentMainReview;
  assert.equal(review.sourceMain, "9e836247fb0d420ac6295273cf5a5f2ece4b8df2");
  assert.equal(review.automaticRouteProbeChanged, false);
  for (const item of review.packetFiles) {
    assert.equal(execFileSync("git", ["hash-object", item.path], { cwd: ROOT, encoding: "utf8" }).trim(), item.gitBlobSha);
    assert.equal(execFileSync("git", ["rev-parse", `${review.sourceMain}:${item.path}`], { cwd: ROOT, encoding: "utf8" }).trim(), item.gitBlobSha);
  }
  const held = record.heldRouteObserver;
  assert.equal(held.executionAuthorized, false);
  assert.equal(held.path, ".github/workflows/production-web-session-route-observer.yml");
  assert.equal(execFileSync("git", ["hash-object", held.path], { cwd: ROOT, encoding: "utf8" }).trim(), held.reviewedMainBlob);
  assert.equal(createHash("sha256").update(read(held.patchPath)).digest("hex"), held.patchSha256);
  assert.equal(read(held.patchPath), execFileSync("git", ["diff", "--full-index", "--unified=0", review.sourceMain, review.preservedSourceHead, "--", held.path], { cwd: ROOT, encoding: "utf8" }));
  assert.equal(createHash("sha256").update(read(held.path)).digest("hex"), held.reviewedMainSha256);
  const original = execFileSync("git", ["show", `${review.preservedSourceHead}:${held.path}`], { cwd: ROOT });
  assert.equal(createHash("sha256").update(original).digest("hex"), held.preservedProposalSha256);
  assert.equal(original.toString("utf8"), read(held.path).replace("PRODUCTION_ORIGIN: https://econovaria.vercel.app", "PRODUCTION_ORIGIN: https://www.econovaria.com"));
  const authority = JSON.parse(read("docs/operations/contracts/player-cross-cutting/pr-735.json"));
  assert(authority.readOnlyPaths.includes(held.path));
  assert.equal(authority.sharedWorkflowOwnership.mergeAuthorized, false);
  assert.equal(PRODUCTION_ORIGIN_WORKFLOWS.length, 6);
});
