import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

export const digest = value => createHash('sha256').update(value).digest('hex');
const literal = value => "'" + value.replaceAll("'", "''") + "'";
const migrationName = /^(?<version>[0-9]{14})_(?<name>[a-z0-9_]+)\.sql$/u;
const companionMigrations = [
  {
    version:'20261208005833',
    name:'fence_standard_fx_worker_game_lifecycle_v1',
    ledgerSha256:'c1483f099642db479bf6758a938eaadad64c910149d2bdcc69863468a22f85b4',
  },
  {
    version:'20261208010231',
    name:'converge_marketplace_funded_inventory_posting_v1',
    ledgerSha256:'a65198eb30277aa5f3bfc3304a95568b97853970995b6e01753309664a080fce',
  },
];

export function approvedLedger(checkout, migrations) {
  const path = join(checkout,'backend/supabase/migrations');
  const files = readdirSync(path).filter(file => file.endsWith('.sql'));
  const approved = migrations.map(entry => {
    assert.ok(files.includes(entry.file));
    const identity = migrationName.exec(entry.file)?.groups;
    assert.ok(identity);
    const raw = readFileSync(join(path,entry.file));
    const source = raw.toString('utf8').replaceAll('\r\n','\n').trim();
    assert.equal(digest(raw),entry.sha256);
    assert.equal(digest(source),entry.ledgerSha256);
    // Retain the exact approved source in the ledger, including leading comments.
    const executable = /^(?:--[^\n]*\n)*begin;\n([\s\S]+)\ncommit;$/u.exec(source)?.[1];
    assert.ok(executable);
    assert.doesNotMatch(source,/\$audit_messaging_(?:body|source|apply|lock)\$/u);
    return {...entry,...identity,source,executable};
  });
  const newlyApproved = new Set(approved.map(({file}) => file));
  const expected = files.filter(file => !newlyApproved.has(file)).map(file => {
    const identity = migrationName.exec(file)?.groups;
    assert.ok(identity);
    return identity;
  }).concat(companionMigrations.map(({version,name}) => ({version,name})));
  assert.equal(expected.length,474);
  const versions = [...expected,...approved].map(({version}) => version);
  assert.equal(new Set(versions).size,476);
  return {expected,approved};
}

function ledgerSql(entries) {
  const values = entries.map(({version,name}) => ({version,name})).sort((a,b) => a.version.localeCompare(b.version));
  return literal(JSON.stringify(values));
}

function verifyDigests(entries) {
  const expected = entries.map(({version,ledgerSha256}) => '('+literal(version)+','+literal(ledgerSha256)+')').join(',');
  return "if exists (select 1 from (values " + expected + ") wanted(version,sha) "
    + "left join supabase_migrations.schema_migrations ledger using(version) where cardinality(ledger.statements) is distinct from 1 "
    + "or encode(sha256(convert_to(ledger.statements[1],'UTF8')),'hex') is distinct from wanted.sha) "
    + "then raise exception 'AUDIT_MESSAGING_REVIEWED_LEDGER_DIGEST_MISMATCH'; end if;";
}

export function renderAtomicApply({expected,approved}) {
  const combined = [...expected,...approved];
  const ledger = "(select jsonb_agg(jsonb_build_object('version',version,'name',name) order by version) from supabase_migrations.schema_migrations)";
  const baseline = ledgerSql(expected);
  const installed = ledgerSql(combined);
  const bodies = approved.map(({source,executable,version,name}) =>
    executable + "\ninsert into supabase_migrations.schema_migrations(version,name,statements) values ("
      + literal(version) + "," + literal(name) + ",array[$audit_messaging_source$" + source + "$audit_messaging_source$]);"
  ).join('\n');
  return `create function pg_temp.audit_messaging_apply() returns jsonb language plpgsql security invoker as $audit_messaging_apply$
  declare previous jsonb; installed_before boolean; failure_message text;
  begin
    if current_database()<>'postgres' or current_user<>'postgres' or pg_is_in_recovery()
    then raise exception 'AUDIT_MESSAGING_CLEAN_STAGE_WRITER_REQUIRED'; end if;
    set local lock_timeout='5s';
    set local statement_timeout='120s';
    perform pg_advisory_xact_lock(hashtextextended('econovaria:clean-staging:reviewed-sql-apply',0));
    execute $audit_messaging_lock$
      lock table supabase_migrations.schema_migrations in exclusive mode;
      lock table public.game_sessions, public.player_sessions, auth.sessions,
                 private.game_data_purge_requests in share row exclusive mode;
      lock table cron.job in access share mode;
    $audit_messaging_lock$;
    if exists(select 1 from public.game_sessions where status is distinct from 'archived' or lifecycle_state is distinct from 'archived')
      or exists(select 1 from cron.job where active)
      or exists(select 1 from public.player_sessions where revoked_at is null and expires_at>clock_timestamp())
      or exists(select 1 from auth.sessions where not_after is null or not_after>clock_timestamp())
      or exists(select 1 from private.game_data_purge_requests where status not in ('completed','cancelled','failed'))
    then raise exception 'AUDIT_MESSAGING_CLEAN_STAGE_ACTIVE_STATE'; end if;
    previous := ${ledger};
    if previous is distinct from ${baseline}::jsonb and previous is distinct from ${installed}::jsonb
    then raise exception 'AUDIT_MESSAGING_STAGE_LEDGER_BASELINE_DRIFT'; end if;
    ${verifyDigests(companionMigrations)}
    installed_before := previous = ${installed}::jsonb;
    if not installed_before then
      execute $audit_messaging_body$${bodies}$audit_messaging_body$;
    end if;
    if ${ledger} is distinct from ${installed}::jsonb
    then raise exception 'AUDIT_MESSAGING_STAGE_LEDGER_INSTALL_DRIFT'; end if;
    ${verifyDigests(approved)}
    if not exists(select 1 from public.get_game_data_purge_registry_digest_v1()
        where table_count=208 and registry_sha256='046cd887c46dfeed8717a91abfd9d206dda74e0a77cb2cf886123ef9bb1c0aeb')
      or not exists(select 1 from public.get_game_data_purge_fk_graph_digest_v1()
        where edge_count=462 and fk_graph_sha256='9c4643bb713a4a09191ad266eaef8004baebd8fc1e8fa3c5be0eb4f207557f9c')
      or not exists(select 1 from public.get_game_data_purge_delete_order_digest_v1()
        where table_count=207 and order_sha256='26b15c9652af53373379caafbb8d0ebbaa46dfeb0a4f41312c9b0d57b2668748')
      or to_regprocedure('public.read_player_message_friends_v1(uuid,uuid,text)') is null
      or to_regprocedure('public.change_player_message_friend_v1(uuid,uuid,text,text,bigint)') is null
      or not exists(select 1 from pg_trigger where tgname='require_player_message_friendship_before_insert' and tgenabled<>'D')
    then raise exception 'AUDIT_MESSAGING_STAGE_FRIENDSHIP_CONTRACT_MISMATCH'; end if;
    return jsonb_build_object('status','PASS','alreadyApplied',installed_before,'ledgerCount',476,
      'registryCount',208,'fkCount',462,'deleteOrderCount',207);
  exception when others then
    get stacked diagnostics failure_message=message_text;
    return jsonb_build_object('status','FAIL','sqlstate',sqlstate,'guard',
      substring(failure_message from '^[A-Z0-9_]{8,120}'));
  end $audit_messaging_apply$;
  select pg_temp.audit_messaging_apply() as receipt;`;
}
