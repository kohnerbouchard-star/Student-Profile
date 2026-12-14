import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, realpathSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { stable } from "./common.mjs";
import { validateConfiguration } from "./configuration.mjs";
import { classifyMigrationRisk, prepareTransactionalSql, summarizeMigrationRisk } from "./migration-risk.mjs";

const defaultRoot = fileURLToPath(new URL("../../", import.meta.url));
const legacy = JSON.parse(readFileSync(new URL("../../config/release/ledger-baseline.json", import.meta.url), "utf8"));
const configuration = validateConfiguration(JSON.parse(readFileSync(new URL("../../config/release/environments.json", import.meta.url), "utf8")));
const TARGETS = Object.fromEntries(Object.entries(configuration.environments).map(([name, target]) => [name, target.supabase.projectRef]));
const baselineHead = "20261208220500";
const migrationDirectory = "backend/supabase/migrations";
const policyPath = "config/release/migration-policy.json";
const versionPattern = /^\d{14}$/u;
const shaPattern = /^[a-f0-9]{64}$/u;
const byVersion = (left, right) => left.version.localeCompare(right.version);
const identity = ({ version, name }) => ({ version, name });
const hash = (value) => createHash("sha256").update(value).digest("hex");
const objectHash = (value) => hash(stable(value));
const identityHash = (rows) => objectHash(rows.map(identity).sort(byVersion));

function assertIdentityPin(rows, pin, label) {
  assert.equal(rows.length, pin.count, `${label} count differs from frozen provenance`);
  assert.equal(identityHash(rows), pin.identitySha256, `${label} identities differ from frozen provenance`);
}

function textBytes(root, row) {
  const expected = `${migrationDirectory}/${row.version}_${row.name}.sql`;
  assert.equal(row.path, expected, `Unexpected source path for ${row.version}`);
  const directory = realpathSync(path.join(root, migrationDirectory));
  const fullPath = path.join(root, row.path);
  assert.equal(path.dirname(realpathSync(fullPath)), directory, `Migration source escapes its directory: ${row.version}`);
  const bytes = readFileSync(fullPath);
  assert.equal(hash(bytes), row.sha256, `Migration source bytes changed for ${row.version}`);
  const sql = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
  assert(Buffer.from(sql, "utf8").equals(bytes), `Migration is not lossless UTF-8: ${row.version}`);
  assert(!sql.includes("\0"), `Migration contains a NUL byte: ${row.version}`);
  return sql;
}

export function discoverMigrations(root = defaultRoot) {
  const directory = path.join(root, migrationDirectory);
  const rows = readdirSync(directory, { withFileTypes: true })
    .filter((entry) => entry.name.endsWith(".sql"))
    .map((entry) => {
      const match = /^(\d{14})_([A-Za-z0-9_]+)\.sql$/u.exec(entry.name);
      assert(entry.isFile() && match, `Invalid migration filename or non-file: ${entry.name}`);
      const bytes = readFileSync(path.join(directory, entry.name));
      return { version: match[1], name: match[2], path: `${migrationDirectory}/${entry.name}`, sha256: hash(bytes) };
    }).sort(byVersion);
  assert(rows.length > 0, "No canonical migration sources found");
  assert.equal(new Set(rows.map((row) => row.version)).size, rows.length, "Duplicate canonical migration version");
  return rows;
}

function checkedPolicy(root, supplied) {
  const policy = supplied ?? JSON.parse(readFileSync(path.join(root, policyPath), "utf8"));
  assert.equal(policy.schemaVersion, "econovaria.release-migration-policy.v1", "Unsupported migration policy");
  assert.equal(policy.baselineHead, baselineHead, "Frozen migration baseline cannot be moved by risk metadata");
  assert.equal(policy.historicalProvenance, "config/release/ledger-baseline.json", "Historical provenance authority changed");
  assert.equal(policy.requireMetadataForNewMigrations, true, "New migrations require reviewed risk metadata");
  assert(policy.migrations && typeof policy.migrations === "object" && !Array.isArray(policy.migrations), "Missing migration risk metadata");
  return structuredClone(policy);
}

