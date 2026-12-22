import assert from "node:assert/strict";
import { readEdgeRuntimeSource as readFile } from "./helpers/edge-runtime-source.mjs";
import test from "node:test";

import {
  AUTHORITY_ID_PATTERN,
  authorityPathForPullRequest,
  verifyAuthority,
} from "./verify-player-cross-cutting-authority.mjs";

const AUTHORIZED_PR = 672;
const AUTHORIZED_BASE = "feat/canonical-fx-authority-v1";
const AUTHORITY_ID = `econovaria.banking-fx-clearing-pr-${AUTHORIZED_PR}.v1`;
const AUTHORITY_PATH = authorityPathForPullRequest(AUTHORIZED_PR);

test("PR 1163 locks staging database preparation to its reviewed files", async () => {
  const manifestPath = authorityPathForPullRequest(1163);
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  const input = { manifest, changedPaths: manifest.allowedPaths, pullRequestNumber: 1163, baseRef: "main", manifestPath };
  assert.equal(verifyAuthority(input).allowedPathCount, 16);
  assert.deepEqual(manifest.requiredFiles, manifest.allowedPaths);
  const rules = JSON.parse(await readFile("config/ci/main-checks.json", "utf8"));
  for (const { context } of rules.rules[0].parameters.required_status_checks) {
    assert.ok(manifest.criticalJobChecks.includes(context));
    assert.ok(manifest.requiredChecks.includes(context));
  }
  assert.ok(manifest.criticalJobChecks.includes("Paired-source disposable roster integration (not hosted capacity)"));
  for (const path of [".github/workflows/promote-production.yml", "config/release/environments.json"])
    assert.throws(() => verifyAuthority({ ...input, changedPaths: [...input.changedPaths, path] }), /does not allow/u);
});

test("PR 1162 locks temporary staging enrollment to its reviewed files", async () => {
  const manifestPath = authorityPathForPullRequest(1162);
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  const input = { manifest, changedPaths: manifest.allowedPaths, pullRequestNumber: 1162, baseRef: "main", manifestPath };
  assert.equal(verifyAuthority(input).allowedPathCount, 17);
  assert.deepEqual(manifest.requiredFiles, manifest.allowedPaths);
  for (const path of [".github/workflows/promote-production.yml", "backend/src/platform/supabase/edgeResponse.ts"])
    assert.throws(() => verifyAuthority({ ...input, changedPaths: [...input.changedPaths, path] }), /does not allow/u);
});

test("PR 1161 permits only the staging BFF target correction and its verification metadata", async () => {
  const manifestPath = authorityPathForPullRequest(1161);
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  const reviewedPaths = [
    ".github/workflows/loan-review-transition-qualification.yml",
    "backend/src/security/adminBffOidcVerification.ts",
    "docs/operations/contracts/player-cross-cutting/pr-1161.json",
    "docs/operations/release-pipeline.md",
    "docs/roadmaps/econovaria-beta-completion-roadmap-v1.md",
    "docs/roadmaps/econovaria-release-pipeline-overhaul-v1.md",
    "scripts/admin-bff-request-auth.test.mjs",
    "scripts/player-cross-cutting-authority.test.mjs",
    "scripts/roster-connected/sources.json",
    "scripts/verify-player-cross-cutting-authority.mjs",
  ];
  assert.deepEqual(manifest.allowedPaths, reviewedPaths);
  assert.deepEqual(manifest.requiredFiles, reviewedPaths);
  const input = {
    manifest,
    changedPaths: reviewedPaths.filter(path => path !== "scripts/verify-player-cross-cutting-authority.mjs"),
    pullRequestNumber: 1161,
    baseRef: "main",
    manifestPath,
  };
  assert.equal(verifyAuthority(input).allowedPathCount, 10);
  for (const check of [
    "player-terminal-verify",
    "player-edge-trusted-ip-entrypoint-contract",
    "player-production-secret-provision-contract",
    "player-api-read-resilience",
    "Release Pipeline CI",
    "Roster Connected E2E",
    "business-multicurrency-treasury-v1",
    "admin-business-supervision-source",
    "business-player-store-fx-final-v2-source",
    "business-store-sales-convergence-v2-source",
    "Loan Review Transition Qualification",
    "Verify C4 source, public contracts, and retained application boundaries",
    "Certify Banking FX clearing source",
    "Beta Security Contract",
  ]) assert.ok(manifest.criticalJobChecks.includes(check), `Missing critical check: ${check}`);
  const loanWorkflow = await readFile("config/ci/suites/loan-review-transition-qualification.yml", "utf8");
  const pullRequestPaths = loanWorkflow.match(/^  pull_request:\n    branches: \[main\]\n    paths:\n((?:      - .+\n)+)/mu)?.[1];
  assert.ok(pullRequestPaths?.split("\n").includes(`      - '${manifestPath}'`),
    "PR 1161 must trigger its declared Loan Review Transition Qualification check");
  assert.throws(() => verifyAuthority({ ...input, pullRequestNumber: 1159 }), /not bound/u);
  assert.throws(() => verifyAuthority({ ...input, baseRef: "release/production" }), /base ref/u);
  for (const path of [
    ".github/workflows/deploy-staging.yml",
    "config/release/environments.json",
    "api/player-proxy.js",
    "backend/src/security/adminBffTargetPolicy.ts",
    "backend/supabase/migrations/20261218000000_unreviewed.sql",
  ]) assert.throws(() => verifyAuthority({ ...input, changedPaths: [...input.changedPaths, path] }), /does not allow/u);
  for (const field of ["productionDeploymentAllowed", "productionMutationAllowed", "secretValuesAllowed"])
    assert.throws(() => verifyAuthority({ ...input, manifest: { ...manifest, [field]: true } }), /deny/u);
});

