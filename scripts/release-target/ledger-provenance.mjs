import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { stable } from "../release-integrity-v2/live-parity-lib.mjs";
import { TARGETS, digest } from "./contract.mjs";

const policy = JSON.parse(readFileSync(new URL("./ledger-provenance.json", import.meta.url), "utf8"));
const defaultMigrations = fileURLToPath(new URL("../../backend/supabase/migrations/", import.meta.url));
const versionPattern = /^\d{14}$/u;
const sha256Pattern = /^[a-f0-9]{64}$/u;
const byVersion = (left, right) => left.version.localeCompare(right.version);
const identity = ({ version, name }) => ({ version, name });
const identityDigest = (rows) => digest(stable(rows.map(identity).sort(byVersion)));

function assertIdentityPin(rows, pin, label) {
  assert.equal(rows.length, pin.count, `${label} row count`);
  assert.equal(identityDigest(rows), pin.identitySha256, `${label} identity digest`);
}

function readCanonicalMigrations(directory) {
  const rows = readdirSync(directory, { withFileTypes: true })
    .filter((entry) => entry.name.endsWith(".sql"))
    .map((entry) => {
      const match = /^(\d{14})_(.+)\.sql$/u.exec(entry.name);
      assert(entry.isFile() && match, `Invalid migration file ${entry.name}`);
      return {
        version: match[1],
        name: match[2],
        rawSourceSha256: digest(readFileSync(join(directory, entry.name))),
      };
    })
    .sort(byVersion);
  assert.equal(new Set(rows.map((row) => row.version)).size, rows.length, "Duplicate canonical migration version");
  assert.equal(rows.length, policy.canonicalSource.count, "Canonical migration source count");
  assert.equal(digest(stable(rows)), policy.canonicalSource.sourceSha256, "Canonical migration source digest");
  return rows;
}

function ledgerRows(capture, environment) {
  assert.equal(capture?.projectRef, TARGETS[environment], `Wrong ${environment} project ref`);
  assert(Array.isArray(capture.migrations), `Missing ${environment} migration ledger`);
  const seen = new Set();
  for (const row of capture.migrations) {
    assert(row && typeof row.version === "string" && versionPattern.test(row.version), `Invalid ${environment} migration version`);
    assert(typeof row.name === "string", `Invalid ${environment} migration name for ${row.version}`);
    assert(!seen.has(row.version), `Duplicate ${environment} migration version ${row.version}`);
    seen.add(row.version);
  }
  return capture.migrations;
}

function assertStoredStatement(ledger, pin, label, statementSha256, statementCount = 1) {
  const row = ledger.get(pin.version);
  assert.equal(row?.name, pin.name, `${label} identity for ${pin.version}`);
  assert.equal(row.statementCount, statementCount, `${label} statement count for ${pin.version}`);
  assert.match(statementSha256, sha256Pattern, `Invalid reviewed statement digest for ${pin.version}`);
  assert.equal(row.statementSha256, statementSha256, `${label} statement digest for ${pin.version}`);
}

function assertRepositoryPin(canonical, pin, canonicalVersion = pin.version) {
  const row = canonical.get(canonicalVersion);
  assert.equal(row?.name, pin.name, `Reviewed repository name for ${canonicalVersion}`);
  assert.equal(row.rawSourceSha256, pin.rawSourceSha256, `Reviewed repository source digest for ${canonicalVersion}`);
}