function checkedLedger(capture, projectRef) {
  assert.equal(capture?.projectRef, projectRef, "Migration capture project ref does not match the planned target");
  assert(Array.isArray(capture.migrations), "Migration ledger capture is missing");
  const seen = new Set();
  return capture.migrations.map((row) => {
    assert(row && typeof row.version === "string" && versionPattern.test(row.version), "Invalid captured migration version");
    assert.equal(typeof row.name, "string", `Invalid captured migration name for ${row.version}`);
    assert(!seen.has(row.version), `Duplicate captured migration version ${row.version}`);
    seen.add(row.version);
    assert(Object.hasOwn(row, "statementCount") && Object.hasOwn(row, "statementSha256"), `Incomplete statement capture for ${row.version}`);
    const legacyNull = row.statementCount === null && row.statementSha256 === null;
    assert(legacyNull || (Number.isSafeInteger(row.statementCount) && row.statementCount >= 0 && shaPattern.test(row.statementSha256 ?? "")),
      `Invalid statement metadata for ${row.version}`);
    return { version: row.version, name: row.name, statementCount: row.statementCount, statementSha256: row.statementSha256 };
  }).sort(byVersion);
}

function assertStoredStatement(ledger, pin, digest, count = 1, version = pin.version) {
  const row = ledger.get(version);
  assert.equal(row?.name, pin.name, `Reviewed migration name differs for ${version}`);
  assert.equal(row.statementCount, count, `Reviewed statement count differs for ${version}`);
  assert.equal(row.statementSha256, digest, `Reviewed statement hash differs for ${version}`);
}

function frozenProjection(environment, sourceRows, ledgerRows) {
  const source = sourceRows.filter((row) => row.version <= baselineHead);
  const captured = ledgerRows.filter((row) => row.version <= baselineHead);
  const canonical = new Map(source.map((row) => [row.version, row]));
  const ledger = new Map(captured.map((row) => [row.version, row]));
  const historyRows = (rows) => rows.filter((row) => row.version <= legacy.cutoff);
  const postRows = (rows) => rows.filter((row) => row.version > legacy.cutoff);
  const { historical, postCutoff: post } = legacy;
  assert.equal(source.length, legacy.canonicalSource.count, "Frozen canonical migration prefix count changed");
  const frozenSourceSha256 = objectHash(source.map(({ version, name, sha256 }) => ({ version, name, rawSourceSha256: sha256 })));
  assert.equal(frozenSourceSha256, legacy.canonicalSource.sourceSha256, "Frozen canonical migration source bytes changed");
  assertIdentityPin(historyRows(source), historical.staging, "Canonical historical");
  assertIdentityPin(postRows(source), post.canonical, "Canonical post-cutoff");
  // These source pins are redundant with the prefix hash but make a failure actionable.
  for (const pin of [...historical.productionPrelude, ...post.aliases, ...post.forwardMigrations]) {
    const version = pin.canonicalVersion ?? pin.version;
    assert.equal(canonical.get(version)?.sha256, pin.rawSourceSha256, `Reviewed source hash differs for ${version}`);
    assert.equal(canonical.get(version)?.name, pin.name, `Reviewed source name differs for ${version}`);
  }
  let applied;
  let state;
  let pinnedStatementVersions;
  if (environment === "staging") {
    assertIdentityPin(historyRows(captured), historical.staging, "Staging historical");
    assertIdentityPin(postRows(captured), post.canonical, "Staging post-cutoff");
    for (const pin of post.aliases) {
      assertStoredStatement(ledger, pin, pin.stagingStatementSha256, pin.stagingStatementCount, pin.canonicalVersion);
    }
    for (const pin of post.forwardMigrations) assertStoredStatement(ledger, pin, pin.stagingStatementSha256);
    applied = source.map(identity);
    state = "after";
    pinnedStatementVersions = [...post.aliases.map((row) => row.canonicalVersion), ...post.forwardMigrations.map((row) => row.version)];
  } else {
    assertIdentityPin(historyRows(captured), historical.productionCurrent, "Production historical");
    const prelude = new Set(historical.productionPrelude.map((row) => row.version));
    assertIdentityPin(historyRows(captured).filter((row) => !prelude.has(row.version)), historical.productionPrior, "Production prior historical");
    for (const pin of historical.productionPrelude) assertStoredStatement(ledger, pin, pin.productionStatementSha256);
    for (const pin of post.aliases) assertStoredStatement(ledger, pin, pin.productionStatementSha256);
    for (const pin of post.productionOnlyCorrections) assertStoredStatement(ledger, pin, pin.productionStatementSha256);
    const present = post.forwardMigrations.filter((row) => ledger.has(row.version));
    assert(present.length === 0 || present.length === post.forwardMigrations.length,
      "Partial legacy December migration batch requires reconciliation before release");
    state = present.length === 0 ? "before" : "after";
    assertIdentityPin(postRows(captured), state === "before" ? post.productionBefore : post.productionAfter, "Production post-cutoff");
    for (const pin of present) assertStoredStatement(ledger, pin, pin.rawSourceSha256);
    const aliases = new Map(post.aliases.map((row) => [row.version, row.canonicalVersion]));
    const corrections = new Set(post.productionOnlyCorrections.map((row) => row.version));
    const projectedPost = postRows(captured).filter((row) => !corrections.has(row.version))
      .map((row) => ({ version: aliases.get(row.version) ?? row.version, name: row.name }));
    const expectedAfter = [...projectedPost, ...(state === "before" ? post.forwardMigrations.map(identity) : [])];
    assertIdentityPin(expectedAfter, post.canonical, "Production canonical projection");
    // Historical identities are normalized only after the exact frozen prefix
    // and all reviewed alias/correction/prelude statement pins have passed.
    applied = [...historyRows(source).map(identity), ...projectedPost];
    pinnedStatementVersions = [...historical.productionPrelude, ...post.aliases, ...post.productionOnlyCorrections, ...present].map((row) => row.version);
  }
  return {
    applied: applied.sort(byVersion),
    baseline: {
      status: "PASS", scope: "frozen-migration-ledger-provenance", state,
      sourceAnchor: legacy.sourceAnchor, head: baselineHead,
      sourceCount: source.length, sourceSha256: frozenSourceSha256,
      capturedCount: captured.length, capturedIdentitySha256: identityHash(captured),
      pinnedStatementCount: pinnedStatementVersions.length,
      identityOnlyCount: captured.length - pinnedStatementVersions.length,
      nullStatementCount: captured.filter((row) => row.statementCount === null).length,
      aliasesProjected: environment === "production" ? post.aliases.length : 0,
      retainedCorrections: environment === "production" ? post.productionOnlyCorrections.map(identity) : [],
      effectiveSchemaVerified: false,
      limitation: "Frozen identities and selected reviewed statement hashes only. Full schema, grants, RLS, routines, data, and worker compatibility require separate release evidence.",
    },
  };
}

