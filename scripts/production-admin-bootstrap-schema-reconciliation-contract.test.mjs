import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import test from "node:test";

const WORKFLOW_PATH =
  ".github/workflows/production-admin-bootstrap-schema-reconcile.yml";
const MANIFEST_PATH =
  "docs/operations/evidence/production-admin-bootstrap-schema-reconciliation-v1.json";
const MIGRATION_PATH =
  "backend/supabase/migrations/20260729123000_reconcile_admin_bootstrap_join_code_v1.sql";
const ROADMAP_PATH =
  "docs/roadmaps/econovaria-beta-completion-roadmap-v1.md";

const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, "utf8"));
const migration = fs.readFileSync(MIGRATION_PATH, "utf8");
const roadmap = fs.readFileSync(ROADMAP_PATH, "utf8");
const packageJson = JSON.parse(fs.readFileSync("package.json", "utf8"));

test("manifest binds one forward-only bootstrap migration to production", () => {
  assert.equal(manifest.schemaVersion, 1);
  assert.equal(manifest.roadmapItem, "BETA-PROD-ADMIN-LOGIN-005");
  assert.equal(manifest.targetProjectRef, "cgiukdjwicykrmtkhudh");
  assert.deepEqual(manifest.deniedProjectRefs, ["eecvbssdvarfcykcfrny"]);
  assert.deepEqual(manifest.canonicalMigration, {
    version: "20260729123000",
    name: "reconcile_admin_bootstrap_join_code_v1",
    path: MIGRATION_PATH,
    gitBlobSha: "1a12c63686b936a40f56403da5c162bf3c79b2df",
  });
  assert.equal(
    execFileSync("git", ["hash-object", MIGRATION_PATH], {
      encoding: "utf8",
    }).trim(),
    manifest.canonicalMigration.gitBlobSha,
  );

  assert.equal(manifest.staffSecurityPrerequisiteRequired, true);
  assert.equal(manifest.gameSessionSchemaWritesAllowed, true);
  assert.equal(manifest.databaseFunctionWritesAllowed, false);
  assert.equal(manifest.applicationRowWritesAllowed, false);
  assert.equal(manifest.authMetadataWritesAllowed, false);
  assert.equal(manifest.edgeFunctionDeploymentAllowed, false);
  assert.equal(manifest.credentialRotationAllowed, false);
  assert.equal(manifest.destructiveChangesAllowed, false);
  assert.equal(manifest.rollbackStrategy, "forward-only-idempotent-rerun");
  assert.deepEqual(manifest.requiredBootstrapColumns, [
    "id",
    "name",
    "status",
    "game_join_code",
    "game_join_code_status",
    "created_at",
    "updated_at",
  ]);
  assert.equal(
    manifest.requiredBootstrapConstraint,
    "game_sessions_readable_join_code_valid",
  );
  assert.equal(
    manifest.requiredBootstrapIndex,
    "game_sessions_active_readable_join_code_unique",
  );
});

test("migration is additive, transaction-bounded, and row-preserving", () => {
  assert.match(migration, /^begin;\s*/iu);
  assert.match(migration, /\s*commit;\s*$/iu);
  assert.match(
    migration,
    /alter table public\.game_sessions\s+add column if not exists game_join_code text null/iu,
  );
  assert.match(migration, /game_sessions_readable_join_code_valid/iu);
  assert.match(migration, /game_sessions_active_readable_join_code_unique/iu);
  assert.match(
    migration,
    /comment on column public\.game_sessions\.game_join_code/iu,
  );

  assert.doesNotMatch(
    migration,
    /\b(?:insert\s+into|update\s+(?:public\.)?\w+|delete\s+from|truncate)\b/iu,
  );
  assert.doesNotMatch(
    migration,
    /\bdrop\s+(?:table|schema|database|column|constraint)\b/iu,
  );
  assert.doesNotMatch(
    migration,
    /\bcreate\s+(?:or\s+replace\s+)?function\b/iu,
  );
  assert.doesNotMatch(
    migration,
    /\balter\s+table\s+(?!public\.game_sessions\b)/iu,
  );
});

test("canonical production owner replaces historical production-admin-bootstrap-schema-reconcile control 1", async () => {
  const { auditWorkflowInventory } = await import("./release-pipeline/workflow-inventory.mjs");
  const inventory = auditWorkflowInventory();
  assert.equal(inventory.workflows.find(entry => entry.path === ".github/workflows/production-admin-bootstrap-schema-reconcile.yml")?.removed, true);
  const owner = inventory.workflows.find(entry => entry.path === ".github/workflows/promote-production.yml");
  assert.equal(owner.owner, "release-pipeline-v1");
  assert.ok(owner.environmentBindings.includes("production"));
});

test("canonical production owner replaces historical production-admin-bootstrap-schema-reconcile control 2", async () => {
  const { auditWorkflowInventory } = await import("./release-pipeline/workflow-inventory.mjs");
  const inventory = auditWorkflowInventory();
  assert.equal(inventory.workflows.find(entry => entry.path === ".github/workflows/production-admin-bootstrap-schema-reconcile.yml")?.removed, true);
  const owner = inventory.workflows.find(entry => entry.path === ".github/workflows/promote-production.yml");
  assert.equal(owner.owner, "release-pipeline-v1");
  assert.ok(owner.environmentBindings.includes("production"));
});

test("release suite and roadmap own the remaining bootstrap convergence", () => {
  assert.match(roadmap, /BETA-PROD-ADMIN-LOGIN-005/u);
  assert.match(
    roadmap,
    /agent\/production-admin-bootstrap-schema-reconcile-v1/u,
  );
  assert.match(
    roadmap,
    /20260729123000_reconcile_admin_bootstrap_join_code_v1/u,
  );
  assert.match(roadmap, /30450963053/u);
  assert.match(roadmap, /one successful real administrator login/u);
});
