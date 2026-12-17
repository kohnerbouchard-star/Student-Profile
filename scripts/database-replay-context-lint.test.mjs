import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { databaseReplayLintSql, verifyCleanLint, verifyNegativeLint } from "./database-replay-context-lint.mjs";

const fixture = readFileSync(new URL("../backend/tests/sql/baseline_temporary_context_lint_v1.sql", import.meta.url), "utf8");
const version = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")).devDependencies.supabase;
const baselineCanary = "baseline_context_lint_negative_control()|error|42703|missing column\n";
const leakedContextCanary = "database_replay_context_lint_leak_control()|error|42P01|missing scratch relation\n";
const expectedFailure = { status: 3, stderr: "ERROR: CONTEXT_LINT_ERROR_LEVEL_FINDINGS_REMAIN\n", stdout: baselineCanary + leakedContextCanary };
const expectedSuccess = { status: 0, stdout: "DATABASE_REPLAY_LINT_CHECKED=573\nother_routine()|warning|00000|unused variable\n" };

test("reuses the pinned CLI policy, original context checks and unchanged routine body", () => {
  const sql = databaseReplayLintSql(fixture, version);
  assert.match(sql, /where l\.lanname = 'plpgsql' and p\.prorettype <> 2279/u);
  assert.match(sql, /for v_target in select \* from context_lint_targets order by signature/u);
  assert.match(sql, /if v_target\.oid = v_core then execute v_fixture; end if;/u);
  assert.match(sql, /if v_target\.oid = v_core then drop table pg_temp\.purchase_funding_line_stage_v1; end if;/u);
  assert.match(sql, /CONTEXT_LINT_ABSENT_STAGE_CONTROL_FAILED/u);
  assert.match(sql, /CONTEXT_LINT_BAD_STAGE_CONTROL_FAILED/u);
  assert.match(sql, /CONTEXT_LINT_ANY_DEFINITION_CHANGED/u);
  assert.match(sql, /pg_get_functiondef\(v_core\) <> v_definition/u);
  assert.match(sql, /rollback;\s*$/u);
  assert.throws(() => databaseReplayLintSql(fixture + "\n", version), /baseline lint fixture changed/u);
  assert.throws(() => databaseReplayLintSql(fixture, "3.0.0"), /new Supabase CLI pin/u);
});

test("emits dynamic coverage and checks each discovered target without carrying historical routine counts", () => {
  const sql = databaseReplayLintSql(fixture, version);
  assert.doesNotMatch(sql, /context_public_count|context_lint_expected_scope/u);
  assert.match(sql, /DATABASE_REPLAY_LINT_SCHEMA_MISSING/u);
  assert.match(sql, /create temporary table context_lint_checked \(routine_oid oid primary key\)/u);
  assert.match(sql, /using v_target\.oid, v_target\.signature;\s+insert into context_lint_checked/u);
  assert.match(sql, /select oid from context_lint_targets except select routine_oid from context_lint_checked/u);
  assert.match(sql, /select routine_oid from context_lint_checked except select oid from context_lint_targets/u);
  assert.match(sql, /DATABASE_REPLAY_LINT_INCOMPLETE_COVERAGE/u);
  assert.match(sql, /signature_digest/u);
  assert.match(sql, /\\if :context_negative[\s\S]*?database_replay_context_lint_leak_control[\s\S]*?\\endif/u);
});

test("negative controls require both intended SQLSTATEs and the fatal lint assertion", () => {
  verifyNegativeLint(expectedFailure);
  assert.throws(() => verifyNegativeLint({ ...expectedFailure, status: 0 }));
  assert.throws(() => verifyNegativeLint({ ...expectedFailure, stderr: "relation not found before lint" }));
  assert.throws(() => verifyNegativeLint({ ...expectedFailure, stdout: baselineCanary }));
  assert.throws(() => verifyNegativeLint({ ...expectedFailure, stdout: leakedContextCanary }));
  assert.throws(() => verifyNegativeLint({ ...expectedFailure, stdout: baselineCanary.replace("42703", "42P01") + leakedContextCanary }));
});

test("clean mode accepts warnings but rejects errors, timeouts and missing coverage", () => {
  verifyCleanLint(expectedSuccess);
  assert.throws(() => verifyCleanLint({ ...expectedSuccess, status: 3 }));
  assert.throws(() => verifyCleanLint({ ...expectedSuccess, error: new Error("mock timeout") }));
  assert.throws(() => verifyCleanLint({ ...expectedSuccess, stdout: "DATABASE_REPLAY_LINT_CHECKED=0\n" }));
  assert.throws(() => verifyCleanLint({ ...expectedSuccess, stdout: expectedSuccess.stdout + "new_routine()|error|42703|missing column\n" }));
});

test("canonical release replay uses the fatal checker and includes every lint input in its PR replay scope", () => {
  const workflow = readFileSync(new URL("../.github/workflows/release-pipeline-ci.yml", import.meta.url), "utf8");
  assert.match(workflow, /node scripts\/database-replay-context-lint\.mjs/u);
  assert.match(workflow, /node --test scripts\/database-replay-context-lint\.test\.mjs/u);
  assert.doesNotMatch(workflow, /supabase db lint/u);
  for (const path of ["scripts/database-replay-context-lint.mjs", "scripts/database-replay-context-lint.test.mjs", "backend/tests/sql/baseline_temporary_context_lint_v1.sql"]) {
    assert.ok(workflow.includes(`'${path}'`), `${path} must trigger disposable replay.`);
  }
  assert.match(workflow, /process\.env\.GITHUB_EVENT_NAME !== 'pull_request'/u, "Every main candidate must replay regardless of changed paths.");
  assert.doesNotMatch(workflow, /false &&/u);
});
