#!/usr/bin/env node
import { appendFile, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { demand, digest, loadJson, run, writeJson } from './common.mjs';
import { assertMutationContext, loadConfiguration } from './configuration.mjs';
import { buildManifest, validateManifest, verifyManifestSource } from './manifest.mjs';
import { discoverMigrations, planMigrations } from './migrations.mjs';
import { createGitHub } from './github.mjs';
import { createAdapters } from './adapters.mjs';
import { validateControlArtifact } from './recovery.mjs';
import { preflightAcceptance, verifyAcceptance } from './acceptance.mjs';
import { executeRelease } from './orchestrator.mjs';
import { newReceipt, PHASES, receiptSummary, sealReceipt, validateReceipt } from './receipts.mjs';
import { verifySchemaReference } from './schema.mjs';
import { compareSchemaSnapshots } from './schema-compare.mjs';
import { auditWorkflowInventory } from './workflow-inventory.mjs';

const COMMANDS = Object.freeze({
  validate: ['output'], candidate: ['source', 'output'],
  staging: ['candidate', 'output'], production: ['candidate-run', 'candidate', 'staging-receipt', 'output'],
  'verify-run': ['run-id', 'kind', 'allow-incomplete', 'output'],
  verify: ['environment', 'candidate', 'output'],
  recover: ['environment', 'candidate-run', 'candidate', 'current-receipt', 'output'],
});
export function parseArguments(argv) {
  const [command, ...args] = argv;
  demand(Object.hasOwn(COMMANDS, command), 'COMMAND', `Command must be one of: ${Object.keys(COMMANDS).join(', ')}.`);
  const options = {};
  for (let index = 0; index < args.length; index += 2) {
    const flag = args[index]; const key = flag?.slice(2); const value = args[index + 1];
    demand(flag?.startsWith('--') && COMMANDS[command].includes(key) && !Object.hasOwn(options, key) &&
      value && !value.startsWith('--'), 'ARGUMENT', 'Unknown, duplicate, or incomplete command argument.');
    options[key] = value;
  }
  demand(options.output, 'OUTPUT', '--output is required for durable evidence.');
  return { command, options };
}
const required = (options, key) => { demand(options[key], 'ARGUMENT', `--${key} is required.`); return options[key]; };

export async function validateSource(root) {
  const { configuration } = await loadConfiguration(root);
  const inventory = auditWorkflowInventory({ root });
  const migrations = discoverMigrations(root);
  const vercel = await loadJson(path.join(root, 'vercel.json'));
  demand(vercel.git?.deploymentEnabled === false && !vercel.alias, 'PUBLICATION_BYPASS',
    'Automatic Git deployments and source-level domain aliases must be absent; only the canonical provider promotion may publish.');
  const retired = await loadJson(path.join(root, 'config/release/retired-code.json'));
  for (const { path: file, sha256 } of retired.files) {
    demand(/^[a-f0-9]{64}$/u.test(sha256), 'RETIRED_DIGEST', 'Retired source provenance is incomplete.');
    demand(!path.isAbsolute(file) && !file.split('/').includes('..'), 'RETIRED_PATH', 'Invalid retired source path.');
    try { await readFile(path.join(root, file)); demand(false, 'RETIRED_RELEASE_CODE', 'An executable historical release path was restored.'); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
  return { status: 'verified', scope: 'source-only', hostedReleaseVerified: false,
    configurationSha256: digest(configuration), migrationCount: migrations.length,
    workflowCount: inventory.workflowCount, retiredWorkflowCount: inventory.retiredWorkflowCount, retiredCodeCount: retired.files.length };
}

/** Only ordinary artifacts from the canonical recovery workflow may supply
 * custody/control evidence. No source-SHA JSON file or assertion secret is used.
 * The producer requires real backup/ingress infrastructure; absence is reported. */
async function operationalEvidence(github, manifest, environment, directory) {
  const origin = await github.controls(manifest.source.commit);
  if (!origin) return {};
  await github.download(origin, directory);
  const value = await loadJson(path.join(directory, `${environment}.json`));
  const { configuration } = await loadConfiguration(process.cwd());
  return validateControlArtifact(value, { manifest, environment, projectRef: configuration.environments[environment].supabase.projectRef,
    configuration, origin });
}

async function authenticatedArtifact(github, origin, directory, { configuration, kind, allowIncomplete = false, checkAge = true }) {
  await github.download(origin, directory);
  const manifest = validateManifest(await loadJson(path.join(directory, 'manifest.json')));
  const receipt = await loadJson(path.join(directory, 'receipt.json'));
  demand(digest(manifest.repository) === digest(configuration.repository), 'MANIFEST_REPOSITORY', 'Release evidence belongs to another repository.');
  if (origin.run.path === '.github/workflows/deploy-staging.yml') demand(manifest.source.commit === origin.run.head_sha, 'STAGING_SOURCE', 'Staging run and candidate source differ.');
  await github.assertMerged(manifest.source.commit);
  validateReceipt(receipt, { manifest, environment: kind, configuration, runId: origin.run.id,
    runAttempt: origin.run.run_attempt, requireComplete: !allowIncomplete, checkAge });
  demand(receipt.operation === (origin.run.path === '.github/workflows/release-recovery.yml' ? 'recover' : kind),
    'RECEIPT_OPERATION', 'Release evidence was produced by another operation.');
  return { manifest, receipt, origin };
}

/** An incomplete attempt is harmless only when its authenticated checkpoint
 * proves it stopped before every mutation phase. In particular, a running
 * maintenance/database/origins checkpoint can precede the catch handler that
 * would add the worker hold or commit-uncertainty flags. */
export function receiptStoppedBeforeMutation(receipt) {
  return ['running', 'failed'].includes(receipt.status) && ['qualification', 'preflight', 'recovery'].includes(receipt.phase) &&
    ['databaseWriteAttempted', 'databaseApplied', 'databaseCommitUncertain', 'published', 'workersResumed']
      .every(flag => receipt[flag] === false) &&
    ['runtimeMutationAttempted', 'recoveryRequired'].every(flag => receipt[flag] === undefined || receipt[flag] === false) &&
    !receipt.maintenanceHold && !receipt.originAdmission &&
    PHASES.slice(PHASES.indexOf('maintenance')).every(phase => receipt.steps?.[phase]?.status === 'pending');
}

/** Return the last authenticated qualified state only after newer failed,
 * cancelled, interrupted, or active attempts have been accounted for. The
 * environment job lock surrounds this entire read and the subsequent release. */
export async function resolveReleaseHistory({ github, configuration, environment, directory, currentRunId, currentRunAttempt }) {
  let previous = null;
  const uncertain = [];
  let inspected = 0;
  for await (const pending of github.releaseAttempts(environment, { currentRunId, currentRunAttempt })) {
    const boundary = previous ? Date.parse(previous.receipt.completedAt) : -Infinity;
    if (!pending.mayStillRun && pending.historyUpperBound + 1000 < boundary) break;
    const attempt = await pending.inspect();
    inspected++;
    if (attempt.activity.state === 'not_started') continue;
    if (attempt.run.status === 'completed' && attempt.endedAt + 1000 < boundary) continue;
    const identity = { runId: attempt.run.id, runAttempt: attempt.run.run_attempt,
      endedAt: attempt.endedAt, active: attempt.run.status !== 'completed' };
    if (identity.active) {
      uncertain.push({ ...identity, reason: 'ACTIVE_OPERATION' });
      continue;
    }
    if (!attempt.artifact) {
      uncertain.push({ ...identity, reason: attempt.artifactError ?? 'MISSING_MUTATION_EVIDENCE' });
      continue;
    }
    try {
      const complete = attempt.run.conclusion === 'success';
      const evidence = await authenticatedArtifact(github, attempt,
        path.join(directory, `${attempt.run.id}-${attempt.run.run_attempt}`),
        { configuration, kind: environment, allowIncomplete: !complete, checkAge: false });
      const started = Date.parse(evidence.receipt.startedAt);
      demand(Number.isFinite(started) && started <= attempt.endedAt + 1000 &&
        (attempt.activity.startedAt === undefined || started >= attempt.activity.startedAt - 1000),
      'HISTORY_RECEIPT_TIME', 'Receipt does not belong to the execution interval of this attempt.');
      if (complete) {
        const completed = Date.parse(evidence.receipt.completedAt);
        demand(completed >= started && completed <= attempt.endedAt + 1000,
          'HISTORY_RECEIPT_TIME', 'Qualified receipt lies outside its workflow attempt.');
        if (!previous || completed > Date.parse(previous.receipt.completedAt)) previous = evidence;
      } else if (!receiptStoppedBeforeMutation(evidence.receipt)) {
        uncertain.push({ ...identity, reason: 'UNRESOLVED_MUTATION', phase: evidence.receipt.phase,
          sourceCommit: evidence.manifest.source.commit, receiptSha256: evidence.receipt.receiptSha256 });
      }
    } catch (error) {
      uncertain.push({ ...identity, reason: /^[A-Z_0-9]+$/u.test(error.code ?? '') ? error.code : 'UNREADABLE_MUTATION_EVIDENCE' });
    }
  }
  const boundary = previous ? Date.parse(previous.receipt.completedAt) : -Infinity;
  const unresolved = uncertain.filter(item => item.active || !Number.isFinite(item.endedAt) || item.endedAt + 1000 >= boundary);
  if (unresolved.length) {
    const error = Object.assign(new Error(`Normal ${environment} release is blocked by unresolved run ${unresolved[0].runId}, attempt ${unresolved[0].runAttempt}. Recover the authenticated prior state or implement a qualified forward correction that preserves the original hold; a fresh release cannot discard it.`),
      { code: 'RELEASE_HISTORY_UNRESOLVED', history: { status: 'blocked', environment, unresolved, inspected } });
    throw error;
  }
  return { previous, history: { status: 'verified', environment, inspected,
    qualifiedRunId: previous?.origin.run.id ?? null, qualifiedRunAttempt: previous?.origin.run.run_attempt ?? null } };
}

async function nativeReference(github, manifest, directory) {
  const qualification = await github.qualification(manifest.source.commit);
  await github.download(qualification, directory);
  const reference = { schema: await loadJson(path.join(directory, 'schema.json')),
    catalog: await loadJson(path.join(directory, 'catalog.json')), source: await loadJson(path.join(directory, 'source.json')) };
  demand(Number(reference.source.runAttempt) === qualification.run.run_attempt, 'REFERENCE_ATTEMPT', 'Native reference belongs to a different CI attempt.');
  return { qualification, reference, referenceRunId: String(qualification.run.id) };
}

export async function main(argv = process.argv.slice(2), env = process.env) {
  const { command, options } = parseArguments(argv);
  const root = process.cwd(); const output = path.resolve(options.output);
  const { configuration } = await loadConfiguration(root);
  if (command === 'validate') {
    const result = await validateSource(root); await writeJson(path.join(output, 'validation.json'), result); return result;
  }
  if (command === 'candidate') {
    await validateSource(root);
    const manifest = await buildManifest({ root, source: required(options, 'source') });
    await writeJson(path.join(output, 'manifest.json'), manifest);
    return { status: 'validated', releaseId: manifest.id, hostedReleaseVerified: false };
  }
  const github = createGitHub({ configuration, token: env.GH_TOKEN,
    onProgress: value => console.log(JSON.stringify(value)) });
  // Upstream archives are working inputs, never nested into the next release
  // artifact. This prevents recursive receipt growth and accidental republishing.
  const inputs = await mkdtemp(path.join(env.RUNNER_TEMP || os.tmpdir(), 'econovaria-release-inputs-'));
  if (command === 'verify-run') {
    const kind = required(options, 'kind'); const allowIncomplete = options['allow-incomplete'] === 'true';
    demand(options['allow-incomplete'] === undefined || allowIncomplete, 'ARGUMENT', '--allow-incomplete only accepts true.');
    const origin = await github.verifyRun({ runId: required(options, 'run-id'), kind, allowFailure: allowIncomplete });
    const evidence = await authenticatedArtifact(github, origin, path.join(inputs, 'authenticated'),
      { configuration, kind, allowIncomplete, checkAge: false });
    await writeJson(path.join(output, 'origin.json'), { ...origin.artifact, sourceCommit: evidence.manifest.source.commit });
    if (env.GITHUB_OUTPUT) await appendFile(env.GITHUB_OUTPUT,
      `source_commit=${evidence.manifest.source.commit}\nartifact_id=${origin.artifact.id}\nrun_attempt=${origin.run.run_attempt}\n`);
    return { status: 'verified', sourceCommit: evidence.manifest.source.commit, artifactId: origin.artifact.id };
  }
  const environment = ['staging', 'production'].includes(command) ? command : required(options, 'environment');
  demand(['staging', 'production'].includes(environment), 'ENVIRONMENT', 'Unknown environment.');
  const manifest = validateManifest(await loadJson(path.resolve(required(options, 'candidate'))));
  const mutationCommand = ['staging', 'production', 'recover'].includes(command);
  const pending = mutationCommand ? newReceipt({ environment, operation: command, manifest, configuration,
    runId: env.GITHUB_RUN_ID, runAttempt: env.GITHUB_RUN_ATTEMPT }) : null;
  let executionCheckpointStarted = false;
  const savePending = async () => {
    await writeJson(path.join(output, 'manifest.json'), manifest);
    await writeJson(path.join(output, 'receipt.json'), sealReceipt(pending));
    await writeFile(path.join(output, 'summary.md'), receiptSummary(pending));
  };
  // Qualification/provenance/history failures are demonstrably read-only. Keep
  // an authenticated incomplete receipt so a later retry can distinguish these
  // failures from a lost runner after a provider mutation. This is runner-local
  // evidence until the workflow's always-upload step succeeds.
  if (pending) await savePending();
  try {
    if (command !== 'recover') await verifyManifestSource({ root, manifest });
    const qualified = await nativeReference(github, manifest, path.join(inputs, 'database-reference'));
    let adapters;
    adapters = createAdapters({ root, env, configuration: { ...configuration, evidenceDirectory: output },
      verifyAcceptance: async previous => {
        const web = await adapters.verifyArtifactWeb(environment, previous, { deploymentId: previous.deployment?.web?.deploymentId });
        return verifyAcceptance({ environment, projectRef: configuration.environments[environment].supabase.projectRef,
          manifest: previous, origin: web.origin, env });
      } });
    const acceptance = { preflight: async () => preflightAcceptance(env),
      verify: args => verifyAcceptance({ ...args, env }) };
    if (command === 'verify') {
      await acceptance.preflight();
      const ledger = await adapters.readLedger(environment);
      const plan = planMigrations({ root, environment, projectRef: configuration.environments[environment].supabase.projectRef, ledger });
      demand(plan.pending.length === 0, 'VERIFY_PENDING', 'Environment is missing candidate migrations.');
      const actual = await adapters.readSchema(environment);
      const schema = verifySchemaReference({ root, environment, projectRef: plan.target.projectRef, manifest, ...qualified,
        actualSchema: actual.schema, actualCatalog: actual.catalog });
      const runtime = await adapters.verifyRuntime(environment, manifest, { published: true });
      const browser = await acceptance.verify({ environment, projectRef: plan.target.projectRef, manifest,
        origin: runtime.web.origin ?? runtime.web.deploymentUrl });
      const result = { status: 'verified', operation: 'verify', environment, sourceCommit: manifest.source.commit,
        schema, runtime, acceptance: browser, databaseMutation: false, runtimePublication: false };
      await writeJson(path.join(output, 'verification.json'), result); return result;
    }
    assertMutationContext(environment, command, env, configuration);
    const controls = command === 'recover' ? {} : await operationalEvidence(github, manifest, environment, path.join(inputs, 'controls'));
    if (command === 'recover') return await recover({ root, output, environment, manifest, configuration, github, qualified, adapters,
      controls, options, env, acceptance, inputs, onCheckpoint: () => { executionCheckpointStarted = true; } });
    let stagingEvidence;
    if (command === 'production') {
      const origin = await github.verifyRun({ runId: required(options, 'candidate-run'), kind: 'staging' });
      stagingEvidence = await authenticatedArtifact(github, origin, path.join(inputs, 'authenticated-staging'), { configuration, kind: 'staging' });
      demand(stagingEvidence.manifest.candidateSha256 === manifest.candidateSha256 &&
        digest(stagingEvidence.receipt) === digest(await loadJson(path.resolve(required(options, 'staging-receipt')))),
      'STAGING_ARTIFACT_CHANGED', 'Local staging candidate or receipt differs from the authenticated artifact.');
    }
    const { previous, history } = await resolveReleaseHistory({ github, configuration, environment,
      directory: path.join(inputs, 'release-history'), currentRunId: env.GITHUB_RUN_ID, currentRunAttempt: env.GITHUB_RUN_ATTEMPT });
    await writeJson(path.join(output, 'history.json'), history);
    if (previous) await run('git', ['merge-base', '--is-ancestor', previous.manifest.source.commit, manifest.source.commit], { cwd: root });
    executionCheckpointStarted = true;
    return await executeRelease({ root, output, environment, configuration, manifest, previousManifest: previous?.manifest, previousReceipt: previous?.receipt,
      stagingEvidence, ...qualified, adapters, acceptance, controls,
      refreshControls: () => operationalEvidence(github, manifest, environment, path.join(inputs, 'resumed-controls')),
      runId: env.GITHUB_RUN_ID, runAttempt: env.GITHUB_RUN_ATTEMPT,
      onProgress: value => console.log(JSON.stringify(value)) });
  } catch (error) {
    if (pending && !executionCheckpointStarted) {
      pending.status = 'failed'; pending.failedAt = new Date().toISOString();
      pending.steps.qualification = { status: 'failed' };
      pending.failure = { code: /^[A-Z_0-9]+$/u.test(error.code ?? '') ? error.code : 'QUALIFICATION_FAILED' };
      if (error.history) await writeJson(path.join(output, 'history.json'), error.history);
      await savePending();
    }
    throw error;
  }
}

async function recover({ root, output, environment, manifest: previousManifest, configuration, github, adapters,
  options, env, acceptance, inputs, qualified, onCheckpoint }) {
  const predecessor = await github.verifyRun({ runId: required(options, 'candidate-run'), kind: environment });
  const prior = await authenticatedArtifact(github, predecessor, path.join(inputs, 'authenticated-predecessor'),
    { configuration, kind: environment, checkAge: false });
  demand(prior.manifest.candidateSha256 === previousManifest.candidateSha256, 'RECOVERY_SOURCE', 'Predecessor differs from authenticated source.');
  demand(env.CURRENT_RUN_ID, 'RECOVERY_CURRENT_RUN', 'Current release run identity is required.');
  const currentOrigin = await github.verifyRun({ runId: env.CURRENT_RUN_ID, kind: environment, allowFailure: true });
  const current = await authenticatedArtifact(github, currentOrigin, path.join(inputs, 'authenticated-current'),
    { configuration, kind: environment, allowIncomplete: true, checkAge: false });
  demand(digest(current.receipt) === digest(await loadJson(path.resolve(required(options, 'current-receipt')))),
    'RECOVERY_RECEIPT_CHANGED', 'Current receipt differs from authenticated failure or release evidence.');
  demand(current.receipt.risk, 'RECOVERY_EXECUTION_RISK', 'The current release has no verified execution plan; inspect before recovery.');
  const currentManifest = { ...current.manifest, risk: current.receipt.risk };
  const priorApi = previousManifest.artifacts.web.files.filter(row => row.path.startsWith('api/'));
  const currentApi = current.manifest.artifacts.web.files.filter(row => row.path.startsWith('api/'));
  demand(digest(current.manifest.migrations) === digest(previousManifest.migrations) &&
    current.manifest.artifacts.edge.sha256 === previousManifest.artifacts.edge.sha256 && digest(priorApi) === digest(currentApi),
  'RECOVERY_FORWARD_CORRECTION_REQUIRED', 'Automatic artifact recovery requires unchanged database, Edge, and authorization contracts. Prepare a qualified forward correction for other changes.');
  await acceptance.preflight();
  const directory = await mkdtemp(path.join(os.tmpdir(), 'econovaria-recovery-'));
  const sourceRoot = path.join(directory, 'source');
  const progress = newReceipt({ environment, operation: 'recover', manifest: current.manifest, configuration,
    runId: env.GITHUB_RUN_ID, runAttempt: env.GITHUB_RUN_ATTEMPT });
  Object.assign(progress, { phase: 'preflight', risk: current.receipt.risk, recoveredFrom: current.manifest.id,
    originalCurrentRunId: currentOrigin.run.id, originalCurrentReceiptSha256: current.receipt.receiptSha256,
    currentDeploymentId: current.receipt.steps.publication?.deploymentId ?? current.receipt.steps.web?.deploymentId ?? current.receipt.currentDeploymentId,
    intendedPreviousReleaseId: previousManifest.id, intendedPreviousSourceCommit: previousManifest.source.commit });
  const currentOriginState = [current.receipt.originAdmission, current.receipt.steps?.origins,
    current.receipt.steps?.preflight?.originAdmission].find(state => state?.kind === 'release-web-origin-admission');
  if (currentOriginState) progress.steps.preflight.originAdmission = currentOriginState;
  const saveProgress = async () => {
    await writeJson(path.join(output, 'manifest.json'), current.manifest);
    await writeJson(path.join(output, 'receipt.json'), sealReceipt(progress));
    await writeFile(path.join(output, 'summary.md'), receiptSummary(progress));
  };
  await saveProgress();
  onCheckpoint?.();
  let hold;
  try {
    await run('git', ['worktree', 'add', '--detach', sourceRoot, previousManifest.source.commit], { cwd: root });
    await verifyManifestSource({ root: sourceRoot, manifest: previousManifest });
    const projectRef = configuration.environments[environment].supabase.projectRef;
    const ledger = await adapters.readLedger(environment);
    const plan = planMigrations({ root: sourceRoot, environment, projectRef, ledger });
    demand(plan.pending.length === 0, 'RECOVERY_SCHEMA', 'Current database does not match the predecessor migration contract.');
    const currentQualified = await nativeReference(github, current.manifest, path.join(inputs, 'current-database-reference'));
    demand(compareSchemaSnapshots(qualified.reference.schema, currentQualified.reference.schema).matched &&
      compareSchemaSnapshots(qualified.reference.catalog, currentQualified.reference.catalog).matched,
    'RECOVERY_REFERENCE_DRIFT', 'Current and previous source do not have identical qualified database contracts.');
    const controls = currentManifest.risk.requiresMaintenance ? await operationalEvidence(github, current.manifest, environment, path.join(inputs, 'recovery-controls')) : {};
    if (currentManifest.risk.requiresMaintenance) {
      progress.phase = 'maintenance'; await saveProgress();
      hold = current.receipt.maintenanceHold && current.receipt.workersResumed !== true
        ? await adapters.restoreWorkerHold(environment, current.receipt.maintenanceHold, { manifest: currentManifest, callerEvidence: controls.paused })
        : await adapters.holdWorkers(environment, { manifest: currentManifest, callerEvidence: controls.paused });
      progress.maintenanceHold = hold; await saveProgress();
    }
    const actual = await adapters.readSchema(environment);
    verifySchemaReference({ root, environment, projectRef, manifest: current.manifest, ...currentQualified,
      actualSchema: actual.schema, actualCatalog: actual.catalog, maintenanceHold: hold });
    const priorDeploymentId = prior.receipt.steps.publication.deploymentId ?? prior.receipt.steps.web.deploymentId;
    const previousArtifact = { ...previousManifest, deployment: { web: { deploymentId: priorDeploymentId } } };
    const oldWeb = await adapters.verifyArtifactWeb(environment, previousArtifact, { deploymentId: priorDeploymentId });
    const originAdmission = await adapters.verifyOriginAdmission(environment, previousManifest,
      { receipt: current.receipt, deploymentId: priorDeploymentId });
    // This proof describes the predecessor artifact; the in-progress receipt
    // still identifies the failed/current source until recovery completes.
    progress.recoveryOriginAdmission = originAdmission; await saveProgress();
    const preAcceptance = await acceptance.verify({ environment, projectRef, manifest: previousManifest, origin: oldWeb.origin });
    const publication = await adapters.readPublication(environment);
    const currentDeploymentId = current.receipt.steps.publication?.deploymentId ?? current.receipt.steps.web?.deploymentId ?? current.receipt.currentDeploymentId;
    demand((publication.sourceCommit === current.manifest.source.commit && publication.deploymentId === currentDeploymentId) ||
      (publication.sourceCommit === previousManifest.source.commit && publication.deploymentId === priorDeploymentId),
    'RECOVERY_PUBLICATION_CHANGED', 'An unrelated deployment is published; recovery cannot overwrite it.');
    const compatibility = { status: 'verified', environment, projectRef, releaseId: current.manifest.id,
      currentSourceCommit: current.manifest.source.commit, previousSourceCommit: previousManifest.source.commit,
      databaseMigrationsSha256: digest(current.manifest.migrations),
      previousEdgeSha256: previousManifest.artifacts.edge.sha256, previousWebSha256: previousManifest.artifacts.web.sha256,
      schemaCompatible: true, authCompatible: true, workerCompatible: true,
      playerStaffAcceptance: preAcceptance.player === 'passed' && preAcceptance.staff === 'passed' ? 'passed' : 'failed',
      verifiedAt: new Date().toISOString() };
    await writeJson(path.join(output, 'compatibility.json'), compatibility);
    progress.phase = 'publication'; progress.runtimeMutationAttempted = true; progress.recoveryRequired = true; await saveProgress();
    const result = await adapters.rollbackArtifacts(environment, { manifest: currentManifest, previousManifest: previousArtifact,
      compatibility, hold, sourceRoot, expectedPredecessor: publication.deploymentId,
      currentReceipt: current.receipt, previousReceipt: prior.receipt });
    progress.published = true; await saveProgress();
    if (hold) {
      progress.phase = 'resume'; await saveProgress();
      const verifiedAt = new Date().toISOString();
      const fresh = await operationalEvidence(github, current.manifest, environment, path.join(inputs, 'resume-controls'));
      const resumed = await adapters.resumeWorkers(environment, { manifest: currentManifest, hold,
        verification: { status: 'verified', environment, projectRef, releaseId: current.manifest.id,
          sourceCommit: previousManifest.source.commit, schemaCompatible: true, verifiedAt }, callerEvidence: fresh.resumed });
      demand(resumed.status === 'resumed', 'RECOVERY_RESUME', 'Recovery could not restore prior worker states.');
      result.workersResumed = true;
      progress.workersResumed = true; await saveProgress();
      const restored = await adapters.readSchema(environment);
      verifySchemaReference({ root, environment, projectRef, manifest: current.manifest, ...currentQualified,
        actualSchema: restored.schema, actualCatalog: restored.catalog });
    }
    await writeJson(path.join(output, 'recovery.json'), result);
    const final = newReceipt({ environment, operation: 'recover', manifest: previousManifest, configuration,
      runId: env.GITHUB_RUN_ID, runAttempt: env.GITHUB_RUN_ATTEMPT });
    Object.assign(final, { status: 'completed', completedAt: new Date().toISOString(), phase: 'resume', published: true,
      workersResumed: result.workersResumed, risk: current.receipt.risk, recoveredFrom: current.manifest.id,
      originalCurrentRunId: currentOrigin.run.id, originalCurrentRunAttempt: currentOrigin.run.run_attempt,
      originalCurrentReceiptSha256: current.receipt.receiptSha256 });
    final.steps = {
      qualification: { status: 'verified', runId: predecessor.run.id, runAttempt: predecessor.run.run_attempt },
      preflight: { status: 'verified', compatibility }, recovery: { status: 'verified' },
      maintenance: hold ? { status: 'verified' } : { status: 'not_required' },
      database: { status: 'verified', appliedCount: 0, databaseAction: 'none' }, schema: { status: 'verified' },
      edge: result.edge, web: result.web, origins: originAdmission, runtime: result.runtime, acceptance: result.acceptance,
      publication: result.web, resume: hold ? { status: 'verified' } : { status: 'not_required' },
    };
    const sealed = sealReceipt(final);
    await writeJson(path.join(output, 'manifest.json'), previousManifest);
    await writeJson(path.join(output, 'receipt.json'), sealed);
    await writeFile(path.join(output, 'summary.md'), receiptSummary(sealed));
    return result;
  } catch (error) {
    if (!hold && error.receipt?.kind === 'release-worker-maintenance') hold = error.receipt;
    if (hold) progress.maintenanceHold = hold;
    progress.status = 'failed'; progress.failedAt = new Date().toISOString();
    progress.failure = { code: /^[A-Z_0-9]+$/u.test(error.code ?? '') ? error.code : 'RECOVERY_FAILED' };
    progress.steps[progress.phase] = { ...progress.steps[progress.phase], status: 'failed', code: progress.failure.code };
    progress.recoveryRequired = !!hold || progress.runtimeMutationAttempted === true;
    await saveProgress();
    throw error;
  } finally {
    await run('git', ['worktree', 'remove', '--force', sourceRoot], { cwd: root }).catch(() => {});
    await rm(directory, { recursive: true, force: true });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().then(result => console.log(JSON.stringify({ status: result.status, releaseId: result.releaseId,
    sourceCommit: result.sourceCommit, environment: result.environment })))
    .catch(error => { console.error(JSON.stringify({ status: 'blocked', code: /^[A-Z_0-9]+$/u.test(error.code ?? '') ? error.code : 'RELEASE_COMMAND_FAILED',
      message: 'Release command did not complete. Review the sanitized receipt and prerequisite checks.' })); process.exitCode = 1; });
}
