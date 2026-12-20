import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { stable } from "./common.mjs";
import { validateConfiguration } from "./configuration.mjs";
import { GROUPS, exactDifferenceCounts, normalizeSupabaseHostedPair } from "./schema-normalize.mjs";
import { validateWorkerHold } from "./maintenance.mjs";
import { stagingCronCatalog } from "./staging-scheduler.mjs";

export const EFFECTIVE_SCHEMA_SQL_PATH = "scripts/release-pipeline/sql/export-effective-schema-v2.sql";
export const RUNTIME_CATALOG_SQL_PATH = "scripts/release-pipeline/sql/export-runtime-catalog-v2.sql";
const rootDirectory = fileURLToPath(new URL("../../", import.meta.url));
const configuration = validateConfiguration(JSON.parse(readFileSync(new URL("../../config/release/environments.json", import.meta.url), "utf8")));
const TARGETS = Object.fromEntries(Object.entries(configuration.environments).map(([name, target]) => [name, target.supabase.projectRef]));
const schemaVersion = "econovaria.release-integrity.raw-schema-evidence.v2";
const catalogVersion = "econovaria.phase15.catalog-supplement.v2";
const hash = (value) => createHash("sha256").update(value).digest("hex");
const digest = (value) => hash(stable(value));
const hashPattern = /^[a-f0-9]{64}$/u;
const applicationSchemas = ["economy_private", "private", "public"];

export class SchemaVerificationError extends Error {
  constructor(code, message, details = {}) {
    super(message);
    this.name = "SchemaVerificationError";
    this.code = code;
    this.status = "blocked";
    this.details = details;
  }
}

function requireThat(condition, code, message, details) {
  if (!condition) throw new SchemaVerificationError(code, message, details);
}

export function schemaCaptureSqlPaths(root = rootDirectory) {
  return { schema: path.join(root, EFFECTIVE_SCHEMA_SQL_PATH), catalog: path.join(root, RUNTIME_CATALOG_SQL_PATH) };
}

const identities = {
  "structural.schemas": ["name"],
  "structural.relations": ["schema", "name"],
  "structural.columns": ["schema", "table", "name"],
  "structural.constraints": ["schema", "table", "name"],
  "structural.indexes": ["schema", "table", "name"],
  "structural.routines": ["schema", "name", "arguments"],
  "structural.triggers": ["schema", "table", "name"],
  "authorization.schemaGrants": ["schema", "grantor", "grantee", "privilege"],
  "authorization.schemaOwners": ["schema"],
  "authorization.relationOwners": ["schema", "relation"],
  "authorization.routineOwners": ["schema", "routine", "arguments"],
  "authorization.roleAttributes": ["role"],
  "authorization.roleMemberships": ["role", "member", "grantor"],
  "authorization.rowSecurity": ["schema", "relation"],
  "authorization.policies": ["schema", "table", "name"],
  "authorization.tableGrants": ["schema", "table", "grantor", "grantee", "privilege"],
  "authorization.routineGrants": ["schema", "routine", "arguments", "grantor", "grantee", "privilege"],
  "authorization.defaultPrivileges": ["role", "schema", "objectType"],
  "catalog.schemas": ["name"],
  "catalog.extensions": ["name"],
  "catalog.views": ["schema", "name"],
  "catalog.routineSecurity": ["schema", "name", "arguments"],
  "catalog.triggers": ["schema", "table", "name"],
  "catalog.cron": ["name", "database", "username"],
};

