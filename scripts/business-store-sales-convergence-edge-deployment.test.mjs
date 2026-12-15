import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { assertBusinessWorkerEdgeDeployment } from "./business-store-sales-convergence-contract.mjs";

const workflows = {
  staging: readFileSync(".github/workflows/deploy-staging.yml", "utf8"),
  production: readFileSync(".github/workflows/promote-production.yml", "utf8"),
};
const manifest = JSON.parse(readFileSync("backend/supabase/edge-function-manifest.json", "utf8"));
const worker = () => manifest.canonicalFunctions.find((entry) => entry.slug === "business-operations-worker");

test("Business worker remains in the canonical manifest and follows protected staging-to-production promotion", () => {
  assertBusinessWorkerEdgeDeployment(workflows, manifest);
});

for (const [name, mutate] of [
  ["missing worker", (m) => { m.canonicalFunctions = m.canonicalFunctions.filter((entry) => entry.slug !== worker().slug); }],
  ["duplicate worker", (m) => m.compatibilityFunctions.push(worker())],
  ["wrong JWT boundary", (m) => { m.canonicalFunctions.find((entry) => entry.slug === worker().slug).verifyJwt = true; }],
  ["source-only worker", (m) => { m.canonicalFunctions = m.canonicalFunctions.filter((entry) => entry.slug !== worker().slug); m.sourceOnlyFunctions.push(worker()); }],
]) {
  test(`Business release rejects ${name}`, () => {
    const fixture = structuredClone(manifest);
    mutate(fixture);
    assert.throws(() => assertBusinessWorkerEdgeDeployment(workflows, fixture));
  });
}

for (const environment of ["staging", "production"]) {
  for (const [name, before, after] of [
    ["wrong protected environment", `environment: ${environment}\n`, 'environment: unrelated\n'],
    ["missing main boundary", "if: github.ref == 'refs/heads/main'", 'if: success()'],
    ["missing deployment invocation", `cli.mjs ${environment} --candidate`, 'cli.mjs verify --candidate'],
    ["wrong operation authorization", `RELEASE_OPERATION: ${environment}\n`, 'RELEASE_OPERATION: unrelated\n'],
  ]) {
    test(`${environment} rejects ${name}`, () => {
      assert.ok(workflows[environment].includes(before));
      const fixture = { ...workflows, [environment]: workflows[environment].replace(before, after) };
      assert.throws(() => assertBusinessWorkerEdgeDeployment(fixture, manifest));
    });
  }
}

test("production rejects removal of staging origin or receipt checks", () => {
  for (const [before, after] of [['--kind staging', '--kind production'], ['--staging-receipt', '--untrusted-receipt']]) {
    assert.throws(() => assertBusinessWorkerEdgeDeployment({ ...workflows, production: workflows.production.replace(before, after) }, manifest));
  }
});