export function planMigrations({ root = defaultRoot, environment, projectRef, ledger, migrations, policy: suppliedPolicy }) {
  assert(environment === "staging" || environment === "production", "Unsupported migration environment");
  assert.equal(projectRef, TARGETS[environment], `Unexpected ${environment} project ref`);
  const policy = checkedPolicy(root, suppliedPolicy);
  const sources = discoverMigrations(root);
  if (migrations) assert.deepEqual(migrations, sources, "Supplied migration manifest differs from disk");
  const captured = checkedLedger(ledger, projectRef);
  const { applied: projected, baseline } = frozenProjection(environment, sources, captured);
  const sourceByVersion = new Map(sources.map((row) => [row.version, row]));
  const futureLedger = captured.filter((row) => row.version > baselineHead);
  assert(baseline.state === "after" || futureLedger.length === 0, "Future migrations cannot precede the complete December baseline");
  for (const row of futureLedger) {
    const source = sourceByVersion.get(row.version);
    assert(source, `Unrecognized applied migration ${row.version}`);
    assertStoredStatement(new Map([[row.version, row]]), source, source.sha256);
    projected.push(identity(row));
  }
  const appliedVersions = new Set(projected.map((row) => row.version));
  const applied = sources.filter((row) => appliedVersions.has(row.version));
  const pendingSources = sources.filter((row) => !appliedVersions.has(row.version));
  const firstPendingFuture = pendingSources.find((row) => row.version > baselineHead);
  assert(!firstPendingFuture || !futureLedger.some((row) => row.version > firstPendingFuture.version),
    "Applied future migration history contains a gap or backdated source insertion");
  // Validate metadata for all future source files, including already applied
  // ones, so source receipts cannot silently drop a compatibility declaration.
  const riskByVersion = new Map(sources.filter((row) => row.version > baselineHead || pendingSources.includes(row)).map((row) => [
    row.version, classifyMigrationRisk({ ...row, sql: textBytes(root, row), metadata: policy.migrations[row.version] }),
  ]));
  const pending = pendingSources.map((row) => ({ ...row, risk: riskByVersion.get(row.version) }));
  const beforeLedger = { projectRef, migrations: captured };
  const afterLedger = {
    projectRef,
    migrations: [...captured, ...pending.map((row) => ({ ...identity(row), statementCount: 1, statementSha256: row.sha256 }))].sort(byVersion),
  };
  // A projected after-state must satisfy the same immutable historical policy.
  frozenProjection(environment, sources, afterLedger.migrations);
  const plan = {
    schemaVersion: "econovaria.release-migration-plan.v1",
    target: { environment, projectRef }, manifestSha256: objectHash(sources),
    manifest: sources, policySha256: objectHash(policy), historicalPolicySha256: objectHash(legacy),
    baseline, applied, pending, canonicalLedger: projected.sort(byVersion),
    beforeLedger, afterLedger,
    beforeLedgerSha256: objectHash(beforeLedger), afterLedgerSha256: objectHash(afterLedger),
    beforeIdentitySha256: identityHash(captured), afterIdentitySha256: identityHash(afterLedger.migrations),
    ...summarizeMigrationRisk(pending.map((row) => row.risk)),
  };
  return { ...plan, planSha256: objectHash(plan) };
}

