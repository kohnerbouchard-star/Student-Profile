import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createAdapters, databaseEnvironment, parseEdgeSource, parseLedger, runCommand, verifyEdgeSource } from './adapters.mjs';
import { assertRequiredWorkers } from './manifest.mjs';
import { stable } from './common.mjs';
import { continuationCandidate, continuationEvidence, continuationEnvelope, continuationReference } from './maintenance.test-support.mjs';

const staging = 'hyagywlfurjjscsfxhkr';
const production = 'cgiukdjwicykrmtkhudh';
const commit = 'a'.repeat(40);
const previousCommit = 'b'.repeat(40);
const privateValue = 'private-password-$()';
const sha256 = (value) => createHash('sha256').update(typeof value === 'string' ? value : stable(value)).digest('hex');
const manifest = { id: 'release-test', source: { commit }, migrations: [],
  artifacts: { edge: { sha256: 'a'.repeat(64) }, web: { sha256: 'b'.repeat(64) } } };
const configuration = {
  repository: { fullName: 'org/repo', id: 1264495890 }, webPollAttempts: 2, webPollIntervalMs: 1,
  environments: {
    staging: { githubEnvironment: 'staging', supabase: { projectRef: staging, url: `https://${staging}.supabase.co` },
      vercel: { projectId: 'prj_Staging', teamId: 'team_Example', mode: 'api', target: 'production' } },
    production: { githubEnvironment: 'production', supabase: { projectRef: production, url: `https://${production}.supabase.co` },
      vercel: { projectId: 'prj_Production', teamId: 'team_Example', mode: 'api', target: 'production', canonicalOrigin: 'https://www.example.com' } },
  },
};
const inventory = { schemaVersion: 1, manifestId: 'econovaria.edge-functions.v2',
  environmentConfiguration: 'config/release/environments.json',
  canonicalFunctions: [{ slug: 'worker', entrypoint: 'backend/supabase/functions/worker/index.ts', verifyJwt: false }],
  compatibilityFunctions: [], temporaryStagingFunctions: [], retiredFunctions: [], sourceOnlyFunctions: [],
  productionUnexpectedFunctionsAllowed: false, sourceDigestRequired: true,
  crossEnvironmentDigestMatchRequired: true, verifyJwtExactMatchRequired: true };
const files = [
  { name: 'supabase/functions/worker/index.ts', content: "import { value } from './support.ts';\nexport const runtime = value;\n" },
  { name: 'supabase/functions/worker/support.ts', content: 'export const value = 1;\n' },
];
const edgeRows = [{ slug: 'worker', name: 'worker', version: 2, status: 'ACTIVE', verify_jwt: false, ezbr_sha256: 'c'.repeat(64) }];
const json = (value, status = 200) => new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } });
const dbUrl = (ref = staging) => `postgresql://postgres.${ref}:${encodeURIComponent(privateValue)}@aws-0-region.pooler.supabase.com:5432/postgres?sslmode=verify-full`;

async function fixture(t, { environment = 'staging', run: runOverride, fetch: fetchOverride, config = configuration, verifyAcceptance } = {}) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'release-adapters-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  for (const file of files) {
    const filePath = path.join(root, 'backend', file.name);
    await mkdir(path.dirname(filePath), { recursive: true });
    await writeFile(filePath, file.content);
  }
  await writeFile(path.join(root, 'backend/supabase/edge-function-manifest.json'), JSON.stringify(inventory));
  await mkdir(path.join(root, 'config/release/certs'), { recursive: true });
  await writeFile(path.join(root, 'config/release/certs/supabase-ca-bundle.crt'), 'public-fixture-certificate');
  const calls = [];
  const requests = [];
  let published = false;
  const env = { PATH: process.env.PATH, SUPABASE_PROJECT_REF: environment === 'staging' ? staging : production,
    SUPABASE_DB_URL: dbUrl(environment === 'staging' ? staging : production),
    SUPABASE_ACCESS_TOKEN: 'private-supabase-token', VERCEL_TOKEN: 'private-vercel-token',
    PGPASSWORD: 'ambient-password', PGOPTIONS: '-c default_transaction_read_only=off',
    UNRELATED_SECRET: 'private-unrelated-secret', GH_TOKEN: 'private-github-token' };
  const run = async (command, args, options) => {
    calls.push({ command, args, options });
    if (runOverride) {
      const response = await runOverride(command, args, options);
      if (response !== undefined) return response;
    }
    if (command === 'git') {
      if (args[0] === 'rev-parse') return { exitCode: 0, stdout: `${commit}\n` };
      return { exitCode: 0, stdout: '' };
    }
    if (command === 'supabase') return { exitCode: 0, stdout: args[0] === '--version' ? '2.109.1\n' : '' };
    if (command === 'psql') return { exitCode: 0, stdout: args[0] === '--version' ? 'psql (PostgreSQL) 17.12\n'
      : JSON.stringify({ projectRef: env.SUPABASE_PROJECT_REF, migrations: [] }) };
    throw new Error('Unexpected executable');
  };
  const deployment = { id: 'dpl_Example', projectId: config.environments[environment].vercel.projectId,
    target: 'production', url: 'exact.vercel.app', readyState: 'READY', readySubstate: 'STAGED', autoAssignCustomDomains: false,
    projectSettings: { nodeVersion: '22.x' },
    gitSource: { type: 'github', repoId: 1264495890, sha: commit } };
  const fetch = async (input, options) => {
    const url = new URL(input);
    requests.push({ url: url.toString(), options });
    if (fetchOverride) {
      const response = await fetchOverride(url, options, deployment);
      if (response !== undefined) return response;
    }
    if (url.hostname === 'api.supabase.com') {
      if (url.pathname === `/v1/projects/${env.SUPABASE_PROJECT_REF}`) return json({ id: env.SUPABASE_PROJECT_REF, status: 'ACTIVE_HEALTHY' });
      if (url.pathname.endsWith('/functions')) return json(edgeRows);
      if (url.pathname.endsWith('/functions/worker/body')) return json({ slug: 'worker', name: 'worker', files });
      if (url.pathname.endsWith('/database/backups')) return json({ pitr_enabled: false, walg_enabled: false, backups: [], physical_backup_data: null });
    }
    if (url.hostname === 'api.vercel.com') {
      if (url.pathname.startsWith('/v9/projects/')) return json({ id: config.environments[environment].vercel.projectId,
        accountId: 'team_Example', name: 'test-project', link: { repoId: 1264495890 },
        targets: { production: { id: published ? deployment.id : 'dpl_Previous' } } });
      if (url.pathname === '/v13/deployments' && options.method === 'POST') return json({ id: deployment.id });
      if (url.pathname === '/v13/deployments/dpl_Previous') return json({ ...deployment, id: 'dpl_Previous', url: 'previous.vercel.app',
        readySubstate: 'PROMOTED', gitSource: { type: 'github', repoId: 1264495890, sha: previousCommit } });
      if (url.pathname.startsWith('/v13/deployments/')) return json({ ...deployment, readySubstate: published ? 'PROMOTED' : 'STAGED' });
      if (url.pathname === '/v6/deployments') return json({ deployments: [{ uid: deployment.id, meta: { githubCommitSha: commit } }] });
      if (url.pathname.startsWith('/v4/aliases/')) return json({ alias: new URL(config.environments[environment].vercel.canonicalOrigin).hostname,
        projectId: deployment.projectId, deploymentId: published ? deployment.id : 'dpl_Previous' });
      if (url.pathname.startsWith('/v10/projects/') && options.method === 'POST') { published = true; return new Response(null, { status: 204 }); }
    }
    if (url.pathname === '/api/health') return json({ ok: true, status: 'ready', environment,
      projectRef: env.SUPABASE_PROJECT_REF, sourceCommit: url.hostname === 'previous.vercel.app' ||
        (url.origin === config.environments[environment].vercel.canonicalOrigin && !published) ? previousCommit : commit });
    throw new Error('Unexpected HTTP request');
  };
  return { root, calls, requests, env, deployment,
    adapters: createAdapters({ root, env, configuration: config, run, fetch, wait: async () => {}, verifyAcceptance }) };
}

