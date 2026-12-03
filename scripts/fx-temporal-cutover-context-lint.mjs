import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

const fixture = readFileSync('backend/tests/sql/baseline_temporary_context_lint_v1.sql', 'utf8');
assert.equal(createHash('sha256').update(fixture).digest('hex'),
  'dd45da6157a820e5b4ee29145f994b1d425164cb711e179ed756e04aa9fc443f',
  'The reviewed PR #1006 fatal-lint SQL changed');
assert.equal(JSON.parse(readFileSync('package.json', 'utf8')).devDependencies.supabase, '2.109.1');

// PR #1006 job 133930698329 emitted the signatures of its clean 531-function population.
// These two later public functions also belong to the CLI-covered PL/pgSQL population.
const coverageGuard = `
do $integrated_scope$
declare
  additions oid[] := array[
    'public.admin_import_player_roster_v1(uuid,uuid,jsonb,jsonb,text,text)'::regprocedure::oid,
    'public.claim_story_event_execution_with_fx_gate_v1(uuid,uuid,timestamptz,integer,jsonb,integer)'::regprocedure::oid
  ];
begin
  if (select count(*) from context_lint_targets where oid = any(additions)) <> 2 then
    raise exception 'FX_LINT_INTEGRATED_ROUTINES_MISSING';
  end if;
  if exists (
    with baseline as (
      select nspname::text as schema_name, count(*) as size,
             md5(string_agg(signature, E'\\n' order by signature)) as signature_digest
      from context_lint_targets
      where oid <> all(additions)
        and oid is distinct from to_regprocedure('public.baseline_context_lint_negative_control()')::oid
      group by nspname
    ), reviewed(schema_name, size, signature_digest) as (values
      ('economy_private', 30, '0a7edcbb172c14ead75874d6ace95fb4'),
      ('extensions',       6, '97ec86ccc7817af15d05eb4fb95c010e'),
      ('private',         68, '968885772f9cacdbe2b772cc6d810227'),
      ('public',         427, '89af630ffa1a32323f6a8d31fbfbedf4')
    )
    select 1 from reviewed full join baseline using (schema_name)
    where reviewed.size is distinct from baseline.size
       or reviewed.signature_digest is distinct from baseline.signature_digest
  ) then
    raise exception 'FX_LINT_BASELINE_SIGNATURE_DRIFT';
  end if;
end;
$integrated_scope$;
`;

// Adapt only the expected public count. The unfiltered target set and the original
// checker loop, negative controls, identity assertions and rollback remain intact.
const countEntry = "('public',:context_public_count)";
const coverageTable = 'create temporary table context_lint_expected_scope(';
assert.equal(fixture.split(countEntry).length, 2);
assert.equal(fixture.split(coverageTable).length, 2);
const input = fixture.replace(countEntry, "('public',:context_public_count + 2)")
  .replace(coverageTable, () => coverageGuard + coverageTable);

if (process.argv[2] === '--database') {
  const run = negative => spawnSync('psql', [
    '-X', 'postgresql://postgres:postgres@127.0.0.1:54322/postgres',
    '-v', 'ON_ERROR_STOP=1', '-v', `context_negative=${negative}`, '-f', '-',
  ], { input, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024, env: { PATH: process.env.PATH, LC_ALL: 'C' } });
  const broken = run(true);
  assert.equal(broken.error, undefined, 'psql must launch');
  assert.ok(Number.isInteger(broken.status) && broken.status !== 0);
  assert.match(broken.stdout, /baseline_context_lint_negative_control/);
  assert.match(broken.stdout, /42703/);
  assert.match(broken.stderr, /CONTEXT_LINT_ERROR_LEVEL_FINDINGS_REMAIN/);
  const clean = run(false);
  process.stdout.write(clean.stdout ?? '');
  process.stderr.write(clean.stderr ?? '');
  assert.equal(clean.error, undefined, 'psql must launch');
  assert.equal(clean.status, 0, 'Every error in the complete integrated CLI-covered scope is fatal');
} else {
  assert.deepEqual(process.argv.slice(2), ['--check-source']);
}
