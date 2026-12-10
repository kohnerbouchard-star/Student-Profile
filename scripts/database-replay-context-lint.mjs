import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const fixtureUrl = new URL("../backend/tests/sql/baseline_temporary_context_lint_v1.sql", import.meta.url);
const cliVersion = "2.109.1";
const fixtureDigest = "dd45da6157a820e5b4ee29145f994b1d425164cb711e179ed756e04aa9fc443f";
const leakedContextCanary = "database_replay_context_lint_leak_control";

function replaceOnce(input, original, replacement) {
  const parts = input.split(original);
  assert.equal(parts.length, 2, "The reviewed context-lint fixture layout changed");
  return parts.join(replacement);
}

export function databaseReplayLintSql(fixture, installedCliVersion) {
  assert.equal(installedCliVersion, cliVersion, "Review lint coverage against the new Supabase CLI pin");
  assert.equal(createHash("sha256").update(fixture).digest("hex"), fixtureDigest, "The reviewed baseline lint fixture changed");

  // The frozen FX fixture pins an older head's counts. Replay checks every OID
  // in its current CLI-covered population, including newly migrated routines.
  const coverageStart = fixture.indexOf("-- This PR changes no routine identities.");
  const coverageEnd = fixture.indexOf("select 'coverage' as evidence");
  assert.ok(coverageStart > 0 && coverageEnd > coverageStart);
  let sql = fixture.slice(0, coverageStart) + `do $replay_scope$
begin
  if exists (
    select 1 from (values ('economy_private'), ('extensions'), ('private'), ('public')) as expected(schema_name)
    where not exists (select 1 from context_lint_targets as target where target.nspname = expected.schema_name)
  ) then raise exception 'DATABASE_REPLAY_LINT_SCHEMA_MISSING'; end if;
end;
$replay_scope$;
create temporary table context_lint_checked (routine_oid oid primary key) on commit drop;
` + fixture.slice(coverageEnd);
  sql = replaceOnce(sql, String.raw`\set context_public_count 428
\else
\set context_public_count 427`, `create function public.${leakedContextCanary}() returns void
language plpgsql as $canary$
begin
  perform line_number from pg_temp.purchase_funding_line_stage_v1;
end;
$canary$;`);
  sql = replaceOnce(sql, "      using v_target.oid, v_target.signature;", `      using v_target.oid, v_target.signature;
    insert into context_lint_checked(routine_oid) values (v_target.oid);`);
  sql = replaceOnce(sql, "  if exists (select 1 from context_lint_targets where pg_get_functiondef(oid) <> original_definition) then", `  if exists (
    (select oid from context_lint_targets except select routine_oid from context_lint_checked)
    union all
    (select routine_oid from context_lint_checked except select oid from context_lint_targets)
  ) then raise exception 'DATABASE_REPLAY_LINT_INCOMPLETE_COVERAGE'; end if;
  if exists (select 1 from context_lint_targets where pg_get_functiondef(oid) <> original_definition) then`);
  return replaceOnce(sql, "select * from context_lint_findings order by signature, level, sqlstate, message;", `select 'DATABASE_REPLAY_LINT_CHECKED=' || count(*) from context_lint_checked;
select * from context_lint_findings order by signature, level, sqlstate, message;`);
}

function runPsql(input, negative) {
  return spawnSync("psql", [
    "-X", "-qAt", "-w", "postgresql://postgres:postgres@127.0.0.1:54322/postgres",
    "-v", "ON_ERROR_STOP=1", "-v", `context_negative=${negative}`, "-f", "-",
  ], { input, encoding: "utf8", maxBuffer: 16 * 1024 * 1024, timeout: 180_000, env: { PATH: process.env.PATH, LC_ALL: "C" } });
}

export function verifyNegativeLint(result) {
  assert.equal(result.error, undefined, "psql must launch and complete within the lint timeout");
  assert.equal(result.status, 3, "An error-level lint finding must fail the SQL command");
  assert.match(result.stderr, /CONTEXT_LINT_ERROR_LEVEL_FINDINGS_REMAIN/u);
  for (const [canary, sqlState] of [["baseline_context_lint_negative_control", "42703"], [leakedContextCanary, "42P01"]]) {
    assert.ok(result.stdout.split("\n").some((line) => line.includes(`${canary}()|error|${sqlState}|`)),
      `Lint failed to detect ${canary} with ${sqlState}`);
  }
}

export function verifyCleanLint(result) {
  assert.equal(result.error, undefined, "psql must launch and complete within the lint timeout");
  assert.equal(result.status, 0, "Every error in CLI-covered PL/pgSQL is fatal");
  assert.match(result.stdout, /^DATABASE_REPLAY_LINT_CHECKED=[1-9][0-9]*$/mu, "The coverage audit must complete");
  assert.ok(result.stdout.split("\n").every((line) => line.split("|")[1] !== "error"),
    "The checked output must contain zero error-level findings");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const version = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")).devDependencies.supabase;
  const input = databaseReplayLintSql(readFileSync(fixtureUrl, "utf8"), version);
  if (process.argv[2] === "--check-source") {
    assert.deepEqual(process.argv.slice(2), ["--check-source"]);
  } else {
    assert.deepEqual(process.argv.slice(2), []);
    verifyNegativeLint(runPsql(input, true));
    console.log("Negative controls detected an ordinary missing column and a scratch relation outside its owning routine.");
    const clean = runPsql(input, false);
    process.stdout.write(clean.stdout ?? "");
    process.stderr.write(clean.stderr ?? "");
    verifyCleanLint(clean);
  }
}