async function originFixture(t, { environment = 'production', initial = 'https://approved.school.example, https://legacy.example',
  onWrite, override, provideBaseline = true, candidate = manifest } = {}) {
  let value = initial;
  let instance;
  instance = await fixture(t, { environment, config: { ...configuration, originPollAttempts: 2, originPollIntervalMs: 1 },
    fetch: async (url, options, deployment) => {
      if (override) {
        const response = await override(url, options, deployment);
        if (response !== undefined) return response;
      }
      if (url.hostname !== 'api.supabase.com' || !url.pathname.endsWith('/secrets')) return undefined;
      if (options.method === 'POST') {
        const body = JSON.parse(options.body);
        assert.equal(body.length, 1);
        assert.equal(body[0].name, 'ECONOVARIA_WEB_ALLOWED_ORIGINS');
        const file = path.join(instance.root, '.release-evidence/econovaria-release-evidence',
          `origin-admission-${environment}-${sha256(candidate.id)}.json`);
        const beforeRequest = JSON.parse(await readFile(file, 'utf8'));
        assert.equal(beforeRequest.mutationAttempted, true);
        assert.equal(beforeRequest.status, 'running');
        value = body[0].value;
        return await onWrite?.(body, instance) ?? new Response(null, { status: 201 });
      }
      return json([...(value === null ? [] : [{ name: 'ECONOVARIA_WEB_ALLOWED_ORIGINS', value: sha256(value) }]),
        { name: 'UNRELATED_CREDENTIAL', value: 'f'.repeat(64) }]);
    } });
  if (provideBaseline && initial !== null) instance.env.ECONOVARIA_WEB_ALLOWED_ORIGINS = initial;
  return { ...instance, value: () => value, setValue: (next) => { value = next; } };
}

function originReceipt({ environment = 'production', source = previousCommit, releaseId = 'previous-release',
  state, status = 'completed', failed = false } = {}) {
  const content = { schemaVersion: 1, kind: 'econovaria-release-receipt', environment,
    projectRef: environment === 'production' ? production : staging, sourceCommit: source, releaseId, status,
    containsSecretValues: false, steps: { publication: { status: 'verified', deploymentId: 'dpl_Previous' },
      ...(failed ? {} : { origins: state }) }, ...(failed ? { originAdmission: state } : {}) };
  return { ...content, receiptSha256: sha256(content) };
}

function originState(allowedOrigins, baselineOrigins = ['https://approved.school.example']) {
  return { schemaVersion: 1, kind: 'release-web-origin-admission', status: 'verified', environment: 'production',
    projectRef: production, sourceCommit: previousCommit, releaseId: 'previous-release',
    settingName: 'ECONOVARIA_WEB_ALLOWED_ORIGINS', allowedOrigins: [...allowedOrigins].sort(), baselineOrigins,
    valueSha256: sha256([...allowedOrigins].sort().join(',')), mutationAttempted: true, containsSecretValues: false };
}

test('psql environment binds project/TLS, separates password from argv, and excludes ambient overrides', () => {
  const env = databaseEnvironment({ databaseUrl: dbUrl(), projectRef: staging, root: '/checkout',
    env: { PATH: '/bin', PGOPTIONS: 'dangerous', PGSSLROOTCERT: '/untrusted', UNRELATED_SECRET: 'secret' } });
  assert.equal(env.PGUSER, `postgres.${staging}`);
  assert.equal(env.PGPASSWORD, privateValue);
  assert.match(env.PGOPTIONS, /default_transaction_read_only=on/u);
  assert.equal(env.PGSSLMODE, 'verify-full');
  assert.equal(env.PGCONNECT_TIMEOUT, '10');
  assert.equal(env.PGSSLROOTCERT, '/checkout/config/release/certs/supabase-ca-bundle.crt');
  assert.equal(env.UNRELATED_SECRET, undefined);
});

test('database target validation rejects wrong project, TLS downgrade, query injection and malicious hosts', () => {
  for (const url of [dbUrl(production), dbUrl().replace('verify-full', 'require'), `${dbUrl()}&options=-c%20default_transaction_read_only=off`,
    dbUrl().replace('pooler.supabase.com', 'pooler.supabase.com.evil.test'),
    dbUrl().replace('/postgres?', '/another?'), `postgresql://postgres:${encodeURIComponent(privateValue)}@db.${staging}.supabase.co.evil.test/postgres`]) {
    assert.throws(() => databaseEnvironment({ databaseUrl: url, projectRef: staging, root: '/checkout' }), (error) => {
      assert.equal(error.code, 'DATABASE_BINDING');
      assert.ok(!error.message.includes(privateValue));
      return true;
    });
  }
});

test('read ledger uses read-only psql stdin and returns strictly parsed statement identities', async (t) => {
  const { adapters, calls } = await fixture(t);
  assert.deepEqual(await adapters.readLedger('staging'), { projectRef: staging, migrations: [] });
  const call = calls.find((item) => item.command === 'psql');
  assert.deepEqual(call.args, ['-X', '-w', '-qAt', '-v', 'ON_ERROR_STOP=1', '-f', '-']);
  assert.match(call.options.input, /BEGIN TRANSACTION READ ONLY/u);
  assert.match(call.options.env.PGOPTIONS, /default_transaction_read_only=on/u);
  assert.equal(call.options.env.UNRELATED_SECRET, undefined);
  assert.ok(!JSON.stringify(call.args).includes(privateValue));
});

test('ledger parser rejects duplicate/out-of-order versions, malformed hashes, and cross-project tagging', () => {
  const row = { version: '20261208003418', name: 'record_test', statementCount: 1, statementSha256: 'a'.repeat(64) };
  assert.deepEqual(parseLedger(JSON.stringify([row]), staging).migrations, [row]);
  for (const value of [[row, row], [{ ...row, statementCount: 0, statementSha256: null }],
    [{ ...row, version: 'not-a-version' }], { projectRef: production, migrations: [row] }]) {
    assert.throws(() => parseLedger(value, staging), { code: 'LEDGER_INVALID' });
  }
});

test('database command failures with credentials in stderr are sanitized and never pass', async (t) => {
  const { adapters } = await fixture(t, { run: (command) => command === 'psql'
    ? { exitCode: 1, stdout: dbUrl(), stderr: `password=${privateValue}` } : undefined });
  await assert.rejects(adapters.readLedger('staging'), (error) => {
    assert.equal(error.code, 'DATABASE_CAPTURE_FAILED');
    assert.ok(!JSON.stringify(error).includes(privateValue));
    assert.ok(!error.message.includes('postgresql://'));
    return true;
  });
});

