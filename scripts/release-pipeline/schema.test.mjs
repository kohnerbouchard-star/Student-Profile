import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { digest } from "./common.mjs";
import test from "node:test";
import { GROUPS } from "./schema-normalize.mjs";
import { SchemaVerificationError, schemaCaptureSqlPaths, verifySchemaReference } from "./schema.mjs";
import { compareSchemaSnapshots } from "./schema-compare.mjs";
import { continuationCandidate, continuationEvidence, continuationEnvelope } from "./maintenance.test-support.mjs";

const definition = "a".repeat(64);
const configuration = JSON.parse(readFileSync(new URL("../../config/release/environments.json", import.meta.url), "utf8"));
const TARGETS = { ...Object.fromEntries(Object.entries(configuration.environments).map(([name, target]) => [name, target.supabase.projectRef])), retiredStaging: "eecvbssdvarfcykcfrny" };
const localMemberships = [
  { role: "supabase_functions_admin", member: "postgres", grantor: "supabase_admin", adminOption: false },
  { role: "supabase_realtime_admin", member: "postgres", grantor: "supabase_admin", adminOption: false },
];
const hostedMembership = { role: "postgres", member: "cli_login_postgres", grantor: "supabase_admin", adminOption: false };
const applicationSchemas = ["public", "private", "economy_private"];
const purge = "econovaria-game-data-purge-scheduler-v1";

function stagingRows(replay) {
  return configuration.environments.staging.maintenance.cronJobs
    .filter(job => !replay || job.jobName !== purge)
    .map(({ jobName, schedule, commandSha256 }) => ({
      name: jobName, schedule, commandSha256, active: replay, database: "postgres", username: "postgres",
    }));
}

function fixture(environment = "staging") {
  const schema = { schemaVersion: "econovaria.release-integrity.raw-schema-evidence.v2" };
  for (const [group, names] of Object.entries(GROUPS[schema.schemaVersion])) schema[group] = Object.fromEntries(names.map((name) => [name, []]));
  Object.assign(schema.structural, {
    schemas: applicationSchemas.map((name) => ({ name })),
    relations: [{ schema: "public", name: "fixture", kind: "r", persistence: "p", options: null, replicaIdentity: "d" }],
    columns: [{ schema: "public", table: "fixture", name: "id", dataType: "bigint", udtSchema: "pg_catalog", udtName: "int8", nullable: "NO", default: null, identity: "NO", generated: "NEVER" }],
    constraints: [{ schema: "public", table: "fixture", name: "fixture_pkey", type: "p", definition: "PRIMARY KEY (id)", validated: true, deferrable: false, initiallyDeferred: false }],
    indexes: [{ schema: "public", table: "fixture", name: "fixture_pkey", definition: "CREATE UNIQUE INDEX fixture_pkey ON public.fixture USING btree (id)" }],
    routines: [{ schema: "public", name: "fixture_reader", arguments: "p_id bigint", kind: "f", result: "boolean", language: "sql", securityDefiner: false, configuration: ["search_path=pg_catalog, public"], definitionSha256: definition }],
    triggers: [{ schema: "public", table: "fixture", name: "fixture_guard", definition: "CREATE TRIGGER fixture_guard BEFORE DELETE ON public.fixture EXECUTE FUNCTION private.guard()" }],
  });
  Object.assign(schema.authorization, {
    schemaGrants: [{ schema: "public", grantor: "postgres", grantee: "authenticated", privilege: "USAGE", grantable: false }],
    schemaOwners: applicationSchemas.map((name) => ({ schema: name, owner: "postgres" })),
    relationOwners: [{ schema: "public", relation: "fixture", kind: "r", owner: "postgres" }],
    routineOwners: [{ schema: "public", routine: "fixture_reader", arguments: "p_id bigint", owner: "postgres" }],
    roleAttributes: [{ role: "authenticated", superuser: false, inherit: true, createRole: false, createDatabase: false, canLogin: false, replication: false, bypassRls: false }],
    roleMemberships: [...localMemberships, { role: "authenticated", member: "authenticator", grantor: "supabase_admin", adminOption: false }],
    rowSecurity: [{ schema: "public", relation: "fixture", enabled: true, forced: true }],
    policies: [{ schema: "public", table: "fixture", name: "fixture_read", permissive: "PERMISSIVE", roles: ["authenticated"], command: "SELECT", using: "(id = 1)", check: null }],
    tableGrants: [{ schema: "public", table: "fixture", grantor: "postgres", grantee: "authenticated", privilege: "SELECT", grantable: "NO" }],
    routineGrants: [{ schema: "public", routine: "fixture_reader", arguments: "p_id bigint", grantor: "postgres", grantee: "authenticated", privilege: "EXECUTE", grantable: false }],
    defaultPrivileges: [{ role: "postgres", schema: "public", objectType: "r", acl: "{postgres=arwdDxt/postgres}" }],
  });
  const catalog = {
    schemaVersion: "econovaria.phase15.catalog-supplement.v2",
    schemas: [...applicationSchemas, "supabase_migrations", "auth"].map((name) => ({ name, owner: name === "auth" ? "supabase_auth_admin" : "postgres" })),
    extensions: [{ name: "plpgsql", version: "1.0", schema: "pg_catalog" }],
    views: [{ schema: "public", name: "fixture_view", owner: "postgres", options: null, definitionSha256: definition }],
    routineSecurity: [{ schema: "public", name: "fixture_reader", arguments: "p_id bigint", owner: "postgres", securityDefiner: false, searchPath: "pg_catalog, public", configurationSha256: definition, definitionSha256: definition }],
    triggers: [{ schema: "public", table: "fixture", name: "fixture_guard", enabled: "O", definitionSha256: definition }],
    cron: environment === "staging" ? stagingRows(true) :
      [{ name: "fixture-job", schedule: "* * * * *", active: true, database: "postgres", username: "postgres", commandSha256: definition }],
  };
  const actualSchema = structuredClone(schema);
  actualSchema.authorization.roleMemberships = [structuredClone(hostedMembership), ...actualSchema.authorization.roleMemberships.filter((row) => !row.role.startsWith("supabase_"))];
  const actualCatalog = structuredClone(catalog);
  if (environment === "staging") actualCatalog.cron = stagingRows(false);
  return {
    environment, projectRef: TARGETS[environment],
    manifest: { source: { commit: "b".repeat(40) } }, referenceRunId: "123456",
    reference: { schema, catalog, source: { schemaVersion: 1, sourceCommit: "b".repeat(40), kind: "disposable-database-reference", workflow: "release-pipeline-ci.yml", runId: "123456" } },
    actualSchema, actualCatalog,
  };
}