test("PR 1152 permits only the reviewed custody changes", async () => {
  const manifestPath = authorityPathForPullRequest(1152);
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  const input = { manifest, changedPaths: manifest.allowedPaths, pullRequestNumber: 1152, baseRef: "main", manifestPath };
  assert.equal(verifyAuthority(input).allowedPathCount, 14);
  assert.deepEqual(manifest.requiredFiles, manifest.allowedPaths);
  for (const path of [".github/workflows/promote-production.yml", "api/player-proxy.js"])
    assert.throws(() => verifyAuthority({ ...input, changedPaths: [...input.changedPaths, path] }), /does not allow/u);
});

test("PR 1151 permits verification of staging controller and restore checks only", async () => {
  const manifestPath = authorityPathForPullRequest(1151);
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  const input = { manifest, changedPaths: manifest.allowedPaths, pullRequestNumber: 1151, baseRef: "main", manifestPath };
  assert.equal(verifyAuthority(input).allowedPathCount, 17);
  assert.deepEqual(manifest.requiredFiles, manifest.allowedPaths);
  assert.ok(manifest.allowedPaths.every(path => !/[?*]/u.test(path)));
  assert.ok(manifest.allowedPaths.includes("scripts/release-pipeline/ingress.mjs"));
  assert.ok(manifest.allowedPaths.includes("scripts/release-pipeline/controls.mjs"));
  for (const check of ["Release Pipeline CI", "Roster Connected E2E", "admin-business-supervision-source"])
    assert.ok(manifest.criticalJobChecks.includes(check));
  assert.throws(() => verifyAuthority({ ...input, pullRequestNumber: 1142 }), /not bound/u);
  assert.throws(() => verifyAuthority({ ...input, baseRef: "release/production" }), /base ref/u);
  for (const path of [".github/workflows/deploy-staging.yml", "config/release/environments.json", "api/player-proxy.js", "scripts/release-pipeline/custody.mjs"])
    assert.throws(() => verifyAuthority({ ...input, changedPaths: [...input.changedPaths, path] }), /does not allow/u);
  for (const field of ["productionDeploymentAllowed", "productionMutationAllowed", "secretValuesAllowed"])
    assert.throws(() => verifyAuthority({ ...input, manifest: { ...manifest, [field]: true } }), /deny/u);
});

test("PR 1150 permits verification of staging Staff confirmation and release acceptance only", async () => {
  const manifestPath = authorityPathForPullRequest(1150);
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  const input = { manifest, changedPaths: manifest.allowedPaths, pullRequestNumber: 1150, baseRef: "main", manifestPath };
  assert.equal(verifyAuthority(input).allowedPathCount, 14);
  assert.deepEqual(manifest.requiredFiles, manifest.allowedPaths);
  assert.ok(manifest.allowedPaths.every(path => !/[?*]/u.test(path)));
  assert.ok(manifest.allowedPaths.includes("scripts/release-pipeline/acceptance.mjs"));
  assert.ok(manifest.allowedPaths.includes("api/password-reset.js"));
  for (const check of ["Release Pipeline CI", "Roster Connected E2E", "admin-business-supervision-source"])
    assert.ok(manifest.criticalJobChecks.includes(check));
  assert.throws(() => verifyAuthority({ ...input, pullRequestNumber: 1142 }), /not bound/u);
  assert.throws(() => verifyAuthority({ ...input, baseRef: "release/production" }), /base ref/u);
  for (const path of [".github/workflows/deploy-staging.yml", "config/release/environments.json", "api/player-proxy.js"])
    assert.throws(() => verifyAuthority({ ...input, changedPaths: [...input.changedPaths, path] }), /does not allow/u);
  for (const field of ["productionDeploymentAllowed", "productionMutationAllowed", "secretValuesAllowed"])
    assert.throws(() => verifyAuthority({ ...input, manifest: { ...manifest, [field]: true } }), /deny/u);
});

test("PR 1149 permits verification of the staging history correction only", async () => {
  const manifestPath = authorityPathForPullRequest(1149);
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  const input = { manifest, changedPaths: manifest.allowedPaths, pullRequestNumber: 1149, baseRef: "main", manifestPath };
  assert.equal(verifyAuthority(input).allowedPathCount, 8);
  assert.deepEqual(manifest.requiredFiles, manifest.allowedPaths);
  assert.ok(manifest.allowedPaths.every(path => !/[?*]/u.test(path)));
  assert.ok(manifest.allowedPaths.includes("scripts/release-pipeline/github.test.mjs"));
  for (const check of ["Release Pipeline CI", "Roster Connected E2E", "admin-business-supervision-source"])
    assert.ok(manifest.criticalJobChecks.includes(check));
  assert.throws(() => verifyAuthority({ ...input, pullRequestNumber: 1142 }), /not bound/u);
  assert.throws(() => verifyAuthority({ ...input, baseRef: "release/production" }), /base ref/u);
  for (const path of [".github/workflows/deploy-staging.yml", "config/release/environments.json", "api/player-proxy.js"])
    assert.throws(() => verifyAuthority({ ...input, changedPaths: [...input.changedPaths, path] }), /does not allow/u);
  for (const field of ["productionDeploymentAllowed", "productionMutationAllowed", "secretValuesAllowed"])
    assert.throws(() => verifyAuthority({ ...input, manifest: { ...manifest, [field]: true } }), /deny/u);
});