test('migration write timeout is unverified even if mock process reported exit zero', async (t) => {
  const { adapters, calls } = await fixture(t, { run: (command) => command === 'psql'
    ? { exitCode: 0, stdout: '', timedOut: true } : undefined });
  await assert.rejects(adapters.applyMigrations('staging', { manifest,
    plan: { target: { environment: 'staging', projectRef: staging }, pending: [] },
    sql: 'BEGIN READ WRITE;\nSELECT 1;\nCOMMIT;' }), { code: 'DATABASE_WRITE_UNVERIFIED' });
  assert.match(calls.find((item) => item.command === 'psql').options.env.PGOPTIONS, /default_transaction_read_only=off/u);
  assert.equal(calls.filter((item) => item.command === 'psql').length, 1);
});

test('successful migration command still requires full planned ledger after-state', async (t) => {
  const { adapters } = await fixture(t);
  const before = { projectRef: staging, migrations: [] };
  const planned = { schemaVersion: 'econovaria.release-migration-plan.v1', target: { environment: 'staging', projectRef: staging },
    pending: [], afterLedgerSha256: sha256(before), manifestSha256: 'a'.repeat(64) };
  const plan = { ...planned, planSha256: sha256(planned) };
  const result = await adapters.applyMigrations('staging', { manifest, plan, sql: 'BEGIN READ WRITE;\nSELECT 1;\nCOMMIT;' });
  assert.equal(result.status, 'verified');
  assert.equal(result.effectiveSchemaVerified, false);
  const different = { ...planned, afterLedgerSha256: 'f'.repeat(64) };
  await assert.rejects(adapters.applyMigrations('staging', { manifest,
    plan: { ...different, planSha256: sha256(different) }, sql: 'BEGIN READ WRITE;\nSELECT 1;\nCOMMIT;' }), { code: 'MIGRATION_AFTER_STATE' });
});

test('Edge deploy uses pinned CLI/canonical inventory then verifies deployed bytes and dependencies', async (t) => {
  const { adapters, calls, requests } = await fixture(t);
  const result = await adapters.deployEdge('staging', manifest);
  assert.equal(result.status, 'verified');
  assert.equal(result.functions[0].fileCount, 2);
  assert.match(result.functions[0].sourceSha256, /^[a-f0-9]{64}$/u);
  const deploy = calls.find((item) => item.command === 'supabase' && item.args[0] === 'functions');
  assert.deepEqual(deploy.args, ['functions', 'deploy', 'worker', '--workdir', 'backend', '--project-ref', staging, '--use-api', '--no-verify-jwt']);
  assert.equal(deploy.options.env.SUPABASE_ACCESS_TOKEN, 'private-supabase-token');
  assert.equal(deploy.options.env.PGPASSWORD, undefined);
  assert.ok(requests.filter((item) => item.url.includes('api.supabase.com')).every((item) => item.url.includes(staging)));
  assert.ok(!JSON.stringify(result).includes('private-'));
});

test('inherited required workers must remain in the canonical inventory before any Edge deployment', async (t) => {
  const candidate = { ...manifest, risk: { class: 'C', requiresMaintenance: true, requiredWorkers: ['worker', 'removed-worker'] } };
  assert.throws(() => assertRequiredWorkers(candidate, ['worker']), { code: 'EDGE_REQUIRED_WORKER_MISSING' });
  const missing = await fixture(t);
  await assert.rejects(missing.adapters.deployEdge('staging', candidate), { code: 'EDGE_REQUIRED_WORKER_MISSING' });
  await assert.rejects(missing.adapters.verifyEdge('staging', candidate), { code: 'EDGE_REQUIRED_WORKER_MISSING' });
  assert(!missing.calls.some(call => call.command === 'supabase' && call.args[0] === 'functions'));
  assert.equal(missing.requests.length, 0);
  const supported = { ...candidate, risk: { ...candidate.risk, requiredWorkers: ['worker'] } };
  const verified = await missing.adapters.verifyEdge('staging', supported);
  assert.deepEqual(verified.functions.map(row => row.name), ['worker']);
  assert.equal(verified.functions[0].version, 2);
  assert.match(verified.functions[0].sourceSha256, /^[a-f0-9]{64}$/u);
});

test('required worker identities cannot be replaced by cron names, objects, or malformed metadata', () => {
  for (const requiredWorkers of [['worker with spaces'], [{ name: 'worker' }], 'worker', ['worker', 'worker'], null]) {
    assert.throws(() => assertRequiredWorkers({ risk: { requiredWorkers } }, ['worker']), { code: 'EDGE_REQUIRED_WORKERS_INVALID' });
  }
  assert.throws(() => assertRequiredWorkers({ risk: { requiredWorkers: ['econovaria-autonomous-timed-services-v1'] } }, ['worker']),
    { code: 'EDGE_REQUIRED_WORKER_MISSING' });
});

test('Edge deployment does not report success when provider accepts changed or incomplete source', async (t) => {
  const changed = await fixture(t, { fetch: (url) => url.pathname.endsWith('/body')
    ? json({ slug: 'worker', name: 'worker', files: [{ ...files[0], content: 'export const hacked = true;' }, files[1]] }) : undefined });
  await assert.rejects(changed.adapters.deployEdge('staging', manifest), { code: 'EDGE_SOURCE_MISMATCH' });
  const incomplete = await fixture(t, { fetch: (url) => url.pathname.endsWith('/body')
    ? json({ slug: 'worker', name: 'worker', files: [files[0]] }) : undefined });
  await assert.rejects(incomplete.adapters.deployEdge('staging', manifest), { code: 'EDGE_SOURCE_INCOMPLETE' });
});

test('wrong Edge JWT policy and unrecognized hosted functions fail exact inventory verification', async (t) => {
  for (const rows of [[{ ...edgeRows[0], verify_jwt: true }], [...edgeRows, { ...edgeRows[0], slug: 'unexpected' }]]) {
    const { adapters } = await fixture(t, { fetch: (url) => url.pathname.endsWith('/functions') ? json(rows) : undefined });
    await assert.rejects(adapters.verifyEdge('staging', manifest), { code: 'EDGE_INVENTORY_MISMATCH' });
  }
});

test('multipart source parser canonicalizes backend wrapper, rejects duplicate paths and truncation', () => {
  const boundary = 'release-boundary';
  const multipart = (entries, close = true) => Buffer.from(entries.map((file) => `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="backend/${file.name}"\r\nSupabase-Path: backend/${file.name}\r\n\r\n${file.content}\r\n`).join('') + (close ? `--${boundary}--\r\n` : ''));
  const contentType = `multipart/form-data; boundary="${boundary}"`;
  assert.deepEqual(parseEdgeSource({ body: multipart(files), contentType, slug: 'worker' }).map((file) => file.name), files.map((file) => file.name));
  assert.throws(() => parseEdgeSource({ body: multipart([files[0], files[0]]), contentType, slug: 'worker' }), { code: 'EDGE_SOURCE_INVALID' });
  assert.throws(() => parseEdgeSource({ body: multipart(files, false), contentType, slug: 'worker' }), { code: 'EDGE_SOURCE_INVALID' });
  assert.throws(() => parseEdgeSource({ body: multipart([{ name: '../credentials', content: 'private' }]), contentType, slug: 'worker' }), { code: 'EDGE_SOURCE_PATH' });
});

