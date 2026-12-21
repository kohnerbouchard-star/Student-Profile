import path from 'node:path';
import { COMMIT, demand, digest, run } from './common.mjs';

const WORKFLOWS = Object.freeze({ staging: 'deploy-staging.yml', production: 'promote-production.yml', ci: 'release-pipeline-ci.yml', custody: 'database-backup.yml', controls: 'release-recovery.yml' });
const ARTIFACTS = Object.freeze({ staging: 'econovaria-staging-release', production: 'econovaria-production-release', ci: 'econovaria-release-database-reference', custody: 'econovaria-database-custody', controls: 'econovaria-release-controls' });
const RELEASE_JOBS = Object.freeze({
  staging: { job: 'Apply, deploy, and verify staging', source: 'Build immutable merged source candidate',
    step: 'Require same-source CI, apply forward migrations, deploy runtime, and accept staging' },
  production: { job: 'Approve and promote the staging-qualified source', source: 'Verify staging run provenance before accepting artifacts',
    step: 'Apply the accepted manifest and publish only after production verification' },
});

export function backupTitle(environment) {
  demand(['staging', 'production'].includes(environment), 'CUSTODY_TARGET', 'Unknown backup target.');
  return environment === 'staging'
    ? 'custody for staging · Confirm R2 all-object lock 30d+, r2.dev off and no custom domains before approval'
    : 'custody for production';
}

// Historical push records still participate in recovery and unresolved-attempt checks.
const STAGING_EVENTS = ['push', 'workflow_dispatch', 'workflow_run'];

function validateRunOrigin(runInfo, { configuration, kind, expectedCommit } = {}) {
  const repo = configuration.repository;
  demand(WORKFLOWS[kind], 'RUN_KIND', 'Unknown release workflow kind.');
  demand(runInfo?.repository?.id === repo.id && runInfo.repository.full_name === repo.fullName &&
    runInfo.head_repository?.id === repo.id && runInfo.head_repository.full_name === repo.fullName,
  'RUN_REPOSITORY', 'Evidence must originate from this repository, not a fork.');
  const allowedPaths = [`.github/workflows/${WORKFLOWS[kind]}`,
    ...(['staging', 'production'].includes(kind) ? ['.github/workflows/release-recovery.yml'] : [])];
  const events = kind === 'custody' ? ['schedule', 'workflow_dispatch'] :
    kind === 'controls' || runInfo.path === '.github/workflows/release-recovery.yml' ? ['workflow_dispatch'] :
    kind === 'staging' ? STAGING_EVENTS : ['push', 'workflow_dispatch'];
  demand(allowedPaths.includes(runInfo.path) && runInfo.head_branch === repo.defaultBranch &&
    events.includes(runInfo.event) && COMMIT.test(runInfo.head_sha ?? ''),
  'RUN_ORIGIN', 'Evidence must come from the reviewed main-branch workflow.');
  if (expectedCommit) demand(runInfo.head_sha === expectedCommit, 'RUN_SOURCE', 'Workflow source differs from the requested commit.');
  demand(Number.isSafeInteger(runInfo.id) && runInfo.id > 0 && Number.isSafeInteger(runInfo.run_attempt) && runInfo.run_attempt > 0,
    'RUN_IDENTITY', 'Workflow run identity is incomplete.');
  return runInfo;
}

export function validateTrustedRun(runInfo, { configuration, kind, allowFailure = false, expectedCommit } = {}) {
  validateRunOrigin(runInfo, { configuration, kind, expectedCommit });
  if (['controls', 'custody'].includes(kind)) demand(!allowFailure, 'RUN_CONCLUSION', 'Only successful evidence is admissible.');
  demand(runInfo.status === 'completed' && (runInfo.conclusion === 'success' ||
    (allowFailure && ['failure', 'cancelled', 'timed_out'].includes(runInfo.conclusion))),
  'RUN_CONCLUSION', 'Evidence workflow did not finish in the required state.');
  return runInfo;
}

