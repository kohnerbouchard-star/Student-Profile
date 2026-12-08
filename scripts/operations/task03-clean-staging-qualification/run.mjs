import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateDatabaseUrlProjectRef } from '../../release-integrity/database-binding.mjs';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const local = (file) => new URL(file, import.meta.url);
const sha256 = (input) => createHash('sha256').update(input).digest('hex');
const repository = 'kohnerbouchard-star/Student-Profile';
const ownerId = 287640607;
const environmentId = 18428073637;
const ref = 'refs/heads/chore/staging-suffix-permission-preflight-20261126';
const operationsBase = '8aeb909eb6160c9cb4e3e7fb98f6d7386b440cfa';
const candidate = '8bc375f0128868d4fde3972244fbc997363f5080';
const target = 'hyagywlfurjjscsfxhkr';
const workflow = '.github/workflows/task03-protected-clean-staging.yml';
const scope = 'scripts/operations/task03-clean-staging-qualification';
const allowedPaths = [workflow, `${scope}/approval.json`, `${scope}/proof.sql`, `${scope}/run.mjs`].sort();
const approvalBytes = readFileSync(local('approval.json'));
const approved = JSON.parse(approvalBytes);
const literal = (text) => `'${String(text).replaceAll("'", "''")}'`;
let phase = 'source-admission';

function git(cwd, ...args) {
  return execFileSync('git', args, {cwd, encoding:'utf8', timeout:5000, stdio:['ignore','pipe','pipe']}).trim();
}

function verifyPush() {
  const env = process.env;
  const event = JSON.parse(readFileSync(env.GITHUB_EVENT_PATH, 'utf8'));
  const head = git(root, 'rev-parse', 'HEAD');
  assert.equal(env.GITHUB_ACTIONS, 'true');
  assert.equal(env.GITHUB_WORKFLOW, 'Task 03 Protected Clean Staging');
  assert.equal(env.GITHUB_EVENT_NAME, 'push');
  assert.equal(env.GITHUB_REPOSITORY, repository);
  assert.equal(env.GITHUB_REPOSITORY_ID, '1264495890');
  assert.equal(env.GITHUB_ACTOR_ID, String(ownerId));
  assert.equal(env.GITHUB_REF, ref);
  assert.equal(env.GITHUB_RUN_ATTEMPT, '1');
  assert.match(env.GITHUB_RUN_ID, /^[1-9][0-9]*$/u);
  assert.equal(event.repository?.id, 1264495890);
  assert.equal(event.repository?.full_name, repository);
  assert.equal(event.repository?.owner?.id, ownerId);
  assert.equal(event.sender?.id, ownerId);
  assert.equal(event.sender?.type, 'User');
  assert.equal(event.ref, ref);
  assert.equal(event.created, false);
  assert.equal(event.deleted, false);
  assert.equal(event.forced, false);
  assert.equal(event.after, head);
  assert.equal(env.GITHUB_SHA, head);
  assert.equal(event.before, git(root, 'show', '-s', '--format=%P', head));
  assert.equal(git(root, 'merge-base', operationsBase, head), operationsBase);
  assert.deepEqual(git(root, 'diff', '--name-only', operationsBase, head).split('\n').sort(), allowedPaths);
  assert.equal(git(root, 'status', '--porcelain', '--untracked-files=all'), '');
  return head;
}