test('canonical source verification rejects filesystem symlinks outside checkout', async (t) => {
  const { root } = await fixture(t);
  const other = path.join(root, 'outside.ts');
  await writeFile(other, files[1].content);
  const support = path.join(root, 'backend', files[1].name);
  await rm(support);
  await symlink(other, support);
  await assert.rejects(verifyEdgeSource({ root, slug: 'worker', files: files.map((file) => ({ ...file, content: Buffer.from(file.content) })) }), { code: 'EDGE_SOURCE_MISMATCH' });
});

test('staging Vercel deployment submits exact Git SHA and verifies provider plus served source', async (t) => {
  const { adapters, requests, calls } = await fixture(t);
  const result = await adapters.deployWeb('staging', manifest);
  assert.equal(result.status, 'verified');
  assert.equal(result.deploymentId, 'dpl_Example');
  assert.equal(result.playerStaffAcceptanceVerified, false);
  const post = requests.find((item) => item.options.method === 'POST');
  const body = JSON.parse(post.options.body);
  assert.deepEqual(body.gitSource, { type: 'github', repoId: configuration.repository.id, ref: commit, sha: commit });
  assert.equal(body.withLatestCommit, undefined);
  assert.equal(body.target, 'production');
  assert.equal(body.autoAssignCustomDomains, false);
  assert.deepEqual(body.projectSettings, { nodeVersion: '22.x' });
  assert.equal(result.nodeVersion, '22.x');
  assert.equal(result.published, false);
  assert.ok(!calls.some((item) => item.args[0] === 'push'));
});

test('Vercel deployment must actually use the requested Node major, including overriding metadata precedence', async (t) => {
  const { adapters } = await fixture(t, { fetch: (url, options, deployment) =>
    url.pathname.startsWith('/v13/deployments/') ? json({ ...deployment, nodeVersion: '24.x' }) : undefined });
  await assert.rejects(adapters.deployWeb('staging', manifest), { code: 'VERCEL_RUNTIME_VERSION' });
});

test('staging without a configured alias verifies and returns only the immutable deployment origin', async (t) => {
  const config = structuredClone(configuration);
  delete config.environments.staging.vercel.canonicalOrigin;
  const { adapters, requests } = await fixture(t, { config });
  const observed = await adapters.deployWeb('staging', manifest);
  assert.equal(observed.origin, 'https://exact.vercel.app');
  assert.equal(observed.canonicalHealth, null);
  assert.equal(requests.filter((request) => request.url.endsWith('/api/health')).length, 1);
});

test('stale Edge catalog target is rejected instead of silently rewritten', async (t) => {
  const { root, adapters, calls } = await fixture(t);
  const stale = structuredClone(inventory);
  stale.environments = { staging: { projectRef: 'eecvbssdvarfcykcfrny' }, production: { projectRef: production } };
  await writeFile(path.join(root, 'backend/supabase/edge-function-manifest.json'), JSON.stringify(stale));
  await assert.rejects(adapters.deployEdge('staging', manifest), { code: 'EDGE_MANIFEST_TARGET' });
  assert.ok(!calls.some((call) => call.command === 'supabase'));
});

test('canonical Edge deployment stops at the first CLI failure and withholds provider output', async (t) => {
  const { root, adapters, calls } = await fixture(t, { run: (command, args) => command === 'supabase' && args[0] === 'functions'
    ? { exitCode: 23, stderr: 'private-supabase-token', stdout: dbUrl() } : undefined });
  const extra = structuredClone(inventory);
  extra.canonicalFunctions.push({ slug: 'future-worker', entrypoint: 'backend/supabase/functions/future-worker/index.ts', verifyJwt: true });
  await writeFile(path.join(root, 'backend/supabase/edge-function-manifest.json'), JSON.stringify(extra));
  await assert.rejects(adapters.deployEdge('staging', manifest), (error) => {
    assert.equal(error.code, 'EDGE_DEPLOYMENT_UNVERIFIED');
    assert.ok(!error.message.includes('private-supabase-token'));
    return true;
  });
  assert.equal(calls.filter((call) => call.command === 'supabase' && call.args[0] === 'functions').length, 1);
});

test('production stages through the same API, then explicit publication verifies canonical identity', async (t) => {
  const { adapters, requests, calls } = await fixture(t, { environment: 'production' });
  const staged = await adapters.deployWeb('production', manifest);
  assert.equal(staged.previousDeploymentId, 'dpl_Previous');
  assert.equal(staged.published, false);
  assert.equal(staged.canonicalHealth, null);
  assert.ok(!requests.some((item) => item.url === 'https://www.example.com/api/health'));
  const result = await adapters.publishWeb('production', manifest, { deploymentId: staged.deploymentId });
  assert.equal(result.published, true);
  assert.equal(result.canonicalHealth.sourceCommit, commit);
  assert.ok(!calls.some((item) => item.args[0] === 'push'));
  assert.deepEqual(requests.filter((item) => item.options.method === 'POST').map((item) => new URL(item.url).pathname),
    ['/v13/deployments', '/v10/projects/prj_Production/promote/dpl_Example']);
});

test('production predecessor mismatch stops before publication', async (t) => {
  const { adapters, requests } = await fixture(t, { environment: 'production' });
  const staged = await adapters.deployWeb('production', manifest);
  await assert.rejects(adapters.publishWeb('production', manifest, { deploymentId: staged.deploymentId,
    expectedPredecessor: 'dpl_Changed' }), { code: 'VERCEL_PREDECESSOR_CHANGED' });
  assert.ok(!requests.some((item) => item.url.includes('/promote/')));
});

test('preflight validates actual tool and provider identities before any mutation', async (t) => {
  const { adapters, requests, calls } = await fixture(t, { environment: 'production' });
  const proof = await adapters.preflight('production', manifest);
  assert.equal(proof.status, 'verified');
  assert.equal(proof.psqlMajor, 17);
  assert.equal(proof.previousDeploymentId, 'dpl_Previous');
  assert.ok(requests.every((request) => request.options.method === 'GET'));
  assert.ok(calls.filter((call) => call.command !== 'git').every((call) => call.args[0] === '--version'));
});

test('preflight rejects unhealthy targets and wrong pinned CLI without provider writes', async (t) => {
  const unhealthy = await fixture(t, { fetch: (url) => url.pathname === `/v1/projects/${staging}`
    ? json({ id: staging, status: 'INACTIVE' }) : undefined });
  await assert.rejects(unhealthy.adapters.preflight('staging', manifest), { code: 'SUPABASE_PROJECT_UNAVAILABLE' });
  assert.ok(unhealthy.requests.every((request) => request.options.method === 'GET'));
  const wrongCli = await fixture(t, { run: (command, args) => command === 'supabase' && args[0] === '--version'
    ? { exitCode: 0, stdout: '2.0.0\n' } : undefined });
  await assert.rejects(wrongCli.adapters.preflight('staging', manifest), { code: 'SUPABASE_CLI_VERSION' });
  assert.ok(wrongCli.requests.every((request) => request.options.method === 'GET'));
});