// A protected job can acquire started_at while it still waits for a runner.
// Require GitHub's complete two-job staging layout and explicit non-assignment.
// Missing fields, unexpected jobs and any step evidence are not equivalent.
function unassignedStagingJob(runInfo, jobs, kind) {
  if (kind !== 'staging' || runInfo.path !== '.github/workflows/deploy-staging.yml' ||
    runInfo.head_branch !== 'main' || !STAGING_EVENTS.includes(runInfo.event) ||
    !Number.isSafeInteger(runInfo.id) || runInfo.id < 1 || !COMMIT.test(runInfo.head_sha ?? '') ||
    jobs.length !== 2 || !Number.isSafeInteger(runInfo.run_attempt) || runInfo.run_attempt < 1 ||
    !jobs.every(job => Number.isSafeInteger(job.id) && job.id > 0 && job.run_attempt === runInfo.run_attempt &&
      job.run_id === runInfo.id && job.head_sha === runInfo.head_sha)) return null;
  const source = jobs.find(job => job.name === RELEASE_JOBS.staging.source);
  const target = jobs.find(job => job.name === RELEASE_JOBS.staging.job);
  if (source?.status !== 'completed' || source.conclusion !== 'success' || !target || target.id === source.id ||
    !Array.isArray(target.steps) || target.steps.length !== 0) return null;
  // On supersession GitHub can serialize the four empty runner fields as
  // 0/'', rather than the nulls returned while waiting. Never combine shapes.
  const blank = ['runner_id', 'runner_name', 'runner_group_id', 'runner_group_name'].every(key => target[key] === null);
  // Both exact titles occur in staging history, before and after the R2 reminder.
  const title = 'Staging candidate ' + runInfo.head_sha;
  const terminalBlank = target.status === 'completed' && target.runner_id === 0 && target.runner_group_id === 0 &&
    target.runner_name === '' && target.runner_group_name === '' && target.head_branch === 'main' &&
    (target.workflow_name === title || target.workflow_name === title + ' · Review R2 lock and private domains before approval') &&
    Array.isArray(target.labels) && target.labels.length === 1 && target.labels[0] === 'ubuntu-24.04' &&
    Date.parse(target.created_at) <= Date.parse(target.started_at);
  if (!blank && !terminalBlank) return null;
  if (target.started_at !== null && !Number.isFinite(Date.parse(target.started_at))) return null;
  if (target.status === 'completed') {
    const end = Date.parse(target.completed_at);
    if (!['cancelled', 'failure'].includes(target.conclusion) || target.conclusion !== runInfo.conclusion ||
      runInfo.status !== 'completed' || !Number.isFinite(end) ||
      (target.started_at !== null && end < Date.parse(target.started_at))) return null;
  } else if (!['pending', 'queued', 'waiting'].includes(target.status) ||
    !['pending', 'queued', 'waiting', 'in_progress'].includes(runInfo.status) ||
    target.conclusion !== null || target.completed_at !== null || runInfo.conclusion !== null) return null;
  return target;
}

/** Require authenticated evidence that the release command never ran.
 * A missing artifact by itself never establishes that fact. */