const ledgerQuery = String.raw`SELECT coalesce(jsonb_agg(jsonb_build_object(
  'version', version, 'name', coalesce(name, ''),
  'statementCount', cardinality(statements),
  'statementSha256', encode(sha256(convert_to(array_to_string(statements, E'\n'), 'UTF8')), 'hex')
) ORDER BY version COLLATE "C"), '[]'::jsonb) FROM supabase_migrations.schema_migrations`;
const sqlText = (value) => `convert_from(decode('${Buffer.from(value, "utf8").toString("hex")}', 'hex'), 'UTF8')`;

export function captureMigrationLedgerSql(projectRef) {
  assert([TARGETS.staging, TARGETS.production].includes(projectRef), "Capture requires a canonical project ref");
  // The adapter must establish the actual connection target; this tag binds the
  // capture to that verified connection and is not independent target proof.
  return `SELECT jsonb_build_object('projectRef', ${sqlText(projectRef)}, 'migrations', (${ledgerQuery}));\n`;
}

function assertLedgerSql(capture, label) {
  return `DO $release_ledger$ BEGIN
  IF (${ledgerQuery}) IS DISTINCT FROM ${sqlText(JSON.stringify(capture.migrations))}::jsonb
  THEN RAISE EXCEPTION 'Release ${label} migration ledger mismatch'; END IF;
END $release_ledger$;`;
}

function assertPlanHash(plan) {
  assert.equal(plan?.schemaVersion, "econovaria.release-migration-plan.v1", "Unsupported migration plan");
  const { planSha256, ...contents } = plan;
  assert.equal(objectHash(contents), planSha256, "Migration plan changed after planning");
}

/** Validate a saved plan without assuming that the current checkout is its
 * original source. A forward correction may append migrations, but it must
 * first reconcile the failed attempt against that attempt's complete plan.
 * The seal detects accidental changes; authenticated artifact custody is a
 * separate requirement of the continuation caller. */