test('production builds cannot silently auto-assign domains ahead of acceptance', async (t) => {
  const { adapters, requests } = await fixture(t, { environment: 'production', fetch: (url, options, deployment) =>
    url.pathname === '/v13/deployments/dpl_Example' ? json({ ...deployment, autoAssignCustomDomains: true }) : undefined });
  await assert.rejects(adapters.deployWeb('production', manifest), { code: 'VERCEL_UNPUBLISHED_BUILD_REQUIRED' });
  assert.ok(!requests.some((request) => request.url.includes('/promote/')));
});

test('production mode has no Git or alternate publisher fallback', async (t) => {
  const config = structuredClone(configuration);
  config.environments.production.vercel.mode = 'git';
  const { adapters, calls, requests } = await fixture(t, { environment: 'production', config });
  await assert.rejects(adapters.deployWeb('production', manifest), { code: 'VERCEL_DEPLOYMENT_OWNER' });
  assert.ok(!calls.some((call) => call.args[0] === 'push'));
  assert.ok(requests.every((request) => request.options.method === 'GET'));
});

test('publication failure is unverified and does not retry a different publication mechanism', async (t) => {
  const { adapters, requests } = await fixture(t, { environment: 'production', fetch: (url) =>
    url.pathname.includes('/promote/') ? json({ token: 'private-value' }, 403) : undefined });
  const staged = await adapters.deployWeb('production', manifest);
  await assert.rejects(adapters.publishWeb('production', manifest, { deploymentId: staged.deploymentId }), { code: 'PROVIDER_RESPONSE_FAILED' });
  assert.equal(requests.filter((request) => request.url.includes('/promote/')).length, 1);
});

test('production prior-source verification resolves the actual canonical deployment', async (t) => {
  const { adapters } = await fixture(t, { environment: 'production' });
  const proof = await adapters.verifyWeb('production', { ...manifest, source: { commit: previousCommit } }, { published: true });
  assert.equal(proof.deploymentId, 'dpl_Previous');
  assert.equal(proof.canonicalHealth.sourceCommit, previousCommit);
});

test('publication inspection reads current provider identity without requiring a matching checkout', async (t) => {
  const { adapters, calls } = await fixture(t, { environment: 'production' });
  const proof = await adapters.readPublication('production');
  assert.equal(proof.status, 'verified');
  assert.equal(proof.deploymentId, 'dpl_Previous');
  assert.equal(proof.sourceCommit, previousCommit);
  assert.equal(calls.length, 0);
});

test('only explicit staging bootstrap inspection can verify an absent published target', async (t) => {
  const empty = await fixture(t, { fetch: url => url.pathname === '/v9/projects/prj_Staging'
    ? json({ id: 'prj_Staging', accountId: 'team_Example', name: 'empty-staging',
      link: { repoId: 1264495890 }, targets: {} }) : undefined });
  await assert.rejects(empty.adapters.readPublication('staging'), { code: 'VERCEL_PUBLICATION_UNAVAILABLE' });
  const proof = await empty.adapters.readPublication('staging', { allowAbsent: true });
  assert.equal(proof.status, 'verified');
  assert.equal(proof.environment, 'staging');
  assert.equal(proof.projectRef, staging);
  assert.equal(proof.scope, 'current-publication');
  assert.equal(proof.deploymentId, null);
  assert.equal(proof.sourceCommit, null);
  assert.equal(proof.publicationState, 'absent');
  assert(empty.requests.every(request => request.options.method === 'GET'));
  const wrongProject = await fixture(t, { fetch: url => url.pathname === '/v9/projects/prj_Staging'
    ? json({ id: 'prj_Other', accountId: 'team_Example', name: 'wrong', link: { repoId: 1264495890 }, targets: {} }) : undefined });
  await assert.rejects(wrongProject.adapters.readPublication('staging', { allowAbsent: true }), { code: 'VERCEL_BINDING' });
  const productionEmpty = await fixture(t, { environment: 'production', fetch: url => url.pathname.startsWith('/v4/aliases/')
    ? json({ alias: 'www.example.com', projectId: 'prj_Production', deploymentId: null }) : undefined });
  await assert.rejects(productionEmpty.adapters.readPublication('production', { allowAbsent: true }), { code: 'VERCEL_ALIAS_BINDING' });
});

test('old promoted artifact can be verified for recovery at its immutable URL without changing publication', async (t) => {
  const { adapters, requests } = await fixture(t, { environment: 'production' });
  const proof = await adapters.verifyArtifactWeb('production', { ...manifest, source: { commit: previousCommit } },
    { deploymentId: 'dpl_Previous' });
  assert.equal(proof.origin, 'https://previous.vercel.app');
  assert.equal(proof.sourceCommit, previousCommit);
  assert.equal(proof.playerStaffAcceptanceVerified, false);
  assert.ok(requests.every((request) => request.options.method === 'GET'));
  assert.ok(!requests.some((request) => request.url.includes('/v4/aliases/') || request.url === 'https://www.example.com/api/health'));
});

test('staging publication tracks the actual provider target and stops if it changes before promotion', async (t) => {
  let changed = false;
  const { adapters, requests } = await fixture(t, { fetch: (url) => {
    if (changed && url.pathname === '/v9/projects/prj_Staging') return json({ id: 'prj_Staging',
      accountId: 'team_Example', name: 'test-project', link: { repoId: 1264495890 },
      targets: { production: { id: 'dpl_Concurrent' } } });
    return undefined;
  } });
  const staged = await adapters.deployWeb('staging', manifest);
  assert.equal(staged.previousDeploymentId, 'dpl_Previous');
  changed = true;
  await assert.rejects(adapters.publishWeb('staging', manifest, { deploymentId: staged.deploymentId }),
    { code: 'VERCEL_PREDECESSOR_CHANGED' });
  assert.ok(!requests.some((request) => request.url.includes('/promote/')));
});

test('a historical promoted staging deployment is not accepted as current publication', async (t) => {
  const { adapters } = await fixture(t, { fetch: (url, options, deployment) =>
    url.pathname === '/v13/deployments/dpl_Example' ? json({ ...deployment, readySubstate: 'PROMOTED' }) : undefined });
  await assert.rejects(adapters.verifyWeb('staging', manifest, { deploymentId: 'dpl_Example', published: true }),
    { code: 'VERCEL_PUBLICATION_UNVERIFIED' });
});