export function releaseAttemptActivity(runInfo, jobs, kind) {
  demand(RELEASE_JOBS[kind] && Array.isArray(jobs), 'HISTORY_JOBS', 'Release attempt jobs are unavailable.');
  for (const job of jobs) demand(job.run_id === runInfo.id && job.head_sha === runInfo.head_sha &&
    (job.run_attempt === undefined || job.run_attempt === runInfo.run_attempt),
  'HISTORY_JOB_IDENTITY', 'Release job belongs to another workflow run attempt.');
  const recovery = runInfo.path === '.github/workflows/release-recovery.yml';
  const jobName = recovery ? `Approve compatible ${kind} runtime recovery` : RELEASE_JOBS[kind].job;
  const stepName = recovery ? 'Require compatible predecessor and preserve the live schema' : RELEASE_JOBS[kind].step;
  const matching = jobs.filter(job => job.name === jobName);
  demand(matching.length <= 1, 'HISTORY_JOBS', 'Release attempt has ambiguous mutation jobs.');
  const job = matching[0];
  if (!job) {
    const sourceName = recovery ? 'Verify predecessor and current release provenance' : RELEASE_JOBS[kind].source;
    const source = jobs.find(item => item.name === sourceName);
    // No mutation job exists yet, or its prerequisite failed before it could
    // start. Unknown completed job layouts remain uncertain and fail closed.
    if (source && (source.status !== 'completed' || ['failure', 'cancelled', 'timed_out', 'skipped'].includes(source.conclusion)))
      return { state: 'not_started' };
    if (['queued', 'pending', 'requested', 'waiting'].includes(runInfo.status) && jobs.length === 0) return { state: 'not_started' };
    return { state: 'unknown' };
  }
  if (job.status === 'completed' && job.conclusion === 'skipped') return { state: 'not_started' };
  const steps = Array.isArray(job.steps) ? job.steps.filter(step => step.name === stepName) : [];
  demand(steps.length <= 1, 'HISTORY_JOBS', 'Release attempt has ambiguous mutation steps.');
  const step = steps[0];
  if (step?.status === 'completed' && step.conclusion === 'skipped') return { state: 'not_started' };
  if (step && ['queued', 'pending'].includes(step.status) && !step.started_at) return { state: 'not_started' };
  if (!step && kind === 'staging' && !recovery) {
    const unassigned = unassignedStagingJob(runInfo, jobs, kind);
    if (unassigned && (unassigned.conclusion === null || unassigned.conclusion === 'cancelled'))
      return { state: 'not_started' };
  } else if (!step && ['queued', 'pending', 'waiting'].includes(job.status) && !job.started_at) return { state: 'not_started' };
  const started = Date.parse(step?.started_at);
  const completed = Date.parse(step?.completed_at);
  if (!Number.isFinite(started)) return { state: 'unknown' };
  return { state: 'started', startedAt: started,
    completedAt: Number.isFinite(completed) && completed >= started ? completed : null };
}

export function selectTrustedArtifact(artifacts, { runInfo, kind, now = Date.now() }) {
  const expectedName = `${ARTIFACTS[kind]}-${runInfo.run_attempt}`;
  const matches = artifacts.filter(artifact => artifact.name === expectedName);
  demand(matches.length === 1, 'ARTIFACT_AMBIGUOUS', 'Exactly one immutable release artifact is required.');
  const artifact = matches[0];
  demand(Number.isSafeInteger(artifact.id) && artifact.id > 0 && artifact.expired === false &&
    Date.parse(artifact.expires_at) > now && artifact.size_in_bytes > 0 &&
    /^sha256:[a-f0-9]{64}$/u.test(artifact.digest ?? ''),
  'ARTIFACT_INVALID', 'Release artifact is absent, expired, empty, or lacks a SHA-256 digest.');
  const origin = artifact.workflow_run;
  demand(origin?.id === runInfo.id && origin.head_sha === runInfo.head_sha &&
    origin.repository_id === runInfo.repository.id && origin.head_repository_id === runInfo.repository.id,
  'ARTIFACT_ORIGIN', 'Artifact belongs to another source or workflow run.');
  return { id: artifact.id, name: artifact.name, digest: artifact.digest, sizeBytes: artifact.size_in_bytes,
    runId: runInfo.id, runAttempt: runInfo.run_attempt, workflow: runInfo.path,
    sourceCommit: runInfo.head_sha, conclusion: runInfo.conclusion, createdAt: artifact.created_at };
}

export function qualificationBinding(evidence) {
  const { runId, runAttempt, sourceCommit, id, digest: artifactDigest } = evidence.artifact;
  return digest({ runId, runAttempt, sourceCommit, id, artifactDigest });
}

