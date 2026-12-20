import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { hash } from './common.mjs';
import { recoveryBootstrapSql, schemaArchiveSha256 } from './recovery-compatibility.mjs';

// Test-only qualification of real PostgreSQL archive output. It accepts no
// database URL, exports only generated fixture data and opens no TCP listener.
// No encryption key, live credential or release operation is involved.
export function runNativeArchiveChecks({ binaryDirectory = process.env.RELEASE_PG_BIN,
  shareDirectory = process.env.RELEASE_PG_SHARE } = {}) {
  if (!binaryDirectory) {
    const found = spawnSync('pg_config', ['--bindir'], { encoding: 'utf8', timeout: 5000 });
    if (found.status === 0) binaryDirectory = found.stdout.trim();
  }
  const commands = ['postgres', 'initdb', 'pg_ctl', 'psql', 'pg_dump', 'pg_restore'];
  assert(binaryDirectory && path.isAbsolute(binaryDirectory) &&
    commands.every(name => existsSync(path.join(binaryDirectory, name))),
  'PostgreSQL 17 server and client tools are required; set RELEASE_PG_BIN.');
  const directory = mkdtempSync(path.join(os.tmpdir(), 'release-archive-native-'));
  const data = path.join(directory, 'database');
  const passwordFile = path.join(directory, 'empty-password-file');
  writeFileSync(passwordFile, '', { mode: 0o600 });
  // Do not inherit libpq settings, service files, database URLs or credentials.
  const env = { PATH: `${binaryDirectory}:/usr/bin:/bin`, LANG: 'C', LC_ALL: 'C',
    PGHOST: directory, PGPORT: '55441', PGDATABASE: 'postgres', PGUSER: 'archive_fixture',
    PGPASSFILE: passwordFile, PGCONNECT_TIMEOUT: '5', PGOPTIONS: '-c search_path=pg_catalog',
    ...(process.env.LD_LIBRARY_PATH ? { LD_LIBRARY_PATH: process.env.LD_LIBRARY_PATH } : {}) };
  const execute = (name, args, { allowFailure = false } = {}) => {
    assert(commands.includes(name), 'Unexpected native archive tool.');
    const result = spawnSync(path.join(binaryDirectory, name), args,
      { env, encoding: 'utf8', timeout: 60000, maxBuffer: 16 * 1024 * 1024 });
    if (!allowFailure) assert(result.status === 0 && !result.error,
      `${name} failed in the disposable archive fixture: ${String(result.stderr ?? '').trim().slice(0, 2000)}`);
    return result;
  };
  const connection = ['--host', directory, '--port', env.PGPORT, '--username', env.PGUSER, '--no-password'];
  const sql = statement => execute('psql', [...connection, '--dbname', 'postgres', '-XqAt',
    '--set', 'ON_ERROR_STOP=1', '--command', statement]).stdout.trim();
  const checks = [];
  let startAttempted = false;
  try {
    const initArgs = ['-D', data, '-A', 'trust', '-U', env.PGUSER, '--no-locale', '-E', 'UTF8'];
    if (shareDirectory) initArgs.push('-L', shareDirectory);
    execute('initdb', initArgs);
    // pg_ctl passes its server options through a shell. The generated temporary
    // path must be safe to quote, and no caller-supplied connection option exists.
    assert(/^\/[A-Za-z0-9/_.-]+$/u.test(directory), 'Unsafe native fixture directory.');
    startAttempted = true;
    execute('pg_ctl', ['-D', data, '-l', path.join(directory, 'server.log'), '-t', '20', '-w',
      '-o', `-k '${directory}' -p ${env.PGPORT} -c listen_addresses='' -c unix_socket_permissions=0700`, 'start']);
    const engine = sql('SHOW server_version');
    assert.match(engine, /^17\./u, 'Native archive qualification requires PostgreSQL 17.');
    for (const name of ['pg_dump', 'pg_restore']) assert.match(execute(name, ['--version']).stdout, /\) 17\./u);
    assert.equal(sql("SELECT current_setting('listen_addresses') = '' AND inet_server_addr() IS NULL"), 't',
      'The fixture must use a private Unix socket with no TCP listener.');

    sql(`CREATE ROLE archive_reader NOLOGIN; CREATE ROLE archive_member NOLOGIN;
      CREATE TABLE public.archive_fixture(id integer PRIMARY KEY, note text NOT NULL);
      INSERT INTO public.archive_fixture VALUES (1, 'synthetic first row');`);
    const bootstrap = sql(recoveryBootstrapSql);
    assert.match(bootstrap, /^[a-f0-9]{64}$/u);
    let sequence = 0;
    const capture = () => {
      const archive = path.join(directory, `capture-${++sequence}.dump`);
      execute('pg_dump', [...connection, '--dbname', 'postgres', '--format=custom', '--file', archive]);
      return { archive, digest: hash(readFileSync(archive)) };
    };
    const schema = archive => {
      const file = path.join(directory, `schema-${++sequence}.sql`);
      execute('pg_restore', ['--schema-only', '--file', file, archive]);
      const text = readFileSync(file, 'utf8');
      return { text, digest: schemaArchiveSha256(text) };
    };
    const initial = capture();
    const initialSchema = schema(initial.archive);
    const repeatedSchema = schema(initial.archive);
    assert.equal(repeatedSchema.digest, initialSchema.digest);
    const nonce = text => /^\\restrict ([A-Za-z0-9]+)$/mu.exec(text)?.[1];
    const restrictionNonceObserved = Boolean(nonce(initialSchema.text));
    if (restrictionNonceObserved) assert.notEqual(nonce(initialSchema.text), nonce(repeatedSchema.text),
      'The real repeated export must exercise distinct generated restriction keys.');
    assert.equal(schema(capture().archive).digest, initialSchema.digest);
    checks.push('actual custom archives retain the same schema fingerprint across repeated exports and generated restriction keys');

    sql("INSERT INTO public.archive_fixture VALUES (2, 'synthetic later row'); UPDATE public.archive_fixture SET note='synthetic changed row' WHERE id=1;");
    const changedRows = capture();
    assert.notEqual(changedRows.digest, initial.digest);
    assert.equal(schema(changedRows.archive).digest, initialSchema.digest);
    assert.equal(sql(recoveryBootstrapSql), bootstrap);
    checks.push('row changes alter archive bytes while preserving schema and bootstrap fingerprints');

    sql('ALTER TABLE public.archive_fixture ADD COLUMN label text;');
    const changedSchema = schema(capture().archive).digest;
    assert.notEqual(changedSchema, initialSchema.digest);
    sql('GRANT SELECT ON TABLE public.archive_fixture TO archive_reader;');
    assert.notEqual(schema(capture().archive).digest, changedSchema);
    checks.push('actual schema and object ACL changes invalidate schema compatibility');

    for (const [label, change] of [
      ['role attributes', 'ALTER ROLE archive_member NOINHERIT'],
      ['role membership', 'GRANT archive_reader TO archive_member'],
      // Only this disposable cluster is modified. This catalog perturbation
      // checks version sensitivity without depending on optional extensions.
      ['extension versions', "UPDATE pg_extension SET extversion=extversion || '-archive-fixture' WHERE extname='plpgsql'"],
    ]) {
      const changed = sql(`BEGIN; ${change}; ${recoveryBootstrapSql}; ROLLBACK;`);
      assert.match(changed, /^[a-f0-9]{64}$/u);
      assert.notEqual(changed, bootstrap, `${label} must invalidate bootstrap compatibility.`);
      assert.equal(sql(recoveryBootstrapSql), bootstrap, `${label} fixture must roll back completely.`);
    }
    checks.push('actual extension-version, role-attribute and membership changes invalidate bootstrap compatibility');

    return { schemaVersion: 1, kind: 'native-archive-format-test', status: 'passed', engine,
      mode: 'disposable-unix-socket', checks, restrictionNonceObserved,
      archiveRestoreExecuted: false, liveBackupVerified: false, hostedTargetsModified: false };
  } finally {
    if (startAttempted) {
      const stopped = execute('pg_ctl', ['-D', data, '-t', '20', '-w', '-m', 'immediate', 'stop'], { allowFailure: true });
      if (stopped.status !== 0) assert.equal(execute('pg_ctl', ['-D', data, 'status'], { allowFailure: true }).status, 3,
        'Cannot confirm disposal of the native archive fixture; its temporary directory is retained.');
    }
    rmSync(directory, { recursive: true, force: true });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try { console.log(JSON.stringify(runNativeArchiveChecks(), null, 2)); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
