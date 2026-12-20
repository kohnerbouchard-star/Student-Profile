import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { CANONICAL_WORKFLOWS, describeWorkflow } from './workflow-inventory.mjs';
import { backupTitle } from './github.mjs';
import configuration from '../../config/release/environments.json' with { type: 'json' };

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = name => readFileSync(path.join(root, '.github/workflows', name), 'utf8');
const backupTarget = "${{ github.event.schedule == '17 1 * * *' && 'staging' || github.event.schedule == '43 2 * * *' && 'production' || inputs.environment }}";

// The owned workflows use a deliberately uniform, literal job/step layout.
// Rejecting an unexpected layout is preferable to silently skipping a safety
// assertion; GitHub's YAML/action validation remains a separate merge gate.
function jobBlocks(source) {
  assert.match(source, /^jobs:\n/m, 'Workflow must declare jobs.');
  const block = source.slice(source.indexOf('\njobs:\n') + 7);
  const markers = [...block.matchAll(/^  ([a-z][a-z0-9-]*):\s*$/gm)];
  assert.ok(markers.length, 'No inspectable workflow jobs.');
  return Object.fromEntries(markers.map((marker, index) => [marker[1], block.slice(marker.index, markers[index + 1]?.index)]));
}
function stepBlocks(job) {
  const markers = [...job.matchAll(/^    - (?:name|uses):/gm)];
  assert.ok(markers.length, 'No inspectable workflow steps.');
  return markers.map((marker, index) => job.slice(marker.index, markers[index + 1]?.index));
}
function assertCommonSafety(source) {
  assert.doesNotMatch(source, /pull_request_target|continue-on-error:|if:[ \t]*(?:[>|]-?[ \t]*\n[ \t]*)?(?:\$\{\{\s*)?false\b/, 'No privileged PR trigger, swallowed failure, or unconditional hold.');
  assert.match(source, /^permissions:\n  contents: read\n  actions: read\n/m, 'Read-only default token permissions.');
  assert.doesNotMatch(source, /contents: write/, 'Canonical deployment must not write Git branches.');
  assert.doesNotMatch(source, /secrets:\s*inherit|secrets\.GITHUB_TOKEN|persist-credentials:\s*true/, 'No inherited secrets or stored checkout token.');
  const jobs = jobBlocks(source);
  for (const [name, job] of Object.entries(jobs)) {
    assert.match(job, /timeout-minutes: [1-9][0-9]*/, `${name} needs a bounded timeout.`);
    for (const step of stepBlocks(job)) {
      const action = step.match(/^\s+uses:\s*(\S+)/m)?.[1];
      if (action) assert.match(action, /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_./-]+@[a-f0-9]{40}$/, 'Action must be pinned to an immutable revision.');
      if (action?.startsWith('actions/setup-node@')) assert.match(step, /node-version: ['"]?22\.23\.1['"]?\s*$/m);
      if (action?.startsWith('actions/upload-artifact@')) assert.match(step, /name: econovaria-[^\n]+-\$\{\{ github.run_attempt \}\}/, 'Artifacts must be immutable per attempt so retries cannot reuse stale receipts.');
      if (action?.startsWith('actions/checkout@')) {
        assert.match(step, /persist-credentials: false/);
        assert.match(step, /ref: \$\{\{ (?:github\.sha|github\.event\.pull_request\.head\.sha \|\| github\.sha|needs\.[a-z]+\.outputs\.source_commit) \}\}/);
      }
      if (/secrets\./.test(step)) {
        if (name === 'custody') {
          assert.equal(job.match(/^    environment: (.+)$/m)?.[1], backupTarget, 'Custody must bind the reviewed environment.');
          assert.match(step, /RELEASE_OPERATION: custody/);
          assert.match(step, /node scripts\/release-pipeline\/cli\.mjs custody --environment/);
          assert.match(step, /secrets\.RELEASE_BACKUP_DB_URL/);
          assert.match(step, /vars\.RELEASE_BACKUP_AGE_RECIPIENT/);
          assert.doesNotMatch(job, /secrets\.(?:RELEASE_SUPABASE|RELEASE_VERCEL|RELEASE_PLAYER|RELEASE_STAFF)|AGE_IDENTITY|PRIVATE_KEY/);
          continue;
        }
        assert.match(job, /^    environment: (?:staging|production|\$\{\{ inputs\.environment \}\})$/m, 'Hosted credentials require a protected environment job.');
        assert.match(step, /RELEASE_OPERATION: (?:staging|production|verify|recover)/, 'Hosted credentials must be scoped to the requested CLI operation.');
        assert.match(step, /node scripts\/release-pipeline\/cli\.mjs (?:staging|production|verify|recover) /);
      }
    }
  }
  return jobs;
}

test('all new workflow entry points enforce immutable actions, scoped credentials, and bounded execution', () => {
  for (const workflow of CANONICAL_WORKFLOWS) assertCommonSafety(readFileSync(path.join(root, workflow), 'utf8'));
});

test('workflow contract rejects floating actions, privileged PR execution, hidden failures, and unprotected writes', () => {
  const source = read('promote-production.yml');
  assert.throws(() => assertCommonSafety(source.replace(/actions\/checkout@[a-f0-9]{40}/, 'actions/checkout@main')), /immutable revision/);
  assert.throws(() => assertCommonSafety(source.replace('workflow_dispatch:', 'pull_request_target:')), /privileged PR trigger/);
  assert.throws(() => assertCommonSafety(source.replace('id: production', 'continue-on-error: true\n      id: production')), /swallowed failure/);
  assert.throws(() => assertCommonSafety(source.replace('environment: production', 'environment: production\n    permissions:\n      contents: write')), /must not write Git branches/);
});

test('source CI never receives hosted secrets and cannot convert skipped replay to a release certificate', () => {
  const source = read('release-pipeline-ci.yml');
  const jobs = assertCommonSafety(source);
  assert.doesNotMatch(source, /secrets\.|environment: (?:staging|production)|RELEASE_OPERATION: (?:staging|production)/);
  assert.match(jobs.changes, /process\.env\.GITHUB_EVENT_NAME !== 'pull_request'/, 'Every main candidate requires a database reference.');
  assert.doesNotMatch(jobs.changes, /npm ci|npm test|typecheck:all|smoke/);
  assert.match(jobs['disposable-replay'], /needs: changes/);
  assert.doesNotMatch(jobs['disposable-replay'], /needs: validate/);
  assert.match(jobs.validate, /run: npm test/);
  assert.match(jobs.validate, /denoland\/setup-deno@[a-f0-9]{40}/);
  assert.match(jobs.validate, /deno-version: v2\.9\.3/);
  assert.match(jobs.validate, /working-directory: backend\n      run: npm ci/);
  assert.match(jobs.validate, /run: npm run typecheck:all/);
  assert.match(jobs.validate, /run: npm run smoke/);
  assert.match(jobs['disposable-replay'], /for PASS in 1 2/);
  assert.match(jobs['disposable-replay'], /supabase db reset --workdir backend --local/);
  assert.match(jobs['disposable-replay'], /export-effective-schema-v2\.sql/);
  assert.match(jobs['disposable-replay'], /export-runtime-catalog-v2\.sql/);
  assert.match(jobs['disposable-replay'], /name: econovaria-release-database-reference/);
  assert.match(jobs['disposable-replay'], /database-reference\/source\.json/);
  assert.match(jobs['disposable-replay'], /sourceCommit, kind: 'disposable-database-reference'/);
  assert.match(jobs['disposable-replay'], /runAttempt: Number\(process.env.GITHUB_RUN_ATTEMPT\)/);
  assert.match(jobs['disposable-replay'], /crafting-progression-fixture.sql scripts\/crafting-progression-database.sql/);
  assert.match(jobs['native-engine'], /needs: changes/);
  assert.doesNotMatch(jobs['native-engine'], /needs: validate/);
  assert.match(jobs['native-engine'], /if: needs.changes.outputs.replay_required == 'true'/);
  assert.match(jobs['native-engine'], /apt-get install --yes --no-install-recommends postgresql-17/);
  assert.match(jobs['native-engine'], /RELEASE_PG_BIN: \/usr\/lib\/postgresql\/17\/bin/);
  assert.match(jobs['native-engine'], /RELEASE_PG_SHARE: \/usr\/share\/postgresql\/17/);
  assert.match(jobs['native-engine'], /node scripts\/release-pipeline\/migrations.postgres.mjs/);
  assert.match(jobs['native-engine'], /node scripts\/release-pipeline\/maintenance.postgres.mjs/);

  assert.match(jobs.result, /if: always\(\)/);
  assert.match(jobs.result, /test "\$SOURCE_RESULT" = 'success'/);
  assert.match(jobs.result, /test "\$SCOPE_RESULT" = 'success'/);
  assert.match(jobs.result, /test "\$REPLAY_RESULT" = 'success'/);
  assert.match(jobs.result, /test "\$NATIVE_RESULT" = 'success'/);
  assert.match(jobs.result, /test "\$NATIVE_RESULT" = 'skipped'/);
  assert.match(jobs.result, /test "\$REPLAY_REQUIRED" = 'false'/);
  assert.match(jobs.result, /NOT_NEEDED/);
  assert.match(jobs.result, /Hosted staging and production: NOT_RUN/);
});

test('staging builds exactly the immutable main event and consumes its own artifact ID under the environment lock', () => {
  const source = read('deploy-staging.yml');
  const jobs = assertCommonSafety(source);
  assert.deepEqual(describeWorkflow(source).triggers, ['workflow_dispatch', 'workflow_run']);
  assert.equal(describeWorkflow(read('release-pipeline-ci.yml')).name, 'Release Pipeline CI');
  assert.ok(source.includes("workflow_run:\n    workflows: ['Release Pipeline CI']\n    types: [completed]\n    branches: [main]"));
  const guard = jobs.candidate.match(/^    if: (.+)$/m)[1];
  for (const condition of ["github.event_name == 'workflow_dispatch'", "github.event_name == 'workflow_run'",
    "github.event.workflow_run.event == 'push'", "github.event.workflow_run.conclusion == 'success'",
    "github.event.workflow_run.head_branch == 'main'", 'github.event.workflow_run.head_repository.full_name == github.repository',
    'github.event.workflow_run.head_sha == github.sha', "github.event.workflow_run.path == '.github/workflows/release-pipeline-ci.yml'"])
    assert.ok(guard.includes(condition), 'Missing staging source guard: ' + condition);
  assert.ok(jobs.candidate.includes('ref: ${{ github.sha }}'));
  assert.ok(jobs.candidate.includes('RELEASE_TRIGGER_CI_ID: ${{ github.event.workflow_run.id }}'));
  assert.ok(jobs.candidate.includes('RELEASE_TRIGGER_CI_ATTEMPT: ${{ github.event.workflow_run.run_attempt }}'));
  assert.ok(jobs.candidate.includes('cli.mjs qualify-staging --output'));
  assert.ok(jobs.candidate.indexOf('cli.mjs qualify-staging') < jobs.candidate.indexOf('cli.mjs candidate'));
  assert.ok(jobs.candidate.includes('ci_binding: ${{ steps.qualification.outputs.ci_binding }}'));
  assert.ok(jobs.staging.includes('RELEASE_CI_BINDING: ${{ needs.candidate.outputs.ci_binding }}'));
  assert.match(jobs.candidate, /if: github.ref == 'refs\/heads\/main'/);
  assert.match(jobs.candidate, /RELEASE_SOURCE: \$\{\{ github.sha \}\}/);
  assert.match(jobs.candidate, /cli\.mjs candidate --source "\$RELEASE_SOURCE"/);
  assert.doesNotMatch(jobs.candidate, /secrets\./);
  assert.match(jobs.staging, /needs: candidate/);
  assert.match(jobs.staging, /artifact-ids: \$\{\{ needs.candidate.outputs.artifact_id \}\}/);
  assert.match(jobs.staging, /cli\.mjs staging --candidate/);
  assert.match(jobs.staging, /name: econovaria-staging-release/);
  assert.doesNotMatch(jobs.staging, /contents: write|cancel-in-progress: true/);
});

test('production resolves a trusted staging run before protected download and never accepts a user receipt or artifact selector', () => {
  const source = read('promote-production.yml');
  const jobs = assertCommonSafety(source);
  assert.deepEqual(describeWorkflow(source).triggers, ['workflow_dispatch']);
  assert.match(jobs.resolve, /if: github.ref == 'refs\/heads\/main'/);
  assert.match(jobs.resolve, /cli\.mjs verify-run --run-id "\$CANDIDATE_RUN_ID" --kind staging/);
  assert.doesNotMatch(jobs.resolve, /download-artifact|secrets\./);
  assert.match(jobs.production, /needs: resolve/);
  assert.match(jobs.production, /ref: \$\{\{ needs.resolve.outputs.source_commit \}\}/);
  assert.match(jobs.production, /artifact-ids: \$\{\{ needs.resolve.outputs.artifact_id \}\}/);
  assert.match(jobs.production, /run-id: \$\{\{ inputs.candidate_run_id \}\}/);
  assert.match(jobs.production, /repository: \$\{\{ github.repository \}\}/);
  assert.match(jobs.production, /path: \$\{\{ runner.temp \}\}\/staging-input\//);
  assert.match(jobs.production, /--candidate "\$RUNNER_TEMP\/staging-input\/manifest.json"/);
  assert.match(jobs.production, /--staging-receipt "\$RUNNER_TEMP\/staging-input\/receipt.json"/);
  assert.doesNotMatch(jobs.production, /run: cp |staging-receipt.json/);
  const productionUpload = stepBlocks(jobs.production).find(step => /actions\/upload-artifact@/.test(step));
  assert.match(productionUpload, /path: \$\{\{ runner.temp \}\}\/release\//);
  assert.doesNotMatch(productionUpload, /staging-input/);
  assert.doesNotMatch(source, /inputs\.(?:manifest|receipt|artifact|source|ref)|cli\.mjs candidate /);
  assert.match(jobs.production, /name: econovaria-production-release/);
});

test('all environment mutations and recoveries use the same uncancellable lock without nested workflow-level locks', () => {
  const deploy = read('deploy-staging.yml');
  const promote = read('promote-production.yml');
  const recover = read('release-recovery.yml');
  for (const source of [deploy, promote, recover]) assert.doesNotMatch(source, /^concurrency:/m, 'No outer lock may deadlock its own mutation job.');
  const stageJob = jobBlocks(deploy).staging;
  const productionJob = jobBlocks(promote).production;
  const recoveryJobs = jobBlocks(recover);
  for (const [environment, job] of [['staging', stageJob], ['production', productionJob], ['staging', recoveryJobs['recover-staging']], ['production', recoveryJobs['recover-production']]]) {
    assert.match(job, new RegExp(`environment: ${environment}\\n`));
    assert.match(job, new RegExp(`group: econovaria-release-${environment}\\n      cancel-in-progress: false`));
  }
});

test('continuation uses paired run and attempt controls inside the existing protected release path', () => {
  for (const [file, sourceJob, mutationJob] of [['deploy-staging.yml', 'candidate', 'staging'], ['promote-production.yml', 'resolve', 'production']]) {
    const source = read(file); const jobs = jobBlocks(source);
    assert.match(source, /continue_from_run:\n/);
    assert.match(source, /continue_from_attempt:\n/);
    for (const job of [jobs[sourceJob], jobs[mutationJob]]) {
      assert.match(job, /RELEASE_CONTINUE_FROM_RUN: \$\{\{ inputs.continue_from_run \}\}/);
      assert.match(job, /RELEASE_CONTINUE_FROM_ATTEMPT: \$\{\{ inputs.continue_from_attempt \}\}/);
    }
    assert.match(jobs[sourceJob], /\[\[ "\$RELEASE_CONTINUE_FROM_RUN" =~ \^\[1-9\]\[0-9\]\*\$ \]\]/);
    assert.match(jobs[sourceJob], /\[\[ "\$RELEASE_CONTINUE_FROM_ATTEMPT" =~ \^\[1-9\]\[0-9\]\*\$ \]\]/);
    assert.match(jobs[mutationJob], /RELEASE_CONTINUATION_ARGS=\(\)/);
    assert.match(jobs[mutationJob], /--continue-from-run "\$RELEASE_CONTINUE_FROM_RUN" --continue-from-attempt "\$RELEASE_CONTINUE_FROM_ATTEMPT"/);
    assert.match(jobs[mutationJob], /"\$\{RELEASE_CONTINUATION_ARGS\[@\]\}"/);
    assert.doesNotMatch(jobs[mutationJob], /--(?:force|skip|override)/);
  }
});

test('verification accepts trusted manifests but has no publishing permission or mutation command', () => {
  const source = read('release-verify.yml');
  const jobs = assertCommonSafety(source);
  assert.match(jobs.resolve, /cli\.mjs verify-run /);
  assert.match(jobs.verify, /needs: resolve/);
  assert.match(jobs.verify, /cli\.mjs verify --environment "\$RELEASE_ENVIRONMENT" --candidate/);
  assert.doesNotMatch(source, /contents: write|cli\.mjs (?:staging|production|recover) |git push|db (?:push|reset)/);
});

test('live persona acceptance has its clients and protected fixtures without exposing them to source jobs', () => {
  const fixtureNames = ['RELEASE_PLAYER_GAME_CODE', 'RELEASE_PLAYER_ID', 'RELEASE_PLAYER_ACCESS_CODE', 'RELEASE_STAFF_EMAIL', 'RELEASE_STAFF_PASSWORD', 'RELEASE_STAFF_TOTP_SECRET', 'RELEASE_STAFF_GAME_ID'];
  for (const name of ['deploy-staging.yml', 'promote-production.yml', 'release-verify.yml', 'release-recovery.yml']) {
    for (const job of Object.values(jobBlocks(read(name)))) {
      if (/RELEASE_OPERATION: (?:staging|production|verify|recover)/.test(job)) {
        assert.match(job, /apt-get install --yes --no-install-recommends postgresql-client-17\n/);
        assert.match(job, /B97B0AFCAA1A47F044F244A07FCC7D46ACCC4CF8/);
        assert.match(job, /signed-by=\/usr\/share\/postgresql-common\/pgdg\/apt.postgresql.org.asc/);
        assert.match(job, /\/usr\/lib\/postgresql\/17\/bin/);
        assert.match(job, /npx --no-install playwright install --with-deps chromium/);
        assert.match(job, /GITHUB_WORKSPACE\/node_modules\/\.bin.*GITHUB_PATH/);
        assert.match(job, /VERCEL_AUTOMATION_BYPASS_SECRET: \$\{\{ secrets.VERCEL_AUTOMATION_BYPASS_SECRET \}\}/);
        for (const credential of ['SUPABASE_DB_URL', 'SUPABASE_ACCESS_TOKEN', 'VERCEL_TOKEN'])
          assert.ok(job.includes(`${credential}: \${{ secrets.RELEASE_${credential} }}`), 'Only canonical release credential names may authorize providers.');
        if (/RELEASE_OPERATION: (?:staging|production|recover)/.test(job))
          assert.match(job, /ECONOVARIA_WEB_ALLOWED_ORIGINS: \$\{\{ secrets.ECONOVARIA_WEB_ALLOWED_ORIGINS \}\}/);
        for (const fixture of fixtureNames) assert.ok(job.includes(`${fixture}: \${{ secrets.${fixture} }}`), `${fixture} must use the protected environment secret.`);
      } else {
        for (const fixture of fixtureNames) assert.ok(!job.includes(fixture), `Tokenless job must not receive ${fixture}.`);
        assert.doesNotMatch(job, /ECONOVARIA_WEB_ALLOWED_ORIGINS/);
      }
    }
  }
});

test('canonical release credentials cannot reuse legacy workflow secret names', () => {
  for (const name of ['deploy-staging.yml', 'promote-production.yml', 'release-verify.yml', 'release-recovery.yml'])
    assert.doesNotMatch(read(name), /secrets\.(?:SUPABASE_DB_URL|SUPABASE_ACCESS_TOKEN|VERCEL_TOKEN)\b/);
});

test('recovery verifies both origins and uses protected current control code with an approved predecessor manifest', () => {
  const source = read('release-recovery.yml');
  const jobs = assertCommonSafety(source);
  assert.equal((jobs.resolve.match(/cli\.mjs verify-run /g) ?? []).length, 2);
  assert.match(jobs.resolve, /--run-id "\$CANDIDATE_RUN_ID"/);
  assert.match(jobs.resolve, /--run-id "\$CURRENT_RUN_ID"/);
  assert.match(jobs.resolve, /--run-id "\$CURRENT_RUN_ID" --allow-incomplete true/);
  assert.doesNotMatch(jobs.resolve, /--run-id "\$CANDIDATE_RUN_ID" --allow-incomplete/);
  for (const environment of ['staging', 'production']) {
    const job = jobs[`recover-${environment}`];
    assert.match(job, new RegExp(`if: inputs.environment == '${environment}'`));
    assert.match(job, /ref: \$\{\{ github.sha \}\}/);
    assert.match(job, /artifact-ids: \$\{\{ needs.resolve.outputs.predecessor_artifact_id \}\}/);
    assert.match(job, /artifact-ids: \$\{\{ needs.resolve.outputs.current_artifact_id \}\}/);
    assert.match(job, /--candidate "\$RUNNER_TEMP\/predecessor\/manifest.json"/);
    assert.match(job, /--current-receipt "\$RUNNER_TEMP\/current\/receipt.json"/);
    assert.ok(job.includes(`name: econovaria-${environment}-release-`), 'Recovery must publish the canonical current-release artifact for the next release.');
    assert.match(job, /if: always\(\)/);
  }
  assert.doesNotMatch(source, /db reset|db push|migration down|DROP SCHEMA|--force\b|pg_restore/);
});

test('independent control verification never receives live credentials or a private key', () => {
  const source = read('release-recovery.yml');
  const jobs = assertCommonSafety(source);
  assert.match(source, /restore_purpose:\n[\s\S]*?default: exact\n[\s\S]*?options:\n        - exact\n        - periodic\n/);
  assert.match(source, /inputs\.operation == 'controls' && inputs\.restore_purpose == 'periodic' && 'restore qualification'/);
  assert.match(jobs.controls, /inputs.operation == 'controls'/);
  assert.match(jobs.controls, /group: econovaria-restore-controls-\$\{\{ inputs\.environment \}\}\n      cancel-in-progress: false/);
  assert.doesNotMatch(jobs.controls, /needs:|econovaria-release-\$\{\{ inputs\.environment/);
  assert.match(jobs.controls, /environment: \$\{\{ inputs.environment \}\}/);
  assert.match(jobs.controls, /vars.RELEASE_RESTORE_PUBLIC_KEY/);
  assert.match(jobs.controls, /RELEASE_RESTORE_PURPOSE: \$\{\{ inputs\.restore_purpose \}\}/);
  assert.match(jobs.controls, /cli\.mjs controls --environment/);
  assert.match(jobs.controls, /name: econovaria-release-controls-\$\{\{ github.run_attempt \}\}/);
  assert.doesNotMatch(jobs.controls, /secrets\.|PRIVATE_KEY|AGE_IDENTITY/);
  for (const file of ['deploy-staging.yml', 'promote-production.yml', 'release-recovery.yml'])
    for (const job of Object.values(jobBlocks(read(file))))
      if (/RELEASE_OPERATION: (?:staging|production|recover)\n/.test(job)) {
        assert.match(job, /vars\.RELEASE_INGRESS_ORIGIN/);
        assert.match(job, /secrets\.RELEASE_INGRESS_HMAC/);
      } else assert.doesNotMatch(job, /RELEASE_INGRESS_HMAC/);
});

test('staging policy review is protected-human evidence while production keeps automated policy inspection', () => {
  const deploy = read('deploy-staging.yml');
  const recovery = read('release-recovery.yml');
  const recoveryJobs = jobBlocks(recovery);
  assert.doesNotMatch(jobBlocks(deploy).staging, /RELEASE_R2_POLICY_READ_TOKEN/);
  assert.doesNotMatch(recoveryJobs['recover-staging'], /RELEASE_R2_POLICY_READ_TOKEN/);
  const custody = jobBlocks(read('database-backup.yml')).custody;
  assert.equal(custody.match(/RELEASE_R2_POLICY_READ_TOKEN: (.+)/)?.[1],
    "${{ (github.event.schedule == '43 2 * * *' || inputs.environment == 'production') && secrets.RELEASE_R2_POLICY_READ_TOKEN || '' }}");
  for (const job of [jobBlocks(read('promote-production.yml')).production, recoveryJobs['recover-production']])
    assert.match(job, /RELEASE_R2_POLICY_READ_TOKEN: \$\{\{ secrets\.RELEASE_R2_POLICY_READ_TOKEN \}\}/);
  for (const job of [jobBlocks(deploy).staging, jobBlocks(read('promote-production.yml')).production,
    recoveryJobs['recover-staging'], recoveryJobs['recover-production']]) {
    for (const key of ['RELEASE_R2_ACCESS_KEY_ID', 'RELEASE_R2_SECRET_ACCESS_KEY'])
      assert.ok(job.includes(`${key}: \${{ secrets.${key} }}`), 'Retain locked maintenance checkpoint access.');
  }
  assert.match(deploy, /review econovaria-staging-db-backups .*all-object lock of at least 30 days, r2\.dev disabled and no custom domains/);
  assert.match(recovery, /Confirm R2 all-object lock 30d\+, r2\.dev off and no custom domains before approval/);
});

test('only the independent backup workflow owns protected export and receipt publication', () => {
  const source = read('database-backup.yml');
  const { custody, health } = assertCommonSafety(source);
  assert.deepEqual(Object.keys(jobBlocks(source)), ['custody', 'health']);
  assert.deepEqual(describeWorkflow(source).triggers, ['schedule', 'workflow_dispatch']);
  const { staging, production } = configuration.environments;
  assert.deepEqual([...source.matchAll(/^  - cron: '(.+)'$/gm)].map(row => row[1]),
    [staging.backupSchedule, production.backupSchedule, configuration.recovery.healthSchedule]);
  assert.match(source, /type: choice\n        options:\n        - staging\n        - production\n  schedule:/);
  assert.doesNotMatch(source, /^concurrency:|needs:|matrix:|cancel-in-progress: true|npm (?:ci|install)|workflow_call|workflow_run|restore-offline|pg_restore|actions\/download-artifact|econovaria-release-/m);
  assert.match(custody, /github\.ref == 'refs\/heads\/main' &&/);
  assert.ok(custody.includes("github.event_name == 'workflow_dispatch' && (inputs.environment == 'staging' || inputs.environment == 'production')"));
  assert.ok(custody.includes("github.event_name == 'schedule' &&"));
  for (const { githubEnvironment: environment, backupSchedule: schedule } of [staging, production]) {
    const flag = 'BACKUP_' + environment.toUpperCase() + '_ENABLED';
    assert.ok(custody.includes(`(github.event.schedule == '${schedule}' && vars.${flag} == 'true')`));
    assert.ok(source.includes(`github.event.schedule == '${schedule}' && vars.${flag} != 'true' && '${environment} backup schedule disabled'`));
    assert.ok(source.includes(`(github.event.schedule == '${schedule}' || inputs.environment == '${environment}') && '${backupTitle(environment)}'`),
      'Workflow run titles must match the receipt lookup for both triggers.');
    for (const job of [custody, health]) {
      assert.ok(job.includes(`${flag}: \${{ vars.${flag} }}`));
      assert.ok(job.includes('BACKUP_SCHEDULE: ${{ github.event.schedule }}'));
    }
  }
  assert.equal(custody.match(/RELEASE_ENVIRONMENT: (.+)/)?.[1], backupTarget);
  assert.equal(custody.match(/group: (.+)/)?.[1], 'econovaria-backup-' + backupTarget);
  assert.match(custody, /cancel-in-progress: false/);
  assert.match(custody, /postgresql-client-17/);
  assert.match(custody, /install --yes --no-install-recommends age/);
  assert.match(custody, /aws --version/);
  assert.match(source, /'custody for staging · Confirm R2 all-object lock 30d\+, r2\.dev off and no custom domains before approval'/);
  assert.equal(stepBlocks(custody).filter(step => /secrets\./.test(step)).length, 1);
  const [upload] = stepBlocks(custody).filter(step => /actions\/upload-artifact@/.test(step));
  assert.match(upload, /name: econovaria-database-custody-\$\{\{ github\.run_attempt \}\}/);
  assert.match(upload, /path: \$\{\{ runner.temp \}\}\/custody\/database-custody\.json\n/);
  assert.match(upload, /if-no-files-found: error/);
  assert.doesNotMatch(upload, /if:|overwrite:/);
  assert.match(custody, /steps\.capture\.outcome/);
  assert.match(custody, /steps\.receipt\.outcome/);
});

test('the hourly watchdog uses GitHub evidence only and reports disabled protection and failures', () => {
  const { health } = jobBlocks(read('database-backup.yml'));
  assert.match(health, /github\.ref == 'refs\/heads\/main' &&/);
  assert.ok(health.includes("github.event_name == 'schedule' && github.event.schedule == '31 * * * *'"));
  assert.match(health, /GH_TOKEN: \$\{\{ github.token \}\}/);
  assert.ok(health.includes('node scripts/release-pipeline/cli.mjs backup-health --output "$RUNNER_TEMP/backup-health"'));
  assert.doesNotMatch(health, /environment:|secrets\.|RELEASE_|upload-artifact|concurrency:|\|\| true/);
  assert.match(health, /Both backup schedules are disabled/);
  assert.match(health, /if: failure\(\)/);
  assert.match(health, /GITHUB_STEP_SUMMARY/);
});

test('ordinary releases and runtime recovery cannot create or restore archives', () => {
  const recovery = read('release-recovery.yml');
  assert.deepEqual(describeWorkflow(recovery).triggers, ['workflow_dispatch']);
  assert.match(recovery, /options:\n        - recover\n        - controls\n/);
  assert.ok(!jobBlocks(recovery).custody);
  for (const workflow of ['deploy-staging.yml', 'promote-production.yml', 'release-verify.yml', 'release-recovery.yml']) {
    assert.doesNotMatch(read(workflow), /database-backup\.yml|RELEASE_BACKUP_|cli\.mjs (?:custody|restore-offline|backup-health)\b|econovaria-database-custody-|pg_dump|pg_restore/);
  }
});
