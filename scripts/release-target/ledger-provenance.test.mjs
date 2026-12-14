import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { appendFileSync, cpSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { stable } from "../release-integrity-v2/live-parity-lib.mjs";
import { TARGETS, digest } from "./contract.mjs";
import { verifyLedgerProvenance } from "./ledger-provenance.mjs";
import { renderTransaction } from "./december-migration-apply.mjs";

const root = fileURLToPath(new URL("../..", import.meta.url));
const policy = JSON.parse(readFileSync(new URL("./ledger-provenance.json", import.meta.url), "utf8"));
const { historical, postCutoff } = policy;
const git = (args, options = {}) => execFileSync("git", args, { cwd: root, ...options });
const beforePhase15 = JSON.parse(readFileSync(new URL(historical.productionPriorEvidence, new URL("../../", import.meta.url)), "utf8"))
  .filter((row) => row.version <= policy.cutoff);

function committedMigrations(ref) {
  const entries = git(["ls-tree", "-z", "-r", ref, "backend/supabase/migrations"], { encoding: "utf8" })
    .split("\0")
    .flatMap((line) => {
      const match = /^100644 blob ([a-f0-9]{40})\tbackend\/supabase\/migrations\/(\d{14})_(.+)\.sql$/u.exec(line);
      return match ? [{ object: match[1], version: match[2], name: match[3] }] : [];
    });
  const blobs = git(["cat-file", "--batch"], {
    input: entries.map((entry) => entry.object).join("\n") + "\n",
    maxBuffer: 30 * 1024 * 1024,
  });
  let offset = 0;
  return entries.map(({ object, version, name }) => {
    const headerEnd = blobs.indexOf(10, offset);
    const [oid, type, size] = blobs.toString("utf8", offset, headerEnd).split(" ");
    assert.equal(oid, object);
    assert.equal(type, "blob");
    const contentEnd = headerEnd + 1 + Number(size);
    const bytes = blobs.subarray(headerEnd + 1, contentEnd);
    assert.equal(blobs[contentEnd], 10);
    offset = contentEnd + 1;
    return { version, name, rawSourceSha256: digest(bytes) };
  });
}

const committed = committedMigrations(policy.sourceAnchor).sort((a, b) => a.version.localeCompare(b.version));
const identity = ({ version, name }) => ({ version, name });
const pinned = ({ version, name }, statementSha256, statementCount = 1) => ({
  version, name, statementSha256, statementCount,
});

function fixture(state = "before") {
  const staged = new Map(committed.map((row) => [row.version, identity(row)]));
  const removed = new Set([
    ...postCutoff.aliases.map((row) => row.canonicalVersion),
    ...postCutoff.forwardMigrations.map((row) => row.version),
  ]);
  const production = [
    ...beforePhase15.map(identity),
    ...historical.productionPrelude.map((row) => pinned(row, row.productionStatementSha256)),
    ...committed.filter((row) => row.version > policy.cutoff && !removed.has(row.version)).map(identity),
    ...postCutoff.aliases.map((row) => pinned(row, row.productionStatementSha256)),
    ...postCutoff.productionOnlyCorrections.map((row) => pinned(row, row.productionStatementSha256)),
  ];
  for (const alias of postCutoff.aliases) {
    const canonical = staged.get(alias.canonicalVersion);
    staged.set(canonical.version, pinned(canonical, alias.stagingStatementSha256, alias.stagingStatementCount));
  }
  for (const migration of postCutoff.forwardMigrations) {
    staged.set(migration.version, pinned(migration, migration.stagingStatementSha256));
    if (state === "after") production.push(pinned(migration, migration.rawSourceSha256));
  }
  return {
    state,
    staging: { projectRef: TARGETS.staging, migrations: [...staged.values()] },
    production: { projectRef: TARGETS.production, migrations: production },
  };
}

test("pins raw Git blobs at the release anchor and the certified Phase 15 prelude source", () => {
  assert.equal(policy.sourceAnchor, "c4caaef8150196cf58f1c044bfff34b9c06e4b64");
  assert.equal(committed.length, 476);
  assert.equal(digest(stable(committed)), policy.canonicalSource.sourceSha256);
  assert.equal(historical.protectedApply.runId, 35551077276);
  assert.equal(historical.protectedApply.jobId, 106186000457);
  const { sourceCommit, bundleSource } = historical.protectedApply;
  const publishedBundle = git(["show", `${sourceCommit}:${bundleSource}`], { encoding: "utf8" });
  const preludeSource = publishedBundle.match(/export const PRODUCTION_PRELUDE = Object\.freeze\(\[([\s\S]*?)\]\);/u)[1];
  const filenames = [...preludeSource.matchAll(/"(\d{14}_.+?\.sql)"/gu)].map((match) => match[1]);
  assert.equal(filenames.length, 18);
  assert.deepEqual(filenames, historical.productionPrelude.map((row) => `${row.version}_${row.name}.sql`));
  for (const row of historical.productionPrelude) {
    const bytes = git(["show", `${sourceCommit}:backend/supabase/migrations/${row.version}_${row.name}.sql`]);
    assert.equal(digest(bytes), row.rawSourceSha256);
    const recordedBytes = bytes.at(-1) === 10 ? bytes.subarray(0, -1) : bytes;
    assert.equal(digest(recordedBytes), row.productionStatementSha256);
  }
  for (const row of postCutoff.forwardMigrations) {
    const path = `../../backend/supabase/migrations/${row.version}_${row.name}.sql`;
    const bytes = readFileSync(new URL(path, import.meta.url));
    assert.equal(bytes.at(-1), 10);
    assert.equal(digest(bytes), row.rawSourceSha256);
    assert.equal(digest(bytes.subarray(0, -1)), row.stagingStatementSha256);
  }
});

test("accepts the two complete ledger states while retaining historical production identities", () => {
  const before = verifyLedgerProvenance(fixture());
  const after = verifyLedgerProvenance(fixture("after"));
  assert.equal(before.status, "PASS");
  assert.equal(after.status, "PASS");
  assert.equal(before.sourceAnchor, after.sourceAnchor);
  assert.equal(before.stagingPostCutoffIdentitySha256, after.stagingPostCutoffIdentitySha256);
  assert.equal(before.productionPostCutoffIdentitySha256, postCutoff.productionBefore.identitySha256);
  assert.equal(after.productionPostCutoffIdentitySha256, postCutoff.productionAfter.identitySha256);
  assert.notEqual(after.productionPostCutoffIdentitySha256, after.stagingPostCutoffIdentitySha256);
});

test("rejects changed checked-out source bytes even when ledger identities and hashes match", () => {
  const directory = mkdtempSync(join(tmpdir(), "econovaria-ledger-source-"));
  try {
    cpSync(join(root, "backend/supabase/migrations"), directory, { recursive: true });
    const { name, version } = postCutoff.forwardMigrations[0];
    appendFileSync(join(directory, `${version}_${name}.sql`), "\n");
    assert.throws(
      () => verifyLedgerProvenance({ ...fixture(), migrationsDirectory: directory }),
      /Canonical migration source digest/u,
    );
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("rejects a different identity, duplicate, missing canonical staging row, historical drift and wrong target", () => {
  let input = fixture();
  input.production.migrations.find((row) => row.version === postCutoff.aliases[0].version).name += "_unexpected";
  assert.throws(() => verifyLedgerProvenance(input), /Production post-cutoff identity digest/u);
  input = fixture();
  input.production.migrations.push(input.production.migrations[0]);
  assert.throws(() => verifyLedgerProvenance(input), /Duplicate production migration version/u);
  input = fixture();
  input.staging.migrations.pop();
  assert.throws(() => verifyLedgerProvenance(input), /Staging post-cutoff row count/u);
  input = fixture();
  input.production.migrations[0].name += "_changed";
  assert.throws(() => verifyLedgerProvenance(input), /Production historical identity digest/u);
  input = fixture();
  input.production.projectRef = TARGETS.staging;
  assert.throws(() => verifyLedgerProvenance(input), /Wrong production project ref/u);
});

test("rejects altered provenance, legacy aliases with different statements, and changed staging payloads", () => {
  const pins = [
    [historical.productionPrelude[0].version, "production", /Phase 15 production statement digest/u],
    [postCutoff.aliases[0].version, "production", /Historical production alias statement digest/u],
    [postCutoff.productionOnlyCorrections[0].version, "production", /Retained production correction statement digest/u],
    [postCutoff.aliases[0].canonicalVersion, "staging", /Historical staging canonical version statement digest/u],
    [postCutoff.forwardMigrations[0].version, "staging", /December staging migration statement digest/u],
  ];
  for (const [version, environment, expected] of pins) {
    const input = fixture();
    input[environment].migrations.find((row) => row.version === version).statementSha256 = "f".repeat(64);
    assert.throws(() => verifyLedgerProvenance(input), expected);
  }
  const input = fixture();
  input.production.migrations.find((row) => row.version === postCutoff.aliases[0].version).statementCount++;
  assert.throws(() => verifyLedgerProvenance(input), /Historical production alias statement count/u);
});

test("rejects the wrong state, partial application and a nonexact post-apply source record", () => {
  assert.throws(() => verifyLedgerProvenance({ ...fixture(), state: "maybe" }), /explicit before or after/u);
  assert.throws(() => verifyLedgerProvenance({ ...fixture(), state: "after" }), /Production post-cutoff row count/u);
  assert.throws(() => verifyLedgerProvenance({ ...fixture("after"), state: "before" }), /Production post-cutoff row count/u);
  const partial = fixture("after");
  partial.production.migrations.pop();
  assert.throws(() => verifyLedgerProvenance(partial), /Production post-cutoff row count/u);
  const changed = fixture("after");
  const forward = postCutoff.forwardMigrations[0];
  changed.production.migrations.find((row) => row.version === forward.version).statementSha256 = forward.stagingStatementSha256;
  assert.throws(() => verifyLedgerProvenance(changed), /December production migration statement digest/u);
});

test("December writer renders exactly eight pinned migrations in one guarded transaction", () => {
  const before = fixture();
  const sql = renderTransaction(before);
  assert.match(sql, /^BEGIN READ WRITE;\nSET LOCAL lock_timeout=/u);
  assert.equal((sql.match(/^COMMIT;$/gmu) ?? []).length, 1);
  assert.equal((sql.match(/^INSERT INTO supabase_migrations\.schema_migrations/gmu) ?? []).length, 8);
  assert.ok(sql.indexOf("December before ledger mismatch") < sql.indexOf("Production purge hold no longer intact"));
  assert.ok(sql.lastIndexOf("Production purge hold no longer intact") < sql.indexOf("December after ledger mismatch"));
  assert.ok(sql.lastIndexOf("December after ledger mismatch") < sql.lastIndexOf("COMMIT;"));
  assert.throws(() => renderTransaction(fixture("after")));
  const partial = fixture();
  partial.production.migrations.push(pinned(postCutoff.forwardMigrations[0], postCutoff.forwardMigrations[0].rawSourceSha256));
  assert.throws(() => renderTransaction(partial));
});