function assertSavedPlan(plan) {
  assertPlanHash(plan);
  const { environment, projectRef } = plan.target ?? {};
  assert(environment === "staging" || environment === "production", "Unsupported saved migration environment");
  assert.equal(projectRef, TARGETS[environment], "Saved migration plan targets another project");
  assert(Array.isArray(plan.manifest) && plan.manifest.length > 0, "Saved migration manifest is missing");
  const sources = plan.manifest.map((row) => {
    assert(row && versionPattern.test(row.version ?? "") && /^[A-Za-z0-9_]+$/u.test(row.name ?? "") &&
      shaPattern.test(row.sha256 ?? ""), "Saved migration source identity is invalid");
    const source = { version: row.version, name: row.name,
      path: `${migrationDirectory}/${row.version}_${row.name}.sql`, sha256: row.sha256 };
    assert.deepEqual(row, source, `Saved migration source path or fields differ for ${row.version}`);
    return source;
  });
  assert.equal(new Set(sources.map((row) => row.version)).size, sources.length, "Duplicate saved migration source version");
  assert.deepEqual(sources, [...sources].sort(byVersion), "Saved migration manifest is not in canonical order");
  assert.equal(objectHash(sources), plan.manifestSha256, "Saved migration manifest hash differs");
  assert(shaPattern.test(plan.policySha256 ?? ""), "Saved migration policy hash is invalid");
  assert.equal(plan.historicalPolicySha256, objectHash(legacy), "Saved historical migration policy differs");

  const beforeLedger = { projectRef, migrations: checkedLedger(plan.beforeLedger, projectRef) };
  const afterLedger = { projectRef, migrations: checkedLedger(plan.afterLedger, projectRef) };
  assert.deepEqual(plan.beforeLedger, beforeLedger, "Saved migration before-state is not canonical");
  assert.deepEqual(plan.afterLedger, afterLedger, "Saved migration after-state is not canonical");
  assert.equal(objectHash(beforeLedger), plan.beforeLedgerSha256, "Saved migration before-state hash differs");
  assert.equal(objectHash(afterLedger), plan.afterLedgerSha256, "Saved migration after-state hash differs");
  assert.equal(identityHash(beforeLedger.migrations), plan.beforeIdentitySha256, "Saved migration before identities differ");
  assert.equal(identityHash(afterLedger.migrations), plan.afterIdentitySha256, "Saved migration after identities differ");

  const { applied: projected, baseline } = frozenProjection(environment, sources, beforeLedger.migrations);
  assert.deepEqual(plan.baseline, baseline, "Saved migration baseline evidence differs");
  const sourceByVersion = new Map(sources.map((row) => [row.version, row]));
  const futureLedger = beforeLedger.migrations.filter((row) => row.version > baselineHead);
  assert(baseline.state === "after" || futureLedger.length === 0, "Saved future history precedes the complete baseline");
  for (const row of futureLedger) {
    const source = sourceByVersion.get(row.version);
    assert(source, `Saved plan has an unrecognized applied migration ${row.version}`);
    assertStoredStatement(new Map([[row.version, row]]), source, source.sha256);
    projected.push(identity(row));
  }
  const appliedVersions = new Set(projected.map((row) => row.version));
  const applied = sources.filter((row) => appliedVersions.has(row.version));
  const pending = sources.filter((row) => !appliedVersions.has(row.version));
  const firstPendingFuture = pending.find((row) => row.version > baselineHead);
  assert(!firstPendingFuture || !futureLedger.some((row) => row.version > firstPendingFuture.version),
    "Saved future migration history contains a gap");
  assert.deepEqual(plan.applied, applied, "Saved applied migration projection differs");
  assert.deepEqual(plan.canonicalLedger, projected.sort(byVersion), "Saved canonical ledger projection differs");
  assert(Array.isArray(plan.pending), "Saved pending migration set is missing");
  assert.deepEqual(plan.pending.map(({ risk: _risk, ...source }) => source), pending, "Saved pending migration set differs");
  for (const row of plan.pending) {
    const risk = row.risk;
    const classes = ["A", "B", "C"];
    assert(risk && risk.version === row.version && classes.includes(risk.declaredClass) &&
      classes.includes(risk.inferredClass) && classes.includes(risk.riskClass) &&
      classes.indexOf(risk.riskClass) === Math.max(classes.indexOf(risk.declaredClass), classes.indexOf(risk.inferredClass)) &&
      typeof risk.requiresMaintenance === "boolean" && (risk.riskClass !== "C" || risk.requiresMaintenance) &&
      typeof risk.reason === "string" && risk.reason.trim().length >= 12,
    `Saved migration risk is invalid for ${row.version}`);
    for (const field of ["requiredWorkers", "affectedCallers"]) {
      assert(Array.isArray(risk[field]) && risk[field].every((value) => typeof value === "string" && /^[a-zA-Z0-9][a-zA-Z0-9_./:-]*$/u.test(value)),
        `Saved migration risk ${field} is invalid for ${row.version}`);
      assert.deepEqual(risk[field], [...new Set(risk[field])].sort(), `Saved migration risk ${field} is not canonical`);
    }
    assert(risk.riskClass !== "C" || risk.requiredWorkers.length + risk.affectedCallers.length > 0,
      `Saved critical migration affected callers are missing for ${row.version}`);
    assert(Array.isArray(risk.escalationReasons) && risk.escalationReasons.every((value) => typeof value === "string"),
      `Saved migration escalation evidence is invalid for ${row.version}`);
  }
  const expectedAfter = { projectRef, migrations: [...beforeLedger.migrations, ...pending.map((row) => ({
    ...identity(row), statementCount: 1, statementSha256: row.sha256,
  }))].sort(byVersion) };
  assert.deepEqual(afterLedger, expectedAfter, "Saved after-state does not atomically append exactly the planned raw source bytes");
  frozenProjection(environment, sources, afterLedger.migrations);
  const risk = summarizeMigrationRisk(plan.pending.map((row) => row.risk));
  for (const [field, value] of Object.entries(risk)) assert.deepEqual(plan[field], value, `Saved aggregate migration ${field} differs`);
}