// All fields are retained in equality. These required security fields prevent a
// truncated exporter/artifact from accidentally comparing equal to another one.
const requiredFields = {
  "structural.relations": ["kind", "persistence", "options", "replicaIdentity"],
  "structural.columns": ["dataType", "udtSchema", "udtName", "nullable", "default", "identity", "generated"],
  "structural.constraints": ["type", "definition", "validated", "deferrable", "initiallyDeferred"],
  "structural.indexes": ["definition"],
  "structural.routines": ["kind", "result", "language", "securityDefiner", "configuration", "definitionSha256"],
  "structural.triggers": ["definition"],
  "authorization.schemaGrants": ["grantable"],
  "authorization.schemaOwners": ["owner"],
  "authorization.relationOwners": ["kind", "owner"],
  "authorization.routineOwners": ["owner"],
  "authorization.roleAttributes": ["superuser", "inherit", "createRole", "createDatabase", "canLogin", "replication", "bypassRls"],
  "authorization.roleMemberships": ["adminOption"],
  "authorization.rowSecurity": ["enabled", "forced"],
  "authorization.policies": ["permissive", "roles", "command", "using", "check"],
  "authorization.tableGrants": ["grantable"],
  "authorization.routineGrants": ["grantable"],
  "authorization.defaultPrivileges": ["acl"],
  "catalog.schemas": ["owner"],
  "catalog.extensions": ["version", "schema"],
  "catalog.views": ["owner", "options", "definitionSha256"],
  "catalog.routineSecurity": ["owner", "securityDefiner", "searchPath", "configurationSha256", "definitionSha256"],
  "catalog.triggers": ["enabled", "definitionSha256"],
  "catalog.cron": ["schedule", "active", "commandSha256"],
};

function categories(value) {
  return Object.entries(GROUPS[value.schemaVersion]).flatMap(([group, names]) => names.map((name) => ({
    key: `${group}.${name}`, rows: group === "catalog" ? value[name] : value[group][name],
  })));
}

function rowKey(category, row) { return stable(identities[category].map((field) => row[field])); }

function checkedSnapshot(input, expectedVersion, label) {
  requireThat(input?.schemaVersion === expectedVersion && exactDifferenceCounts(input, input).status === "available",
    "SCHEMA_SHAPE", `${label} is missing required effective schema or catalog categories.`);
  const output = structuredClone(input);
  // Capture timestamps are the only ignored nonsemantic root metadata. The
  // existing comparator also ignores these; no object, privilege, or body is removed.
  for (const key of ["captured_at", "generated_at", "capturedAt", "generatedAt"]) delete output[key];
  for (const { key, rows } of categories(output)) {
    const seen = new Set();
    for (const row of rows) {
      requireThat(identities[key].every((field) => typeof row[field] === "string") &&
        (requiredFields[key] ?? []).every((field) => Object.hasOwn(row, field)),
      "SCHEMA_ROW", `${label} has an incomplete metadata row in ${key}.`);
      for (const field of ["definitionSha256", "configurationSha256", "commandSha256"]) {
        if (Object.hasOwn(row, field)) requireThat(hashPattern.test(row[field] ?? ""), "SCHEMA_HASH", `${label} has an invalid metadata hash in ${key}.`);
      }
      const identity = rowKey(key, row);
      requireThat(!seen.has(identity), "SCHEMA_DUPLICATE", `${label} has duplicate metadata identities in ${key}.`);
      seen.add(identity);
    }
    rows.sort((left, right) => rowKey(key, left).localeCompare(rowKey(key, right)));
  }
  if (expectedVersion === schemaVersion) {
    requireThat(stable(output.structural.schemas.map((row) => row.name).sort()) === stable(applicationSchemas),
      "SCHEMA_SCOPE", `${label} does not include all application schemas.`);
    for (const key of ["relations", "columns", "routines"]) {
      requireThat(output.structural[key].length > 0, "SCHEMA_SCOPE", `${label} has no ${key} evidence.`);
    }
    for (const key of ["schemaGrants", "schemaOwners", "relationOwners", "routineOwners", "roleAttributes", "rowSecurity", "routineGrants"]) {
      requireThat(output.authorization[key].length > 0, "SCHEMA_SCOPE", `${label} has no ${key} evidence.`);
    }
  } else {
    const names = new Set(output.schemas.map((row) => row.name));
    requireThat([...applicationSchemas, "supabase_migrations"].every((name) => names.has(name)),
      "SCHEMA_SCOPE", `${label} does not include application and migration-history catalog schemas.`);
    requireThat(output.routineSecurity.length > 0 && output.extensions.length > 0,
      "SCHEMA_SCOPE", `${label} has incomplete routine or extension evidence.`);
  }
  return output;
}