test("PR 1148 permits verification of the guarded staging scheduler change only", async () => {
  const manifestPath = authorityPathForPullRequest(1148);
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  const input = { manifest, changedPaths: manifest.allowedPaths, pullRequestNumber: 1148, baseRef: "main", manifestPath };
  assert.equal(verifyAuthority(input).allowedPathCount, 21);
  assert.deepEqual(manifest.requiredFiles, manifest.allowedPaths);
  assert.ok(manifest.allowedPaths.every(path => !/[?*]/u.test(path)));
  assert.ok(manifest.allowedPaths.includes("scripts/release-pipeline/staging-scheduler.test.mjs"));
  for (const check of ["Release Pipeline CI", "Roster Connected E2E", "admin-business-supervision-source"])
    assert.ok(manifest.criticalJobChecks.includes(check));
  assert.throws(() => verifyAuthority({ ...input, pullRequestNumber: 1142 }), /not bound/u);
  assert.throws(() => verifyAuthority({ ...input, baseRef: "release/production" }), /base ref/u);
  for (const path of [".github/workflows/deploy-staging.yml", "backend/supabase/migrations/20260920081400_phase15_reconcile_game_purge_operator_controls_v1.sql", "api/player-proxy.js"])
    assert.throws(() => verifyAuthority({ ...input, changedPaths: [...input.changedPaths, path] }), /does not allow/u);
  for (const field of ["productionDeploymentAllowed", "productionMutationAllowed", "secretValuesAllowed"])
    assert.throws(() => verifyAuthority({ ...input, manifest: { ...manifest, [field]: true } }), /deny/u);
});

test("PR 1147 permits verification of the local rehearsal only", async () => {
  const manifestPath = authorityPathForPullRequest(1147);
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  const input = { manifest, changedPaths: manifest.allowedPaths, pullRequestNumber: 1147, baseRef: "main", manifestPath };
  assert.equal(verifyAuthority(input).allowedPathCount, 11);
  assert.deepEqual(manifest.requiredFiles, manifest.allowedPaths);
  assert.ok(manifest.allowedPaths.every(path => !/[?*]/u.test(path)));
  assert.ok(manifest.allowedPaths.includes("scripts/release-pipeline/staging-controller.test.mjs"));
  for (const check of ["Release Pipeline CI", "Roster Connected E2E", "admin-business-supervision-source"])
    assert.ok(manifest.criticalJobChecks.includes(check));
  assert.throws(() => verifyAuthority({ ...input, pullRequestNumber: 1142 }), /not bound/u);
  assert.throws(() => verifyAuthority({ ...input, baseRef: "release/production" }), /base ref/u);
  for (const path of [".github/workflows/deploy-staging.yml", "config/release/environments.json", "api/player-proxy.js"])
    assert.throws(() => verifyAuthority({ ...input, changedPaths: [...input.changedPaths, path] }), /does not allow/u);
  for (const field of ["productionDeploymentAllowed", "productionMutationAllowed", "secretValuesAllowed"])
    assert.throws(() => verifyAuthority({ ...input, manifest: { ...manifest, [field]: true } }), /deny/u);
});

test("Release overhaul PR 1142 binds its exact source/deletion scope and retains deployment denial", async () => {
  const manifestPath = authorityPathForPullRequest(1142);
  const value = JSON.parse(await readFile(manifestPath, "utf8"));
  const input = { manifest: value, changedPaths: value.allowedPaths, pullRequestNumber: 1142, baseRef: "main", manifestPath };
  assert.equal(verifyAuthority(input).changedPathCount, value.allowedPaths.length);
  assert.ok(value.allowedPaths.every(path => !/[?*]/u.test(path)));
  assert.throws(() => verifyAuthority({ ...input, pullRequestNumber: 1141 }), /not bound/u);
  assert.throws(() => verifyAuthority({ ...input, changedPaths: [...value.allowedPaths, "backend/supabase/migrations/20261215000000_unreviewed.sql"] }), /does not allow/u);
  for (const field of ["productionDeploymentAllowed", "productionMutationAllowed", "secretValuesAllowed"]) {
    assert.throws(() => verifyAuthority({ ...input, manifest: { ...value, [field]: true } }), /deny/u);
  }
  assert.ok(value.requiredChecks.includes("Release Pipeline CI"));
  assert.ok(value.requiredChecks.includes("Roster Connected E2E"));
});

test("Phase 14B ordered integration is bound to PR 685 and main", async () => {
  const manifestPath = authorityPathForPullRequest(685);
  const value = JSON.parse(await readFile(manifestPath, "utf8"));
  const input = { manifest: value, changedPaths: value.allowedPaths, pullRequestNumber: 685, baseRef: "main", manifestPath };
  assert.ok(verifyAuthority(input).changedPathCount > 0);
  assert.throws(() => verifyAuthority({ ...input, baseRef: "feat/business-financial-reporting-v2" }), /base ref/u);
  assert.throws(() => verifyAuthority({ ...input, pullRequestNumber: 684 }), /not bound/u);
  assert.throws(() => verifyAuthority({ ...input, changedPaths: [...value.allowedPaths, "unreviewed.sql"] }), /does not allow/u);
  assert.equal(value.productionDeploymentAllowed, false);
  assert.equal(value.productionMutationAllowed, false);
});

test("Phase 13 retained verification is bound to PR 682 and its exact paths", async () => {
  const manifestPath = authorityPathForPullRequest(682);
  const value = JSON.parse(await readFile(manifestPath, "utf8"));
  const input = { manifest: value, changedPaths: value.allowedPaths, pullRequestNumber: 682, baseRef: "main", manifestPath };
  assert.ok(verifyAuthority(input).changedPathCount > 0);
  assert.throws(() => verifyAuthority({ ...input, pullRequestNumber: 681 }), /not bound/u);
  assert.throws(() => verifyAuthority({ ...input, baseRef: "feat/player-business-workspace-v2" }), /base ref/u);
  assert.throws(() => verifyAuthority({ ...input, changedPaths: [...value.allowedPaths, "unreviewed.sql"] }), /does not allow/u);
  assert.equal(value.productionDeploymentAllowed, false);
  assert.equal(value.productionMutationAllowed, false);
});