test("verifies full source-bound schema and catalog with only approved hosted memberships", () => {
  const input = fixture();
  const receipt = verifySchemaReference(input);
  assert.equal(receipt.status, "verified");
  assert.equal(receipt.normalization.profile, "supabase-hosted-live-v1");
  assert.equal(receipt.normalization.ignoredMembershipIdentities.length, 3);
  assert.equal(receipt.sourceCommit, input.manifest.source.commit);
  assert.equal(receipt.referenceRunId, "123456");
  assert.equal(receipt.differenceCount, 0);
  assert.equal(receipt.migrationLedgerVerified, false);
  assert.equal(receipt.containsSecretValues, false);
  assert.equal(receipt.counts["authorization.schemaGrants"], 0);
  assert.match(receipt.exporters.schemaSha256, /^[a-f0-9]{64}$/u);
  assert.notEqual(receipt.referenceSchemaSha256, receipt.actualSchemaSha256);
  for (const file of Object.values(schemaCaptureSqlPaths())) assert(existsSync(file));
});

test("qualifying source, workflow, run, and target identities are mandatory", () => {
  const cases = [
    (input) => { input.reference.source.sourceCommit = "c".repeat(40); },
    (input) => { input.reference.source.workflow = "untrusted-workflow.yml"; },
    (input) => { input.reference.source.kind = "live-database-capture"; },
    (input) => { input.reference.source.runId = "999999"; },
    (input) => { delete input.referenceRunId; },
    (input) => { input.projectRef = TARGETS.production; },
    (input) => { input.projectRef = TARGETS.retiredStaging; },
    (input) => { input.manifest.source.commit = "main"; },
  ];
  for (const mutate of cases) {
    const input = fixture(); mutate(input);
    assert.throws(() => verifySchemaReference(input), SchemaVerificationError);
  }
  const production = fixture();
  production.environment = "production"; production.projectRef = TARGETS.production;
  assert.throws(() => verifySchemaReference(production), { code: "SCHEMA_DRIFT" });
  production.actualCatalog = structuredClone(production.reference.catalog);
  assert.equal(verifySchemaReference(production).status, "verified");
});

