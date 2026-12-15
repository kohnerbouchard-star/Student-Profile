import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";

const repositoryRoot = new URL("../", import.meta.url);
const [vercelConfigText, workflow, healthRoute, buildSource] = await Promise.all([
  readFile(new URL("vercel.json", repositoryRoot), "utf8"),
  readFile(
    new URL(".github/workflows/promote-production.yml", repositoryRoot),
    "utf8",
  ),
  readFile(new URL("api/_runtime-health.js", repositoryRoot), "utf8"),
  readFile(new URL("scripts/build-vercel-runtime-config.mjs", repositoryRoot), "utf8"),
]);
const vercelConfig = JSON.parse(vercelConfigText);
const adapters = await readFile(new URL("scripts/release-pipeline/adapters.mjs", repositoryRoot), "utf8");

test("Hobby deployment stays within the 12 Serverless Function budget", async () => {
  const entries = await readdir(new URL("api/", repositoryRoot), {
    recursive: true,
    withFileTypes: true,
  });
  const deployable = entries.filter((entry) =>
    entry.isFile() &&
    entry.name.endsWith(".js") &&
    !entry.name.startsWith("_")
  );
  assert.ok(
    deployable.length <= 12,
    `Expected at most 12 deployable Vercel functions, found ${deployable.length}.`,
  );
  assert.equal(deployable.some((entry) => entry.name === "health.js"), false);
});

test("Git integration cannot bypass the canonical protected deployment pipeline", () => {
  assert.equal(vercelConfig.git?.deploymentEnabled, false);
  assert.match(workflow, /environment: production/u);
  assert.match(workflow, /verify-run.*--kind staging/u);
  assert.match(workflow, /--staging-receipt/u);
  assert.doesNotMatch(workflow, /contents: write|git push/u);
  assert.match(buildSource, /canonicalizeAdminV2\(outputRoot\)/u);
});

test("Vercel prepares an unaliased immutable deployment before explicit provider promotion", () => {
  assert.match(adapters, /autoAssignCustomDomains: false/u);
  assert.match(adapters, /gitSource: \{ type: 'github'.*sha: sourceCommit\(manifest\)/u);
  assert.match(adapters, /\/v10\/projects\/\$\{value.projectId\}\/promote\/\$\{staged.deploymentId\}/u);
  assert.match(adapters, /VERCEL_PREDECESSOR_CHANGED/u);
  assert.doesNotMatch(workflow, /git push|vercel\s+--prod/u);
});

const boundSupabaseOrigins = ["cgiukdjwicykrmtkhudh", "hyagywlfurjjscsfxhkr"]
  .flatMap((ref) => [`https://${ref}.supabase.co`, `wss://${ref}.supabase.co`]).sort();
const browserPolicies = vercelConfig.headers.flatMap((rule) => rule.headers)
  .filter((header) => /^content-security-policy(?:-report-only)?$/iu.test(header.key));

function assertBoundSupabaseOrigins(policies) {
  assert.equal(policies.length, 2, "Both enforcing and report-only CSP must be checked.");
  for (const policy of policies) {
    const origins = [...new Set(policy.value.split(/[;\s]+/u)
      .filter((token) => /supabase\.co/iu.test(token)))].sort();
    assert.deepEqual(origins, boundSupabaseOrigins,
      `${policy.key} must permit only exact production and clean-staging HTTPS/WSS origins.`);
  }
}

test("CSP permits only the two explicitly bound Supabase projects", () => {
  assertBoundSupabaseOrigins(browserPolicies);
});

test("both CSP variants reject retired, unrelated, wildcard and lookalike Supabase targets", () => {
  for (const index of [0, 1]) {
    for (const wrong of [
      "https://eecvbssdvarfcykcfrny.supabase.co",
      "https://aaaaaaaaaaaaaaaaaaaa.supabase.co",
      "https://*.supabase.co",
      "https://hyagywlfurjjscsfxhkr.supabase.co.attacker.invalid",
    ]) {
      const policies = structuredClone(browserPolicies);
      policies[index].value = policies[index].value.replace(
        "https://hyagywlfurjjscsfxhkr.supabase.co", wrong,
      );
      assert.throws(() => assertBoundSupabaseOrigins(policies), assert.AssertionError);
    }
    const policies = structuredClone(browserPolicies);
    policies[index].value += " https://eecvbssdvarfcykcfrny.supabase.co";
    assert.throws(() => assertBoundSupabaseOrigins(policies), assert.AssertionError);
  }
});

test("same-origin runtime health is bounded and secret-free", () => {
  assert.match(healthRoute, /web-session-api/u);
  assert.match(healthRoute, /player-web-session-api/u);
  assert.match(healthRoute, /ECONOVARIA_PROJECT_REF/u);
  assert.match(healthRoute, /ECONOVARIA_SUPABASE_URL/u);
  assert.match(healthRoute, /ECONOVARIA_SOURCE_SHA/u);
  assert.match(healthRoute, /Cache-Control/u);
  assert.doesNotMatch(healthRoute, /SUPABASE_SECRET_KEY|service_role|authorization/iu);
});

test("promotion verifies exact deployment identity before and after alias movement", () => {
  assert.match(adapters, /verifyWeb\(environment, manifest, \{ deploymentId, published: false \}\)/u);
  assert.match(adapters, /awaitWeb\(environment, manifest, \{ deploymentId: staged.deploymentId, published: true \}\)/u);
  assert.match(adapters, /canonicalDeploymentId\(environment\) === predecessor/u);
  assert.match(adapters, /sourceCommit\(manifest\)/u);
});