function manifest() {
  const paths = [
    "backend/supabase/functions/player-api/runtime.ts",
    AUTHORITY_PATH,
    "scripts/player-cross-cutting-authority.test.mjs",
    "scripts/player-edge-trusted-ip-entrypoint-contract.test.mjs",
    "scripts/verify-player-cross-cutting-authority.mjs",
  ];
  return {
    schemaVersion: 1,
    authorityId: AUTHORITY_ID,
    purpose: "authorize-cross-cutting-player-verification",
    pullRequestNumber: AUTHORIZED_PR,
    baseRef: AUTHORIZED_BASE,
    scopeLock: "exact-path-allowlist",
    productionDeploymentAllowed: false,
    productionMutationAllowed: false,
    secretValuesAllowed: false,
    allowedPaths: paths,
    requiredFiles: [
      AUTHORITY_PATH,
      "scripts/player-cross-cutting-authority.test.mjs",
      "scripts/verify-player-cross-cutting-authority.mjs",
    ],
    criticalJobChecks: ["banking-fx-clearing-v1"],
    requiredChecks: [
      "player-terminal-verify",
      "player-edge-trusted-ip-entrypoint-contract",
      "player-production-secret-provision-contract",
      "player-api-read-resilience",
      "database-replay",
      "banking-fx-clearing-v1",
    ],
  };
}

test("cross-cutting Player authority accepts only its PR-bound exact scope", () => {
  const value = manifest();
  assert.match(value.authorityId, AUTHORITY_ID_PATTERN);
  const result = verifyAuthority({
    manifest: value,
    changedPaths: [...value.allowedPaths],
    pullRequestNumber: AUTHORIZED_PR,
    baseRef: AUTHORIZED_BASE,
    manifestPath: AUTHORITY_PATH,
  });
  assert.equal(result.changedPathCount, value.allowedPaths.length);
  assert.equal(result.criticalJobCheckCount, 1);
});

test("cross-cutting Player authority rejects an unreviewed path", () => {
  const value = manifest();
  assert.throws(
    () => verifyAuthority({
      manifest: value,
      changedPaths: [...value.allowedPaths, "scripts/unreviewed-production-step.mjs"],
      pullRequestNumber: AUTHORIZED_PR,
      baseRef: AUTHORIZED_BASE,
      manifestPath: AUTHORITY_PATH,
    }),
    /does not allow changed path/u,
  );
});

test("cross-cutting Player authority rejects identity and production drift", () => {
  const wrongId = manifest();
  wrongId.authorityId = "econovaria.stock-market-runtime-pr-483.v1";
  assert.throws(
    () => verifyAuthority({
      manifest: wrongId,
      changedPaths: wrongId.allowedPaths,
      pullRequestNumber: AUTHORIZED_PR,
      baseRef: AUTHORIZED_BASE,
      manifestPath: AUTHORITY_PATH,
    }),
    /identifier is not bound to this pull request/u,
  );

  const malformedId = manifest();
  malformedId.authorityId = "unscoped-authority";
  assert.throws(
    () => verifyAuthority({
      manifest: malformedId,
      changedPaths: malformedId.allowedPaths,
      pullRequestNumber: AUTHORIZED_PR,
      baseRef: AUTHORIZED_BASE,
      manifestPath: AUTHORITY_PATH,
    }),
    /Unexpected Player authority identifier/u,
  );

  const wrongPr = manifest();
  assert.throws(
    () => verifyAuthority({
      manifest: wrongPr,
      changedPaths: wrongPr.allowedPaths,
      pullRequestNumber: AUTHORIZED_PR + 1,
      baseRef: AUTHORIZED_BASE,
      manifestPath: AUTHORITY_PATH,
    }),
    /not bound to this pull request/u,
  );

  const productionEnabled = manifest();
  productionEnabled.productionMutationAllowed = true;
  assert.throws(
    () => verifyAuthority({
      manifest: productionEnabled,
      changedPaths: productionEnabled.allowedPaths,
      pullRequestNumber: AUTHORIZED_PR,
      baseRef: AUTHORIZED_BASE,
      manifestPath: AUTHORITY_PATH,
    }),
    /deny production mutation/u,
  );
});

test("cross-cutting Player authority binds every critical job as a required check", () => {
  const value = manifest();
  value.requiredChecks = value.requiredChecks.filter((check) =>
    check !== "banking-fx-clearing-v1"
  );
  assert.throws(
    () => verifyAuthority({
      manifest: value,
      changedPaths: value.allowedPaths,
      pullRequestNumber: AUTHORIZED_PR,
      baseRef: AUTHORIZED_BASE,
      manifestPath: AUTHORITY_PATH,
    }),
    /Critical workflow job is not bound as a required check/u,
  );
});

test("Player and Admin CSRF response state remains surface-isolated", async () => {
  const source = await readFile(
    new URL("../frontend/src/core/api.js", import.meta.url),
    "utf8",
  );
  assert.match(
    source,
    /if \(surface === "player" \|\| surface === "playerWebSession"\) \{\s*rememberPlayerCsrf\(result\);\s*\} else if \(surface === "webSession"\) \{\s*rememberAdminCsrf\(result\);\s*\}/u,
  );
  assert.doesNotMatch(
    source,
    /if \(surface === "player" \|\| surface === "playerWebSession"\) rememberPlayerCsrf\(result\);\s*rememberAdminCsrf\(result\);/u,
  );
});

