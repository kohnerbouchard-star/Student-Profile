import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { appendFileSync, cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { digest } from "./common.mjs";
import { splitSqlStatements } from "./migration-risk.mjs";
import { captureMigrationLedgerSql, classifyLedgerAgainstPlan, discoverMigrations, planMigrations, renderMigrationTransaction, verifyAppliedPlan } from "./migrations.mjs";

const repository = fileURLToPath(new URL("../../", import.meta.url));
const policyRelative = "config/release/migration-policy.json";
const sourceRelative = "backend/supabase/migrations";
const provenance = JSON.parse(readFileSync(new URL("../../config/release/ledger-baseline.json", import.meta.url), "utf8"));
const configuration = JSON.parse(readFileSync(new URL("../../config/release/environments.json", import.meta.url), "utf8"));
const TARGETS = { ...Object.fromEntries(Object.entries(configuration.environments).map(([name, target]) => [name, target.supabase.projectRef])), retiredStaging: "eecvbssdvarfcykcfrny" };
const migrationPolicy = JSON.parse(readFileSync(path.join(repository, policyRelative), "utf8"));
const canonical = discoverMigrations(repository).filter((row) => row.version <= migrationPolicy.baselineHead);
const knownForwardVersions = new Set(provenance.postCutoff.forwardMigrations.map((row) => row.version));
const additionalForwardMigrations = discoverMigrations(repository)
  .filter((row) => row.version > migrationPolicy.baselineHead && !knownForwardVersions.has(row.version));
const hash = (value) => createHash("sha256").update(value).digest("hex");
const identity = ({ version, name }) => ({ version, name });
const stored = (row, sha = row.sha256, statementCount = 1) => ({ ...identity(row), statementCount, statementSha256: sha });
const prior = JSON.parse(readFileSync(path.join(repository, provenance.historical.productionPriorEvidence), "utf8"))
  .filter((row) => row.version <= provenance.cutoff);

// These portable fixtures use real reviewed identities/pins. Unpinned historical
// statement metadata is synthetic, and is never presented as runtime evidence.
function capture(environment, state = "before") {
  const { historical, postCutoff: post } = provenance;
  if (environment === "staging") {
    const rows = new Map(canonical.map((row) => [row.version, stored(row)]));
    for (const row of post.aliases) rows.set(row.canonicalVersion, stored({ ...row, version: row.canonicalVersion }, row.stagingStatementSha256, row.stagingStatementCount));
    for (const row of post.forwardMigrations) rows.set(row.version, stored(row, row.stagingStatementSha256));
    if (state === "after") {
      for (const row of additionalForwardMigrations) rows.set(row.version, stored(row));
    }
    return { projectRef: TARGETS.staging, migrations: [...rows.values()] };
  }
  const excluded = new Set([...post.aliases.map((row) => row.canonicalVersion), ...post.forwardMigrations.map((row) => row.version)]);
  return {
    projectRef: TARGETS.production,
    migrations: [
      ...prior.map((row, i) => i < 13 ? stored(row, null, null) : stored(row, hash(`synthetic-legacy:${row.version}`))),
      ...historical.productionPrelude.map((row) => stored(row, row.productionStatementSha256)),
      ...canonical.filter((row) => row.version > provenance.cutoff && !excluded.has(row.version)).map((row) => stored(row)),
      ...post.aliases.map((row) => stored(row, row.productionStatementSha256)),
      ...post.productionOnlyCorrections.map((row) => stored(row, row.productionStatementSha256)),
      ...(state === "after" ? post.forwardMigrations.map((row) => stored(row, row.rawSourceSha256)) : []),
      ...(state === "after" ? additionalForwardMigrations.map((row) => stored(row)) : []),
    ],
  };
}

function fixture(t) {
  const root = mkdtempSync(path.join(tmpdir(), "econovaria-migration-engine-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  cpSync(path.join(repository, sourceRelative), path.join(root, sourceRelative), { recursive: true });
  mkdirSync(path.join(root, "config/release"), { recursive: true });
  writeFileSync(path.join(root, policyRelative), JSON.stringify(migrationPolicy));
  return root;
}

function plan(environment = "production", { root = repository, ledger = capture(environment), ...options } = {}) {
  return planMigrations({ root, environment, projectRef: TARGETS[environment], ledger, ...options });
}

const fixtureVersion = (root) => String(BigInt(discoverMigrations(root).at(-1).version) + 1n);

function appendMigration(root, { version = fixtureVersion(root), name = "release_fixture", sql = "BEGIN;\nCREATE TABLE public.release_fixture (id bigint PRIMARY KEY);\nCOMMIT;\n", metadata = true } = {}) {
  writeFileSync(path.join(root, sourceRelative, `${version}_${name}.sql`), sql);
  if (metadata) {
    const policy = JSON.parse(readFileSync(path.join(root, policyRelative), "utf8"));
    policy.migrations[version] = {
      riskClass: "A", transactional: true, reason: "Reviewed additive release fixture schema.",
      requiredWorkers: [], affectedCallers: ["fixture-reader"],
      ...(typeof metadata === "object" ? metadata : {}),
    };
    writeFileSync(path.join(root, policyRelative), JSON.stringify(policy));
  }
  return discoverMigrations(root).find((row) => row.version === version);
}

test("plans the reviewed production gap without replaying historical aliases", () => {
  const result = plan();
  assert.deepEqual(result.pending.map(identity), [
    ...provenance.postCutoff.forwardMigrations,
    ...additionalForwardMigrations,
  ].map(identity));
  assert.equal(result.applied.length, 468);
  assert.equal(result.beforeLedger.migrations.length, 483);
  assert.equal(result.afterLedger.migrations.length, 491 + additionalForwardMigrations.length);
  assert.equal(result.riskClass, "C");
  assert.equal(result.requiresMaintenance, true);
  assert(result.requiredWorkers.includes("game-data-purger"));
  assert(result.requiredWorkers.includes("business-operations-worker"));
  for (const alias of provenance.postCutoff.aliases) {
    assert(result.applied.some((row) => row.version === alias.canonicalVersion));
    assert(result.afterLedger.migrations.some((row) => row.version === alias.version));
    assert(!result.afterLedger.migrations.some((row) => row.version === alias.canonicalVersion));
  }
  assert.equal(result.baseline.aliasesProjected, 16);
  assert.equal(result.baseline.retainedCorrections.length, 1);
  assert.equal(result.baseline.nullStatementCount, 13);
  assert.equal(result.baseline.effectiveSchemaVerified, false);
  assert(result.baseline.identityOnlyCount > 0);
  assert.equal(verifyAppliedPlan(result, result.afterLedger).status, "PASS");
});

test("complete staging and complete production produce verified no-op plans", () => {
  for (const environment of ["staging", "production"]) {
    const result = plan(environment, { ledger: capture(environment, "after") });
    assert.equal(result.pending.length, 0);
    assert.equal(result.applied.length, 476 + additionalForwardMigrations.length);
    assert.equal(result.riskClass, "A");
    assert.equal(result.beforeLedgerSha256, result.afterLedgerSha256);
    const sql = renderMigrationTransaction({ plan: result });
    assert(!sql.includes("INSERT INTO supabase_migrations.schema_migrations"));
    assert.match(sql, /Release before migration ledger mismatch/u);
    assert.match(sql, /Release after migration ledger mismatch/u);
  }
});

test("continuation classifies the complete before, committed after, and no-op outcomes", () => {
  const saved = plan();
  for (const state of ["before", "after"]) {
    const ledger = structuredClone(saved[`${state}Ledger`]);
    ledger.migrations.reverse(); // Live capture ordering cannot change identity.
    const result = classifyLedgerAgainstPlan({ plan: saved, ledger });
    assert.equal(result.status, "PASS");
    assert.equal(result.state, state);
    assert.equal(result.ledgerSha256, saved[`${state}LedgerSha256`]);
    assert.equal(result.effectiveSchemaVerified, false);
  }
  const noOp = plan("staging", { ledger: capture("staging", "after") });
  assert.equal(classifyLedgerAgainstPlan({ plan: noOp, ledger: noOp.afterLedger }).state, "unchanged");
});

test("continuation rejects intermediate outcomes and changed unpinned legacy bytes", () => {
  const saved = plan();
  for (let count = 1; count < saved.pending.length; count++) {
    const ledger = structuredClone(saved.beforeLedger);
    ledger.migrations.push(...saved.pending.slice(0, count).map((row) => stored(row)));
    assert.throws(() => classifyLedgerAgainstPlan({ plan: saved, ledger }), { code: "MIGRATION_LEDGER_OUTSIDE_PLAN" });
  }
  for (const state of ["before", "after"]) {
    const ledger = structuredClone(saved[`${state}Ledger`]);
    const unpinned = ledger.migrations.find((row) => row.statementCount === null);
    unpinned.statementCount = 1; unpinned.statementSha256 = "a".repeat(64);
    assert.throws(() => classifyLedgerAgainstPlan({ plan: saved, ledger }), { code: "MIGRATION_LEDGER_OUTSIDE_PLAN" });
  }
  assert.throws(() => classifyLedgerAgainstPlan({ plan: saved, ledger: { ...saved.afterLedger, projectRef: TARGETS.staging } }), /project ref/u);
  const duplicate = structuredClone(saved.afterLedger);
  duplicate.migrations.push(duplicate.migrations[0]);
  assert.throws(() => classifyLedgerAgainstPlan({ plan: saved, ledger: duplicate }), /Duplicate captured/u);
});

test("saved plan validation rejects broken seals and inconsistent resealed outcomes", () => {
  const original = plan();
  const unsealed = structuredClone(original);
  unsealed.afterLedger.migrations[0].name = "tampered";
  assert.throws(() => classifyLedgerAgainstPlan({ plan: unsealed, ledger: original.beforeLedger }), /changed after planning/u);
  const cases = [
    [(saved) => { saved.beforeLedgerSha256 = "0".repeat(64); }, /before-state hash/u],
    [(saved) => { saved.afterIdentitySha256 = "0".repeat(64); }, /after identities/u],
    [(saved) => { saved.manifestSha256 = "0".repeat(64); }, /manifest hash/u],
    [(saved) => { saved.historicalPolicySha256 = "0".repeat(64); }, /historical migration policy/u],
    [(saved) => { saved.baseline.effectiveSchemaVerified = true; }, /baseline evidence/u],
    [(saved) => { saved.pending.pop(); }, /pending migration set/u],
    [(saved) => { saved.applied.pop(); }, /applied migration projection/u],
    [(saved) => { saved.canonicalLedger.pop(); }, /canonical ledger projection/u],
    [(saved) => { saved.requiresMaintenance = false; }, /aggregate migration requiresMaintenance/u],
    [(saved) => {
      saved.afterLedger.migrations.find((row) => row.version === saved.pending[0].version).statementSha256 = "0".repeat(64);
      saved.afterLedgerSha256 = digest(saved.afterLedger);
    }, /atomically append exactly/u],
    [(saved) => {
      const changed = saved.beforeLedger.migrations.find((row) => row.statementCount === null);
      changed.statementCount = 1; changed.statementSha256 = "a".repeat(64);
      saved.beforeLedgerSha256 = digest(saved.beforeLedger);
    }, /baseline evidence|atomically append exactly/u],
  ];
  for (const [change, expected] of cases) {
    const saved = JSON.parse(JSON.stringify(original)); // Persisted artifacts have no shared row references.
    change(saved);
    delete saved.planSha256; saved.planSha256 = digest(saved);
    assert.throws(() => classifyLedgerAgainstPlan({ plan: saved, ledger: original.beforeLedger }), expected);
  }
});

test("saved plan outcome classification remains pinned after a forward source append", (t) => {
  const root = fixture(t);
  const saved = plan("production", { root });
  appendMigration(root);
  assert.equal(classifyLedgerAgainstPlan({ plan: saved, ledger: saved.afterLedger }).state, "after");
  const forward = plan("production", { root, ledger: saved.afterLedger });
  assert.equal(forward.pending.length, 1);
  assert.throws(() => classifyLedgerAgainstPlan({ plan: saved, ledger: forward.afterLedger }), { code: "MIGRATION_LEDGER_OUTSIDE_PLAN" });
});

test("partial December batches fail for every possible prefix", () => {
  for (let count = 1; count < 8; count += 1) {
    const ledger = capture("production");
    ledger.migrations.push(...provenance.postCutoff.forwardMigrations.slice(0, count).map((row) => stored(row, row.rawSourceSha256)));
    assert.throws(() => plan("production", { ledger }), /Partial legacy December/u);
  }
});

test("target mismatch, duplicates, and incomplete capture are rejected", () => {
  const ledger = capture("production");
  assert.throws(() => plan("production", { ledger: { ...ledger, projectRef: TARGETS.retiredStaging } }), /project ref/u);
  assert.throws(() => plan("production", { projectRef: TARGETS.staging }), /project ref/u);
  assert.throws(() => planMigrations({ environment: "preview", projectRef: "anything", ledger }), /environment/u);
  assert.throws(() => plan("production", { ledger: { ...ledger, migrations: [...ledger.migrations, ledger.migrations[0]] } }), /Duplicate captured/u);
  const missing = structuredClone(ledger);
  delete missing.migrations[0].statementCount;
  assert.throws(() => plan("production", { ledger: missing }), /Incomplete statement capture/u);
  missing.migrations[0].statementCount = 1;
  assert.throws(() => plan("production", { ledger: missing }), /Invalid statement metadata/u);
});

test("frozen production aliases, corrections, prelude, and staging hashes cannot drift", () => {
  const cases = [
    ["production", provenance.historical.productionPrelude[0].version],
    ["production", provenance.postCutoff.aliases[0].version],
    ["production", provenance.postCutoff.productionOnlyCorrections[0].version],
    ["production", provenance.postCutoff.forwardMigrations[0].version],
    ["staging", provenance.postCutoff.aliases[0].canonicalVersion],
    ["staging", provenance.postCutoff.forwardMigrations[0].version],
  ];
  for (const [environment, version] of cases) {
    const ledger = capture(environment, "after");
    ledger.migrations.find((row) => row.version === version).statementSha256 = "0".repeat(64);
    assert.throws(() => plan(environment, { ledger }), /Reviewed statement hash differs/u);
  }
  const missing = capture("production");
  missing.migrations = missing.migrations.filter((row) => row.version !== provenance.postCutoff.productionOnlyCorrections[0].version);
  assert.throws(() => plan("production", { ledger: missing }), /Reviewed migration name/u);
  const wrongName = capture("staging");
  wrongName.migrations[0].name += "_changed";
  assert.throws(() => plan("staging", { ledger: wrongName }), /identities differ/u);
});

test("dynamic discovery hashes raw bytes and rejects duplicate versions or symlinks", (t) => {
  const root = fixture(t);
  const sql = "-- raw bytes include CRLF\r\nCREATE TABLE public.raw_fixture(id bigint);\r\n";
  const row = appendMigration(root, { sql });
  assert.equal(row.sha256, hash(Buffer.from(sql)));
  assert.notEqual(row.sha256, hash(sql.trim()));
  assert.equal(row.path, `${sourceRelative}/${row.version}_${row.name}.sql`);
  writeFileSync(path.join(root, sourceRelative, `${row.version}_duplicate.sql`), "SELECT 1;");
  assert.throws(() => discoverMigrations(root), /Duplicate canonical/u);
  rmSync(path.join(root, sourceRelative, `${row.version}_duplicate.sql`));
  symlinkSync(path.join(root, row.path), path.join(root, sourceRelative, "20261215100000_symlink.sql"));
  assert.throws(() => discoverMigrations(root), /non-file/u);
});

test("frozen baseline source edits and backdated additions fail", (t) => {
  const root = fixture(t);
  const first = canonical[0];
  const original = readFileSync(path.join(root, first.path));
  appendFileSync(path.join(root, first.path), "\n-- unreviewed edit\n");
  assert.throws(() => plan("staging", { root }), /source bytes changed/u);
  writeFileSync(path.join(root, first.path), original);
  writeFileSync(path.join(root, sourceRelative, "20261201000000_backdated.sql"), "SELECT 1;");
  assert.throws(() => plan("staging", { root }), /prefix count changed/u);
});

test("new migrations append without changing historical allowlists and bind raw after-state", (t) => {
  const root = fixture(t);
  const source = appendMigration(root);
  for (const environment of ["staging", "production"]) {
    const result = plan(environment, { root, ledger: capture(environment, "after") });
    assert.deepEqual(result.pending.map(identity), [identity(source)]);
    assert.equal(result.riskClass, "A");
    assert.equal(result.baseline.sourceCount, 476);
    assert.equal(result.manifest.length, 477 + additionalForwardMigrations.length);
    assert.deepEqual(result.afterLedger.migrations.at(-1), stored(source));
    assert.equal(verifyAppliedPlan(result, result.afterLedger).status, "PASS");
    assert.equal(plan(environment, { root, ledger: result.afterLedger }).pending.length, 0);
  }
});

test("new migrations require metadata and cannot bypass a complete December baseline", (t) => {
  const root = fixture(t);
  const source = appendMigration(root, { metadata: false });
  assert.throws(() => plan("staging", { root }), /metadata is required/u);
  appendMigration(root, { version: source.version });
  const ledger = capture("production");
  ledger.migrations.push(stored(source));
  assert.throws(() => plan("production", { root, ledger }), /cannot precede the complete December/u);
  const policy = JSON.parse(readFileSync(path.join(root, policyRelative), "utf8"));
  policy.requireMetadataForNewMigrations = false;
  assert.throws(() => plan("staging", { root, policy }), /reviewed risk metadata/u);
});

test("future ledger omissions, unknown versions, name drift, hash drift, and split recording fail", (t) => {
  const root = fixture(t);
  const first = appendMigration(root);
  const second = appendMigration(root, { name: "release_fixture_two" });
  const baseline = capture("staging");
  assert.throws(() => plan("staging", { root, ledger: { ...baseline, migrations: [...baseline.migrations, stored(second)] } }), /gap or backdated/u);
  for (const change of [{ name: "wrong_name" }, { statementSha256: "f".repeat(64) }, { statementCount: 2 }, { version: fixtureVersion(root) }]) {
    const ledger = { ...baseline, migrations: [...baseline.migrations, { ...stored(first), ...change }] };
    assert.throws(() => plan("staging", { root, ledger }), /Reviewed|Unrecognized/u);
  }
});

test("rendering rechecks all source bytes and rejects a mutated plan or manifest", (t) => {
  const root = fixture(t);
  const source = appendMigration(root);
  const result = plan("staging", { root });
  const mutated = structuredClone(result);
  mutated.pending = [];
  assert.throws(() => renderMigrationTransaction({ root, plan: mutated }), /plan changed/u);
  appendFileSync(path.join(root, source.path), "-- changed after review\n");
  assert.throws(() => renderMigrationTransaction({ root, plan: result }), /sources or policy changed/u);
  assert.throws(() => plan("staging", { root, migrations: result.manifest }), /manifest differs from disk/u);
});

test("the real December batch renders in one transaction and preserves original bytes", () => {
  const result = plan();
  assert.throws(() => renderMigrationTransaction({ plan: result }), /requires a maintenance guard/u);
  assert.throws(() => renderMigrationTransaction({ plan: result, guardSql: "-- no actual guard" }), /Empty migration/u);
  assert.throws(() => renderMigrationTransaction({ plan: result, guardSql: "COMMIT;" }), /control the release transaction/u);
  const guardSql = "DO $test_hold$ BEGIN IF current_setting('transaction_read_only') <> 'off' THEN RAISE EXCEPTION 'Missing hold fixture'; END IF; END $test_hold$;";
  const sql = renderMigrationTransaction({ plan: result, guardSql });
  const statements = splitSqlStatements(sql);
  assert.equal(statements.filter((row) => /^BEGIN\b/u.test(row.code)).length, 1);
  assert.equal(statements.filter((row) => /^COMMIT\b/u.test(row.code)).length, 1);
  assert.equal(statements.filter((row) => /^INSERT INTO supabase_migrations.schema_migrations/u.test(row.code)).length, result.pending.length);
  assert.equal(sql.split("DO $test_hold$").length - 1, 2);
  assert.match(sql, /pg_advisory_xact_lock/u);
  assert.match(sql, /LOCK TABLE supabase_migrations.schema_migrations IN SHARE ROW EXCLUSIVE MODE/u);
  for (const row of result.pending) {
    const raw = readFileSync(path.join(repository, row.path));
    assert(sql.includes(`ARRAY[convert_from(decode('${raw.toString("hex")}', 'hex'), 'UTF8')]`));
    assert.equal(result.afterLedger.migrations.find((entry) => entry.version === row.version).statementSha256, hash(raw));
  }
});

test("post-apply verification catches even unpinned historical ledger changes", () => {
  const result = plan();
  const changed = structuredClone(result.afterLedger);
  const unpinned = changed.migrations.find((row) => row.statementCount === null);
  unpinned.statementCount = 1;
  unpinned.statementSha256 = hash("unexpected history mutation");
  assert.throws(() => verifyAppliedPlan(result, changed), /exact planned after-state/u);
  assert.throws(() => verifyAppliedPlan(result, result.beforeLedger), /exact planned after-state/u);
  assert.throws(() => verifyAppliedPlan(result, { ...result.afterLedger, projectRef: TARGETS.staging }), /project ref/u);
});

test("capture SQL emits full deterministic ledger metadata without row SQL contents", () => {
  const sql = captureMigrationLedgerSql(TARGETS.production);
  assert.match(sql, /jsonb_build_object\('projectRef'/u);
  assert.match(sql, /cardinality\(statements\)/u);
  assert.match(sql, /sha256\(convert_to\(array_to_string\(statements, E'\\n'\)/u);
  assert.match(sql, /ORDER BY version COLLATE "C"/u);
  assert.throws(() => captureMigrationLedgerSql(TARGETS.retiredStaging), /canonical project ref/u);
});
