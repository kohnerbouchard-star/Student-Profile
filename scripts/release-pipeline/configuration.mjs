import path from 'node:path';
import { bucketFor } from './custody.mjs';
import { demand, digest, loadJson } from './common.mjs';

const IDENTITY = Object.freeze({
  staging: ['hyagywlfurjjscsfxhkr', 'prj_QPRd2543XxG322QQPc0ldpZ4egNY'],
  production: ['cgiukdjwicykrmtkhudh', 'prj_xdyYj6NclqUD8XwTrXX6ueXJseV9'],
});

export function validateConfiguration(configuration) {
  demand(configuration?.schemaVersion === 1, 'CONFIG_SCHEMA', 'Unsupported release configuration.');
  demand(configuration.repository?.fullName === 'kohnerbouchard-star/Student-Profile' &&
    configuration.repository.id === 1264495890 && configuration.repository.defaultBranch === 'main',
  'CONFIG_REPOSITORY', 'Release repository identity changed.');
  const { recovery } = configuration;
  demand(Number.isSafeInteger(recovery?.maxAgeMs) && recovery.maxAgeMs > 0 && recovery.maxAgeMs <= 86400000 &&
    Number.isSafeInteger(recovery.restoreQualificationMaxAgeMs) &&
    recovery.restoreQualificationMaxAgeMs >= recovery.maxAgeMs && recovery.restoreQualificationMaxAgeMs <= 30 * 86400000 &&
    recovery.alertAfterHours === 30 && recovery.healthSchedule === '31 * * * *',
  'CONFIG_BACKUP', 'Backup freshness must respect the reviewed recovery and monitoring limits.');
  for (const [name, [projectRef, projectId]] of Object.entries(IDENTITY)) {
    const target = configuration.environments?.[name];
    demand(target?.supabase?.projectRef === projectRef && target.supabase.url === `https://${projectRef}.supabase.co` &&
      target.vercel?.projectId === projectId && target.githubEnvironment === name,
    'CONFIG_TARGET', `The ${name} release target is not the reviewed environment.`);
    demand(name === 'staging' ? ['disposable', 'preserve'].includes(target.dataPolicy) : target.dataPolicy === 'preserve',
      'CONFIG_DATA_POLICY', 'Only explicitly disposable staging may omit its ordinary database recovery prerequisite.');
    bucketFor(name, target);
    demand(target.backupSchedule === (name === 'staging' ? '17 1 * * *' : '43 2 * * *'),
      'CONFIG_BACKUP', 'The protected backup schedule must select the reviewed environment.');
    const policy = target.maintenance;
    demand(policy?.durableCheckpointRequired === true && policy.externalInventoryRequired === true &&
      policy.cronJobs?.length > 0 && policy.cronJobs.every(job => job.required === true && job.schedule &&
        /^[a-f0-9]{64}$/u.test(job.commandSha256)), 'CONFIG_MAINTENANCE', 'Pinned schedules and independent checkpoints required.');
    demand(name === 'staging'
      ? policy.cronProfile === 'staging-disabled-v1' && policy.cronJobs.length === 7 &&
        new Set(policy.cronJobs.map(job => job.jobName)).size === 7 &&
        policy.cronJobs.some(job => job.jobName === 'econovaria-game-data-purge-scheduler-v1' && job.migration === '20260920081400') &&
        policy.externalCallers.includes('edge-game-data-purger') && policy.leaseChecks.includes('purger')
      : policy.cronProfile === undefined, 'CONFIG_CRON_PROFILE', 'Invalid staging-only scheduler policy.');
    demand(target.vercel.teamId === 'team_PRsNkw4DHrGsUHl6ikKw2XyJ' && target.vercel.target === 'production',
      'CONFIG_VERCEL', 'Vercel account and deployment target must match the reviewed configuration.');
  }
  demand(configuration.environments.staging.vercel.mode === 'api' &&
    configuration.environments.production.vercel.mode === 'api' &&
    !configuration.environments.production.vercel.branch &&
    configuration.environments.production.vercel.canonicalOrigin === 'https://www.econovaria.com',
  'CONFIG_PUBLICATION', 'Publication ownership changed.');
  demand(configuration.qualification?.workflow === 'release-pipeline-ci.yml' &&
    configuration.qualification.referenceArtifact === 'econovaria-release-database-reference',
  'CONFIG_QUALIFICATION', 'Qualification authority changed.');
  for (const name of ['timeoutMs', 'pollIntervalMs', 'receiptMaxAgeMs']) {
    demand(Number.isSafeInteger(configuration.qualification[name]) && configuration.qualification[name] > 0,
      'CONFIG_TIMEOUT', 'Qualification limits must be positive bounded integers.');
  }
  demand(configuration.qualification.timeoutMs <= 3600000 && configuration.qualification.pollIntervalMs <= 30000 &&
    configuration.qualification.receiptMaxAgeMs <= 7 * 86400000, 'CONFIG_TIMEOUT', 'Qualification limits exceed supported bounds.');
  return configuration;
}
export async function loadConfiguration(root) {
  const configuration = validateConfiguration(await loadJson(path.join(root, 'config/release/environments.json')));
  return { configuration, sha256: digest(configuration) };
}
export function assertMutationContext(environment, operation, env, configuration) {
  demand(env.GITHUB_ACTIONS === 'true' && env.GITHUB_REPOSITORY === configuration.repository.fullName &&
    env.RELEASE_ENVIRONMENT === environment && env.RELEASE_OPERATION === operation,
  'MUTATION_CONTEXT', 'Hosted changes require the matching protected release workflow and environment.');
  demand(env.GITHUB_REF === 'refs/heads/main', 'MUTATION_REF', 'Release workflows must run from main.');
  if (env.SUPABASE_PROJECT_REF) demand(env.SUPABASE_PROJECT_REF === configuration.environments[environment].supabase.projectRef,
    'MUTATION_TARGET', 'The supplied project ref differs from central configuration.');
}