// Callers must separately establish protected capture and runtime/schema authority.
// Statement digests are SHA-256 of array_to_string(statements, E'\n') as UTF-8.
export function verifyLedgerProvenance({ state, staging, production, migrationsDirectory = defaultMigrations }) {
  assert(state === "before" || state === "after", "Choose the explicit before or after apply state");
  const canonicalRows = readCanonicalMigrations(migrationsDirectory);
  const stagedRows = ledgerRows(staging, "staging");
  const prodRows = ledgerRows(production, "production");
  const canonical = new Map(canonicalRows.map((row) => [row.version, row]));
  const staged = new Map(stagedRows.map((row) => [row.version, row]));
  const prod = new Map(prodRows.map((row) => [row.version, row]));
  const historical = (rows) => rows.filter((row) => row.version <= policy.cutoff);
  const postCutoff = (rows) => rows.filter((row) => row.version > policy.cutoff);
  const [history, post] = [policy.historical, policy.postCutoff];
  const prodHistory = historical(prodRows);
  const prodPost = postCutoff(prodRows);

  assertIdentityPin(historical(canonicalRows), history.staging, "Repository historical");
  assertIdentityPin(postCutoff(canonicalRows), post.canonical, "Repository post-cutoff");
  assertIdentityPin(historical(stagedRows), history.staging, "Staging historical");
  assertIdentityPin(postCutoff(stagedRows), post.canonical, "Staging post-cutoff");
  assertIdentityPin(prodHistory, history.productionCurrent, "Production historical");
  assertIdentityPin(prodPost, state === "before" ? post.productionBefore : post.productionAfter, "Production post-cutoff");

  const preludeVersions = new Set(history.productionPrelude.map((row) => row.version));
  assertIdentityPin(
    prodHistory.filter((row) => !preludeVersions.has(row.version)),
    history.productionPrior,
    "Production historical before the reviewed Phase 15 additions",
  );
  for (const migration of history.productionPrelude) {
    assertRepositoryPin(canonical, migration);
    assertStoredStatement(prod, migration, "Phase 15 production", migration.productionStatementSha256);
  }

  for (const alias of post.aliases) {
    assertRepositoryPin(canonical, alias, alias.canonicalVersion);
    assertStoredStatement(prod, alias, "Historical production alias", alias.productionStatementSha256);
    assertStoredStatement(
      staged,
      { ...alias, version: alias.canonicalVersion },
      "Historical staging canonical version",
      alias.stagingStatementSha256,
      alias.stagingStatementCount,
    );
  }
  for (const correction of post.productionOnlyCorrections) {
    assertStoredStatement(prod, correction, "Retained production correction", correction.productionStatementSha256);
  }

  const aliases = new Map(post.aliases.map((row) => [row.version, row.canonicalVersion]));
  const corrections = new Set(post.productionOnlyCorrections.map((row) => row.version));
  const projected = prodPost.filter((row) => !corrections.has(row.version))
    .map((row) => ({ ...identity(row), version: aliases.get(row.version) ?? row.version }));
  for (const migration of post.forwardMigrations) {
    assertRepositoryPin(canonical, migration);
    assertStoredStatement(staged, migration, "December staging migration", migration.stagingStatementSha256);
    if (state === "after") {
      assertStoredStatement(prod, migration, "December production migration", migration.rawSourceSha256);
    } else {
      assert(!prod.has(migration.version), `December migration already recorded in production for ${migration.version}`);
      projected.push(identity(migration));
    }
  }
  assertIdentityPin(projected, post.canonical, "Production canonical projection");

  return {
    status: "PASS",
    scope: "migration-ledger-provenance",
    state,
    sourceAnchor: policy.sourceAnchor,
    repositoryMigrationSourceSha256: policy.canonicalSource.sourceSha256,
    productionHistoricalIdentitySha256: identityDigest(prodHistory),
    productionPostCutoffIdentitySha256: identityDigest(prodPost),
    stagingPostCutoffIdentitySha256: identityDigest(postCutoff(stagedRows)),
  };
}

function main(argv) {
  assert.equal(argv.length, 3, "Usage: node ledger-provenance.mjs <before|after> <staging-ledger.json> <production-ledger.json>");
  const [state, stagingPath, productionPath] = argv;
  const staging = JSON.parse(readFileSync(stagingPath, "utf8"));
  const production = JSON.parse(readFileSync(productionPath, "utf8"));
  console.log(JSON.stringify(verifyLedgerProvenance({ state, staging, production }), null, 2));
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