test("Player namespaces retain explicit Vercel rewrites", async () => {
  const configuration = JSON.parse(
    await readFile(new URL("../vercel.json", import.meta.url), "utf8"),
  );
  assert.deepEqual(
    configuration.rewrites.filter((entry) => entry.source.startsWith("/api/player")),
    [
      {
        source: "/api/player-session/:path*",
        destination: "/api/player-session-proxy?path=:path*",
      },
      {
        source: "/api/player/:path*",
        destination: "/api/player-proxy?path=:path*",
      },
    ],
  );
});

test("Phase 14C retained verification is bound to PR 686 and exact IPO paths", async () => {
  const manifestPath = authorityPathForPullRequest(686);
  const value = JSON.parse(await readFile(manifestPath, "utf8"));
  const input = { manifest: value, changedPaths: value.allowedPaths, pullRequestNumber: 686, baseRef: "main", manifestPath };
  assert.ok(verifyAuthority(input).changedPathCount > 0);
  assert.throws(() => verifyAuthority({ ...input, baseRef: "feat/business-common-equity-v2" }), /base ref/u);
  assert.throws(() => verifyAuthority({ ...input, changedPaths: [...value.allowedPaths, "scripts/unreviewed.sql"] }), /does not allow/u);
  for (const gate of ["business-primary-ipo-source", "business-primary-ipo-database", "business-primary-ipo-browser"]) assert.ok(value.criticalJobChecks.includes(gate));
});

test("Phase 14D retained verification binds PR 687 to main and exact Market paths", async () => {
  const manifestPath = authorityPathForPullRequest(687);
  const value = JSON.parse(await readFile(manifestPath, "utf8"));
  const input = { manifest: value, changedPaths: value.allowedPaths, pullRequestNumber: 687, baseRef: "main", manifestPath };
  assert.ok(verifyAuthority(input).changedPathCount > 0);
  assert.throws(() => verifyAuthority({ ...input, pullRequestNumber: 686 }), /pull request/u);
  assert.throws(() => verifyAuthority({ ...input, baseRef: "feat/business-ipo-issuance-v2" }), /base ref/u);
  assert.throws(() => verifyAuthority({ ...input, changedPaths: [...value.allowedPaths, "scripts/unreviewed.sql"] }), /does not allow/u);
  for (const gate of ["business-financial-market-source", "business-financial-market-database", "business-financial-market-browser"]) assert.ok(value.criticalJobChecks.includes(gate));
});


test("Phase 15A audit authority binds PR 689 and rejects runtime or production expansion", async () => {
  const manifestPath = authorityPathForPullRequest(689);
  const value = JSON.parse(await readFile(manifestPath, "utf8"));
  const input = { manifest: value, changedPaths: value.allowedPaths, pullRequestNumber: 689, baseRef: "main", manifestPath };
  assert.ok(verifyAuthority(input).changedPathCount > 0);
  assert.throws(() => verifyAuthority({ ...input, pullRequestNumber: 688 }), /not bound/u);
  assert.throws(() => verifyAuthority({ ...input, baseRef: "release/production" }), /base ref/u);
  assert.throws(() => verifyAuthority({ ...input, changedPaths: [...value.allowedPaths, "backend/supabase/functions/player-api/runtime.ts"] }), /does not allow/u);
  assert.throws(() => verifyAuthority({ ...input, manifest: { ...value, productionMutationAllowed: true } }), /deny production mutation/u);
  assert.throws(() => verifyAuthority({ ...input, manifest: { ...value, productionDeploymentAllowed: true } }), /deny production deployment/u);
  assert.throws(() => verifyAuthority({ ...input, manifest: { ...value, secretValuesAllowed: true } }), /deny secret-value handling/u);
  for (const gate of ["business-financial-reporting-source", "business-common-equity-database", "business-primary-ipo-browser", "business-financial-market-database", "admin-business-supervision-source"]) assert.ok(value.criticalJobChecks.includes(gate));
});

test("Phase 15 environment boundary correction binds PR 691 and remains read-only", async () => {
  const manifestPath = authorityPathForPullRequest(691);
  const value = JSON.parse(await readFile(manifestPath, "utf8"));
  const input = { manifest: value, changedPaths: value.allowedPaths, pullRequestNumber: 691, baseRef: "main", manifestPath };
  assert.equal(verifyAuthority(input).changedPathCount, value.allowedPaths.length);
  assert.throws(() => verifyAuthority({ ...input, pullRequestNumber: 690 }), /not bound/u);
  assert.throws(() => verifyAuthority({ ...input, changedPaths: [...value.allowedPaths, "backend/supabase/migrations/20260920000000_unreviewed.sql"] }), /does not allow/u);
  assert.throws(() => verifyAuthority({ ...input, manifest: { ...value, productionMutationAllowed: true } }), /deny production mutation/u);
  assert.throws(() => verifyAuthority({ ...input, manifest: { ...value, productionDeploymentAllowed: true } }), /deny production deployment/u);
  assert.throws(() => verifyAuthority({ ...input, manifest: { ...value, secretValuesAllowed: true } }), /deny secret-value handling/u);
});

test("Phase 15 protected database URL materialization binds PR 692", async () => {
  const manifestPath = authorityPathForPullRequest(692);
  const value = JSON.parse(await readFile(manifestPath, "utf8"));
  const input = { manifest: value, changedPaths: value.allowedPaths, pullRequestNumber: 692, baseRef: "main", manifestPath };
  assert.equal(verifyAuthority(input).changedPathCount, value.allowedPaths.length);
  assert.throws(() => verifyAuthority({ ...input, pullRequestNumber: 691 }), /not bound/u);
  assert.throws(() => verifyAuthority({ ...input, changedPaths: [...value.allowedPaths, "backend/supabase/functions/player-api/index.ts"] }), /does not allow/u);
  assert.throws(() => verifyAuthority({ ...input, manifest: { ...value, productionMutationAllowed: true } }), /deny production mutation/u);
  assert.throws(() => verifyAuthority({ ...input, manifest: { ...value, productionDeploymentAllowed: true } }), /deny production deployment/u);
  assert.throws(() => verifyAuthority({ ...input, manifest: { ...value, secretValuesAllowed: true } }), /deny secret-value handling/u);
});