function differenceKeys(left, right, prefix) {
  const differences = [];
  const other = new Map(categories(right).map(({ key, rows }) => [key, rows]));
  for (const { key, rows } of categories(left)) {
    const expected = new Map(rows.map((row) => [rowKey(key, row), row]));
    const actual = new Map(other.get(key).map((row) => [rowKey(key, row), row]));
    for (const identity of [...new Set([...expected.keys(), ...actual.keys()])].sort()) {
      if (stable(expected.get(identity)) === stable(actual.get(identity))) continue;
      const kind = !expected.has(identity) ? "unexpected" : !actual.has(identity) ? "missing" : "changed";
      // Do not expose SQL expressions, routine bodies, cron command values, or
      // arbitrary database identifiers in logs or uploaded failure receipts.
      differences.push(`${prefix}.${key}#${hash(identity).slice(0, 20)}:${kind}`);
    }
  }
  return differences;
}

function normalizeHeldCron(catalog, hold, { environment, projectRef, sourceCommit, manifest, now }) {
  if (hold === undefined || hold === null) return null;
  let checked;
  try {
    requireThat(typeof manifest.id === "string" && manifest.id.length > 0,
      "SCHEMA_MAINTENANCE", "An exact source candidate is required to project held worker states.");
    checked = validateWorkerHold(hold, { environment, projectRef, sourceCommit, releaseId: manifest.id,
      candidateSha256: manifest.candidateSha256, policy: configuration.environments[environment].maintenance ?? configuration.maintenance, now });
  } catch { throw new SchemaVerificationError("SCHEMA_MAINTENANCE", "Maintenance catalog projection requires the exact current hold, control policy and unchanged authenticated original state."); }
  const { jobs } = checked;
  for (const job of jobs) {
    const rows = catalog.cron.filter((row) => row.name === job.jobName);
    requireThat(rows.length === 1 && rows[0].active === false && rows[0].schedule === job.schedule &&
      rows[0].commandSha256 === job.commandSha256,
    "SCHEMA_MAINTENANCE", "A held cron identity, schedule, command hash, or paused state changed before catalog verification.");
    // This is a temporary release state, not an environment drift waiver. All
    // other fields still compare to source; inactive prior states stay inactive.
    rows[0].active = job.active;
  }
  return { status: "held-state-projected", heldJobCount: jobs.length, priorStateSha256: hold.priorStateSha256,
    jobIdentitySha256: jobs.map((job) => job.identitySha256).sort(), requiresPostResumeVerification: true,
    ...(checked.adopted ? { originalHoldSha256: checked.originalHoldSha256,
      continuationSha256: checked.continuationSha256 } : {}) };
}

/**
 * The caller obtains reference and referenceRunId from the successfully qualified
 * GitHub run, after checking its exact commit/workflow and artifact provenance.
 * Ledger history is checked by migrations.mjs, never by equal migration counts.
 */