test("empty, truncated, wrong-version, and duplicate evidence never compares equal", () => {
  const cases = [
    (input) => { delete input.actualSchema.authorization.schemaGrants; },
    (input) => { input.actualSchema.authorization.rowSecurity = []; },
    (input) => { input.actualSchema.structural.schemas = [{ name: "public" }]; },
    (input) => { input.reference.schema.structural.routines = []; },
    (input) => { input.reference.schema.schemaVersion = "econovaria.release-integrity.raw-schema-evidence.v1"; },
    (input) => { input.actualSchema.authorization.routineGrants.push(input.actualSchema.authorization.routineGrants[0]); },
    (input) => { delete input.actualCatalog.routineSecurity[0].owner; },
    (input) => { input.actualCatalog.extensions = []; },
    (input) => { input.actualCatalog.unapprovedProjection = true; },
    (input) => { input.reference.catalog.routineSecurity[0].definitionSha256 = null; },
  ];
  for (const mutate of cases) {
    const input = fixture(); mutate(input);
    assert.throws(() => verifySchemaReference(input), SchemaVerificationError);
  }
  const empty = fixture();
  empty.reference.schema = {}; empty.actualSchema = {};
  assert.throws(() => verifySchemaReference(empty), /missing required/u);
});

test("authorization, RLS, owners, exact overload signatures, and SQL bodies cannot drift", () => {
  const cases = [
    ["schemaGrants", "privilege", "CREATE"],
    ["schemaOwners", "owner", "authenticated"],
    ["relationOwners", "owner", "authenticated"],
    ["routineOwners", "arguments", "p_id uuid"],
    ["roleAttributes", "bypassRls", true],
    ["roleMemberships", "adminOption", true],
    ["rowSecurity", "enabled", false],
    ["rowSecurity", "forced", false],
    ["policies", "using", "true"],
    ["tableGrants", "grantable", "YES"],
    ["routineGrants", "arguments", "p_id text"],
    ["routineGrants", "grantee", "PUBLIC"],
    ["defaultPrivileges", "acl", "{PUBLIC=r/postgres}"],
  ];
  for (const [category, key, value] of cases) {
    const input = fixture();
    // The first hosted membership is intentionally part of the exact topology
    // check; mutate the ordinary role for the generic membership diff check.
    const index = category === "roleMemberships" ? 1 : 0;
    input.actualSchema.authorization[category][index][key] = value;
    assert.throws(() => verifySchemaReference(input), (error) => error.code === "SCHEMA_DRIFT" && error.details.differenceKeys.some((key) => key.includes(`authorization.${category}#`)));
  }
  const changedBody = fixture();
  changedBody.actualSchema.structural.routines[0].definitionSha256 = "f".repeat(64);
  assert.throws(() => verifySchemaReference(changedBody), (error) => error.code === "SCHEMA_DRIFT");
});

test("hosted membership normalization is exact and never suppresses permission changes", () => {
  for (const mutate of [
    (input) => { input.actualSchema.authorization.roleMemberships[0].adminOption = true; },
    (input) => { input.actualSchema.authorization.roleMemberships[0].grantor = "postgres"; },
    (input) => { input.actualSchema.authorization.roleMemberships.shift(); },
    (input) => { input.reference.schema.authorization.roleMemberships.push(hostedMembership); },
    (input) => { input.actualSchema.authorization.roleMemberships.push(localMemberships[0]); },
  ]) {
    const input = fixture(); mutate(input);
    assert.throws(() => verifySchemaReference(input), (error) => error.code === "SCHEMA_HOSTED_PROFILE");
  }
});