test("Phase 15 forward convergence binds PR 697 and remains deployment-denied", async () => {
  const manifestPath = authorityPathForPullRequest(697);
  const value = JSON.parse(await readFile(manifestPath, "utf8"));
  const input = { manifest: value, changedPaths: value.allowedPaths, pullRequestNumber: 697, baseRef: "main", manifestPath };
  assert.equal(verifyAuthority(input).changedPathCount, value.allowedPaths.length);
  assert.throws(() => verifyAuthority({ ...input, pullRequestNumber: 696 }), /not bound/u);
  assert.throws(() => verifyAuthority({ ...input, changedPaths: [...value.allowedPaths, "backend/supabase/migrations/20260920082100_unreviewed.sql"] }), /does not allow/u);
  assert.throws(() => verifyAuthority({ ...input, manifest: { ...value, productionMutationAllowed: true } }), /deny production mutation/u);
  assert.throws(() => verifyAuthority({ ...input, manifest: { ...value, productionDeploymentAllowed: true } }), /deny production deployment/u);
  assert.throws(() => verifyAuthority({ ...input, manifest: { ...value, secretValuesAllowed: true } }), /deny secret-value handling/u);
});

test("Phase 15 schema parity correction binds PR 698 and remains deployment-denied", async () => {
  const manifestPath = authorityPathForPullRequest(698);
  const value = JSON.parse(await readFile(manifestPath, "utf8"));
  const input = { manifest: value, changedPaths: value.allowedPaths, pullRequestNumber: 698, baseRef: "main", manifestPath };
  assert.equal(verifyAuthority(input).changedPathCount, value.allowedPaths.length);
  assert.throws(() => verifyAuthority({ ...input, pullRequestNumber: 697 }), /not bound/u);
  assert.throws(() => verifyAuthority({ ...input, changedPaths: [...value.allowedPaths, "backend/supabase/migrations/20260920082200_unreviewed.sql"] }), /does not allow/u);
  assert.throws(() => verifyAuthority({ ...input, manifest: { ...value, productionMutationAllowed: true } }), /deny production mutation/u);
  assert.throws(() => verifyAuthority({ ...input, manifest: { ...value, productionDeploymentAllowed: true } }), /deny production deployment/u);
  assert.throws(() => verifyAuthority({ ...input, manifest: { ...value, secretValuesAllowed: true } }), /deny secret-value handling/u);
});

test("Phase 15 controlled staging convergence binds PR 699 and keeps production denied", async () => {
  const manifestPath = authorityPathForPullRequest(699);
  const value = JSON.parse(await readFile(manifestPath, "utf8"));
  const input = { manifest: value, changedPaths: value.allowedPaths, pullRequestNumber: 699, baseRef: "main", manifestPath };
  assert.equal(verifyAuthority(input).changedPathCount, value.allowedPaths.length);
  assert.throws(() => verifyAuthority({ ...input, pullRequestNumber: 698 }), /not bound/u);
  assert.throws(() => verifyAuthority({ ...input, changedPaths: [...value.allowedPaths, ".github/workflows/promote-production.yml"] }), /does not allow/u);
  assert.throws(() => verifyAuthority({ ...input, manifest: { ...value, productionMutationAllowed: true } }), /deny production mutation/u);
  assert.throws(() => verifyAuthority({ ...input, manifest: { ...value, productionDeploymentAllowed: true } }), /deny production deployment/u);
  assert.throws(() => verifyAuthority({ ...input, manifest: { ...value, secretValuesAllowed: true } }), /deny secret-value handling/u);
});

test("Market and News PR 1054 binds exact scope and retains every PR 1052 gate", async () => {
  const manifestPath = authorityPathForPullRequest(1054);
  const value = JSON.parse(await readFile(manifestPath, "utf8"));
  const previous = JSON.parse(await readFile(authorityPathForPullRequest(1052), "utf8"));
  const input = { manifest: value, changedPaths: value.allowedPaths, pullRequestNumber: 1054, baseRef: "main", manifestPath };
  assert.equal(verifyAuthority(input).changedPathCount, value.allowedPaths.length);
  assert.deepEqual(value.requiredChecks.slice(0, previous.requiredChecks.length), previous.requiredChecks);
  assert.deepEqual(value.criticalJobChecks.slice(0, previous.criticalJobChecks.length), previous.criticalJobChecks);
  assert.deepEqual(value.requiredFiles, value.allowedPaths);
  assert.ok(value.allowedPaths.every(path => !/[?*]/u.test(path)));
  assert.throws(() => verifyAuthority({ ...input, pullRequestNumber: 1052 }), /not bound/u);
  assert.throws(() => verifyAuthority({ ...input, baseRef: "release/production" }), /base ref/u);
  for (const path of ["backend/supabase/functions/player-api/runtime.ts", "backend/supabase/migrations/unreviewed.sql", ".github/workflows/production-deploy.yml"]) {
    assert.throws(() => verifyAuthority({ ...input, changedPaths: [...value.allowedPaths, path] }), /does not allow/u);
  }
  for (const field of ["productionDeploymentAllowed", "productionMutationAllowed", "secretValuesAllowed"]) {
    assert.throws(() => verifyAuthority({ ...input, manifest: { ...value, [field]: true } }), /must deny/u);
  }
  for (const gate of ["Verify C3C atomic Stock buy database and retained C3A/C3B authority + C3D sell + C3E cutover", "Staff Attendance and ledger adjustment database/race qualification"]) {
    assert.ok(value.criticalJobChecks.includes(gate));
  }
});

