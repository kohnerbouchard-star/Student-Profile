import { demand } from './common.mjs';
import config from '../../config/release/environments.json' with { type: 'json' };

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