function loadExactCandidate() {
  assert.equal(approved.schemaVersion, 1);
  assert.equal(approved.scope, 'protected-clean-staging-only');
  assert.equal(approved.projectRef, target);
  assert.equal(approved.candidate, candidate);
  assert.equal(approved.pullRequest, 1112);
  assert.equal(approved.baseline, '580203930b6dca0453cc90bef41c8b18a33f5f44');
  assert.equal(approved.baselineMigration, '20261202083418');
  assert.deepEqual(approved.migrations.map(row => row.file.slice(0,14)), ['20261208004252','20261208032433']);
  const candidateRoot = resolve(root, '../reviewed-source');
  assert.equal(git(candidateRoot, 'rev-parse', 'HEAD'), candidate);
  assert.equal(git(candidateRoot, 'rev-parse', 'HEAD:backend/supabase/migrations'), '2ce9604b4df44c7b83a804119e1314b0110adcdb');
  const directory = resolve(candidateRoot, 'backend/supabase/migrations');
  const migrations = approved.migrations.map(entry => {
    const file = resolve(directory, entry.file);
    assert.match(entry.file, /^\d{14}_[a-z0-9_]+\.sql$/u);
    const bytes = readFileSync(file);
    const source = bytes.toString('utf8').replaceAll('\r\n','\n').trim();
    assert.equal(sha256(bytes), entry.raw);
    assert.equal(sha256(source), entry.normalized);
    assert.ok(source.startsWith('begin;\n') && source.endsWith('\ncommit;'));
    assert.ok(!source.includes('$task03_migration$'));
    return {...entry, version:entry.file.slice(0,14), name:entry.file.slice(15,-4), source, body:source.slice(7,-8)};
  });
  const baseline = readdirSync(directory).filter(file => /^\d{14}_.*\.sql$/u.test(file)).sort()
    .filter(file => !migrations.some(row => row.file === file))
    .map(file => ({version:file.slice(0,14),name:file.slice(15,-4)}));
  assert.equal(baseline.length, 468);
  assert.equal(baseline.at(-1).version, approved.baselineMigration);
  assert.equal(new Set(baseline.map(row => row.version)).size, baseline.length);
  const {version,name} = baseline.at(-1);
  const baselineTipDigest = sha256(readFileSync(resolve(directory,`${version}_${name}.sql`),'utf8').replaceAll('\r\n','\n').trim());
  return {baseline,baselineTipDigest,migrations};
}

async function verifyReview(head) {
  assert.ok(process.env.GH_TOKEN);
  assert.ok(!process.env.STAGING_DATABASE_URL && !process.env.STAGING_MANAGEMENT_TOKEN);
  const run = process.env.GITHUB_RUN_ID;
  const response = await fetch(`https://api.github.com/repos/${repository}/actions/runs/${run}/approvals`, {
    headers:{Authorization:`Bearer ${process.env.GH_TOKEN}`,Accept:'application/vnd.github+json'},
    redirect:'error',signal:AbortSignal.timeout(10000),
  });
  assert.equal(response.status,200);
  const reviews = (await response.json()).filter(review => review.environments?.some(row => row.id===environmentId && row.name==='staging'));
  assert.equal(reviews.length,1);
  const [review] = reviews;
  assert.equal(review.state,'approved');
  assert.equal(review.user?.type,'User');
  assert.equal(review.user?.id,ownerId);
  assert.equal(review.comment,`task03-clean-staging-v1 ${run} ${head} ${candidate} ${sha256(approvalBytes)}`);
}