test("PR1058 captured-staging source verification retains an exact nonproduction scope", async () => {
  const manifestPath = authorityPathForPullRequest(1058);
  const value = JSON.parse(await readFile(manifestPath, "utf8"));
  const input = { manifest: value, changedPaths: value.allowedPaths, pullRequestNumber: 1058, baseRef: "main", manifestPath };
  assert.equal(verifyAuthority(input).allowedPathCount, 17);
  assert.deepEqual(value.requiredFiles, value.allowedPaths);
  assert.equal(value.requiredChecks.length, 127);
  assert.equal(value.criticalJobChecks.length, 76);
  assert.equal(value.productionDeploymentAllowed, false);
  assert.equal(value.productionMutationAllowed, false);
  assert.equal(value.secretValuesAllowed, false);
  assert.throws(() => verifyAuthority({ ...input, pullRequestNumber: 1055 }), /not bound/);
  assert.throws(() => verifyAuthority({ ...input, baseRef: "release/production" }), /base ref/);
  assert.throws(() => verifyAuthority({ ...input, changedPaths: [...value.allowedPaths, "backend/supabase/migrations/unreviewed.sql"] }), /does not allow/);
});

test("Dashboard optional panels PR 1083 binds exact source and denies live/migration authority", async () => {
  const manifestPath = authorityPathForPullRequest(1083);
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  const input = { manifest, changedPaths: manifest.allowedPaths, pullRequestNumber: 1083, baseRef: "main", manifestPath };
  assert.equal(verifyAuthority(input).changedPathCount, manifest.allowedPaths.length);
  assert.throws(() => verifyAuthority({ ...input, pullRequestNumber: 1082 }), /not bound/u);
  assert.throws(() => verifyAuthority({ ...input, changedPaths: [...manifest.allowedPaths, "backend/supabase/migrations/20261203000000_unreviewed.sql"] }), /does not allow/u);
  for (const field of ["productionDeploymentAllowed", "productionMutationAllowed", "secretValuesAllowed"]) {
    assert.throws(() => verifyAuthority({ ...input, manifest: { ...manifest, [field]: true } }), /deny/u);
  }
});

test("PR 1164 locks workflow consolidation and retains the Player boundary", async () => {
  const manifestPath = authorityPathForPullRequest(1164);
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  const input = { manifest, changedPaths: manifest.allowedPaths, pullRequestNumber: 1164, baseRef: "main", manifestPath };
  assert.equal(verifyAuthority(input).changedPathCount, manifest.allowedPaths.length);
  for (const check of ["Domain validation gate", "Browser validation gate", "Release pipeline source gate", "Security validation gate"]) {
    assert.ok(manifest.criticalJobChecks.includes(check));
  }
  for (const path of [".github/workflows/promote-production.yml", "backend/supabase/migrations/unreviewed.sql"]) {
    assert.throws(() => verifyAuthority({ ...input, changedPaths: [...input.changedPaths, path] }), /does not allow/u);
  }
});

test("PR 1165 binds browser acceptance to validation only", async () => {
  const manifestPath = authorityPathForPullRequest(1165);
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  const input = { manifest, changedPaths: manifest.allowedPaths, pullRequestNumber: 1165, baseRef: "main", manifestPath };
  assert.equal(verifyAuthority(input).changedPathCount, 17);
  assert.deepEqual(manifest.requiredFiles, manifest.allowedPaths);
  for (const gate of ["Domain validation gate", "Browser validation gate", "Release pipeline source gate", "Security validation gate"]) {
    assert.ok(manifest.criticalJobChecks.includes(gate));
  }
  assert.throws(() => verifyAuthority({ ...input, changedPaths: [...input.changedPaths, "backend/supabase/migrations/unreviewed.sql"] }), /does not allow/u);
  assert.throws(() => verifyAuthority({ ...input, manifest: { ...manifest, productionDeploymentAllowed: true } }), /deny/u);
});

test("PR 1167 limits validation and runbook changes to the reviewed files", async () => {
  const manifestPath = authorityPathForPullRequest(1167);
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  const input = { manifest, changedPaths: manifest.allowedPaths, pullRequestNumber: 1167, baseRef: "main", manifestPath };
  assert.equal(verifyAuthority(input).changedPathCount, 33);
  assert.deepEqual(manifest.requiredFiles, manifest.allowedPaths);
  for (const gate of ["Domain validation gate", "Browser validation gate", "Release pipeline source gate", "Security validation gate"]) {
    assert.ok(manifest.criticalJobChecks.includes(gate));
  }
  assert.throws(() => verifyAuthority({ ...input, changedPaths: [...input.changedPaths, "backend/supabase/migrations/unreviewed.sql"] }), /does not allow/u);
  assert.throws(() => verifyAuthority({ ...input, manifest: { ...manifest, productionDeploymentAllowed: true } }), /deny/u);
});

test("PR 1168 binds World, Arrival, Inventory and Progression focus readiness to validation only", async () => {
  const manifestPath = authorityPathForPullRequest(1168);
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  const input = { manifest, changedPaths: manifest.allowedPaths, pullRequestNumber: 1168, baseRef: "main", manifestPath };
  assert.equal(verifyAuthority(input).changedPathCount, 14);
  assert.deepEqual(manifest.requiredFiles, manifest.allowedPaths);
  for (const gate of ["Domain validation gate", "Browser validation gate", "Release pipeline source gate", "Security validation gate"]) {
    assert.ok(manifest.criticalJobChecks.includes(gate));
  }
  assert.throws(() => verifyAuthority({ ...input, changedPaths: [...input.changedPaths, "backend/supabase/migrations/unreviewed.sql"] }), /does not allow/u);
  assert.throws(() => verifyAuthority({ ...input, manifest: { ...manifest, productionDeploymentAllowed: true } }), /deny/u);
});

