import assert from "node:assert/strict";
import test from "node:test";
import { classifyMigrationRisk, prepareTransactionalSql, splitSqlStatements, summarizeMigrationRisk } from "./migration-risk.mjs";

const metadata = (overrides = {}) => ({
  riskClass: "A", reason: "Reviewed additive release fixture schema.", transactional: true,
  requiredWorkers: [], affectedCallers: ["fixture-reader"], ...overrides,
});
const classify = (sql, overrides = {}) => classifyMigrationRisk({
  version: "20261215090000", name: "release_fixture", sql, metadata: metadata(overrides),
});

test("lexer preserves PostgreSQL dollar bodies, strings, quoted identifiers, and nested comments", () => {
  const sql = String.raw`/* before /* nested ; COMMIT; */ comment */
BEGIN;
CREATE FUNCTION public.fixture() RETURNS text LANGUAGE plpgsql AS $body$
BEGIN
  RETURN 'semi; quote''; -- comment';
END;
$body$;
SELECT E'escaped\'; COMMIT; still a value', 'ordinary\', "semi;identifier";
COMMIT; -- after`;
  const statements = splitSqlStatements(sql);
  assert.equal(statements.length, 4);
  const body = prepareTransactionalSql(sql);
  assert.equal(splitSqlStatements(body).length, 2);
  assert.match(body, /RETURN 'semi; quote''; -- comment'/u);
  assert.match(body, /"semi;identifier"/u);
  assert.match(body, /COMMIT; still a value/u);
});

test("only a complete outer transaction envelope is stripped", () => {
  const body = prepareTransactionalSql("-- reason\r\nBEGIN WORK;\r\nCREATE TABLE public.example(id bigint);\r\nCOMMIT TRANSACTION;\r\n");
  assert.equal(splitSqlStatements(body).length, 1);
  assert.match(body, /CREATE TABLE public.example/u);
  for (const sql of [
    "BEGIN; SELECT 1;", "SELECT 1; COMMIT;", "BEGIN; SELECT 1; COMMIT; SELECT 2;",
    "BEGIN; SELECT 1; COMMIT; BEGIN; SELECT 2; COMMIT;", "BEGIN READ WRITE; SELECT 1; COMMIT;",
  ]) assert.throws(() => prepareTransactionalSql(sql), /transaction|COMMIT envelope/iu);
  assert.throws(() => prepareTransactionalSql("BEGIN; SELECT 1; COMMIT;", { allowEnvelope: false }), /envelope/iu);
});

test("transaction escape and psql commands fail before rendering", () => {
  for (const control of ["COMMIT", "END", "ABORT", "ROLLBACK", "SAVEPOINT sneaky", "RELEASE SAVEPOINT sneaky", "START TRANSACTION", "PREPARE TRANSACTION 'escape'"]) {
    assert.throws(() => prepareTransactionalSql(`SELECT 1; ${control}; SELECT 2;`), /control the release transaction/u);
  }
  for (const sql of ["\\i /tmp/unreviewed.sql", "SELECT 1; \\gexec", "\\! touch /tmp/unsafe"]) {
    assert.throws(() => prepareTransactionalSql(sql), /psql meta-commands/u);
  }
  assert.doesNotThrow(() => prepareTransactionalSql("SELECT 'not a command: \\i example'; -- COMMIT;\n"));
});

test("unsupported operations and parser ambiguity fail closed", () => {
  for (const sql of [
    "CREATE INDEX CONCURRENTLY idx ON public.t(id);", "CREATE UNIQUE INDEX CONCURRENTLY idx ON public.t(id);",
    "DROP INDEX CONCURRENTLY idx;", "VACUUM public.t;", "ALTER SYSTEM SET work_mem = '1GB';",
    "COPY public.t FROM STDIN;", "CALL public.unreviewed_procedure();", "SET standard_conforming_strings = off;",
    "SET LOCAL search_path = untrusted;", "RESET ALL;", "DISCARD ALL;",
  ]) assert.throws(() => prepareTransactionalSql(sql), /Unsupported|settings|discard/u);
  for (const sql of ["SELECT 'unclosed", "SELECT $body$unclosed", "SELECT 1; /* unclosed", "SELECT 'a\0b';"]) {
    assert.throws(() => prepareTransactionalSql(sql), /Unterminated|NUL/u);
  }
  assert.throws(() => prepareTransactionalSql("-- comments only"), /Empty migration/u);
  assert.doesNotThrow(() => prepareTransactionalSql("SET LOCAL lock_timeout = '5s'; SELECT 1;"));
});

