import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import configuration from '../../config/release/environments.json' with { type: 'json' };
import { digest, loadJson, writeJson } from './common.mjs';
import { assertBackupContext, backupSource, checkBackupHealth } from './backup-evidence.mjs';
import { backupTitle, createGitHub, validateTrustedRun } from './github.mjs';
import { main } from './cli.mjs';

const now = Date.parse('2026-12-16T05:00:00Z');
const date = hours => new Date(now + hours * 3600000).toISOString();
const commit = '1'.repeat(40);
const repository = { id: configuration.repository.id, full_name: configuration.repository.fullName };
const workflow = '.github/workflows/database-backup.yml';
const context = { GITHUB_ACTIONS: 'true', GITHUB_REPOSITORY: repository.full_name, GITHUB_REF: 'refs/heads/main',
  GITHUB_SHA: commit, GITHUB_WORKFLOW_REF: repository.full_name + '/' + workflow + '@refs/heads/main',
  GITHUB_EVENT_NAME: 'schedule', BACKUP_SCHEDULE: configuration.recovery.healthSchedule };
const target = configuration.environments.staging;
const run = { id: 4, run_attempt: 2, repository, head_repository: repository, path: workflow, head_branch: 'main',
  head_sha: commit, event: 'schedule', display_title: backupTitle('staging'), updated_at: date(-1),
  status: 'completed', conclusion: 'success' };
const artifact = { id: 5, name: 'econovaria-database-custody-2', digest: 'sha256:' + digest('artifact'),
  expired: false, size_in_bytes: 2090, created_at: date(-1), expires_at: date(600),
  workflow_run: { id: 4, head_sha: commit, repository_id: repository.id, head_repository_id: repository.id } };
const sha = digest('encrypted');
const receipt = { schemaVersion: 1, kind: 'release-database-custody', status: 'verified', environment: 'staging',
  backupId: sha, sourceCommit: commit, releaseId: backupSource(commit).id, sourceProjectRef: target.supabase.projectRef,
  backupReaderRole: target.supabase.backupReaderRole, startedAt: date(-2), completedAt: date(-1),
  exportScope: 'postgresql-custom-full-database', dumpSha256: digest('plain'), containsSecretValues: false,
  archive: { sha256: sha, readbackSha256: sha, format: 'encrypted-archive', storageClass: 'approved-immutable-off-platform',
    policyReview: { method: 'manual-staging-environment-review', automaticInspection: false },
    locationReference: 's3://' + target.backupBucket + '/database/' + target.supabase.projectRef + '/id-' + sha + '.age',
    encryptionKeyReference: 'age-sha256:' + digest('recipient'), objectVersion: digest('object'),
    sizeBytes: 2048, retentionUntil: date(719) } };

test('one protected context admits only the scheduled target or manual main, independent of app CI', async t => {
  const output = await mkdtemp(path.join(os.tmpdir(), 'backup-'));
  t.after(() => rm(output, { recursive: true, force: true }));
  for (const environment of ['staging', 'production']) {
    const enabled = 'BACKUP_' + environment.toUpperCase() + '_ENABLED';
    const scheduled = { ...context, RELEASE_OPERATION: 'custody', RELEASE_ENVIRONMENT: environment,
      BACKUP_SCHEDULE: configuration.environments[environment].backupSchedule, [enabled]: 'true' };
    assertBackupContext(configuration, scheduled, environment);
    assertBackupContext(configuration, { ...scheduled, GITHUB_EVENT_NAME: 'workflow_dispatch',
      BACKUP_SCHEDULE: '', [enabled]: '' }, environment);
    for (const change of [{ [enabled]: 'false' }, { GITHUB_EVENT_NAME: 'push' }, { RELEASE_OPERATION: 'controls' },
      { GITHUB_REF: 'refs/heads/feature' }, { GITHUB_EVENT_NAME: 'workflow_dispatch' }, { GITHUB_REPOSITORY: 'fork' },
      { BACKUP_SCHEDULE: context.BACKUP_SCHEDULE }, { GITHUB_WORKFLOW_REF: context.GITHUB_WORKFLOW_REF.replace('database-backup', 'release-recovery') },
      { RELEASE_ENVIRONMENT: 'other' }, { SUPABASE_PROJECT_REF: 'wrong' }]) {
      await assert.rejects(main(['custody', '--environment', environment, '--output', output], {
        ...scheduled, ...change, RUNNER_TEMP: output }), err => /^(CUSTODY_CONTEXT|MUTATION_CONTEXT|MUTATION_TARGET)$/.test(err.code));
    }
  }
  await assert.rejects(readFile(path.join(output, 'database-custody.json')), { code: 'ENOENT' });
  const result = await main(['backup-health', '--output', output], { ...context, RUNNER_TEMP: output });
  assert.equal(result.status, 'disabled');
  await assert.rejects(main(['backup-health', '--output', output], { ...context, GITHUB_EVENT_NAME: 'workflow_dispatch',
    RUNNER_TEMP: output }), { code: 'BACKUP_HEALTH_CONTEXT' });
});

