import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const planBytes = readFileSync(new URL('approval.json', import.meta.url));
const plan = JSON.parse(planBytes);
const digest = (payload) => createHash('sha256').update(payload).digest('hex');
const literal = (value) => `'${String(value).replaceAll("'", "''")}'`;
const normalize = (bytes) => bytes.toString('utf8').replaceAll('\r\n', '\n').trim();
const repository = 'kohnerbouchard-star/Student-Profile';
const repositoryId = 1264495890;
const actorId = 287640607;
const environmentId = 18428073637;
const stage = 'hyagywlfurjjscsfxhkr';
const baseline = '8bc375f0128868d4fde3972244fbc997363f5080';
const baseTree = '2ce9604b4df44c7b83a804119e1314b0110adcdb';
const opsBase = '2db8b6285d1651ef9aa455a12831738a77f9c935';
const ref = 'refs/heads/chore/staging-suffix-permission-preflight-20261126';
const scope = 'scripts/operations/audit-clean-staging-migrations';
const allowedPaths = [`.github/workflows/audit-protected-clean-staging-migrations.yml`, `${scope}/approval.json`, `${scope}/run.mjs`].sort();
const root = fileURLToPath(new URL('../../../', import.meta.url));
const sources = resolve(root, '../migration-source');
const directory = join(sources, 'backend/supabase/migrations');
const migrationName = /^[0-9]{14}_[a-z0-9_]+\.sql$/u;
const originalVersions = ['20261202083418', '20261208004252', '20261208032433'];
let phase = 'reviewed-source';

function git(cwd, ...args) {
  return execFileSync('git', ['-C', cwd, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 12000 });
}

function identify(file) {
  assert.match(file, migrationName);
  return { version: file.slice(0, 14), name: file.slice(15, -4) };
}

function approvedInputs() {
  assert.equal(plan.scope, 'protected-clean-staging-migrations-only');
  assert.equal(plan.projectRef, stage);
  assert.equal(plan.baseline, baseline);
  assert.deepEqual(plan.migrations.map(({ pullRequest }) => pullRequest), [1105, 1107, 1109, 1113]);
  assert.deepEqual(plan.migrations.map(({ file }) => identify(file).version), [
    '20261208003418', '20261208005701', '20261208005833', '20261208010231',
  ]);
  assert.equal(git(sources, 'rev-parse', 'HEAD').trim(), baseline);
  assert.equal(git(sources, 'rev-parse', 'HEAD:backend/supabase/migrations').trim(), baseTree);
  assert.deepEqual(readdirSync(directory).sort(), git(sources, 'ls-tree', '--name-only', 'HEAD:backend/supabase/migrations').trim().split('\n'));
  assert.equal(git(sources, 'status', '--porcelain', '--untracked-files=all').trim(), '');
  const installed = readdirSync(directory).filter((file) => file.endsWith('.sql')).sort()
    .map((file) => ({ ...identify(file), file }));
  assert.equal(installed.length, 470);
  assert.equal(new Set(installed.map(({ version }) => version)).size, installed.length);
  assert.deepEqual(installed.slice(-3).map(({ version }) => version), originalVersions);
  const previouslyApplied = installed.slice(-3).map((entry) => ({
    ...entry, ledgerSha256: digest(normalize(readFileSync(join(directory, entry.file)))),
  }));
  const newMigrations = plan.migrations.map((entry) => {
    assert.match(entry.commit, /^[a-f0-9]{40}$/u);
    const identity = identify(entry.file);
    assert.ok(!installed.some(({ version }) => version === identity.version));
    assert.equal(git(sources, 'rev-parse', entry.commit).trim(), entry.commit);
    const relative = `backend/supabase/migrations/${entry.file}`;
    const bytes = Buffer.from(git(sources, 'show', `${entry.commit}:${relative}`), 'utf8');
    const source = normalize(bytes);
    assert.equal(digest(bytes), entry.sha256);
    assert.equal(digest(source), entry.ledgerSha256);
    assert.ok(source.startsWith('begin;\n') && source.endsWith('\ncommit;'));
    assert.doesNotMatch(source, /\$audit_(?:approved_source|installation|atomic|admission)\$/u);
    return { ...entry, ...identity, bytes, source, body: source.slice(7, -8) };
  });
  return { installed, previouslyApplied, newMigrations };
}

