import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { captureCompatibility, recoveryCompatible, recoveryProcedureSha256, schemaArchiveSha256 } from './recovery-compatibility.mjs';
import { digest } from './common.mjs';

const schema = (key, version = '17.12', timestamp = '2026-12-18 01:00:00 UTC') => `--
-- PostgreSQL database dump
--

\\restrict ${key}

-- Dumped from database version ${version}
-- Dumped by pg_dump version ${version}
-- Started on ${timestamp}

SET statement_timeout = 0;
CREATE TABLE public.fixture (id uuid NOT NULL);
ALTER TABLE public.fixture OWNER TO postgres;
GRANT SELECT ON TABLE public.fixture TO backup_reader;
CREATE FUNCTION public.sample() RETURNS text LANGUAGE sql AS $body$
SELECT $literal$
\\restrict insideFunction
-- Dumped by pg_dump version 17.10
$literal$;
$body$;

-- Completed on ${timestamp}
-- PostgreSQL database dump complete

\\unrestrict ${key}
`;

test('the same archive schema ignores only outer pg_dump nonce/version/time boilerplate', () => {
  const first = schema('randomA');
  const later = schema('randomB', '17.13', '2026-12-20 02:03:04 UTC');
  assert.equal(schemaArchiveSha256(first), schemaArchiveSha256(later));
  for (const [before, after] of [['id uuid', 'id text'], ['OWNER TO postgres', 'OWNER TO other'],
    ['GRANT SELECT', 'GRANT ALL'], ['insideFunction', 'changedFunction'], ['17.10', '17.9']])
    assert.notEqual(schemaArchiveSha256(first), schemaArchiveSha256(first.replace(before, after)));
  assert.throws(() => schemaArchiveSha256(first.replace('\\unrestrict randomA', '\\unrestrict wrong')));
  assert.throws(() => schemaArchiveSha256('CREATE TABLE unsafe(id int);'));
});

test('capture compatibility requires schema, procedure, format, PostgreSQL major and recipient equality', () => {
  const procedureSha256 = digest('procedure');
  const value = captureCompatibility({ schemaSha256: schemaArchiveSha256(schema('key')), bootstrapSha256: digest('bootstrap'), procedureSha256,
    versions: { postgres: '17.12', pgDump: '17.13' }, encryptionKeyReference: 'age-sha256:' + digest('recipient') });
  assert(recoveryCompatible(value, structuredClone(value), procedureSha256));
  for (const change of [{ schemaSha256: digest('schema changed') }, { bootstrapSha256: digest('extension or role changed') }, { procedureSha256: digest('new procedure') },
    { encryptionKeyReference: 'age-sha256:' + digest('new key') }, { pgDumpMajor: 18 }, { exportScope: 'data-only' },
    { guessedCoverage: true }]) assert.equal(recoveryCompatible(value, { ...value, ...change }, procedureSha256), false);
  assert.equal(recoveryCompatible(value, value, digest('consumer changed')), false);
  assert.equal(recoveryCompatible(value, undefined, procedureSha256), false);
});

test('procedure fingerprint changes for recovery source but not unrelated application or documentation edits', async t => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'recovery-procedure-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const root = fileURLToPath(new URL('../../', import.meta.url));
  const names = ['backup-evidence', 'common', 'controls', 'custody', 'recovery-compatibility', 'recovery', 'restore'];
  await mkdir(path.join(directory, 'scripts/release-pipeline'), { recursive: true });
  for (const name of names) await writeFile(path.join(directory, 'scripts/release-pipeline/' + name + '.mjs'),
    await readFile(path.join(root, 'scripts/release-pipeline/' + name + '.mjs')));
  const original = await recoveryProcedureSha256(directory);
  await writeFile(path.join(directory, 'index.html'), '<title>Changed UI</title>');
  await writeFile(path.join(directory, 'README.md'), 'Changed instructions');
  assert.equal(await recoveryProcedureSha256(directory), original);
  await writeFile(path.join(directory, 'scripts/release-pipeline/restore.mjs'), '// Changed restoration procedure');
  assert.notEqual(await recoveryProcedureSha256(directory), original);
});
