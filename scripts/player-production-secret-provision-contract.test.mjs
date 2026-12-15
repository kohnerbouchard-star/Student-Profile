import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("canonical releases cannot restore the retired cryptographic-key writer", async () => {
  const { auditWorkflowInventory } = await import("./release-pipeline/workflow-inventory.mjs");
  const inventory = auditWorkflowInventory();
  assert.equal(inventory.workflows.find(entry => entry.path === ".github/workflows/production-web-session-secrets.yml")?.removed, true);
  const owner = inventory.workflows.find(entry => entry.path === ".github/workflows/promote-production.yml");
  assert.equal(owner.owner, "release-pipeline-v1");
  assert.ok(owner.environmentBindings.includes("production"));
});

test("release operations preserve the existing ECONOVARIA_PLAYER_CREDENTIAL_PEPPER instead of generating or rotating it", async () => {
  const adapters = await readFile(new URL("release-pipeline/adapters.mjs", import.meta.url), "utf8");
  assert.doesNotMatch(adapters, /supabase\s+secrets\s+(?:set|unset)|functions\/secrets/);
  assert.doesNotMatch(adapters, /ECONOVARIA_PLAYER_CREDENTIAL_PEPPER\s*[:=]\s*(?:randomBytes|crypto)/);
});