function checkEvent() {
  const env = process.env;
  const event = JSON.parse(readFileSync(env.GITHUB_EVENT_PATH, 'utf8'));
  const head = git(root, 'rev-parse', 'HEAD').trim();
  assert.equal(env.GITHUB_ACTIONS, 'true');
  assert.equal(env.GITHUB_WORKFLOW, 'Audit Protected Clean Staging Migrations');
  assert.equal(env.GITHUB_EVENT_NAME, 'push');
  assert.equal(env.GITHUB_REPOSITORY, repository);
  assert.equal(env.GITHUB_REPOSITORY_ID, String(repositoryId));
  assert.equal(env.GITHUB_ACTOR_ID, String(actorId));
  assert.equal(env.GITHUB_REF, ref);
  assert.equal(env.GITHUB_SHA, head);
  assert.equal(env.GITHUB_RUN_ATTEMPT, '1');
  assert.match(env.GITHUB_RUN_ID, /^[1-9][0-9]*$/u);
  assert.equal(event.repository?.id, repositoryId);
  assert.equal(event.repository?.owner?.id, actorId);
  assert.equal(event.sender?.id, actorId);
  assert.equal(event.sender?.type, 'User');
  assert.equal(event.ref, ref);
  assert.equal(event.created, false);
  assert.equal(event.deleted, false);
  assert.equal(event.forced, false);
  assert.equal(event.after, head);
  assert.equal(event.before, git(root, 'show', '-s', '--format=%P', head).trim());
  assert.equal(git(root, 'merge-base', opsBase, head).trim(), opsBase);
  assert.deepEqual(git(root, 'diff', '--name-only', opsBase, head).trim().split('\n').sort(), allowedPaths);
  assert.equal(git(root, 'status', '--porcelain', '--untracked-files=all').trim(), '');
  return head;
}

async function checkReview(head) {
  assert.ok(process.env.GH_TOKEN);
  assert.ok(!process.env.STAGING_MANAGEMENT_TOKEN);
  const run = process.env.GITHUB_RUN_ID;
  const response = await fetch(`https://api.github.com/repos/${repository}/actions/runs/${run}/approvals`, {
    headers: { Authorization: `Bearer ${process.env.GH_TOKEN}`, Accept: 'application/vnd.github+json' },
    signal: AbortSignal.timeout(10000), redirect: 'error',
  });
  assert.equal(response.status, 200);
  const reviews = (await response.json()).filter((review) => review.environments?.some(({ id, name }) => id === environmentId && name === 'staging'));
  assert.equal(reviews.length, 1);
  const [review] = reviews;
  assert.equal(review.state, 'approved');
  assert.equal(review.user?.id, actorId);
  assert.equal(review.user?.type, 'User');
  assert.equal(review.comment, `audit-clean-staging-migrations-v1 ${run} ${head} ${digest(planBytes)}`);
  appendFileSync(process.env.GITHUB_OUTPUT, `reviewed_head=${head}\n`);
}

function compile({ installed, previouslyApplied, newMigrations }) {
  const ledger = (entries) => literal(JSON.stringify(entries.map(({ version, name }) => ({ version, name }))));
  const base = ledger(installed);
  const combined = [...installed, ...newMigrations].sort((a, b) => a.version.localeCompare(b.version));
  const expected = ledger(combined);
  const currentRows = `select jsonb_agg(jsonb_build_object('version',version,'name',name) order by version) from supabase_migrations.schema_migrations`;
  const checkDigests = (entries, error) => `
    if exists(select 1 from (values ${entries.map(({ version, ledgerSha256 }) => `(${literal(version)},${literal(ledgerSha256)})`).join(',')}) wanted(version,sha)
      left join supabase_migrations.schema_migrations ledger using(version)
      where cardinality(ledger.statements) is distinct from 1
        or encode(sha256(convert_to(ledger.statements[1],'UTF8')),'hex') is distinct from wanted.sha)
    then raise exception '${error}'; end if;`;
  const installation = newMigrations.map(({ body, version, name, source }) => `${body}
    insert into supabase_migrations.schema_migrations(version,name,statements)
    values (${literal(version)},${literal(name)},array[$audit_approved_source$${source}$audit_approved_source$]);`).join('\n');
  const admission = `lock table supabase_migrations.schema_migrations in exclusive mode;
    lock table public.game_sessions, public.player_sessions in share row exclusive mode;
    lock table cron.job in access share mode;`;
  return `create function pg_temp.audit_clean_stage_apply_v1() returns jsonb language plpgsql security invoker as $audit_atomic$
  declare versions jsonb; existing boolean; failure_message text; operation text := 'admission';
  begin
    if current_database()<>'postgres' or current_user<>'postgres' or pg_is_in_recovery()
      then raise exception 'AUDIT_CLEAN_STAGE_POSTGRES_REQUIRED'; end if;
    set local statement_timeout='120s';
    set local lock_timeout='5s';
    perform pg_advisory_xact_lock(hashtextextended('econovaria:clean-staging:reviewed-sql-apply',0));
    execute $audit_admission$${admission}$audit_admission$;
    if exists(select 1 from public.game_sessions) or exists(select 1 from cron.job where active)
      or exists(select 1 from public.player_sessions where revoked_at is null and expires_at>clock_timestamp())
      then raise exception 'AUDIT_CLEAN_STAGE_ACTIVE_STATE'; end if;
    versions := (${currentRows});
    if versions is distinct from ${base}::jsonb and versions is distinct from ${expected}::jsonb
      then raise exception 'AUDIT_CLEAN_STAGE_BASELINE_DRIFT'; end if;
    ${checkDigests(previouslyApplied, 'AUDIT_CLEAN_STAGE_INSTALLED_DIGEST_DRIFT')}
    existing := versions=${expected}::jsonb;
    if not existing then
      operation := 'migration-install';
      execute $audit_installation$${installation}$audit_installation$;
    end if;
    operation := 'ledger-verification';
    if (${currentRows}) is distinct from ${expected}::jsonb then raise exception 'AUDIT_CLEAN_STAGE_LEDGER_DRIFT'; end if;
    ${checkDigests(newMigrations, 'AUDIT_CLEAN_STAGE_NEW_DIGEST_DRIFT')}
    if exists(select 1 from cron.job where active) or exists(select 1 from public.game_sessions)
      then raise exception 'AUDIT_CLEAN_STAGE_ACTIVE_STATE'; end if;
    return jsonb_build_object('status','PASS','alreadyApplied',existing,'ledgerCount',${combined.length},
      'applied',(select jsonb_agg(jsonb_build_object('version',version,'sha256',encode(sha256(convert_to(statements[1],'UTF8')),'hex')) order by version)
        from supabase_migrations.schema_migrations where version in (${newMigrations.map(({ version }) => literal(version)).join(',')})));
  exception when others then
    get stacked diagnostics failure_message=message_text;
    return jsonb_build_object('status','FAILED','operation',operation,'sqlstate',sqlstate,'detail',left(failure_message,180));
  end $audit_atomic$;
  select pg_temp.audit_clean_stage_apply_v1() as receipt;`;
}