for (const environment of ['staging', 'production']) for (const alreadyCurrent of [false, true]) test(`compatible ${environment} web rollback ${alreadyCurrent ? 'already current' : 'publishes previous'} verifies identical Edge bytes without redeployment or worker controls`, async (t) => {
  let rolledBack = alreadyCurrent;
  let accepted = false;
  const projectRef = environment === 'staging' ? staging : production;
  const projectId = configuration.environments[environment].vercel.projectId;
  const previous = { ...manifest, id: 'previous-release', source: { commit: previousCommit },
    deployment: { web: { deploymentId: 'dpl_Previous' } } };
  const current = { ...manifest, risk: { class: 'A', requiresMaintenance: false } };
  const { root, adapters, calls, requests } = await fixture(t, { environment,
    run: (command, args) => command === 'git' && args[0] === 'rev-parse'
      ? { exitCode: 0, stdout: previousCommit } : undefined,
    fetch: (url, options, deployment) => {
      if (url.pathname.startsWith('/v4/aliases/')) return json({ alias: 'www.example.com',
        projectId: deployment.projectId, deploymentId: rolledBack ? 'dpl_Previous' : deployment.id });
      if (url.pathname === `/v9/projects/${projectId}`) return json({ id: projectId,
        accountId: 'team_Example', name: 'test-project', link: { repoId: 1264495890 },
        targets: { production: { id: rolledBack ? 'dpl_Previous' : deployment.id } } });
      if (url.pathname === `/v9/projects/${projectId}/rollback/dpl_Previous` && options.method === 'POST') {
        rolledBack = true;
        return new Response(null, { status: 204 });
      }
      return undefined;
    },
    verifyAcceptance: async (candidate) => {
      assert.equal(candidate.source.commit, previousCommit);
      assert.equal(rolledBack, true);
      accepted = true;
      return { status: 'verified', environment, projectRef, sourceCommit: previousCommit };
    } });
  const compatibility = { status: 'verified', environment, projectRef, releaseId: current.id,
    currentSourceCommit: commit, previousSourceCommit: previousCommit,
    databaseMigrationsSha256: sha256(current.migrations), previousEdgeSha256: previous.artifacts.edge.sha256,
    previousWebSha256: previous.artifacts.web.sha256, schemaCompatible: true, authCompatible: true,
    workerCompatible: true, playerStaffAcceptance: 'passed', verifiedAt: new Date().toISOString() };
  const result = await adapters.rollbackArtifacts(environment, { manifest: current, previousManifest: previous,
    compatibility, sourceRoot: root, expectedPredecessor: alreadyCurrent ? 'dpl_Previous' : 'dpl_Example' });
  assert.equal(result.status, 'verified');
  assert.equal(accepted, true);
  assert.equal(result.databaseAction, 'none');
  assert.ok(result.steps.includes('verify_unchanged_edge_artifacts'));
  assert.ok(!result.steps.includes('restore_edge_artifacts'));
  assert.ok(!calls.some((call) => call.command === 'supabase' && call.args[0] === 'functions'));
  assert.ok(!calls.some((call) => call.command === 'psql'));
  assert.deepEqual(requests.filter((request) => request.options.method !== 'GET').map((request) => new URL(request.url).pathname),
    alreadyCurrent ? [] : [`/v9/projects/${projectId}/rollback/dpl_Previous`]);
  if (alreadyCurrent) assert.equal(result.web.publicationAction, 'already_published');
});

test('worker hold revalidation executes the intact guard in a read-only transaction and refuses failed or cross-target proof', async (t) => {
  const config = { ...configuration, maintenance: { cronJobs: [], leaseChecks: [], externalCallers: [] } };
  const hold = { schemaVersion: 1, kind: 'release-worker-maintenance', status: 'held',
    environment: 'staging', projectRef: staging, releaseId: manifest.id,
    sourceCommit: commit, jobs: [], priorStateSha256: sha256([]), containsSecretValues: false,
    capturedAt: new Date(Date.now() - 1000).toISOString(), heldAt: new Date().toISOString() };
  const { adapters, calls } = await fixture(t, { config });
  const result = await adapters.verifyWorkerHold('staging', { manifest, hold });
  assert.equal(result.status, 'verified');
  assert.equal(result.scope, 'current-worker-hold');
  const command = calls.find((call) => call.command === 'psql');
  assert.match(command.options.env.PGOPTIONS, /default_transaction_read_only=on/u);
  assert.match(command.options.input, /^BEGIN TRANSACTION READ ONLY;\nDO \$release_held_guard\$/u);
  assert.match(command.options.input, /ROLLBACK;$/u);
  assert.match(command.options.input, /Release workers are no longer drained/u);
  await assert.rejects(adapters.verifyWorkerHold('staging', { manifest, hold: { ...hold, projectRef: production } }),
    { code: 'MAINTENANCE_RECEIPT_INVALID' });
  assert.equal(calls.filter((call) => call.command === 'psql').length, 1);
  const failed = await fixture(t, { config, run: (name) => name === 'psql'
    ? { exitCode: 1, stdout: '', stderr: 'worker state changed' } : undefined });
  await assert.rejects(failed.adapters.verifyWorkerHold('staging', { manifest, hold }), { code: 'DATABASE_CAPTURE_FAILED' });
});

test('Vercel source/project mismatch and wrong served database do not become successful releases', async (t) => {
  for (const changed of [{ projectId: 'prj_Elsewhere' }, { gitSource: { repoId: 1264495890, sha: previousCommit } }]) {
    const { adapters } = await fixture(t, { fetch: (url, options, deployment) => url.pathname.startsWith('/v13/deployments/') ? json({ ...deployment, ...changed }) : undefined });
    await assert.rejects(adapters.deployWeb('staging', manifest), { code: 'VERCEL_CONVERGENCE_TIMEOUT' });
  }
  const wrongHealth = await fixture(t, { fetch: (url) => url.pathname === '/api/health'
    ? json({ ok: true, status: 'ready', environment: 'staging', sourceCommit: commit, projectRef: production }) : undefined });
  await assert.rejects(wrongHealth.adapters.deployWeb('staging', manifest), { code: 'VERCEL_CONVERGENCE_TIMEOUT' });
});

test('missing Vercel credential does not silently switch publication owner', async (t) => {
  const { root, calls, env } = await fixture(t, { environment: 'production' });
  const adapters = createAdapters({ root, configuration, env: { ...env, VERCEL_TOKEN: undefined },
    run: async (command, args) => { calls.push({ command, args }); return { exitCode: 0, stdout: args[0] === 'rev-parse' ? commit : '' }; },
    fetch: async () => { throw new Error('Must not call unauthenticated provider'); } });
  await assert.rejects(adapters.deployWeb('production', manifest), { code: 'PROVIDER_CREDENTIAL_REQUIRED' });
  assert.ok(!calls.some((item) => item.args[0] === 'push'));
});

test('recovery capture surfaces missing real backup and restore prerequisites', async (t) => {
  const { adapters } = await fixture(t);
  const result = await adapters.captureRecovery('staging', manifest);
  assert.equal(result.status, 'blocked');
  assert.equal(result.providerBackup.status, 'observed');
  assert.ok(result.reasons.includes('exact_candidate_isolated_restore_required'));
});

test('readSchema preserves complete schema and catalog metadata under read-only access', async (t) => {
  const { root, adapters, calls } = await fixture(t, { run: (command, args, options) => {
    if (command !== 'psql') return undefined;
    return { exitCode: 0, stdout: JSON.stringify(options.input.includes('SCHEMA_MARKER')
      ? { schemaVersion: 'econovaria.release-integrity.raw-schema-evidence.v2', schemaGrants: [{ role: 'authenticated' }], routines: [{ digest: 'a' }] }
      : { schemaVersion: 'econovaria.phase15.catalog-supplement.v2', policies: [{ name: 'tenant_policy' }] }) };
  } });
  const directory = path.join(root, 'scripts/release-pipeline/sql');
  await mkdir(directory, { recursive: true });
  await writeFile(path.join(directory, 'export-effective-schema-v2.sql'), 'BEGIN TRANSACTION READ ONLY; SELECT 1; -- SCHEMA_MARKER\nROLLBACK;');
  await writeFile(path.join(directory, 'export-runtime-catalog-v2.sql'), 'BEGIN TRANSACTION READ ONLY; SELECT 1; ROLLBACK;');
  const result = await adapters.readSchema('staging');
  assert.equal(result.schema.schemaGrants[0].role, 'authenticated');
  assert.equal(result.catalog.policies[0].name, 'tenant_policy');
  assert.ok(calls.every((item) => item.options.env.PGOPTIONS.includes('default_transaction_read_only=on')));
});

