import { demand } from './common.mjs';
import config from '../../config/release/environments.json' with { type: 'json' };

export const rollbackSource = '3c92c1543ed5c5cd247f782673e131eebedde6cb';
export const rollbackBundle = '48c24a371b583db724486e281768afe0dcf9c419aca9862716017004cc750d4f';

export async function runEnrollment({ command, env, manifest, previous, continuation, adapters, compatibility, checkpoint }) {
  demand(command === 'staging' && env.RELEASE_FIRST_ENROLLMENT === 'true' &&
    env.GITHUB_EVENT_NAME === 'workflow_dispatch' && env.GITHUB_RUN_ATTEMPT === '1' &&
    env.GITHUB_WORKFLOW_REF === config.repository.fullName + '/.github/workflows/deploy-staging.yml@refs/heads/main' &&
    env.GITHUB_SHA === manifest.source.commit && !previous && !continuation &&
    !env.RELEASE_CONTINUE_FROM_RUN && !env.RELEASE_CONTINUE_FROM_ATTEMPT,
    'ENROLLMENT_CONTEXT', 'Only a fresh first staging dispatch can prepare enrollment.');
  const preflight = await adapters.preflight('staging', manifest);
  const schema = await compatibility();
  demand(schema?.status === 'verified' && schema.environment === 'staging' && schema.sourceCommit === env.GITHUB_SHA &&
    schema.projectRef === config.environments.staging.supabase.projectRef, 'ENROLLMENT_SCHEMA', 'Require exact compatible schema.');
  const baseline = await adapters.enrollmentBaseline();
  demand(baseline === rollbackBundle, 'ENROLLMENT_BASELINE', 'Bootstrap rollback package differs.');
  await checkpoint({ rollbackSource, rollbackBundle, priorPublication: preflight.previousDeploymentId, schema });
  const web = await adapters.deployWeb('staging', manifest);
  const binding = enrollmentBinding({ ...await adapters.enrollmentObservation(manifest, web.deploymentId), web, manifest });
  demand((await compatibility()).actualCatalogSha256 === schema.actualCatalogSha256 &&
    await adapters.enrollmentBaseline() === baseline, 'ENROLLMENT_DRIFT', 'Staging changed during the build.');
  await adapters.installEnrollment(manifest, binding);
  return binding;
}

// Accept only observations from the release adapters. Never deserialize
// dispatch input as a deployment or take an origin from the operator.
export function enrollmentBinding({ project, deployment, web, manifest, now = Date.now() }) {
  const target = config.environments.staging.vercel;
  const commit = manifest?.source?.commit;
  demand(project?.id === target.projectId && project.accountId === target.teamId &&
    project.ssoProtection?.deploymentType === 'all' &&
    String(project.link?.repoId) === String(config.repository.id) &&
    deployment?.projectId === project.id && deployment.readyState === 'READY' &&
    deployment.readySubstate === 'STAGED' && deployment.autoAssignCustomDomains === false &&
    Array.isArray(deployment.alias) && deployment.alias.length === 0 &&
    deployment.target === target.target && /^dpl_[a-zA-Z0-9]+$/u.test(deployment.id) &&
    /^[a-f0-9]{40}$/u.test(commit) && deployment.gitSource?.sha === commit &&
    String(deployment.gitSource.repoId) === String(config.repository.id) &&
    web?.status === 'verified' && web.environment === 'staging' && web.published === false &&
    web.sourceCommit === commit && web.deploymentId === deployment.id &&
    web.origin === 'https://' + deployment.url &&
    /^https:\/\/econovaria-staging-clean-[a-z0-9]{9}-econovaria\.vercel\.app$/u.test(web.origin),
  'ENROLLMENT_DEPLOYMENT', 'Require the protected, unpublished clean staging deployment.');
  return { origin: web.origin, projectId: project.id, deploymentId: deployment.id, commit, expires: now + 3600000 };
}