function bindConnection() {
  const raw = process.env.STAGING_DATABASE_URL;
  assert.ok(typeof raw==='string' && raw.length<=8192 && !/[\x00-\x20\x7f\\#]/u.test(raw));
  const url = new URL(raw);
  assert.ok(['postgres:', 'postgresql:'].includes(url.protocol));
  assert.ok(url.search==='' || url.search==='?sslmode=verify-full' || url.search==='?sslmode=require');
  assert.equal(url.pathname,'/postgres');
  assert.ok(url.port==='' || url.port==='5432');
  const binding = validateDatabaseUrlProjectRef({databaseUrl:raw,expectedProjectRef:target});
  const username = decodeURIComponent(url.username);
  const password = decodeURIComponent(url.password);
  assert.ok(password && !/[\x00-\x1f\x7f]/u.test(password));
  if (binding.connectionType==='direct') {
    assert.equal(url.hostname,`db.${target}.supabase.co`);
    assert.equal(username,'postgres');
  } else {
    assert.match(url.hostname,/^aws-[01]-ap-northeast-2\.pooler\.supabase\.com$/u);
    assert.equal(username,`postgres.${target}`);
  }
  const certificate = resolve(root,'scripts/operations/live-migration-reconciliation/supabase-prod-ca-2021.crt');
  assert.equal(sha256(readFileSync(certificate)),'700723581420dd1ac98fd7e9ac529f0ef210eadcaf87fc868a3ad7d114c2f3b7');
  return {
    PATH:process.env.PATH,PGHOST:url.hostname,PGPORT:'5432',PGDATABASE:'postgres',PGUSER:username,PGPASSWORD:password,
    PGSSLROOTCERT:certificate,PGSSLMODE:'verify-full',PGGSSENCMODE:'disable',PGCONNECT_TIMEOUT:'12',
    PGPASSFILE:'/dev/null',PGSERVICEFILE:'/dev/null',PGAPPNAME:'econovaria-task03-clean-staging',
  };
}

function compile({baseline,baselineTipDigest,migrations}) {
  const prefix = literal(JSON.stringify(baseline));
  const expected = literal(JSON.stringify([...baseline,...migrations.map(({version,name})=>({version,name}))]));
  const rows = migrations.map(row => `(${literal(row.version)},${literal(row.name)},${literal(row.normalized)})`).join(',\n');
  const patches = migrations.map(row => `${row.body}\ninsert into supabase_migrations.schema_migrations(version,name,statements)
values (${literal(row.version)},${literal(row.name)},array[$task03_migration$${row.source}$task03_migration$]);`).join('\n');
  const fixture = readFileSync(local('proof.sql'),'utf8');
  const prepare = `
  set local statement_timeout='60s';
  set local lock_timeout='5s';
  set local timezone='UTC';
  select pg_advisory_xact_lock(hashtextextended('econovaria:clean-staging:reviewed-sql-apply',0));
  lock table supabase_migrations.schema_migrations in exclusive mode;
  lock table public.game_sessions, public.business_manufacturing_jobs, public.player_sessions in share row exclusive mode;
  lock table cron.job in access share mode;
  create temp table task03_approved_migrations(version text,name text,digest text) on commit drop;
  insert into task03_approved_migrations values ${rows};
  do $admission$
  declare versions jsonb;
  begin
    if current_database()<>'postgres' or pg_is_in_recovery()
      then raise exception 'TASK03_PRIMARY_DATABASE_REQUIRED'; end if;
    if current_user<>'postgres' then raise exception 'TASK03_POSTGRES_ROLE_REQUIRED'; end if;
    if exists(select 1 from cron.job where active) then raise exception 'TASK03_ACTIVE_CRON_PRESENT'; end if;
    if exists(select 1 from public.game_sessions) or exists(select 1 from public.business_manufacturing_jobs)
      or exists(select 1 from public.player_sessions where revoked_at is null and expires_at>clock_timestamp())
      then raise exception 'TASK03_NON_SYNTHETIC_STATE_PRESENT'; end if;
    select jsonb_agg(jsonb_build_object('version',version,'name',name) order by version) into versions
    from supabase_migrations.schema_migrations;
    if versions is distinct from ${prefix}::jsonb and versions is distinct from ${expected}::jsonb
      then raise exception 'TASK03_STAGING_MIGRATION_BASELINE_DRIFT'; end if;
    if (select count(*) from supabase_migrations.schema_migrations where version='20261202083418'
        and cardinality(statements)=1 and encode(sha256(convert_to(statements[1],'UTF8')),'hex')=
        ${literal(baselineTipDigest)})<>1
      then raise exception 'TASK03_BASELINE_TIP_DIGEST_MISMATCH'; end if;
    if versions=${prefix}::jsonb and to_regprocedure('private.run_due_business_manufacturing_v1()') is not null
      then raise exception 'TASK03_UNRECORDED_MANUFACTURING_STAGE'; end if;
  end $admission$;`;
  const applyCheck = `do $applied$
  begin
    if (select jsonb_agg(jsonb_build_object('version',version,'name',name) order by version)
        from supabase_migrations.schema_migrations) is distinct from ${expected}::jsonb
      or exists(select 1 from task03_approved_migrations e left join supabase_migrations.schema_migrations s using(version)
        where s.name is distinct from e.name or cardinality(s.statements) is distinct from 1
          or encode(sha256(convert_to(s.statements[1],'UTF8')),'hex') is distinct from e.digest)
      then raise exception 'TASK03_APPLIED_LEDGER_DIGEST_MISMATCH'; end if;
  end $applied$;`;
  const verifyClean = `do $clean$
  begin
    if exists(select 1 from cron.job where active)
      or exists(select 1 from public.game_sessions)
      or exists(select 1 from public.business_manufacturing_jobs)
      then raise exception 'TASK03_SYNTHETIC_ROLLBACK_FAILED'; end if;
  end $clean$;`;
  const commitObject = `jsonb_build_object('committed',true,'fixtureRolledBack',true,'timerActive',(select active from cron.job
    where jobname='econovaria-autonomous-timed-services-v1'),'migrationCount',(select count(*) from supabase_migrations.schema_migrations))`;
  return {prepare, patches, applyCheck, fixture, verifyClean, commitObject};
}

function compilePsql({prepare,patches,applyCheck,fixture,verifyClean,commitObject}) {
  return `begin isolation level serializable;
  ${prepare}
  select not exists(select 1 from supabase_migrations.schema_migrations where version='20261208004252') as task03_install \\gset
  \\if :task03_install
  ${patches}
  \\endif
  ${applyCheck}
  ${fixture}
  ${verifyClean}
  commit;
  select ${commitObject};`;
}

function compileManagement({prepare,patches,applyCheck,fixture,verifyClean,commitObject}) {
  const fixtureStart = fixture.indexOf('do $guard$');
  const receiptStart = fixture.indexOf("select json_build_object('case'");
  const receiptEnd = fixture.indexOf(' as task03_proof;',receiptStart);
  assert.ok(fixtureStart>=0 && receiptStart>fixtureStart && receiptEnd>receiptStart);
  let body = fixture.slice(fixtureStart,receiptStart);
  let receipt = fixture.slice(receiptStart,receiptEnd);
  for (const phaseName of ['start','finish','repeat']) {
    const count = `select count(*) as task03_${phaseName}_tick from public.run_due_autonomous_timed_services_v1(clock_timestamp()) \\gset`;
    assert.equal(body.split(count).length,2);
    body = body.replace(count,`insert into task03_timer_counts select '${phaseName}',count(*) from public.run_due_autonomous_timed_services_v1(clock_timestamp());`);
    receipt = receipt.replace(`:'task03_${phaseName}_tick'::int`,`(select ticks from task03_timer_counts where name='${phaseName}')`);
  }
  assert.equal(body.split('\\gset').length,2);
  body = body.replace('\\gset',';').replaceAll('reset role;','set local role postgres;');
  // Only the final SELECT may write. If the transport switches sessions after
  // creating the temporary invoker function, the SELECT cannot apply anything.
  const blocks = [prepare,patches,applyCheck,body,receipt];
  assert.ok(blocks.every(block => !/\$(?:task03_atomic|task03_prepare|task03_install|task03_check|task03_fixture_body|task03_receipt)\$/u.test(block)));
  return `create function pg_temp.task03_protected_apply_v1() returns jsonb language plpgsql security invoker as $task03_atomic$
  declare fixture_receipt jsonb;
    operation_step text := 'role';
    failure_message text;
    failure_context text;
  begin
    -- The Management API may connect as a provider role. PostgreSQL itself
    -- must already permit that role to assume the existing owner role.
    if current_user<>'postgres' then
      if not pg_has_role(session_user,'postgres','SET') then raise exception 'TASK03_POSTGRES_ROLE_UNAVAILABLE'; end if;
      set local role postgres;
    end if;
    if not pg_has_role(session_user,'service_role','SET') then raise exception 'TASK03_SERVICE_ROLE_UNAVAILABLE'; end if;
    operation_step := 'admission';
    execute $task03_prepare$${prepare}$task03_prepare$;
    operation_step := 'approved-migrations';
    if not exists(select 1 from supabase_migrations.schema_migrations where version='20261208004252') then
      execute $task03_install$${patches}$task03_install$;
    end if;
    operation_step := 'approved-ledger-check';
    execute $task03_check$${applyCheck}$task03_check$;
    operation_step := 'synthetic-timer';
    begin
      create temp table task03_timer_counts(name text primary key,ticks integer) on commit drop;
      grant insert,select on task03_timer_counts to service_role;
      execute $task03_fixture_body$${body}$task03_fixture_body$;
      execute $task03_receipt$${receipt}$task03_receipt$ into strict fixture_receipt;
      raise sqlstate 'Z0301';
    exception when sqlstate 'Z0301' then null;
    end;
    if fixture_receipt is null or to_regclass('pg_temp.task03_fixture') is not null
      or to_regclass('pg_temp.task03_timer_counts') is not null
      then raise exception 'TASK03_SYNTHETIC_ROLLBACK_FAILED'; end if;
    operation_step := 'post-fixture-clean-staging';
    execute $task03_verify_clean$${verifyClean}$task03_verify_clean$;
    return jsonb_build_object('proof',fixture_receipt,'commit',${commitObject});
  exception when others then
    get stacked diagnostics failure_message = message_text, failure_context = pg_exception_context;
    return jsonb_build_object('failed',operation_step,'sqlstate',sqlstate,
      'detail',left(failure_message,220),'context',left(failure_context,160));
  end $task03_atomic$;
  select pg_temp.task03_protected_apply_v1() as receipt;`;
}

async function managementQuery(query,readOnly) {
  const token = process.env.STAGING_MANAGEMENT_TOKEN;
  assert.ok(typeof token==='string' && token.length>20 && token.length<8192 && !/[\x00-\x20\x7f]/u.test(token));
  const response = await fetch(`https://api.supabase.com/v1/projects/${target}/database/query`,{
    method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},
    body:JSON.stringify({query,read_only:readOnly}),redirect:'error',signal:AbortSignal.timeout(90000),
  });
  if (!response.ok) {
    const body = await response.text();
    let detail = '';
    try {
      const payload = JSON.parse(body);
      const message = payload.message ?? payload.error?.message ?? payload.error ?? (Array.isArray(payload) ? payload[0]?.message : undefined);
      if (typeof message==='string') {
        detail = message.split(/\r?\n/u)[0].slice(0,220).replace(token,'[redacted]')
          .replace(/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}/giu,'[uuid]');
      }
    } catch { /* Retain the bounded status and known diagnostic codes. */ }
    const diagnostics = body.match(/TASK03_[A-Z0-9_]+|SQLSTATE [0-9A-Z]{5}|column "[a-z_]+" of relation "[a-z_]+" does not exist/gu) ?? [];
    console.error(JSON.stringify({phase,managementStatus:response.status,detail,diagnostics:[...new Set(diagnostics)].slice(0,8)}));
    throw new Error('Bounded staging Management API query failed.');
  }
  const rows = await response.json();
  assert.ok(Array.isArray(rows));
  return rows;
}