export function verifySchemaReference({ root = rootDirectory, environment, projectRef, manifest,
  reference, referenceRunId, actualSchema, actualCatalog, maintenanceHold, now = Date.now(), enrollment = false }) {
  requireThat(["staging", "production"].includes(environment) && projectRef === TARGETS[environment],
    "SCHEMA_TARGET", "Schema verification requires a canonical release target.");
  const sourceCommit = manifest?.source?.commit ?? manifest?.sourceCommit;
  requireThat(/^[a-f0-9]{40}$/u.test(sourceCommit ?? "") && typeof referenceRunId === "string" && /^[1-9][0-9]*$/u.test(referenceRunId),
    "SCHEMA_SOURCE", "An exact release commit and qualified reference run ID are required.");
  requireThat(reference?.source?.schemaVersion === 1 && reference.source.sourceCommit === sourceCommit &&
    reference.source.kind === "disposable-database-reference" && reference.source.workflow === "release-pipeline-ci.yml" &&
    String(reference.source.runId) === referenceRunId,
  "SCHEMA_REFERENCE", "Database reference does not match the exact qualified source and workflow run.");
  const canonicalSchema = checkedSnapshot(reference.schema, schemaVersion, "Canonical schema");
  const hostedSchema = checkedSnapshot(actualSchema, schemaVersion, "Live schema");
  const canonicalCatalog = checkedSnapshot(reference.catalog, catalogVersion, "Canonical catalog");
  // The native replay contains the migration-installed jobs. Only staging
  // has a reviewed schedule for the hosted dispatcher and disabled states.
  // Derive expectations independently of the observed rows and saved hold.
  let expectedCatalog = canonicalCatalog;
  if (environment === "staging") {
    try {
      const cron = stagingCronCatalog(canonicalCatalog.cron, configuration.environments.staging);
      const beforeRegistration = enrollment === true && actualCatalog?.cron?.length === 6;
      expectedCatalog = { ...canonicalCatalog, cron: beforeRegistration
        ? cron.filter(row => row.name !== 'econovaria-game-data-purge-scheduler-v1') : cron };
    } catch {
      throw new SchemaVerificationError("SCHEMA_STAGING_REFERENCE", "The native scheduler catalog does not match the reviewed staging replay.");
    }
  }
  const hostedCatalog = checkedSnapshot(actualCatalog, catalogVersion, "Live catalog");
  const actualCatalogSha256 = digest(hostedCatalog);
  const maintenanceNormalization = normalizeHeldCron(hostedCatalog, maintenanceHold, { environment, projectRef, sourceCommit, manifest, now });
  let normalized;
  try {
    // Only the exact three reviewed local/hosted role-membership tuples from the
    // existing hosted profile are normalized. Retired-staging table/routine
    // waivers and diagnostic-only runtime classifications are not authorities.
    normalized = normalizeSupabaseHostedPair(canonicalSchema, hostedSchema);
  } catch {
    throw new SchemaVerificationError("SCHEMA_HOSTED_PROFILE", "Live role memberships do not match the reviewed Supabase hosted topology.");
  }
  const schemaCounts = exactDifferenceCounts(normalized.left, normalized.right);
  const catalogCounts = exactDifferenceCounts(expectedCatalog, hostedCatalog);
  requireThat(schemaCounts.status === "available" && catalogCounts.status === "available",
    "SCHEMA_SHAPE", "Effective schema or catalog comparison was incomplete.");
  const differences = [...differenceKeys(normalized.left, normalized.right, "schema"), ...differenceKeys(expectedCatalog, hostedCatalog, "catalog")];
  const counts = { ...schemaCounts.categories, ...catalogCounts.categories };
  requireThat(differences.length === 0 && Object.values(counts).every((count) => count === 0),
    "SCHEMA_DRIFT", `Unapproved release schema or catalog drift (${differences.length} metadata identities).`,
    { differenceCount: differences.length, differenceKeys: differences.slice(0, 200), truncated: differences.length > 200, counts });
  const files = schemaCaptureSqlPaths(root);
  return {
    schemaVersion: 1, kind: "release-schema-verification", status: "verified", environment, projectRef,
    sourceCommit, referenceRunId, scope: "effective-application-schema-and-runtime-catalog",
    normalization: normalized.validation,
    maintenanceNormalization,
    schemaSha256: digest(normalized.right), catalogSha256: digest(hostedCatalog), actualCatalogSha256,
    referenceCatalogSha256: digest(reference.catalog), projectedCatalogSha256: digest(expectedCatalog),
    referenceSchemaSha256: digest(canonicalSchema), actualSchemaSha256: digest(hostedSchema),
    exporters: { schemaSha256: hash(readFileSync(files.schema)), catalogSha256: hash(readFileSync(files.catalog)) },
    differenceCount: 0, differenceKeys: [], counts,
    migrationLedgerVerified: false,
    limitation: "Metadata parity does not certify application data, RPO/RTO, worker deployment identity, or runtime smoke behavior.",
    containsSecretValues: false,
  };
}
