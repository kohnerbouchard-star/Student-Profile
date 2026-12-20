import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";

const WORKFLOWS = Object.freeze([
  "config/ci/suites/admin-scroll-integrity.yml",
  "config/ci/suites/beta-security-contract.yml",
  ".github/workflows/release-pipeline-ci.yml",
  ".github/workflows/deploy-staging.yml",
  ".github/workflows/promote-production.yml",
  ".github/workflows/release-verify.yml",
  ".github/workflows/release-recovery.yml",
  ".github/workflows/database-backup.yml",
  "config/ci/suites/player-terminal-verify.yml",
  "config/ci/suites/workflow-action-pinning.yml",
]);

const IMMUTABLE_REVISION = /^[0-9a-f]{40}$/u;
const USES_LINE = /^\s*(?:-\s+)?uses:\s*([^\s#]+)(?:\s+#.*)?$/gmu;

function thirdPartyActionReferences(source) {
  return [...source.matchAll(USES_LINE)]
    .map((match) => match[1])
    .filter((reference) => !reference.startsWith("./") && !reference.startsWith("docker://"));
}

test("merge-critical workflows pin third-party actions to full commit SHAs", () => {
  for (const workflow of WORKFLOWS) {
    const source = readFileSync(workflow, "utf8");
    const references = thirdPartyActionReferences(source);
    assert.ok(references.length > 0, `${workflow} must contain at least one third-party action.`);

    for (const reference of references) {
      const separator = reference.lastIndexOf("@");
      assert.ok(separator > 0, `${workflow} has an invalid action reference: ${reference}`);
      const revision = reference.slice(separator + 1);
      assert.match(
        revision,
        IMMUTABLE_REVISION,
        `${workflow} must pin ${reference.slice(0, separator)} to a full 40-character commit SHA.`,
      );
    }
  }
});

test("all active workflows pin external actions including list-form steps", () => {
  for (const name of readdirSync(".github/workflows").filter(name => /\.ya?ml$/.test(name))) {
    const source = readFileSync(".github/workflows/" + name, "utf8");
    for (const action of thirdPartyActionReferences(source)) {
      assert.match(action, /^[A-Za-z0-9._/-]+@[a-f0-9]{40}$/u, name + ": " + action);
    }
  }
});