async function main() {
  const mode = process.argv[2];
  assert.ok(['review','apply'].includes(mode));
  const head = verifyPush();
  const exact = loadExactCandidate();
  if (mode==='review') {
    phase='native-staging-review';
    await verifyReview(head);
    appendFileSync(process.env.GITHUB_OUTPUT, `reviewed_head=${head}\n`);
    return;
  }
  assert.equal(process.env.TASK03_REVIEWED_HEAD,head);
  assert.ok(!process.env.GH_TOKEN);
  phase='clean-staging-connection-binding';
  let env;
  try {
    env = bindConnection();
  } catch {
    console.log(JSON.stringify({phase,directCredentialBound:false,alternate:'exact-project-management-api'}));
  }
  const compiled = compile(exact);
  let proof,commit,transport;
  if (env) {
    transport='direct-tls';
    phase='atomic-staged-apply-and-proof';
    const result = spawnSync('psql', ['-X','-w','-qAt','-v','ON_ERROR_STOP=1','-v',`task03_project_ref=${target}`, '-v','task03_parent_transaction=1','-f','-'], {
      input:compilePsql(compiled),env,encoding:'utf8',timeout:115000,maxBuffer:256000,
    });
    if (result.status!==0) {
      const diagnostics = result.stderr?.match(/TASK03_[A-Z0-9_]+|FATAL: password authentication failed|certificate verify failed|connection refused|canceling statement due to statement timeout/gu) ?? [];
      console.error(JSON.stringify({phase,diagnostics:[...new Set(diagnostics)].slice(0,8)}));
      throw new Error('Bounded staging SQL failed.');
    }
    const rows = result.stdout.trim().split('\n').filter(line=>line.startsWith('{')).map(line=>JSON.parse(line));
    assert.equal(rows.length,2);
    [proof,commit] = rows;
  } else {
    transport='protected-project-management-api';
    phase='clean-staging-management-read-only-preflight';
    const [facts] = await managementQuery(`select current_database() as database_name,
      current_user='postgres' as is_postgres, pg_has_role(session_user,'postgres','SET') as can_assume_postgres,
      (select max(version) from supabase_migrations.schema_migrations) as ledger_tip,
      (select count(*) from public.game_sessions)::int as games,
      (select count(*) from cron.job where active)::int as active_jobs`,true);
    assert.equal(facts?.database_name,'postgres');
    assert.ok([approved.baselineMigration,exact.migrations.at(-1).version].includes(facts?.ledger_tip));
    assert.equal(facts.games,0);
    assert.equal(facts.active_jobs,0);
    phase='clean-staging-management-writer-role-preflight';
    const [writer] = await managementQuery(`select current_database() as database_name,
      current_user='postgres' as is_postgres, pg_has_role(session_user,'postgres','SET') as can_assume_postgres,
      pg_has_role(session_user,'service_role','SET') as can_assume_service_role`,false);
    assert.equal(writer?.database_name,'postgres');
    console.log(JSON.stringify({phase,isPostgres:writer.is_postgres,canAssumePostgres:writer.can_assume_postgres,
      canAssumeServiceRole:writer.can_assume_service_role}));
    assert.ok(writer.is_postgres===true || writer.can_assume_postgres===true);
    assert.equal(writer.can_assume_service_role,true);
    phase='clean-staging-management-transport-preflight';
    const [{transport_ok}] = await managementQuery(`create function pg_temp.task03_transport_probe() returns boolean
      language sql as $$select true$$; select pg_temp.task03_transport_probe() as transport_ok;`,false);
    assert.equal(transport_ok,true);
    phase='atomic-staged-management-apply-and-proof';
    const rows = await managementQuery(compileManagement(compiled),false);
    assert.equal(rows.length,1);
    const result = typeof rows[0].receipt==='string' ? JSON.parse(rows[0].receipt) : rows[0].receipt;
    if (result?.failed) {
      const safe = (value) => String(value).split(/\r?\n/u)[0]
        .replace(/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}/giu,'[uuid]').slice(0,220);
      console.error(JSON.stringify({phase,step:result.failed,sqlstate:result.sqlstate,
        detail:safe(result.detail),context:safe(result.context)}));
      throw new Error('Staging SQL rolled back after a database assertion or error.');
    }
    ({proof,commit} = result);
  }
  assert.equal(proof.case,'task03-staging-synthetic-timer');
  assert.equal(proof.sourceCommit,candidate);
  assert.equal(proof.stagingTarget,target);
  assert.deepEqual(proof.playerStates,['queued','in_progress','completed']);
  assert.equal(proof.finishedUnits,6);
  assert.equal(proof.completionReceipts,1);
  assert.equal(proof.duplicateCompletionReceipts,0);
  assert.equal(proof.cancelReleaseTransactions,1);
  assert.deepEqual(proof.cancelReleaseEventDeltas,[-3,3]);
  assert.deepEqual(commit,{committed:true,fixtureRolledBack:true,timerActive:false,migrationCount:470});
  assert.deepEqual(proof.timerRows,[1,1,1]);
  const receipt = {status:'PASS',candidate,target,transport,runId:process.env.GITHUB_RUN_ID,operationsHead:head,proof,commit};
  writeFileSync(resolve(process.env.RUNNER_TEMP,'task03-clean-staging-receipt.json'),JSON.stringify(receipt,null,2)+'\n');
  console.log(JSON.stringify(receipt));
}

main().catch(() => {
  console.error(JSON.stringify({status:'FAILED',phase}));
  process.exitCode=1;
});
