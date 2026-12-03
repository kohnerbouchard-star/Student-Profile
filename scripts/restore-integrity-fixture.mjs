#!/usr/bin/env node
// Explicit local-only single-user fixture. No sockets, connection URLs or existing databases.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const [binArgument, libraryArgument] = process.argv.slice(2);
assert(binArgument && process.argv.length <= 4, 'Usage: node scripts/restore-integrity-fixture.mjs /absolute/pg17/bin [absolute/library/directory]');
const bin = realpathSync(binArgument);
assert(bin.startsWith('/'), 'Absolute binary directory required');
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^PG|^(?:DATABASE_URL|SUPABASE_|STAGING_DATABASE_URL|PRODUCTION_DATABASE_URL)/u.test(key)));
if (libraryArgument) env.LD_LIBRARY_PATH = realpathSync(libraryArgument);
const engine = execFileSync(join(bin, 'postgres'), ['--version'], { env, encoding: 'utf8' }).trim();
assert.match(engine, /^postgres \(PostgreSQL\) 17\./u);
const version = execFileSync(join(bin, 'psql'), ['--version'], { env, encoding: 'utf8' }).trim();
assert.match(version, /17\./u);
const source = readFileSync(join(root, 'scripts/restore-integrity-checks.sql'), 'utf8');
const schema = readFileSync(join(root, 'scripts/restore-integrity-fixture.schema.sql'), 'utf8');
// Public pre-repair source snapshot; hash-locked so shallow CI needs no Git metadata.
const baseline = readFileSync(join(root, 'scripts/restore-integrity-fixture.baseline.sql'), 'utf8');
assert.equal(createHash('sha256').update(baseline).digest('hex'), '3fea767b2d0b01c19e4c88f422eab078393f517fcc7d66a2409759e9bcf1995e', 'Historical baseline drift');
const base = mkdtempSync(join(tmpdir(), 'pr731-restore-'));
chmodSync(base, 0o700);
const data = join(base, 'data');
const tests = [];
const uuid = value => `00000000-0000-4000-8000-${String(value).padStart(12, '0')}`;
const g1 = uuid(1), g2 = uuid(2), p1 = uuid(11), p2 = uuid(12), missing = uuid(999);
const owned = [
  ['ledger_entries', 'ledgerMissingPlayers'], ['account_balances', 'balanceMissingPlayers'],
  ['inventory_holdings', 'inventoryMissingPlayers'], ['player_contract_progress', 'contractProgressMissingPlayers'],
  ['stock_holdings', 'stockHoldingsMissingPlayers'], ['stock_orders', 'stockOrdersMissingPlayers'],
];
const tables = ['game_sessions', 'players', ...owned.map(([name]) => name), 'notifications', 'fixture_sentinel'];
function command(name, args, options = {}) {
  return spawnSync(join(bin, name), args, { env, encoding: 'utf8', timeout: 15000, maxBuffer: 1024 * 1024, ...options });
}
function sql(text, user = 'fixture_owner', database = 'restore_fixture') {
  assert(['fixture_owner', 'fixture_reader'].includes(user));
  assert(['restore_fixture', 'postgres'].includes(database));
  const prefix = user === 'fixture_reader' ? 'set role fixture_reader;\n\n' : '';
  const result = command('postgres', ['--single', '-D', data, '-j', '-c', 'exit_on_error=on',
    '-c', 'log_error_verbosity=verbose', '-c', 'statement_timeout=5000', database], { input: prefix + text + '\n\n' });
  // PostgreSQL's documented single-user output contains developer-style values.
  // Every result used here is scalar text or JSON from these fixed fixture queries.
  const values = result.stdout.split('\n').flatMap(line => {
    const match = line.match(/^\s+\d+: .+ = "(.*)"\t\(typeid = /u);
    return match ? [match[1]] : [];
  });
  return { ...result, stdout: values.join('\n') };
}
function accepted(text, user, database) {
  const result = sql(text, user, database);
  assert.equal(result.status, 0, result.stderr);
  return result.stdout.trim();
}
function seed() {
  accepted(`truncate ${tables.map(name => 'public.' + name).join(',')};
    insert into public.game_sessions values ('${g1}'),('${g2}');
    insert into public.players values ('${p1}','${g1}'),('${p2}','${g2}');
    ${owned.map(([name], i) => `insert into public.${name} values ('${uuid(100 + i)}','${g1}','${p1}'),('${uuid(200 + i)}','${g2}','${p2}');`).join('\n')}
    insert into public.ledger_entries values ('${uuid(500)}','${g1}',null);
    insert into public.notifications values ('${uuid(301)}','${g1}'),('${uuid(302)}','${g2}');`);
}
function snapshot() {
  return accepted(`select md5(jsonb_build_object(${tables.flatMap(name => [`'${name}'`, `(select coalesce(jsonb_agg(to_jsonb(t) order by t.id),'[]'::jsonb) from public.${name} t)`]).join(',')})::text);`);
}
function inspect(text = source, user = 'fixture_reader') {
  const before = snapshot();
  const result = sql(text, user);
  assert.equal(snapshot(), before, 'Inspection changed permanent fixture data');
  return result;
}
function records(text = source, user) {
  const result = inspect(text, user);
  assert.equal(result.status, 0, result.stderr);
  return result.stdout.split('\n').filter(line => line.startsWith('{')).map(line => JSON.parse(line));
}
function integrity(text = source) {
  return records(text).find(row => row.recordType === 'canonicalIntegrity');
}
function test(name, run) { run(); tests.push(name); }
try {
  const initialized = command('initdb', ['-D', data, '-U', 'fixture_owner', '-A', 'trust', '--no-locale', '--encoding=UTF8']);
  assert.equal(initialized.status, 0, initialized.stderr);
  writeFileSync(join(data, 'postgresql.conf'), "listen_addresses = ''\nshared_buffers = '16MB'\nfsync = off\njit = off\n");
  accepted('create database restore_fixture;', 'fixture_owner', 'postgres');
  const binding = JSON.parse(accepted("select json_build_object('data',current_setting('data_directory'),'listen',current_setting('listen_addresses'),'local',inet_server_addr() is null);"));
  assert.deepEqual(binding, { data, listen: '', local: true });
  accepted(schema);
  accepted("insert into supabase_migrations.schema_migrations values ('20260101000000'),('20260102000000');");
  seed();
  test('baseline rejects obsolete relation names', () => {
    const result = inspect(baseline);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /42P01/u);
  });
  test('healthy canonical two-game projection passes without legacy aliases', () => {
    const result = records();
    assert.equal(result.length, 4);
    assert.equal(result[3].recordType, 'canonicalRelationNames');
    assert.equal(result[3].inventoryHoldingsPresent, true);
    assert.equal(result[3].stockHoldingsPresent, true);
    assert.equal(result[3].stockOrdersPresent, true);
    assert.equal(result[0].migrationCount, 2);
    assert.equal(result[1].inventoryHoldings, 2);
    assert.equal(result[1].stockHoldings, 2);
    assert.equal(result[1].stockOrders, 2);
    assert.equal(result[2].passed, true);
    for (const [key, value] of Object.entries(result[2])) if (key.endsWith('MissingPlayers') || key.endsWith('MissingGames')) assert.equal(value, 0);
  });
  for (const [table, key] of owned) {
    for (const [label, player] of [['missing-player', missing], ['wrong-game-player', p2]]) {
      test(`${table} rejects ${label}`, () => {
        seed();
        accepted(`update public.${table} set player_id='${player}' where game_session_id='${g1}' and player_id is not null;`);
        const result = integrity();
        assert.equal(result[key], 1);
        assert.equal(result.passed, false);
      });
    }
  }
  for (const [table, key] of [['ledger_entries', 'ledgerMissingGames'], ['account_balances', 'balanceMissingGames'], ['notifications', 'notificationsMissingGames']]) {
    test(`${table} rejects missing game`, () => {
      seed();
      accepted(`update public.${table} set game_session_id='${missing}' where game_session_id='${g1}';`);
      const result = integrity();
      assert(result[key] > 0);
      assert.equal(result.passed, false);
    });
  }
  test('negative control: id-only ownership join misses wrong-game corruption', () => {
    seed();
    accepted(`update public.account_balances set player_id='${p2}' where game_session_id='${g1}';`);
    const control = source.replace(/and player_row\.game_session_id = \w+\.game_session_id/gu, '');
    assert.notEqual(control, source);
    assert.equal(integrity(control).passed, true);
    assert.equal(integrity().passed, false);
  });
  test('actual transaction is read-only and repeatable-read', () => {
    seed();
    const probe = source.replace(/commit;\s*$/u, "select json_build_object('recordType','transactionProbe','readOnly',current_setting('transaction_read_only'),'isolation',current_setting('transaction_isolation')); commit;");
    assert.notEqual(probe, source);
    const result = records(probe).find(row => row.recordType === 'transactionProbe');
    assert.equal(result.readOnly, 'on');
    assert.equal(result.isolation, 'repeatable read');
  });
  test('read-only transaction rejects a permanent write even as fixture owner', () => {
    const probe = source.replace(/commit;\s*$/u, 'insert into public.fixture_sentinel values (1); commit;');
    assert.notEqual(probe, source);
    const result = inspect(probe, 'fixture_owner');
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /25006/u);
    assert.equal(accepted('select count(*) from public.fixture_sentinel;'), '0');
    const control = probe.replace('repeatable read read only', 'repeatable read read write').replace(/commit;\s*$/u, 'rollback;');
    assert.notEqual(control, probe);
    assert.equal(inspect(control, 'fixture_owner').status, 0);
  });
  console.log(JSON.stringify({ status: 'PASS', scope: 'synthetic-disposable-query-fixture', engine, cases: tests.length, tests,
    sourceSha256: createHash('sha256').update(source).digest('hex'), schemaSha256: createHash('sha256').update(schema).digest('hex'),
    transport: 'native-postgresql-single-user-no-sockets', tcpListening: false, originalBranchUpdated: false, hostedModified: false,
    canonicalMigrationReplay: false, releaseQualified: false, productionCertificate: false }, null, 2));
} finally {
  rmSync(base, { recursive: true, force: true });
}