for (const environment of ['staging', 'production']) test(`${environment} origin admission authenticates raw baseline bytes and only upserts exact provider-derived origins`, async (t) => {
  const { adapters, requests, value } = await originFixture(t, { environment });
  const preflight = await adapters.preflightOriginAdmission(environment, manifest);
  assert.equal(preflight.status, 'verified');
  assert.equal(preflight.provenance, 'protected-environment');
  assert.equal(preflight.valueSha256, sha256('https://approved.school.example, https://legacy.example'));
  assert.ok(requests.every((request) => request.options.method === 'GET'));
  const result = await adapters.admitWebOrigin(environment, manifest, { deploymentId: 'dpl_Example' });
  assert.equal(result.status, 'verified');
  assert.equal(result.projectRef, environment === 'staging' ? staging : production);
  assert.deepEqual(result.baselineOrigins, ['https://approved.school.example', 'https://legacy.example']);
  assert.deepEqual(result.allowedOrigins, ['https://approved.school.example', 'https://exact.vercel.app',
    'https://legacy.example', 'https://previous.vercel.app', ...(environment === 'production' ? ['https://www.example.com'] : [])].sort());
  assert.equal(result.valueSha256, sha256(value()));
  assert.equal(result.mutationAttempted, true);
  assert.equal(JSON.parse(await readFile(result.evidenceFile, 'utf8')).status, 'verified');
  const writes = requests.filter((request) => request.options.method !== 'GET');
  assert.equal(writes.length, 1);
  assert.equal(new URL(writes[0].url).pathname, `/v1/projects/${result.projectRef}/secrets`);
  assert.ok(!writes[0].options.body.includes('UNRELATED_CREDENTIAL'));
  assert.ok(!JSON.stringify(result).includes('private-supabase-token'));
});

test('unknown or altered origin baselines and wildcard baselines stop before mutation', async (t) => {
  const unknown = await originFixture(t, { provideBaseline: false });
  await assert.rejects(unknown.adapters.preflightOriginAdmission('production', manifest), { code: 'ORIGIN_BASELINE_REQUIRED' });
  unknown.env.ECONOVARIA_WEB_ALLOWED_ORIGINS = 'https://approved.school.example,https://legacy.example';
  await assert.rejects(unknown.adapters.admitWebOrigin('production', manifest, { deploymentId: 'dpl_Example' }),
    { code: 'ORIGIN_BASELINE_REQUIRED' });
  assert.ok(unknown.requests.every((request) => request.options.method === 'GET'));
  const wildcard = await originFixture(t, { initial: 'https://*.vercel.app' });
  await assert.rejects(wildcard.adapters.preflightOriginAdmission('production', manifest), { code: 'ORIGIN_BASELINE_INVALID' });
  assert.ok(wildcard.requests.every((request) => request.options.method === 'GET'));
});

test('origin admission cannot admit a deployment from the other project or consume a cross-target receipt', async (t) => {
  const mismatched = await originFixture(t, { environment: 'staging', override: (url, options, deployment) =>
    url.pathname === '/v13/deployments/dpl_Example' ? json({ ...deployment, projectId: 'prj_Production' }) : undefined });
  await assert.rejects(mismatched.adapters.admitWebOrigin('staging', manifest, { deploymentId: 'dpl_Example' }),
    { code: 'VERCEL_DEPLOYMENT_IDENTITY' });
  assert.ok(mismatched.requests.every((request) => request.options.method === 'GET'));
  const other = originReceipt({ state: originState(['https://approved.school.example']) });
  await assert.rejects(mismatched.adapters.preflightOriginAdmission('staging', manifest, { previousReceipt: other }),
    { code: 'ORIGIN_RECEIPT_INVALID' });
});

test('authenticated origin state preserves approved baseline and removes only obsolete managed previews', async (t) => {
  const old = originState(['https://approved.school.example', 'https://obsolete.vercel.app',
    'https://previous.vercel.app', 'https://www.example.com']);
  const previousReceipt = originReceipt({ state: old });
  const fixture = await originFixture(t, { initial: old.allowedOrigins.join(','), provideBaseline: false });
  const preflight = await fixture.adapters.preflightOriginAdmission('production', manifest, { previousReceipt });
  assert.equal(preflight.provenance, 'authenticated-release-receipt');
  const result = await fixture.adapters.admitWebOrigin('production', manifest, { deploymentId: 'dpl_Example', previousReceipt });
  assert.deepEqual(result.removedManagedOrigins, ['https://obsolete.vercel.app']);
  assert.ok(result.allowedOrigins.includes('https://approved.school.example'));
  assert.ok(result.allowedOrigins.includes('https://previous.vercel.app'));
  assert.ok(result.allowedOrigins.includes('https://exact.vercel.app'));
  assert.ok(!result.baselineOrigins.includes('https://previous.vercel.app'));
  const currentReceipt = originReceipt({ state: result, source: commit, releaseId: manifest.id });
  const proof = await fixture.adapters.verifyOriginAdmission('production', { ...manifest, source: { commit: previousCommit } },
    { receipt: currentReceipt, deploymentId: 'dpl_Previous' });
  assert.equal(proof.sourceCommit, previousCommit);
  assert.equal(proof.status, 'verified');
  assert.equal(proof.mutationAttempted, false);
  assert.equal(fixture.requests.filter((request) => request.options.method !== 'GET').length, 1);
});

test('read-only recovery refuses a previously removed artifact origin', async (t) => {
  const state = originState(['https://approved.school.example', 'https://exact.vercel.app', 'https://www.example.com']);
  const receipt = originReceipt({ state });
  const fixture = await originFixture(t, { initial: state.allowedOrigins.join(','), provideBaseline: false });
  await assert.rejects(fixture.adapters.verifyOriginAdmission('production', { ...manifest, source: { commit: previousCommit } },
    { receipt, deploymentId: 'dpl_Previous' }), { code: 'ORIGIN_NOT_ADMITTED' });
  assert.ok(fixture.requests.every((request) => request.options.method === 'GET'));
});

test('authenticated preflight origin state recovers a failure before admission without a stale bootstrap value', async (t) => {
  const prior = originState(['https://approved.school.example', 'https://previous.vercel.app', 'https://www.example.com']);
  const fixture = await originFixture(t, { initial: prior.allowedOrigins.join(','), provideBaseline: false });
  const preflight = await fixture.adapters.preflightOriginAdmission('production', manifest,
    { previousReceipt: originReceipt({ state: prior }) });
  const content = { schemaVersion: 1, kind: 'econovaria-release-receipt', environment: 'production',
    projectRef: production, sourceCommit: commit, releaseId: manifest.id, status: 'failed', containsSecretValues: false,
    steps: { preflight: { status: 'verified', originAdmission: preflight }, origins: { status: 'pending' } } };
  const receipt = { ...content, receiptSha256: sha256(content) };
  const proof = await fixture.adapters.verifyOriginAdmission('production', { ...manifest, source: { commit: previousCommit } },
    { receipt, deploymentId: 'dpl_Previous' });
  assert.equal(proof.status, 'verified');
  assert.equal(proof.provenance, 'authenticated-release-receipt');
  assert.ok(fixture.requests.every((request) => request.options.method === 'GET'));
});