export async function qualifyStagingCandidate(github, configuration, env) {
  const { fullName, defaultBranch } = configuration.repository;
  demand(env.GITHUB_REPOSITORY === fullName && env.GITHUB_REF === 'refs/heads/' + defaultBranch &&
    env.GITHUB_WORKFLOW_REF === fullName + '/.github/workflows/deploy-staging.yml@refs/heads/' + defaultBranch &&
    ['workflow_run', 'workflow_dispatch'].includes(env.GITHUB_EVENT_NAME) && COMMIT.test(env.GITHUB_SHA ?? ''),
  'QUALIFICATION_CONTEXT', 'Expected the main Deploy Staging workflow.');
  const evidence = await github.qualification(env.GITHUB_SHA);
  if (env.GITHUB_EVENT_NAME === 'workflow_run') {
    demand(evidence.run.event === 'push' && String(evidence.run.id) === env.RELEASE_TRIGGER_CI_ID &&
      String(evidence.run.run_attempt) === env.RELEASE_TRIGGER_CI_ATTEMPT,
    'QUALIFICATION_TRIGGER', 'Automatic staging requires the latest successful main push run and attempt.');
  }
  const main = await github.api('/commits/' + defaultBranch);
  demand(main.sha === env.GITHUB_SHA, 'QUALIFICATION_SUPERSEDED', 'Main has advanced since the staging request.');
  return evidence;
}