test('custody event and attempt cannot be borrowed from controls, CI, a fork or an incomplete run', () => {
  for (const event of ['workflow_dispatch', 'schedule'])
    validateTrustedRun({ ...run, event }, { configuration, kind: 'custody' });
  for (const change of [{ path: '.github/workflows/release-recovery.yml' }, { event: 'push' }, { head_repository: {} },
    { head_branch: 'feature' }, { conclusion: 'failure' }, { run_attempt: 0 }])
    assert.throws(() => validateTrustedRun({ ...run, ...change }, { configuration, kind: 'custody' }));
  assert.throws(() => validateTrustedRun({ ...run, path: '.github/workflows/release-recovery.yml' }, { configuration, kind: 'controls' }));
  assert.throws(() => validateTrustedRun(run, { configuration, kind: 'custody', allowFailure: true }));
});

test('watchdog reads the actual successful attempt and fails closed on stale, missed, substituted or partial backups', async t => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'health-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const summary = path.join(directory, 'summary');
  const env = { ...context, BACKUP_STAGING_ENABLED: 'true', GITHUB_STEP_SUMMARY: summary };
  const check = async ({ record = receipt, runs = [run], proof = artifact } = {}) => {
    const github = createGitHub({ configuration, token: 'fixture', now: () => now, fetchImpl: async url => {
      if (url.includes('/database-backup.yml/runs?')) return Response.json({ workflow_runs: [
        { ...run, display_title: 'backup health', updated_at: date(0) },
        { ...run, display_title: backupTitle('production'), updated_at: date(0) }, ...runs] });
      if (url.endsWith('/runs/4/attempts/2')) return Response.json(run);
      if (url.includes('/compare/' + commit + '...main')) return Response.json({ status: 'identical', merge_base_commit: { sha: commit } });
      if (url.includes('/runs/4/artifacts?')) return Response.json({ artifacts: [proof] });
      assert.fail(url);
    }, execute: async (tool, args) => {
      assert.equal(tool, 'gh');
      assert.equal(args[args.indexOf('--name') + 1], artifact.name);
      await writeJson(path.join(args.at(-1), 'database-custody.json'), record);
    } });
    return checkBackupHealth({ configuration, env, github, inputs: directory, output: directory, now });
  };
  assert.equal((await check()).observations[0].backup_age_hours, 2);
  for (const [changes, expected] of [[{ runs: [] }, 'missing'], [{ record: { ...receipt, startedAt: date(-31) } }, 'stale'],
    [{ record: { ...receipt, environment: 'production' } }, 'unverified'], [{ record: { ...receipt, status: 'running' } }, 'unverified'],
    [{ proof: { ...artifact, expired: true } }, 'unverified'], [{ proof: { ...artifact, name: 'econovaria-database-custody-1' } }, 'unverified'],
    [{ record: { ...receipt, archive: { ...receipt.archive, readbackSha256: digest('altered') } } }, 'unverified']]) {
    await assert.rejects(check(changes), { code: 'BACKUP_HEALTH' });
    const { observations } = await loadJson(path.join(directory, 'backup-health.json'));
    assert.equal(observations[0].status, expected);
    assert.equal(observations[1].status, 'disabled');
  }
  assert.match(await readFile(summary, 'utf8'), /staging backup stale/);
});