test("additive migrations stay A and behavior changes escalate to B", () => {
  const additive = classify("CREATE TABLE public.release_fixture (id bigint PRIMARY KEY, label text);");
  assert.equal(additive.riskClass, "A");
  assert.equal(additive.requiresMaintenance, false);
  for (const sql of [
    "UPDATE public.example SET label = 'new';",
    "ALTER TABLE public.example ADD COLUMN label text;",
    "CREATE OR REPLACE FUNCTION public.fixture() RETURNS integer LANGUAGE sql AS $$ SELECT 1 $$;",
  ]) {
    const result = classify(sql);
    assert.equal(result.riskClass, "B");
    assert.equal(result.declaredClass, "A");
    assert(result.escalationReasons.length > 0);
  }
});

test("destructive, authorization, dynamic, and economic changes escalate to C", () => {
  for (const sql of [
    "DROP TABLE public.example;", "DELETE FROM public.example;", "TRUNCATE public.example;",
    "ALTER TABLE public.example ALTER COLUMN id TYPE text;", "GRANT ALL ON public.example TO anon;",
    "ALTER TABLE public.example DISABLE ROW LEVEL SECURITY;",
    "CREATE TABLE economy_private.release_fixture (id bigint);",
    "DO $$ BEGIN EXECUTE 'DROP TABLE public.example'; END $$;",
  ]) {
    const result = classify(sql);
    assert.equal(result.riskClass, "C");
    assert.equal(result.requiresMaintenance, true);
  }
  assert.equal(classify("CREATE TABLE public.example(id bigint);", { riskClass: "C" }).riskClass, "C");
  assert.throws(() => classify("DROP TABLE public.example;", { affectedCallers: [] }), /must identify affected/u);
});

test("metadata cannot opt out of review or downgrade inferred maintenance", () => {
  assert.throws(() => classifyMigrationRisk({ version: "20261215090000", sql: "SELECT 1;" }), /metadata is required/u);
  assert.throws(() => classify("SELECT 1;", { reason: "" }), /Risk reason/u);
  assert.throws(() => classify("SELECT 1;", { transactional: false }), /separate non-transactional/u);
  assert.throws(() => classify("SELECT 1;", { requiredWorkers: ["worker with spaces"] }), /metadata requiredWorkers/u);
  assert.equal(classify("DROP TABLE public.example;", { requiresMaintenance: false }).requiresMaintenance, true);
});

test("batch risk combines maximum class, maintenance, and caller contracts", () => {
  const result = summarizeMigrationRisk([
    classify("CREATE TABLE public.example(id bigint);"),
    classify("UPDATE public.example SET id = 2;", { requiredWorkers: ["worker-b", "worker-b"], requiresMaintenance: true }),
    classify("GRANT SELECT ON public.example TO anon;", { requiredWorkers: ["worker-a"] }),
  ]);
  assert.deepEqual(result, {
    riskClass: "C", requiresMaintenance: true,
    requiredWorkers: ["worker-a", "worker-b"], affectedCallers: ["fixture-reader"],
  });
  assert.deepEqual(summarizeMigrationRisk([]), { riskClass: "A", requiresMaintenance: false, requiredWorkers: [], affectedCallers: [] });
});

test("scheduler creation, activation, dynamic calls and definitions require an implemented strategy", () => {
  for (const sql of [
    "SELECT cron.schedule('job', '* * * * *', 'SELECT 1');",
    'SELECT "cron"."alter_job"(1, active := true);',
    "UPDATE cron.job SET active = true;",
    "INSERT INTO cron.job(jobname, active) VALUES ('job', true);",
    "DO $$ BEGIN PERFORM cron.schedule('job', '* * * * *', 'SELECT 1'); END $$;",
    "CREATE FUNCTION public.create_job() RETURNS void LANGUAGE plpgsql AS $$ BEGIN PERFORM cron.schedule('job', '* * * * *', 'SELECT 1'); END $$;",
    "SELECT cron /* separate identifier tokens */ . schedule('job', '* * * * *', 'SELECT 1');",
  ]) {
    assert.throws(() => classify(sql, { riskClass: "C", requiresMaintenance: true, schedulerChangesApproved: true }),
      (error) => error.code === "MIGRATION_SCHEDULER_STRATEGY_REQUIRED" && error.riskClass === "C");
  }
  // Guard SQL reads an already-held scheduler and is not migration source.
  assert.doesNotThrow(() => prepareTransactionalSql("SELECT count(*) FROM cron.job WHERE active;", { allowEnvelope: false }));
});
