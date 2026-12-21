// Independent database custody. No release credentials or mutation adapter here.
import path from 'node:path';
import { appendFile } from 'node:fs/promises';
import { COMMIT, HASH, demand, loadJson, writeJson } from './common.mjs';
import { backupTitle } from './github.mjs';
import { assertMutationContext } from './configuration.mjs';

const enabled = (env, name) => env['BACKUP_' + name.toUpperCase() + '_ENABLED'] === 'true';

export function assertBackupContext(configuration, env, environment) {
  const workflow = configuration.repository.fullName + '/.github/workflows/database-backup.yml@refs/heads/main';
  demand(env.GITHUB_ACTIONS === 'true' && env.GITHUB_REPOSITORY === configuration.repository.fullName &&
    env.GITHUB_REF === 'refs/heads/main' && env.GITHUB_WORKFLOW_REF === workflow && COMMIT.test(env.GITHUB_SHA ?? ''),
  'CUSTODY_CONTEXT', 'Only the trusted database backup workflow on main may run this operation.');
  if (environment === undefined) {
    demand(env.GITHUB_EVENT_NAME === 'schedule' && env.BACKUP_SCHEDULE === configuration.recovery.healthSchedule,
      'BACKUP_HEALTH_CONTEXT', 'Expected the independent health schedule.');
    return;
  }
  demand(['production', 'staging'].includes(environment) &&
    ((env.GITHUB_EVENT_NAME === 'workflow_dispatch' && !env.BACKUP_SCHEDULE) ||
     (env.GITHUB_EVENT_NAME === 'schedule' && enabled(env, environment) &&
       env.BACKUP_SCHEDULE === configuration.environments[environment].backupSchedule)),
  'CUSTODY_CONTEXT', 'Unknown or disabled schedule or target mismatch.');
  assertMutationContext(environment, 'custody', env, configuration);
}

// Preserve the receipt's source binding without building application code or
// pretending that the source revision is a deployed release.
export function backupSource(commit) {
  demand(COMMIT.test(commit ?? ''), 'CUSTODY_SOURCE', 'Expected the exact backup source revision.');
  return { source: { commit }, id: 'backup-' + commit };
}

export function checkCustodyReceipt(receipt, origin, target, now = Date.now()) {
  const { run, artifact } = origin;
  const environment = target.githubEnvironment;
  const { projectRef } = target.supabase;
  const archive = receipt?.archive;
  demand(run.path === '.github/workflows/database-backup.yml' && run.head_branch === 'main' &&
    ['schedule', 'workflow_dispatch'].includes(run.event) && run.display_title === backupTitle(environment) &&
    run.status === 'completed' && run.conclusion === 'success' && artifact.workflow === run.path &&
    artifact.sourceCommit === run.head_sha && artifact.runId === run.id && artifact.runAttempt === run.run_attempt &&
    artifact.name === 'econovaria-database-custody-' + run.run_attempt &&
    receipt?.schemaVersion === 1 && receipt.kind === 'release-database-custody' && receipt.status === 'verified' &&
    receipt.environment === environment && receipt.sourceProjectRef === projectRef &&
    receipt.sourceCommit === run.head_sha && receipt.releaseId === backupSource(run.head_sha).id &&
    receipt.containsSecretValues === false && Date.parse(receipt.startedAt) <= Date.parse(receipt.completedAt) &&
    Date.parse(receipt.completedAt) <= now && receipt.exportScope === 'postgresql-custom-full-database' &&
    HASH.test(receipt.dumpSha256 ?? '') && HASH.test(archive?.sha256 ?? '') && receipt.backupId === archive.sha256 &&
    archive.format === 'encrypted-archive' && archive.storageClass === 'approved-immutable-off-platform' &&
    archive.readbackSha256 === archive.sha256 && Number.isSafeInteger(archive.sizeBytes) && archive.sizeBytes > 0 &&
    HASH.test(archive.objectVersion ?? '') && /^age-sha256:[a-f0-9]{64}$/u.test(archive.encryptionKeyReference ?? '') &&
    Date.parse(archive.retentionUntil) - Date.parse(receipt.completedAt) >= 29 * 86400000 &&
    archive.locationReference?.startsWith('s3://' + target.backupBucket + '/database/' + projectRef + '/') &&
    archive.locationReference.endsWith('-' + archive.sha256 + '.age') && !archive.locationReference.includes('..') &&
    Date.parse(archive.retentionUntil) > now && (environment !== 'staging' ||
      (receipt.backupReaderRole === target.supabase.backupReaderRole &&
       archive.policyReview?.method === 'manual-staging-environment-review' && archive.policyReview.automaticInspection === false)),
  'CONTROL_CUSTODY', 'The completed archive must come from this protected backup job and environment.');
}

export async function checkBackupHealth({ configuration, env, github, inputs, output, now = Date.now() }) {
  assertBackupContext(configuration, env);
  const observations = [];
  for (const environment of ['staging', 'production']) {
    if (!enabled(env, environment)) {
      observations.push({ environment, status: 'disabled' });
      continue;
    }
    try {
      const origin = await github.latestBackupAttempt(environment);
      if (!origin) {
        observations.push({ environment, status: 'missing' });
        continue;
      }
      const identity = { runId: origin.run.id, runAttempt: origin.run.run_attempt };
      if (origin.run.conclusion !== 'success') {
        observations.push({ environment, status: 'failed', ...identity, conclusion: origin.run.conclusion });
        continue;
      }
      const directory = path.join(inputs, environment);
      await github.download(origin, directory);
      const receipt = await loadJson(path.join(directory, 'database-custody.json'));
      checkCustodyReceipt(receipt, origin, configuration.environments[environment], now);
      const hours = (now - Date.parse(receipt.startedAt)) / 3600000;
      observations.push({ environment, status: hours > configuration.recovery.alertAfterHours ? 'stale' : 'current',
        ...identity, custody: 'verified', backup_age_hours: Number(hours.toFixed(2)) });
    } catch {
      // Fail the watchdog even if only one environment is unreadable. Never echo a provider error.
      observations.push({ environment, status: 'unverified' });
    }
  }
  const failed = observations.some(row => !['current', 'disabled'].includes(row.status));
  const status = failed ? 'failed' : observations.every(row => row.status === 'disabled') ? 'disabled' : 'current';
  const result = { status, observations, restore: 'not-assessed' };
  await writeJson(path.join(output, 'backup-health.json'), result);
  for (const row of observations) {
    let message = row.environment + ' backup ' + row.status;
    if (row.runId) {
      const detail = row.conclusion ?? ('custody verified, backup_age_hours ' + row.backup_age_hours);
      message += ` (run ${row.runId}, attempt ${row.runAttempt}, ${detail})`;
    }
    if (!['current', 'disabled'].includes(row.status)) console.error('::error::' + message);
    if (env.GITHUB_STEP_SUMMARY) await appendFile(env.GITHUB_STEP_SUMMARY, '- ' + message + '\n');
  }
  if (env.GITHUB_STEP_SUMMARY) await appendFile(env.GITHUB_STEP_SUMMARY, 'Independent restore verification was not assessed.\n');
  demand(!failed, 'BACKUP_HEALTH', 'An enabled environment failed its latest backup or custody verification.');
  return result;
}