export function createGitHub({ configuration, token, fetchImpl = globalThis.fetch, execute = run,
  now = Date.now }) {
  const repo = configuration.repository.fullName;
  const prefix = `/repos/${repo}`;
  async function api(suffix) {
    demand(typeof token === 'string' && token.length > 0, 'GITHUB_TOKEN', 'GH_TOKEN is required to verify release evidence.');
    demand(suffix.startsWith('/') && !suffix.split(/[/?]/u).includes('..') && !suffix.includes('\\'), 'GITHUB_PATH', 'Invalid GitHub resource.');
    const response = await fetchImpl(`https://api.github.com${prefix}${suffix}`, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' },
      redirect: 'error', signal: AbortSignal.timeout(30000),
    });
    demand(response.ok, 'GITHUB_READ', `GitHub evidence request failed (${response.status}).`);
    const text = await response.text();
    demand(Buffer.byteLength(text) <= 16 * 1024 * 1024, 'GITHUB_SIZE', 'GitHub evidence exceeded the size limit.');
    return JSON.parse(text);
  }
  async function pages(suffix, field) {
    const items = [];
    for (let page = 1; page <= 20; page++) {
      const result = await api(`${suffix}${suffix.includes('?') ? '&' : '?'}per_page=100&page=${page}`);
      demand(Array.isArray(result[field]), 'GITHUB_SHAPE', 'GitHub returned an unexpected collection.');
      items.push(...result[field]);
      if (result[field].length < 100) {
        demand(!Number.isSafeInteger(result.total_count) || items.length >= result.total_count,
          'GITHUB_PAGINATION', 'GitHub evidence collection was truncated; incomplete release history cannot authorize mutation.');
        return items;
      }
    }
    throw new Error('GitHub collection exceeded the bounded pagination limit.');
  }
  async function assertMerged(commit) {
    demand(COMMIT.test(commit ?? ''), 'SOURCE_SHA', 'Merged source must be an immutable commit.');
    const comparison = await api(`/compare/${commit}...${configuration.repository.defaultBranch}`);
    demand(['ahead', 'identical'].includes(comparison.status) && comparison.merge_base_commit?.sha === commit,
      'SOURCE_NOT_MERGED', 'Candidate is not an ancestor of the current main branch.');
  }
  async function assertAncestor(ancestor, descendant) {
    demand(COMMIT.test(ancestor ?? '') && COMMIT.test(descendant ?? ''), 'SOURCE_SHA', 'Continuation ancestry requires exact immutable commits.');
    const comparison = await api(`/compare/${ancestor}...${descendant}`);
    demand(['ahead', 'identical'].includes(comparison.status) && comparison.merge_base_commit?.sha === ancestor,
      'CONTINUATION_SOURCE_ANCESTRY', 'A continuation must retain the failed source as an ancestor.');
  }
  async function verifyRun({ runId, runAttempt, kind, allowFailure = false, expectedCommit }) {
    demand(/^\d+$/u.test(String(runId)) && Number.isSafeInteger(Number(runId)) && Number(runId) > 0,
      'RUN_ID', 'A numeric workflow run ID is required.');
    if (runAttempt !== undefined) demand(/^\d+$/u.test(String(runAttempt)) && Number.isSafeInteger(Number(runAttempt)) && Number(runAttempt) > 0,
      'RUN_ATTEMPT', 'A positive workflow run attempt is required.');
    const suffix = runAttempt === undefined ? '' : `/attempts/${runAttempt}`;
    const runInfo = validateTrustedRun(await api(`/actions/runs/${runId}${suffix}`), { configuration, kind, allowFailure, expectedCommit });
    demand(runInfo.id === Number(runId) && (runAttempt === undefined || runInfo.run_attempt === Number(runAttempt)),
      'RUN_IDENTITY', 'GitHub returned a different workflow run attempt.');
    await assertMerged(runInfo.head_sha);
    const artifacts = await pages(`/actions/runs/${runId}/artifacts`, 'artifacts');
    return { run: runInfo, artifact: selectTrustedArtifact(artifacts, { runInfo, kind, now: now() }) };
  }
  async function download(evidence, directory) {
    // gh's maintained ZIP extractor handles the download. Caller authenticates
    // origin and exact artifact name/ID before any bytes can become source input.
    const rechecked = await verifyRun({ runId: evidence.artifact.runId,
      runAttempt: evidence.artifact.runAttempt,
      kind: Object.keys(ARTIFACTS).find(kind => `${ARTIFACTS[kind]}-${evidence.artifact.runAttempt}` === evidence.artifact.name),
      allowFailure: evidence.run.conclusion !== 'success' });
    demand(rechecked.artifact.id === evidence.artifact.id && rechecked.artifact.digest === evidence.artifact.digest,
      'ARTIFACT_CHANGED', 'The selected immutable evidence artifact changed.');
    await execute('gh', ['run', 'download', String(evidence.artifact.runId), '--repo', repo,
      '--name', evidence.artifact.name, '--dir', path.resolve(directory)],
    { env: { ...process.env, GH_TOKEN: token }, timeoutMs: 120000 });
  }
  // Review history belongs to the run, not a specific attempt. A rejection
  // can identify the sole protected job only if there has never been a rerun.
  // Re-read the run after the review to catch a concurrent rerun.
  async function rejectedStagingJob(runInfo, jobs, kind, latestAttempt) {
    if (runInfo.run_attempt !== 1 || latestAttempt.run_attempt !== 1 || runInfo.conclusion !== 'failure') return false;
    const job = unassignedStagingJob(runInfo, jobs, kind);
    if (!job) return false;
    const reviews = await api(`/actions/runs/${runInfo.id}/approvals`);
    if (!Array.isArray(reviews) || reviews.length !== 1) return false;
    const [review] = reviews;
    const environment = review?.environments?.[0];
    if (review?.state !== 'rejected' || !Number.isSafeInteger(review.user?.id) || review.user.id < 1 ||
      !Array.isArray(review.environments) || review.environments.length !== 1 || environment?.name !== 'staging' ||
      !Number.isSafeInteger(environment.id) || environment.id < 1 ||
      (review.run_id !== undefined && review.run_id !== runInfo.id) ||
      (review.job_id !== undefined && review.job_id !== job.id) ||
      (review.run_attempt !== undefined && review.run_attempt !== runInfo.run_attempt)) return false;
    const latest = validateRunOrigin(await api(`/actions/runs/${runInfo.id}`), { configuration, kind });
    return ['id', 'run_attempt', 'path', 'event', 'head_sha', 'status', 'conclusion']
      .every(key => latest[key] === runInfo[key]);
  }
  /** Enumerate every attempt that can affect the target, including prior
   * attempts of the current run. Run IDs are not chronological after reruns.
   * Active runs are inspected first; completed runs are ordered by their last
   * update so the caller may stop at a fully authenticated qualified boundary. */
  async function* releaseAttempts(kind, { currentRunId, currentRunAttempt }) {
    demand(RELEASE_JOBS[kind], 'RUN_KIND', 'Unknown deployed environment.');
    demand(/^\d+$/u.test(String(currentRunId)) && Number.isSafeInteger(Number(currentRunId)) && Number(currentRunId) > 0 &&
      /^\d+$/u.test(String(currentRunAttempt)) && Number.isSafeInteger(Number(currentRunAttempt)) && Number(currentRunAttempt) > 0,
    'HISTORY_CURRENT_RUN', 'The protected workflow run and attempt are required to inspect release history.');
    const current = validateRunOrigin(await api(`/actions/runs/${currentRunId}`), { configuration, kind });
    demand(current.id === Number(currentRunId) && current.run_attempt === Number(currentRunAttempt) &&
      current.path === `.github/workflows/${WORKFLOWS[kind]}` && current.status !== 'completed',
    'HISTORY_CURRENT_RUN', 'The active workflow attempt does not match this normal release.');
    // Filter locally: GitHub caps filtered workflow-run searches at 1,000
    // results, which could hide a recent rerun of a much older run ID.
    const normal = await pages(`/actions/workflows/${WORKFLOWS[kind]}/runs`, 'workflow_runs');
    const recoveries = await pages('/actions/workflows/release-recovery.yml/runs', 'workflow_runs');
    const runs = new Map([...normal, ...recoveries, current]
      .filter(item => item.head_branch === configuration.repository.defaultBranch).map(item => [item.id, item]));
    const ordered = [...runs.values()].map(item => {
      validateRunOrigin(item, { configuration, kind });
      const updatedAt = Date.parse(item.updated_at);
      demand(Number.isFinite(updatedAt) && updatedAt <= now() + 1000, 'HISTORY_TIME', 'Release history has an invalid update time.');
      return { item, updatedAt };
    }).sort((left, right) => Number(left.item.status === 'completed') - Number(right.item.status === 'completed') ||
      right.updatedAt - left.updatedAt || right.item.id - left.item.id);
    for (const { item: latestAttempt, updatedAt: historyUpperBound } of ordered) {
      demand(latestAttempt.run_attempt <= 100, 'HISTORY_LIMIT', 'Release run exceeds the bounded attempt history; inspect it before another release.');
      let artifacts;
      for (let attempt = latestAttempt.run_attempt; attempt >= 1; attempt--) {
        if (latestAttempt.id === current.id && attempt === current.run_attempt) continue;
        // Yield the timestamp boundary before fetching old jobs or expired
        // artifacts. A successful, authenticated newer release resolves older
        // completed history, while active runs must always be inspected.
        const record = { historyUpperBound, mayStillRun: latestAttempt.status !== 'completed',
          runId: latestAttempt.id, runAttempt: attempt };
        record.inspect = async () => {
          const runInfo = validateRunOrigin(await api(`/actions/runs/${latestAttempt.id}/attempts/${attempt}`), { configuration, kind });
          demand(runInfo.id === latestAttempt.id && runInfo.run_attempt === attempt,
            'RUN_IDENTITY', 'GitHub returned another release history attempt.');
          const updatedAt = Date.parse(runInfo.updated_at);
          demand(Number.isFinite(updatedAt) && updatedAt <= historyUpperBound + 1000,
            'HISTORY_CHANGED', 'Release history changed while being inspected; retry after the active operation finishes.');
          const jobs = await pages(`/actions/runs/${runInfo.id}/attempts/${attempt}/jobs`, 'jobs');
          let activity = releaseAttemptActivity(runInfo, jobs, kind);
          if (activity.state === 'unknown' && await rejectedStagingJob(runInfo, jobs, kind, latestAttempt))
            activity = { state: 'not_started' };
          const result = { run: runInfo, activity, endedAt: runInfo.status === 'completed' ? activity.completedAt ?? updatedAt : null };
          if (activity.state === 'not_started' || runInfo.status !== 'completed') return result;
          artifacts ??= await pages(`/actions/runs/${runInfo.id}/artifacts`, 'artifacts');
          try { result.artifact = selectTrustedArtifact(artifacts, { runInfo, kind, now: now() }); }
          catch (error) { result.artifactError = error.code ?? 'ARTIFACT_INVALID'; }
          return result;
        };
        yield record;
      }
    }
  }
  // A release runner never waits on an unfinished CI runner. Recheck once
  // after approval so supersession or a fresh attempt requires a new review.
  async function qualification(commit) {
    await assertMerged(commit);
    const runs = await pages(`/actions/workflows/${WORKFLOWS.ci}/runs?head_sha=${commit}&branch=main`, 'workflow_runs');
    const latest = runs.filter(item => ['push', 'workflow_dispatch'].includes(item.event) && item.head_sha === commit)
      .sort((a, b) => b.id - a.id || b.run_attempt - a.run_attempt)[0];
    demand(latest?.status === 'completed', 'QUALIFICATION_PENDING', 'Finish release CI for this source before dispatching a release.');
    demand(latest.conclusion === 'success', 'QUALIFICATION_FAILED', 'Exact-source release CI failed or was cancelled; rerun that source before releasing.');
    const evidence = await verifyRun({ runId: latest.id, kind: 'ci', expectedCommit: commit });
    demand(evidence.run.run_attempt === latest.run_attempt, 'QUALIFICATION_CHANGED', 'The selected CI attempt changed during verification.');
    return evidence;
  }
  async function latest(kind) {
    demand(['staging', 'production'].includes(kind), 'RUN_KIND', 'Unknown deployed environment.');
    const runs = await pages(`/actions/workflows/${WORKFLOWS[kind]}/runs?branch=main&status=success`, 'workflow_runs');
    const recoveries = await pages('/actions/workflows/release-recovery.yml/runs?branch=main&status=success', 'workflow_runs');
    const events = kind === 'staging' ? STAGING_EVENTS : ['push', 'workflow_dispatch'];
    const eligible = [...runs, ...recoveries].filter(item => events.includes(item.event)).sort((a, b) => b.id - a.id);
    for (const candidate of eligible) {
      const artifacts = await pages(`/actions/runs/${candidate.id}/artifacts`, 'artifacts');
      if (artifacts.some(item => item.name === `${ARTIFACTS[kind]}-${candidate.run_attempt}`))
        return await verifyRun({ runId: candidate.id, kind });
    }
    return null;
  }
  async function backupCandidate(environment, status) {
    const title = backupTitle(environment);
    const cutoff = encodeURIComponent('>=' + new Date(now() - 3 * 86400000).toISOString());
    const runs = await pages(`/actions/workflows/${WORKFLOWS.custody}/runs?branch=main&status=${status}&created=${cutoff}`, 'workflow_runs');
    const matches = runs.filter(item => item.display_title === title);
    // Reruns can finish after higher run IDs. Never let an invalid timestamp hide a failure.
    for (const item of matches) {
      const updated = Date.parse(item.updated_at);
      demand(Number.isFinite(updated) && updated <= now() + 1000, 'HISTORY_TIME', 'Invalid backup workflow update time.');
    }
    matches.sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at));
    const [latest] = matches;
    demand(!matches.some(item => Date.parse(item.updated_at) === Date.parse(latest.updated_at) && item.conclusion !== latest.conclusion),
      'HISTORY_TIME', 'Conflicting backup outcomes have the same update time.');
    return latest;
  }
  async function verifiedBackup(candidate) {
    validateTrustedRun(candidate, { configuration, kind: 'custody' });
    return verifyRun({ kind: 'custody', runId: candidate.id, runAttempt: candidate.run_attempt, expectedCommit: candidate.head_sha });
  }
  // The release consumer may only select an authenticated successful capture.
  async function latestBackup(environment) {
    const candidate = await backupCandidate(environment, 'success');
    return candidate ? verifiedBackup(candidate) : null;
  }
  // Health must surface a newer failure even when an earlier backup is still fresh.
  // Failed attempts are diagnostic only. Never request their artifacts or allowFailure.
  async function latestBackupAttempt(environment) {
    const candidate = await backupCandidate(environment, 'completed');
    if (!candidate) return null;
    if (candidate.conclusion === 'success') return verifiedBackup(candidate);
    validateRunOrigin(candidate, { configuration, kind: 'custody' });
    demand(candidate.status === 'completed' && ['failure', 'cancelled', 'timed_out', 'action_required'].includes(candidate.conclusion),
      'RUN_CONCLUSION', 'Unknown backup attempt outcome.');
    const attempt = validateRunOrigin(await api(`/actions/runs/${candidate.id}/attempts/${candidate.run_attempt}`),
      { configuration, kind: 'custody', expectedCommit: candidate.head_sha });
    demand(['id', 'run_attempt', 'event', 'display_title', 'status', 'conclusion'].every(key => attempt[key] === candidate[key]),
      'RUN_IDENTITY', 'Backup attempt changed during inspection.');
    return { run: attempt };
  }
  async function controls(commit, environment, { purpose = 'exact', maxAgeMs = 2 * 86400000 } = {}) {
    demand(['staging', 'production'].includes(environment) && (COMMIT.test(commit ?? '') ||
      (commit === undefined && environment === 'production')), 'RUN_SOURCE', 'Only production recovery points permit independent source selection.');
    demand(['exact', 'periodic'].includes(purpose) && (purpose !== 'periodic' || (environment === 'production' && commit === undefined)) &&
      Number.isSafeInteger(maxAgeMs) && maxAgeMs > 0 && maxAgeMs <= 30 * 86400000,
    'CONTROL_PURPOSE', 'Periodic qualification lookup is bounded and production-only.');
    const titles = new Set([purpose === 'periodic' ? 'restore qualification for production' : 'controls for ' + environment]);
    if (environment === 'staging') titles.add('controls for staging · Confirm R2 all-object lock 30d+, r2.dev off and no custom domains before approval');
    const filter = commit ? 'head_sha=' + commit : 'created=' + encodeURIComponent('>=' + new Date(now() - maxAgeMs).toISOString());
    const runs = await pages(`/actions/workflows/${WORKFLOWS.controls}/runs?${filter}&branch=main&status=success`, 'workflow_runs');
    for (const candidate of runs.filter(item => (!commit || item.head_sha === commit) && item.event === 'workflow_dispatch' &&
      titles.has(item.display_title)).sort((a, b) => b.id - a.id)) {
      const runInfo = validateTrustedRun(candidate, { configuration, kind: 'controls', expectedCommit: commit });
      const artifacts = await pages(`/actions/runs/${candidate.id}/artifacts`, 'artifacts');
      if (artifacts.some(item => item.name === `${ARTIFACTS.controls}-${runInfo.run_attempt}`))
        return { run: runInfo, artifact: selectTrustedArtifact(artifacts, { runInfo, kind: 'controls', now: now() }) };
    }
    return null;
  }
  return { api, assertMerged, assertAncestor, verifyRun, download, qualification, latest, controls, latestBackup, latestBackupAttempt, releaseAttempts };
}