async function apply(head, checked) {
  assert.equal(process.env.AUDIT_REVIEWED_HEAD, head);
  assert.ok(!process.env.GH_TOKEN);
  const token = process.env.STAGING_MANAGEMENT_TOKEN;
  assert.match(token, /^[!-~]{21,512}$/u);
  const response = await fetch(`https://api.supabase.com/v1/projects/${stage}/database/query`, {
    method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: compile(checked), read_only: false }), redirect: 'error',
    signal: AbortSignal.timeout(125000),
  });
  assert.ok(response.ok, `Stage Management API status ${response.status}`);
  const data = await response.json();
  const [row] = data;
  assert.equal(data.length, 1);
  const receipt = typeof row.receipt === 'string' ? JSON.parse(row.receipt) : row.receipt;
  if (receipt?.status === 'FAILED') {
    const detail = String(receipt.detail).split(/\r?\n/u)[0].replaceAll(token, '[redacted]')
      .replace(/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}/giu, '[uuid]').slice(0, 180);
    console.error(JSON.stringify({ operation: receipt.operation, sqlstate: receipt.sqlstate, detail }));
  }
  assert.equal(receipt?.status, 'PASS');
  assert.equal(receipt.ledgerCount, 474);
  assert.deepEqual(receipt.applied, checked.newMigrations.map(({ version, ledgerSha256 }) => ({ version, sha256: ledgerSha256 })));
  const evidence = { target: stage, operationsHead: head, runId: process.env.GITHUB_RUN_ID, ...receipt };
  writeFileSync(join(process.env.RUNNER_TEMP, 'audit-clean-staging-migration-receipt.json'), JSON.stringify(evidence, null, 2) + '\n');
  console.log(JSON.stringify(evidence));
}

async function main() {
  const command = process.argv[2];
  assert.ok(['prepare-disposable', 'review', 'apply'].includes(command));
  const head = checkEvent();
  const checked = approvedInputs();
  if (command === 'prepare-disposable') {
    assert.ok(!process.env.STAGING_MANAGEMENT_TOKEN);
    for (const migration of checked.newMigrations) {
      const path = join(directory, migration.file);
      assert.ok(!existsSync(path));
      writeFileSync(path, migration.bytes, { flag: 'wx' });
    }
  } else if (command === 'review') {
    phase = 'approval';
    await checkReview(head);
  } else {
    phase = 'protected-staging-apply';
    await apply(head, checked);
  }
}

main().catch((error) => {
  const status = /^Stage Management API status [1-5][0-9]{2}$/u.test(error?.message) ? error.message : undefined;
  console.error(JSON.stringify({ status: 'FAILED', phase, api: status }));
  process.exitCode = 1;
});