test("catalog provider schemas, extension versions, views, routine security, triggers, and cron remain exact", () => {
  for (const [category, key, value] of [
    ["schemas", "owner", "other_owner"],
    ["extensions", "version", "2.0"],
    ["views", "definitionSha256", "d".repeat(64)],
    ["routineSecurity", "arguments", "p_id text"],
    ["routineSecurity", "securityDefiner", true],
    ["routineSecurity", "searchPath", "untrusted, public"],
    ["routineSecurity", "configurationSha256", "d".repeat(64)],
    ["triggers", "enabled", "D"],
    ["cron", "active", true],
    ["cron", "commandSha256", "d".repeat(64)],
  ]) {
    const input = fixture(); input.actualCatalog[category][0][key] = value;
    assert.throws(() => verifySchemaReference(input), (error) => error.code === "SCHEMA_DRIFT" && error.details.differenceKeys.some((key) => key.includes(`catalog.${category}#`)));
  }
  const unknown = fixture(); unknown.actualCatalog.schemas.push({ name: "unexpected_provider", owner: "postgres" });
  assert.throws(() => verifySchemaReference(unknown), (error) => error.code === "SCHEMA_DRIFT");
});

test("row order and capture timestamps are ignored while all field values stay exact", () => {
  const input = fixture();
  input.actualSchema.capturedAt = "2026-12-14T00:00:00Z";
  input.reference.schema.capturedAt = "2026-12-13T00:00:00Z";
  for (const rows of Object.values(input.actualSchema.structural)) rows.reverse();
  for (const rows of Object.values(input.actualSchema.authorization)) rows.reverse();
  for (const rows of Object.values(input.actualCatalog)) if (Array.isArray(rows)) rows.reverse();
  assert.equal(verifySchemaReference(input).status, "verified");
});