/** Accept only either complete atomic outcome of the authenticated failed
 * attempt. This deliberately does not accept arbitrary canonical prefixes: a
 * partial commit, out-of-band repair, changed legacy statement, or later SQL
 * must be reconciled before any release continuation can mutate the target. */
export function classifyLedgerAgainstPlan({ plan, ledger }) {
  assertSavedPlan(plan);
  const actual = { projectRef: plan.target.projectRef, migrations: checkedLedger(ledger, plan.target.projectRef) };
  const ledgerSha256 = objectHash(actual);
  const before = ledgerSha256 === plan.beforeLedgerSha256;
  const after = ledgerSha256 === plan.afterLedgerSha256;
  if (!before && !after) {
    const error = new Error("Live migration ledger is neither the complete saved before-state nor the complete saved after-state");
    error.code = "MIGRATION_LEDGER_OUTSIDE_PLAN";
    throw error;
  }
  return {
    status: "PASS", scope: "migration-ledger-atomic-outcome", state: before && after ? "unchanged" : before ? "before" : "after",
    environment: plan.target.environment, projectRef: plan.target.projectRef,
    planSha256: plan.planSha256, manifestSha256: plan.manifestSha256, ledgerSha256,
    beforeLedgerSha256: plan.beforeLedgerSha256, afterLedgerSha256: plan.afterLedgerSha256,
    migrationCount: actual.migrations.length, effectiveSchemaVerified: false,
  };
}

export function renderMigrationTransaction({ plan, root = defaultRoot, guardSql = "" }) {
  assertPlanHash(plan);
  // Replanning binds all sources, policy, target, risk, aliases, and expected
  // states to disk immediately before rendering, including a changed file list.
  const checked = planMigrations({ root, ...plan.target, ledger: plan.beforeLedger });
  assert.equal(checked.planSha256, plan.planSha256, "Migration sources or policy changed after planning");
  if (plan.requiresMaintenance) assert(guardSql.trim(), "Critical migration plan requires a maintenance guard");
  const guard = guardSql.trim() ? prepareTransactionalSql(guardSql, { allowEnvelope: false }) : "";
  const bodies = plan.pending.map((row) => {
    const raw = textBytes(root, row);
    return `-- Apply ${row.version}_${row.name}\n${prepareTransactionalSql(raw)}\n` +
      `INSERT INTO supabase_migrations.schema_migrations (version, name, statements) VALUES (` +
      `${sqlText(row.version)}, ${sqlText(row.name)}, ARRAY[${sqlText(raw)}]);`;
  });
  return [
    "BEGIN READ WRITE;", "SET LOCAL standard_conforming_strings = on;", "SET LOCAL client_encoding = 'UTF8';",
    "SET LOCAL search_path = pg_catalog, public;", "SET LOCAL lock_timeout = '5s';", "SET LOCAL statement_timeout = '120s';",
    "SELECT pg_advisory_xact_lock(5712459167713201::bigint);",
    "LOCK TABLE supabase_migrations.schema_migrations IN SHARE ROW EXCLUSIVE MODE;",
    assertLedgerSql(plan.beforeLedger, "before"), guard, ...bodies, guard,
    assertLedgerSql(plan.afterLedger, "after"), "COMMIT;", "",
  ].filter((line) => line !== "").join("\n") + "\n";
}

export function verifyAppliedPlan(plan, capture) {
  assertPlanHash(plan);
  const actual = { projectRef: plan.target.projectRef, migrations: checkedLedger(capture, plan.target.projectRef) };
  assert.equal(objectHash(actual), plan.afterLedgerSha256, "Applied migration ledger does not match the exact planned after-state");
  return {
    status: "PASS", scope: "migration-ledger-after-state", projectRef: plan.target.projectRef,
    planSha256: plan.planSha256, manifestSha256: plan.manifestSha256, ledgerSha256: objectHash(actual),
    migrationCount: actual.migrations.length, appliedCount: plan.pending.length, effectiveSchemaVerified: false,
  };
}