test("PR 1166 binds backup health evidence to validation only", async () => {
  const manifestPath = authorityPathForPullRequest(1166);
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  const input = { manifest, changedPaths: manifest.allowedPaths, pullRequestNumber: 1166, baseRef: "main", manifestPath };
  assert.equal(verifyAuthority(input).changedPathCount, 8);
  assert.deepEqual(manifest.requiredFiles, manifest.allowedPaths);
  for (const gate of ["Domain validation gate", "Browser validation gate", "Release pipeline source gate", "Security validation gate"]) {
    assert.ok(manifest.criticalJobChecks.includes(gate));
  }
  assert.throws(() => verifyAuthority({ ...input, changedPaths: [...input.changedPaths, "backend/supabase/migrations/unreviewed.sql"] }), /does not allow/u);
  assert.throws(() => verifyAuthority({ ...input, manifest: { ...manifest, productionDeploymentAllowed: true } }), /deny/u);
});

test("PR 1100 binds root dependency refresh to validation only", async () => {
  const manifestPath = authorityPathForPullRequest(1100);
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  const input = { manifest, changedPaths: manifest.allowedPaths, pullRequestNumber: 1100, baseRef: "main", manifestPath };
  assert.equal(verifyAuthority(input).changedPathCount, 7);
  assert.deepEqual(manifest.requiredFiles, manifest.allowedPaths);
  for (const gate of ["Domain validation gate", "Browser validation gate", "Release pipeline source gate", "Security validation gate"]) {
    assert.ok(manifest.criticalJobChecks.includes(gate));
  }
  assert.throws(() => verifyAuthority({ ...input, changedPaths: [...input.changedPaths, "backend/supabase/migrations/unreviewed.sql"] }), /does not allow/u);
  assert.throws(() => verifyAuthority({ ...input, manifest: { ...manifest, productionDeploymentAllowed: true } }), /deny/u);
});

test("PR 1170 binds loan hit targets to validation only", async () => {
  const manifestPath = authorityPathForPullRequest(1170);
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  const input = { manifest, changedPaths: manifest.allowedPaths, pullRequestNumber: 1170, baseRef: "main", manifestPath };
  assert.equal(verifyAuthority(input).changedPathCount, 6);
  assert.deepEqual(manifest.requiredFiles, manifest.allowedPaths);
  for (const gate of ["Domain validation gate", "Browser validation gate", "Release pipeline source gate", "Security validation gate"]) {
    assert.ok(manifest.criticalJobChecks.includes(gate));
  }
  assert.throws(() => verifyAuthority({ ...input, changedPaths: [...input.changedPaths, "backend/supabase/migrations/unreviewed.sql"] }), /does not allow/u);
  assert.throws(() => verifyAuthority({ ...input, manifest: { ...manifest, productionDeploymentAllowed: true } }), /deny/u);
});

test("PR 1169 binds backend typescript to validation only", async () => {
  const manifestPath = authorityPathForPullRequest(1169);
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  const input = { manifest, changedPaths: manifest.allowedPaths, pullRequestNumber: 1169, baseRef: "main", manifestPath };
  assert.equal(verifyAuthority(input).changedPathCount, 7);
  assert.deepEqual(manifest.requiredFiles, manifest.allowedPaths);
  for (const gate of ["Domain validation gate", "Browser validation gate", "Release pipeline source gate", "Security validation gate"]) {
    assert.ok(manifest.criticalJobChecks.includes(gate));
  }
  assert.throws(() => verifyAuthority({ ...input, changedPaths: [...input.changedPaths, "backend/supabase/migrations/unreviewed.sql"] }), /does not allow/u);
  assert.throws(() => verifyAuthority({ ...input, manifest: { ...manifest, productionDeploymentAllowed: true } }), /deny/u);
});

test("PR 1172 binds staging admission to validation only", async () => {
  const manifestPath = authorityPathForPullRequest(1172);
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  const input = { manifest, changedPaths: manifest.allowedPaths, pullRequestNumber: 1172, baseRef: "main", manifestPath };
  assert.equal(verifyAuthority(input).changedPathCount, 24);
  assert.deepEqual(manifest.requiredFiles, manifest.allowedPaths);
  for (const gate of ["Domain validation gate", "Browser validation gate", "Release pipeline source gate", "Security validation gate"]) {
    assert.ok(manifest.criticalJobChecks.includes(gate));
  }
  assert.throws(() => verifyAuthority({ ...input, changedPaths: [...input.changedPaths, "backend/supabase/migrations/unreviewed.sql"] }), /does not allow/u);
  assert.throws(() => verifyAuthority({ ...input, manifest: { ...manifest, productionDeploymentAllowed: true } }), /deny/u);
});

test("PR 1146 binds monitored action pins to validation only", async () => {
  const manifestPath = authorityPathForPullRequest(1146);
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  const input = { manifest, changedPaths: manifest.allowedPaths, pullRequestNumber: 1146, baseRef: "main", manifestPath };
  assert.equal(verifyAuthority(input).changedPathCount, 106);
  assert.deepEqual(manifest.requiredFiles, manifest.allowedPaths);
  for (const gate of ["Domain validation gate", "Browser validation gate", "Release pipeline source gate", "Security validation gate"]) {
    assert.ok(manifest.criticalJobChecks.includes(gate));
  }
  assert.throws(() => verifyAuthority({ ...input, changedPaths: [...input.changedPaths, "backend/supabase/migrations/unreviewed.sql"] }), /does not allow/u);
  assert.throws(() => verifyAuthority({ ...input, manifest: { ...manifest, productionDeploymentAllowed: true } }), /deny/u);
});