async function forwardOriginFixture(t, { checkpoint = true } = {}) {
  const candidate = { ...manifest, ...continuationCandidate('a') };
  const failedManifest = continuationCandidate('b');
  const qualifiedManifest = continuationCandidate('c');
  const baseline = ['https://approved.school.example'];
  const allowed = [...baseline, 'https://qualified.vercel.app', 'https://previous.vercel.app',
    'https://obsolete.vercel.app', 'https://www.example.com'];
  const state = { ...originState(allowed, baseline), releaseId: failedManifest.id };
  const qualifiedState = { ...originState(allowed, baseline), releaseId: qualifiedManifest.id,
    sourceCommit: qualifiedManifest.source.commit };
  const qualified = continuationEvidence({ manifest: qualifiedManifest, environment: 'production', projectRef: production,
    runId: 99, steps: { origins: qualifiedState, publication: { status: 'verified', deploymentId: 'dpl_Qualified' } } });
  const { receiptSha256: _old, ...content } = qualified.receipt;
  const complete = { ...content, status: 'completed' };
  qualified.receipt = { ...complete, receiptSha256: sha256(complete) };
  qualified.origin.run.conclusion = 'success';
  const selected = continuationEvidence({ manifest: failedManifest, environment: 'production', projectRef: production,
    originAdmission: checkpoint ? state : undefined, steps: { origins: { status: 'pending' } } });
  const continuation = continuationEnvelope({ manifest: candidate, selected, baseline: continuationReference(qualified) });
  const instance = await originFixture(t, { candidate, initial: state.allowedOrigins.join(','), provideBaseline: false,
    override: (url, _options, deployment) => {
      if (url.pathname === '/v13/deployments/dpl_Qualified') return json({ ...deployment,
        id: 'dpl_Qualified', url: 'qualified.vercel.app', readySubstate: 'PROMOTED',
        gitSource: { type: 'github', repoId: 1264495890, sha: qualifiedManifest.source.commit } });
      if (url.hostname === 'qualified.vercel.app' && url.pathname === '/api/health') return json({ ok: true,
        status: 'ready', environment: 'production', projectRef: production, sourceCommit: qualifiedManifest.source.commit });
      return undefined;
    } });
  return { ...instance, candidate, selected, qualified, state, options: {
    previousReceipt: selected.receipt, qualifiedReceipt: qualified.receipt,
    ...(checkpoint ? { originCheckpoint: state } : {}), continuation } };
}

test('forward release admits its exact origin from an authenticated failed checkpoint and preserves the qualified predecessor', async (t) => {
  const instance = await forwardOriginFixture(t);
  const originalReceipt = JSON.stringify(instance.selected.receipt);
  const preflight = await instance.adapters.preflightOriginAdmission('production', instance.candidate, instance.options);
  assert.equal(preflight.provenance, 'authenticated-release-receipt');
  assert.equal(preflight.mutationAttempted, false);
  const admitted = await instance.adapters.admitWebOrigin('production', instance.candidate,
    { ...instance.options, deploymentId: 'dpl_Example' });
  assert.deepEqual(admitted.allowedOrigins, ['https://approved.school.example', 'https://exact.vercel.app',
    'https://previous.vercel.app', 'https://qualified.vercel.app', 'https://www.example.com']);
  assert.deepEqual(admitted.removedManagedOrigins, ['https://obsolete.vercel.app']);
  assert.equal(JSON.stringify(instance.selected.receipt), originalReceipt);
  assert.equal(instance.requests.filter(({ options }) => options.method === 'POST').length, 1);
});

test('forward origin preflight falls back to the qualified receipt when failure preceded origin admission', async (t) => {
  const instance = await forwardOriginFixture(t, { checkpoint: false });
  const result = await instance.adapters.preflightOriginAdmission('production', instance.candidate, instance.options);
  assert.equal(result.valueSha256, sha256(instance.value()));
  assert.deepEqual(result.baselineOrigins, ['https://approved.school.example']);
  assert.equal(instance.requests.filter(({ options }) => options.method === 'POST').length, 0);
});

test('independent origin checkpoint and qualified predecessor cannot be substituted after authentication', async (t) => {
  const instance = await forwardOriginFixture(t);
  const changed = { ...instance.state, allowedOrigins: [...instance.state.allowedOrigins, 'https://unreviewed.example'] };
  for (const options of [
    { ...instance.options, originCheckpoint: changed },
    { ...instance.options, continuation: undefined },
    { ...instance.options, qualifiedReceipt: { ...instance.qualified.receipt, releaseId: instance.candidate.id } },
  ]) await assert.rejects(instance.adapters.preflightOriginAdmission('production', instance.candidate, options),
    { code: 'ORIGIN_RECEIPT_INVALID' });
  assert.equal(instance.requests.filter(({ options }) => options.method === 'POST').length, 0);
});

test('uncertain secret update retains an authenticated proposal and only a matching live digest can recover it', async (t) => {
  const fixture = await originFixture(t, { onWrite: () => new Response('private-provider-body', { status: 500 }) });
  let failed;
  await assert.rejects(fixture.adapters.admitWebOrigin('production', manifest, { deploymentId: 'dpl_Example' }), (error) => {
    failed = error.originAdmission;
    assert.equal(failed.status, 'unverified');
    assert.equal(failed.mutationAttempted, true);
    assert.equal(failed.valueSha256, sha256(fixture.value()));
    assert.ok(!JSON.stringify(error).includes('private-provider-body'));
    return true;
  });
  assert.equal(JSON.parse(await readFile(failed.evidenceFile, 'utf8')).status, 'unverified');
  delete fixture.env.ECONOVARIA_WEB_ALLOWED_ORIGINS;
  const receipt = originReceipt({ state: failed, source: commit, releaseId: manifest.id, status: 'failed', failed: true });
  const observed = await fixture.adapters.preflightOriginAdmission('production', manifest, { previousReceipt: receipt });
  assert.equal(observed.status, 'verified');
  assert.equal(observed.provenance, 'authenticated-release-receipt');
  fixture.setValue('https://unrelated-change.example');
  await assert.rejects(fixture.adapters.preflightOriginAdmission('production', manifest, { previousReceipt: receipt }),
    { code: 'ORIGIN_BASELINE_REQUIRED' });
  await assert.rejects(fixture.adapters.preflightOriginAdmission('production', manifest,
    { previousReceipt: { ...receipt, sourceCommit: 'f'.repeat(40) } }), { code: 'ORIGIN_RECEIPT_INVALID' });
});

test('real command runner uses argv literally and enforces process timeout', async () => {
  const literal = 'value; $(not-a-shell) `also-not-a-shell`';
  const output = await runCommand(process.execPath, ['-e', 'process.stdout.write(process.argv[1])', literal],
    { env: { PATH: process.env.PATH }, timeoutMs: 1000 });
  assert.equal(output.exitCode, 0);
  assert.equal(output.stdout, literal);
  const timeout = await runCommand(process.execPath, ['-e', 'setTimeout(() => {}, 10000)'], { env: {}, timeoutMs: 20 });
  assert.equal(timeout.timedOut, true);
  assert.notEqual(timeout.exitCode, 0);
});