test("failure receipts contain bounded category and identity hashes without SQL or arbitrary names", () => {
  const input = fixture();
  const secretMarker = "do_not_export_this_expression_or_identifier";
  input.actualSchema.authorization.policies[0].using = secretMarker;
  input.actualCatalog.cron[0].name = secretMarker;
  try {
    verifySchemaReference(input);
    assert.fail("Expected drift");
  } catch (error) {
    assert.equal(error.code, "SCHEMA_DRIFT");
    assert(error.details.differenceKeys.length > 0);
    assert(error.details.differenceKeys.every((key) => /#[a-f0-9]{20}:(?:changed|unexpected|missing)$/u.test(key)));
    assert(!JSON.stringify({ message: error.message, details: error.details }).includes(secretMarker));
  }
});

test("disposable replay comparison rejects drift and incomplete schema without hosted waivers", () => {
  const { reference } = fixture();
  assert.equal(compareSchemaSnapshots(reference.schema, reference.schema).matched, true);
  assert.equal(compareSchemaSnapshots(reference.catalog, reference.catalog).matched, true);
  const changed = structuredClone(reference.schema);
  changed.authorization.schemaGrants[0].grantable = true;
  assert.equal(compareSchemaSnapshots(reference.schema, changed).matched, false);
  delete changed.authorization.schemaGrants;
  assert.throws(() => compareSchemaSnapshots(reference.schema, changed), /Complete canonical/u);
});

function heldFixture(environment = "staging") {
  const input = fixture(environment);
  input.manifest.id = "native-release-fixture";
  const jobs = configuration.environments[input.environment].maintenance.cronJobs.map((item, index) => ({ jobId: index + 1,
    jobName: item.jobName, active: environment === "production", schedule: item.schedule,
    commandSha256: item.commandSha256, identitySha256: digest(index) }));
  if (environment === "production") {
    for (const job of jobs) {
      const row = { name: job.jobName, schedule: job.schedule, commandSha256: job.commandSha256,
        active: true, database: "postgres", username: "postgres" };
      input.reference.catalog.cron.push(row);
      input.actualCatalog.cron.push({ ...row, active: false });
    }
  }
  const now = Date.now();
  input.now = now;
  input.maintenanceHold = { schemaVersion: 1, kind: "release-worker-maintenance", status: "held",
    environment: input.environment, projectRef: input.projectRef, sourceCommit: input.manifest.source.commit,
    releaseId: input.manifest.id, jobs, priorStateSha256: digest(jobs),
    capturedAt: new Date(now - 2000).toISOString(), heldAt: new Date(now - 1000).toISOString(),
    callerEvidenceExpiresAt: new Date(now + 60000).toISOString(), containsSecretValues: false };
  return input;
}

test("enrollment accepts only the exact disabled pre-registration profile and leaves normal release strict", () => {
  const input = heldFixture();
  delete input.maintenanceHold;
  input.actualCatalog.cron = input.actualCatalog.cron.filter(row => row.name !== 'econovaria-game-data-purge-scheduler-v1');
  assert.throws(() => verifySchemaReference(input));
  assert.equal(verifySchemaReference({ ...input, enrollment: true }).status, 'verified');
  input.actualCatalog.cron[0].active = true;
  assert.throws(() => verifySchemaReference({ ...input, enrollment: true }));
});

test("staging authenticates the six native jobs and the seven disabled hosted jobs during and after a hold", () => {
  const input = heldFixture();
  const original = structuredClone(input);
  assert.equal(input.reference.catalog.cron.length, 6);
  assert.equal(input.actualCatalog.cron.length, 7);
  const held = verifySchemaReference(input);
  assert.equal(held.maintenanceNormalization.heldJobCount, 7);
  assert.equal(held.maintenanceNormalization.requiresPostResumeVerification, true);
  assert.equal(held.referenceCatalogSha256, digest(input.reference.catalog));
  assert.notEqual(held.projectedCatalogSha256, held.referenceCatalogSha256);
  assert.equal(held.projectedCatalogSha256, held.actualCatalogSha256);
  assert.equal(held.counts["catalog.cron"], 0);
  const resumed = verifySchemaReference({ ...input, maintenanceHold: undefined });
  assert.equal(resumed.maintenanceNormalization, null);
  assert.equal(resumed.projectedCatalogSha256, held.projectedCatalogSha256);
  assert.equal(resumed.actualCatalogSha256, held.actualCatalogSha256);
  assert.deepEqual(input, original);
});

test("staging rejects a changed native replay even if the hosted catalog matches the expected policy", () => {
  for (const mutate of [
    rows => rows.pop(),
    rows => rows.push(stagingRows(false).find(row => row.name === purge)),
    rows => { rows[0].active = false; },
    rows => { rows[0].name = "unreviewed-job"; },
    rows => { rows[0].commandSha256 = "f".repeat(64); },
    rows => { rows[0].schedule = "0 1 * * *"; },
    rows => { rows[0].database = "other"; },
    rows => { rows[0].username = "other"; },
  ]) {
    const input = fixture();
    mutate(input.reference.catalog.cron);
    assert.throws(() => verifySchemaReference(input), { code: "SCHEMA_STAGING_REFERENCE" });
  }
});

test("the staging projection never accepts an omitted, enabled, replaced or additional hosted job", () => {
  for (const mutate of [
    rows => rows.splice(rows.findIndex(row => row.name === purge), 1),
    rows => rows.pop(),
    rows => rows.push({ ...rows[0], name: "inactive-extra" }),
    rows => { rows.find(row => row.name === purge).active = true; },
    rows => { rows.find(row => row.name === purge).commandSha256 = "e".repeat(64); },
    rows => { rows[0].schedule = "0 1 * * *"; },
    rows => { rows[0].database = "other"; },
    rows => { rows[0].username = "other"; },
  ]) {
    const input = heldFixture();
    mutate(input.actualCatalog.cron);
    assert.throws(() => verifySchemaReference(input), e => ["SCHEMA_MAINTENANCE", "SCHEMA_DRIFT"].includes(e.code));
    assert.throws(() => verifySchemaReference({ ...input, maintenanceHold: undefined }), { code: "SCHEMA_DRIFT" });
  }
  const input = heldFixture();
  input.maintenanceHold.jobs[0].active = true;
  input.maintenanceHold.priorStateSha256 = digest(input.maintenanceHold.jobs);
  assert.throws(() => verifySchemaReference(input), e => ["SCHEMA_MAINTENANCE", "SCHEMA_DRIFT"].includes(e.code));
});

test("temporary held cron states compare only through exact release-bound prior state", () => {
  const input = heldFixture("production");
  const receipt = verifySchemaReference(input);
  assert.equal(receipt.status, "verified");
  assert.equal(receipt.maintenanceNormalization.requiresPostResumeVerification, true);
  assert.equal(receipt.maintenanceNormalization.heldJobCount, input.maintenanceHold.jobs.length);
  assert.notEqual(receipt.actualCatalogSha256, receipt.catalogSha256);
  assert(input.actualCatalog.cron.filter((row) => row.name !== "fixture-job").every((row) => row.active === false), "Caller capture was mutated");
  assert.throws(() => verifySchemaReference({ ...input, maintenanceHold: undefined }), (error) => error.code === "SCHEMA_DRIFT");
  const resumed = { ...input, maintenanceHold: undefined, actualCatalog: structuredClone(input.reference.catalog) };
  assert.equal(verifySchemaReference(resumed).maintenanceNormalization, null);
});

test("held catalog projection rejects stale or changed identities and never hides unrelated cron drift", () => {
  const changes = [
    (input) => { input.maintenanceHold.projectRef = TARGETS.production; },
    (input) => { input.maintenanceHold.sourceCommit = "c".repeat(40); },
    (input) => { input.maintenanceHold.releaseId = "other-release"; },
    (input) => { input.maintenanceHold.status = "paused"; },
    (input) => { input.maintenanceHold.priorStateSha256 = "0".repeat(64); },
    (input) => { input.maintenanceHold.callerEvidenceExpiresAt = new Date(input.now - 1).toISOString(); },
    (input) => { input.actualCatalog.cron[1].commandSha256 = "f".repeat(64); },
    (input) => { input.actualCatalog.cron[1].schedule = "0 * * * *"; },
    (input) => { input.actualCatalog.cron[1].active = true; },
  ];
  for (const mutate of changes) {
    const input = heldFixture(); mutate(input);
    assert.throws(() => verifySchemaReference(input), (error) => error.code === "SCHEMA_MAINTENANCE");
  }
  const unrelated = heldFixture("production"); unrelated.actualCatalog.cron[0].active = false;
  assert.throws(() => verifySchemaReference(unrelated), (error) => error.code === "SCHEMA_DRIFT");
  const previouslyInactive = heldFixture("production");
  previouslyInactive.maintenanceHold.jobs[0].active = false;
  previouslyInactive.maintenanceHold.priorStateSha256 = digest(previouslyInactive.maintenanceHold.jobs);
  // Source expects active, so a previously inactive job is not silently waived.
  assert.throws(() => verifySchemaReference(previouslyInactive), (error) => error.code === "SCHEMA_DRIFT");
});

function adoptedFixture() {
  const input = heldFixture();
  const oldManifest = continuationCandidate("a");
  input.manifest = continuationCandidate("b");
  input.reference.source.sourceCommit = input.manifest.source.commit;
  const original = { ...input.maintenanceHold, releaseId: oldManifest.id, sourceCommit: oldManifest.source.commit };
  const selected = continuationEvidence({ manifest: oldManifest, hold: original });
  const envelope = continuationEnvelope({ manifest: input.manifest, selected });
  input.maintenanceHold = { ...input.maintenanceHold, kind: "release-worker-maintenance-adopted",
    releaseId: input.manifest.id, sourceCommit: input.manifest.source.commit,
    originalHold: original, originalHoldSha256: digest(original), sourceHoldSha256: digest(original),
    adoptedAt: new Date(input.now - 500).toISOString(), continuation: envelope.proof };
  return input;
}

test("schema projection accepts an explicit forward adoption while preserving the original cron-state authority", () => {
  const input = adoptedFixture();
  const result = verifySchemaReference(input);
  assert.equal(result.status, "verified");
  assert.equal(result.maintenanceNormalization.originalHoldSha256, digest(input.maintenanceHold.originalHold));
  assert.equal(result.maintenanceNormalization.continuationSha256, input.maintenanceHold.continuation.continuationSha256);
  assert.notEqual(input.maintenanceHold.sourceCommit, input.maintenanceHold.originalHold.sourceCommit);
});

test("schema projection rejects relabeled, altered or unsealed inherited holds", () => {
  for (const change of [
    input => { input.maintenanceHold.kind = "release-worker-maintenance"; },
    input => { input.maintenanceHold.originalHold.sourceCommit = "f".repeat(40); },
    input => { input.maintenanceHold.sourceHoldSha256 = "f".repeat(64); },
    input => { input.maintenanceHold.continuation.failed.runAttempt = 2; },
    input => { input.maintenanceHold.continuation.holdAnchor.artifactId++; },
    input => { input.maintenanceHold.jobs[0] = { ...input.maintenanceHold.jobs[0], active: true };
      input.maintenanceHold.priorStateSha256 = digest(input.maintenanceHold.jobs); },
  ]) {
    const input = adoptedFixture(); change(input);
    assert.throws(() => verifySchemaReference(input), { code: "SCHEMA_MAINTENANCE" });
  }
});
