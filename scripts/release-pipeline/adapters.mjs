import { enrollmentBinding, rollbackBundle, rollbackSource } from './enrollment.mjs';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { lstat, readFile, realpath } from 'node:fs/promises';
import path from 'node:path';
import { deploymentPlan } from '../edge-function-inventory/deployment-plan.mjs';
import { validateInventory } from '../edge-function-inventory/validate.mjs';
import { staticValueImports } from '../../backend/src/security/staticValueImports.test.support.ts';
import { captureMigrationLedgerSql, verifyAppliedPlan } from './migrations.mjs';
import { assertRequiredWorkers } from './manifest.mjs';
import { createMaintenanceController, maintenanceGuardSql, validateContinuationEnvelope, validateWorkerHold } from './maintenance.mjs';
import { assessProductionRecovery, assessRestore, rollbackArtifacts as runArtifactRollback, validateArtifactRollback } from './recovery.mjs';
import { inspectStagingScheduler, registerStagingScheduler } from './staging-scheduler.mjs';
import { checkpointWorkers } from './custody.mjs';
import { digest, writeJson } from './common.mjs';

const COMMIT = /^[a-f0-9]{40}$/u;
const HASH = /^[a-f0-9]{64}$/u;
const REF = /^[a-z0-9]{20}$/u;
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;
const ORIGIN_SETTING = 'ECONOVARIA_WEB_ALLOWED_ORIGINS';
const hash = (value) => createHash('sha256').update(value).digest('hex');
const sourceCommit = (manifest) => manifest?.source?.commit ?? manifest?.sourceCommit;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export class AdapterError extends Error {
  constructor(code, message, details = undefined) {
    super(message);
    this.name = 'AdapterError';
    this.code = code;
    this.status = 'blocked';
    if (details) this.details = details;
  }
}

function requireThat(condition, code, message) {
  if (!condition) throw new AdapterError(code, message);
}

function originList(value) {
  requireThat(typeof value === 'string' && Buffer.byteLength(value) <= 32_768,
    'ORIGIN_BASELINE_INVALID', 'The reviewed origin baseline must be a bounded comma-separated origin list.');
  const origins = value.split(',').map((entry) => entry.trim()).filter(Boolean);
  requireThat(origins.length <= 512, 'ORIGIN_BASELINE_INVALID', 'The origin list exceeds its bounded inventory.');
  for (const origin of origins) {
    let url;
    try { url = new URL(origin); } catch { throw new AdapterError('ORIGIN_BASELINE_INVALID', 'The origin list contains an invalid origin.'); }
    requireThat(url.origin === origin && !origin.includes('*') && !url.username && !url.password &&
      !url.search && !url.hash && url.pathname === '/' && (url.protocol === 'https:' ||
        (url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname) && url.port === '4173')),
    'ORIGIN_BASELINE_INVALID', 'Origins must be exact HTTPS origins or the existing local development origins.');
  }
  return [...new Set(origins)].sort();
}

/** No shell, inherited stdio, unbounded output, or credentials in argv. */
export function runCommand(command, args, { cwd, env, input, timeoutMs = 40_000, maxOutputBytes = 16 * 1024 * 1024 } = {}) {
  return new Promise((resolve) => {
    const child = spawn(command, args, { cwd, env, shell: false, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
    const stdout = [];
    const stderr = [];
    let bytes = 0;
    let timedOut = false;
    let overflow = false;
    let settled = false;
    const timer = setTimeout(() => { timedOut = true; child.kill('SIGKILL'); }, timeoutMs);
    const finish = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ ...result, timedOut, overflow, stdout: Buffer.concat(stdout).toString('utf8'), stderr: Buffer.concat(stderr).toString('utf8') });
    };
    const collect = (output) => (chunk) => {
      bytes += chunk.length;
      if (bytes > maxOutputBytes) { overflow = true; child.kill('SIGKILL'); return; }
      output.push(chunk);
    };
    child.stdout.on('data', collect(stdout));
    child.stderr.on('data', collect(stderr));
    child.on('error', () => finish({ exitCode: null, unavailable: true }));
    child.on('close', (exitCode, signal) => finish({ exitCode, signal }));
    child.stdin.on('error', () => {});
    child.stdin.end(input ?? undefined);
  });
}

export function databaseEnvironment({ databaseUrl, projectRef, root, env = {}, readOnly = true, statementTimeoutMs = 30_000 }) {
  let url;
  try {
    if (!REF.test(projectRef ?? '')) throw new Error();
    url = new URL(databaseUrl);
    const username = decodeURIComponent(url.username);
    const direct = url.hostname === `db.${projectRef}.supabase.co`;
    const pooler = url.hostname.endsWith('.pooler.supabase.com') && username.endsWith(`.${projectRef}`);
    if (!['postgres:', 'postgresql:'].includes(url.protocol) || (!direct && !pooler) || !url.password ||
      url.pathname !== '/postgres' || url.hash || !['', '5432', '6543'].includes(url.port) ||
      [...url.searchParams].some(([key, value]) => key !== 'sslmode' || value !== 'verify-full') ||
      /[\u0000-\u001f\u007f]/u.test(decodeURIComponent(url.username) + decodeURIComponent(url.password))) throw new Error();
  } catch { throw new AdapterError('DATABASE_BINDING', 'Database credentials must bind the configured project, PostgreSQL database, and verify-full TLS.'); }
  requireThat(typeof readOnly === 'boolean' && Number.isSafeInteger(statementTimeoutMs) &&
    statementTimeoutMs > 0 && statementTimeoutMs <= 600_000,
  'DATABASE_TIMEOUT', 'Database access needs an explicit mode and bounded timeout.');
  return {
    PATH: env.PATH ?? process.env.PATH, LANG: 'C.UTF-8',
    PGHOST: url.hostname, PGPORT: url.port || '5432', PGDATABASE: 'postgres',
    PGUSER: decodeURIComponent(url.username), PGPASSWORD: decodeURIComponent(url.password),
    PGCONNECT_TIMEOUT: '10', PGSSLMODE: 'verify-full', PGGSSENCMODE: 'disable',
    PGSSLROOTCERT: path.resolve(root, 'config/release/certs/supabase-ca-bundle.crt'),
    PGOPTIONS: `-c default_transaction_read_only=${readOnly ? 'on' : 'off'} -c statement_timeout=${statementTimeoutMs} -c lock_timeout=5000`,
    PGAPPNAME: 'econovaria-release-pipeline',
  };
}

export function parseLedger(value, projectRef) {
  let parsed;
  try { parsed = typeof value === 'string' ? JSON.parse(value) : value; }
  catch { throw new AdapterError('LEDGER_INVALID', 'Database ledger response is not valid metadata.'); }
  const rows = Array.isArray(parsed) ? parsed : parsed?.migrations;
  requireThat(REF.test(projectRef ?? '') && (Array.isArray(parsed) || parsed?.projectRef === projectRef) &&
    Array.isArray(rows) && rows.every((row, index) => typeof row?.version === 'string' && /^\d{14}$/u.test(row.version) &&
      typeof row.name === 'string' && /^[a-z0-9_-]{0,160}$/iu.test(row.name) &&
      (index === 0 || row.version > rows[index - 1].version) &&
      ((row.statementCount === null && row.statementSha256 === null) ||
       (Number.isSafeInteger(row.statementCount) && row.statementCount >= 0 && HASH.test(row.statementSha256 ?? '')))),
  'LEDGER_INVALID', 'Migration ledger identities or statement fingerprints are invalid.');
  return { projectRef, migrations: rows.map(({ version, name, statementCount, statementSha256 }) =>
    ({ version, name, statementCount, statementSha256 })) };
}

// Reuses the established canonical path convention from the downloaded/multipart
// Edge verification scripts, adding comparison to checked-out Git source and graph closure.
export function canonicalEdgePath(raw, slug) {
  requireThat(SLUG.test(slug ?? '') && typeof raw === 'string', 'EDGE_SOURCE_INVALID', 'Invalid Edge source identity.');
  let name = raw.replaceAll('\\', '/').replace(/^\.\//u, '');
  const wrapper = `supabase/functions/${slug}/`;
  if (name.startsWith(wrapper) && /^(?:backend|src|supabase)\//u.test(name.slice(wrapper.length))) name = name.slice(wrapper.length);
  if (name.startsWith('backend/')) name = name.slice(8);
  requireThat(name && !name.startsWith('/') && !name.split('/').some((part) => part === '..' || part === '.' || !part) &&
    !/[\u0000-\u001f\u007f:]/u.test(name) && /^(?:src|supabase)\//u.test(name),
  'EDGE_SOURCE_PATH', 'Provider returned an unsafe or unknown source path.');
  return name;
}

function dispositionParameter(value, parameter) {
  const escaped = parameter.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
  const quoted = value?.match(new RegExp(`(?:^|;)\\s*${escaped}="((?:[^"\\\\]|\\\\.)*)"`, 'iu'));
  let result = quoted?.[1]?.replace(/\\"/gu, '"') ?? value?.match(new RegExp(`(?:^|;)\\s*${escaped}=([^;\\s]+)`, 'iu'))?.[1] ?? '';
  if (parameter === 'filename*' && result) {
    const encoded = result.match(/^(?:utf-8|us-ascii)'[^']*'(.*)$/iu);
    requireThat(encoded, 'EDGE_SOURCE_INVALID', 'Invalid encoded Edge filename.');
    try { result = decodeURIComponent(encoded[1]); } catch { throw new AdapterError('EDGE_SOURCE_INVALID', 'Invalid encoded Edge filename.'); }
  }
  return result;
}

export function parseEdgeSource({ body, contentType, slug }) {
  const payload = Buffer.from(body);
  requireThat(payload.length > 0 && payload.length <= 32 * 1024 * 1024, 'EDGE_SOURCE_INVALID', 'Edge source response is empty or too large.');
  let files = [];
  if (/^application\/json(?:;|$)/iu.test(contentType ?? '')) {
    let value;
    try { value = JSON.parse(payload.toString('utf8')); } catch { throw new AdapterError('EDGE_SOURCE_INVALID', 'Edge source JSON is invalid.'); }
    requireThat(value?.slug === slug && value.name === slug && Array.isArray(value.files), 'EDGE_SOURCE_INVALID', 'Edge source response identity differs.');
    files = value.files.map((row) => {
      requireThat(typeof row?.content === 'string', 'EDGE_SOURCE_INVALID', 'Edge source file is not text.');
      return { name: canonicalEdgePath(row.name, slug), content: Buffer.from(row.content, 'utf8') };
    });
  } else {
    const boundary = contentType?.match(/(?:^|;)\s*boundary=(?:"([^"]+)"|([^;\s]+))/iu);
    const token = boundary?.[1] ?? boundary?.[2];
    requireThat(/^multipart\//iu.test(contentType ?? '') && token && token.length <= 200 && !/[\r\n\u0000]/u.test(token),
      'EDGE_SOURCE_INVALID', 'Edge source response must be JSON or multipart source.');
    const delimiter = Buffer.from(`--${token}`);
    const next = Buffer.from(`\r\n--${token}`);
    const separator = Buffer.from('\r\n\r\n');
    let cursor = payload.indexOf(delimiter);
    let closed = false;
    requireThat(cursor === 0, 'EDGE_SOURCE_INVALID', 'Edge source multipart opening boundary is invalid.');
    while (cursor >= 0) {
      cursor += delimiter.length;
      if (payload.subarray(cursor, cursor + 2).toString() === '--') { closed = true; break; }
      requireThat(payload.subarray(cursor, cursor + 2).toString() === '\r\n', 'EDGE_SOURCE_INVALID', 'Edge source part delimiter is invalid.');
      const headerEnd = payload.indexOf(separator, cursor + 2);
      requireThat(headerEnd >= 0 && headerEnd - cursor <= 16384, 'EDGE_SOURCE_INVALID', 'Edge source headers are invalid.');
      const headers = {};
      for (const line of payload.subarray(cursor + 2, headerEnd).toString('utf8').split('\r\n')) {
        const colon = line.indexOf(':');
        requireThat(colon > 0, 'EDGE_SOURCE_INVALID', 'Edge source part header is malformed.');
        const key = line.slice(0, colon).toLowerCase().trim();
        requireThat(/^[a-z0-9-]+$/u.test(key) && !Object.hasOwn(headers, key), 'EDGE_SOURCE_INVALID', 'Edge source headers are ambiguous.');
        headers[key] = line.slice(colon + 1).trim();
      }
      const end = payload.indexOf(next, headerEnd + 4);
      requireThat(end >= 0, 'EDGE_SOURCE_INVALID', 'Edge source multipart closing boundary is missing.');
      const content = payload.subarray(headerEnd + 4, end);
      const rawPath = headers['supabase-path'] || dispositionParameter(headers['content-disposition'], 'filename*') || dispositionParameter(headers['content-disposition'], 'filename');
      if (rawPath) files.push({ name: canonicalEdgePath(rawPath, slug), content });
      else requireThat(dispositionParameter(headers['content-disposition'], 'name') === 'metadata', 'EDGE_SOURCE_INVALID', 'Edge source contains an unnamed part.');
      cursor = end + 2;
    }
    requireThat(closed, 'EDGE_SOURCE_INVALID', 'Edge source multipart body is incomplete.');
  }
  requireThat(files.length > 0 && files.length <= 10_000 && new Set(files.map((row) => row.name)).size === files.length &&
    files.some((row) => row.name === `supabase/functions/${slug}/index.ts`),
  'EDGE_SOURCE_INVALID', 'Edge source entrypoint is missing or file paths are duplicated.');
  return files.sort((a, b) => a.name.localeCompare(b.name));
}

export async function verifyEdgeSource({ root, slug, files }) {
  const backend = await realpath(path.join(root, 'backend'));
  const names = new Set(files.map((row) => row.name));
  const rows = [];
  const configPath = path.join(backend, 'supabase/functions', slug, 'deno.json');
  let imports = {};
  try { imports = JSON.parse(await readFile(configPath, 'utf8')).imports ?? {}; }
  catch (error) { if (error.code !== 'ENOENT') throw new AdapterError('EDGE_IMPORT_MAP', 'Canonical Edge import map is invalid.'); }
  for (const file of files) {
    const name = canonicalEdgePath(file.name, slug);
    const localPath = path.join(backend, name);
    let bytes;
    try {
      const resolved = await realpath(localPath);
      requireThat(resolved.startsWith(`${backend}${path.sep}`) && !(await lstat(localPath)).isSymbolicLink(),
        'EDGE_SOURCE_PATH', 'Edge source resolves outside the canonical checkout.');
      bytes = await readFile(localPath);
    } catch { throw new AdapterError('EDGE_SOURCE_MISMATCH', 'Deployed Edge source contains a file absent from canonical source.'); }
    requireThat(bytes.equals(file.content), 'EDGE_SOURCE_MISMATCH', 'Deployed Edge source bytes differ from the exact release checkout.');
    rows.push({ name, bytes: bytes.length, sha256: hash(bytes) });
    if (/\.[cm]?[jt]sx?$/u.test(name)) {
      for (const specifier of staticValueImports(bytes.toString('utf8'))) {
        const mapped = Object.hasOwn(imports, specifier) ? imports[specifier] : specifier;
        if (!mapped.startsWith('.')) continue;
        const base = mapped === specifier ? path.posix.dirname(name) : `supabase/functions/${slug}`;
        const dependency = path.posix.normalize(path.posix.join(base, mapped));
        requireThat(names.has(dependency), 'EDGE_SOURCE_INCOMPLETE', 'Deployed Edge source omits a local runtime dependency.');
      }
    }
  }
  rows.sort((a, b) => a.name.localeCompare(b.name));
  return { sourceSha256: hash(JSON.stringify(rows)), fileCount: rows.length, rows };
}

function safeProcessEnvironment(env, extra = {}) {
  return Object.fromEntries(Object.entries({ PATH: env.PATH ?? process.env.PATH, HOME: env.HOME,
    TMPDIR: env.TMPDIR, LANG: 'C.UTF-8', CI: 'true', NO_COLOR: '1', ...extra }).filter(([, value]) => value !== undefined));
}

export function createAdapters({ root = process.cwd(), env = process.env, configuration, run = runCommand,
  fetch: fetchImpl = globalThis.fetch, now = () => Date.now(), wait = sleep, verifyAcceptance } = {}) {
  requireThat(configuration?.environments && configuration?.repository && typeof run === 'function' && typeof fetchImpl === 'function',
    'ADAPTER_CONFIGURATION', 'Explicit environment and repository configuration is required.');
  const sourceRoot = path.resolve(root);
  const evidenceDirectory = configuration.evidenceDirectory ?? path.join(env.RUNNER_TEMP ?? path.join(sourceRoot, '.release-evidence'), 'econovaria-release-evidence');
  const observedDeployments = new Map();
  const predecessors = new Map();
  const nodeRuntime = () => {
    const version = configuration.toolchain?.node ?? '22.23.1';
    requireThat(/^\d+\.\d+\.\d+$/u.test(version), 'VERCEL_RUNTIME_VERSION', 'The release Node version is not pinned.');
    return `${version.split('.')[0]}.x`;
  };
  function target(environment) {
    const value = configuration.environments[environment];
    requireThat(['staging', 'production'].includes(environment) && value?.githubEnvironment === environment &&
      REF.test(value?.supabase?.projectRef ?? '') && value.supabase.url === `https://${value.supabase.projectRef}.supabase.co` &&
      (!env.SUPABASE_PROJECT_REF || env.SUPABASE_PROJECT_REF === value.supabase.projectRef),
    'ENVIRONMENT_BINDING', 'Protected environment and project binding differ.');
    const other = configuration.environments[environment === 'production' ? 'staging' : 'production'];
    requireThat(other?.supabase?.projectRef !== value.supabase.projectRef && other?.vercel?.projectId !== value.vercel?.projectId,
      'ENVIRONMENT_ISOLATION', 'Staging and production provider identities must differ.');
    return value;
  }
  const result = (environment, manifest, rest = {}) => ({ status: 'verified', environment,
    projectRef: target(environment).supabase.projectRef, releaseId: manifest?.id,
    sourceCommit: sourceCommit(manifest), verifiedAt: new Date(now()).toISOString(), ...rest });
  const execute = async (command, args, options, code) => {
    let output;
    try { output = await run(command, args, options); }
    catch { throw new AdapterError(code, 'Provider command did not complete; output has been withheld to protect credentials.'); }
    requireThat((output?.exitCode ?? output?.status) === 0 && !output.timedOut && !output.overflow && !output.unavailable,
      code, 'Provider command failed or timed out; completion is unverified and output has been withheld.');
    return String(output.stdout ?? '');
  };
  const git = (args) => execute('git', args, { cwd: sourceRoot,
    env: safeProcessEnvironment(env, { GIT_TERMINAL_PROMPT: '0' }), timeoutMs: 60_000 }, 'GIT_OPERATION_FAILED');
  async function exactSource(manifest) {
    const commit = sourceCommit(manifest);
    requireThat(COMMIT.test(commit ?? ''), 'SOURCE_IDENTITY', 'A full immutable source commit is required.');
    requireThat((await git(['rev-parse', 'HEAD'])).trim() === commit, 'SOURCE_IDENTITY', 'Checkout does not match release source.');
    requireThat(!(await git(['status', '--porcelain', '--untracked-files=all', '--', 'backend/src', 'backend/supabase/functions',
      'backend/supabase/config.toml', 'backend/supabase/edge-function-manifest.json', 'api', 'scripts/build-vercel-runtime-config.mjs', 'vercel.json'])).trim(),
    'SOURCE_DIRTY', 'Deployment source contains uncommitted or untracked runtime changes.');
  }
  async function sql(environment, query, { readOnly = true, timeoutMs = 40_000 } = {}) {
    const value = target(environment);
    const databaseUrl = env[value.supabase.databaseUrlSecret ?? 'SUPABASE_DB_URL'];
    const pgEnv = databaseEnvironment({ databaseUrl, projectRef: value.supabase.projectRef, root: sourceRoot,
      env, readOnly, statementTimeoutMs: readOnly ? 30_000 : 120_000 });
    requireThat(typeof query === 'string' && query.trim() && !/^\s*\\(?:!|connect|c\b|copy|i\b|ir\b|include|setenv|gexec|o\b)/imu.test(query),
      'DATABASE_INPUT', 'Database adapter accepts bounded SQL without psql shell, file, or connection commands.');
    return execute('psql', ['-X', '-w', '-qAt', '-v', 'ON_ERROR_STOP=1', '-f', '-'],
      { cwd: sourceRoot, env: pgEnv, input: query, timeoutMs }, readOnly ? 'DATABASE_CAPTURE_FAILED' : 'DATABASE_WRITE_UNVERIFIED');
  }
  async function request(origin, resource, { token, method = 'GET', body, timeoutMs = 20_000, raw = false } = {}) {
    requireThat(token && typeof token === 'string' && !/[\r\n]/u.test(token), 'PROVIDER_CREDENTIAL_REQUIRED', 'The configured provider credential is unavailable.');
    let response;
    try {
      response = await fetchImpl(new URL(resource, origin), { method,
        headers: { Authorization: `Bearer ${token}`, Accept: 'application/json', ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }), redirect: 'error', signal: AbortSignal.timeout(timeoutMs) });
    } catch { throw new AdapterError('PROVIDER_REQUEST_FAILED', 'Provider request did not complete; no success has been recorded.'); }
    requireThat(response.status >= 200 && response.status < 300, 'PROVIDER_RESPONSE_FAILED', `Provider request failed with HTTP ${Number(response.status)}.`);
    if (raw) return response;
    try { return await response.json(); } catch { throw new AdapterError('PROVIDER_METADATA_INVALID', 'Provider returned invalid metadata.'); }
  }
  const supabase = (environment, suffix, options = {}) => request('https://api.supabase.com',
    `/v1/projects/${target(environment).supabase.projectRef}${suffix ? `/${suffix}` : ''}`, { token: env.SUPABASE_ACCESS_TOKEN, ...options });
  const vercel = (environment, resource, options = {}) => {
    const value = target(environment).vercel;
    requireThat(/^prj_[a-zA-Z0-9]+$/u.test(value?.projectId ?? '') && /^team_[a-zA-Z0-9]+$/u.test(value?.teamId ?? env.VERCEL_TEAM_ID ?? ''),
      'VERCEL_BINDING', 'Explicit Vercel project and team identity are required.');
    const url = new URL(resource, 'https://api.vercel.com');
    url.searchParams.set('teamId', value.teamId ?? env.VERCEL_TEAM_ID);
    return request(url.origin, `${url.pathname}${url.search}`, { token: env.VERCEL_TOKEN, ...options });
  };

  async function vercelProject(environment) {
    const value = target(environment).vercel;
    requireThat(value.mode === 'api' && value.target === 'production' && !value.branch,
      'VERCEL_DEPLOYMENT_OWNER', 'Only the controlled API publisher is supported for both isolated production-target projects.');
    const project = await vercel(environment, `/v9/projects/${value.projectId}`);
    requireThat(project?.id === value.projectId && project.accountId === (value.teamId ?? env.VERCEL_TEAM_ID) &&
      String(project.link?.repoId) === String(configuration.repository.id),
    'VERCEL_BINDING', 'Vercel project is not connected to the configured repository and team.');
    return project;
  }
  async function canonicalDeploymentId(environment) {
    const value = target(environment).vercel;
    if (!value.canonicalOrigin) {
      requireThat(environment === 'staging', 'HEALTH_ORIGIN', 'Canonical production origin is required.');
      const project = await vercelProject(environment);
      const id = project.targets?.production?.id ?? null;
      requireThat(id === null || /^dpl_[a-zA-Z0-9]+$/u.test(id),
        'VERCEL_PUBLICATION_UNAVAILABLE', 'Staging production target has an invalid deployment identity.');
      return id;
    }
    let origin;
    try { origin = new URL(value.canonicalOrigin); } catch { throw new AdapterError('HEALTH_ORIGIN', 'Invalid canonical origin.'); }
    requireThat(origin.protocol === 'https:' && origin.origin === value.canonicalOrigin && !origin.username && !origin.password,
      'HEALTH_ORIGIN', 'Canonical origin must be an exact HTTPS origin.');
    const alias = await vercel(environment, `/v4/aliases/${encodeURIComponent(origin.hostname)}?projectId=${value.projectId}`);
    const id = alias?.deploymentId ?? alias?.deployment?.id;
    requireThat(alias?.projectId === value.projectId && alias.alias === origin.hostname && /^dpl_[a-zA-Z0-9]+$/u.test(id ?? ''),
      'VERCEL_ALIAS_BINDING', 'Canonical alias is not assigned to the configured project and a known deployment.');
    return id;
  }
  async function preflight(environment, manifest) {
    await exactSource(manifest);
    const value = target(environment);
    const pgEnv = databaseEnvironment({ databaseUrl: env[value.supabase.databaseUrlSecret ?? 'SUPABASE_DB_URL'],
      projectRef: value.supabase.projectRef, root: sourceRoot, env });
    try { requireThat((await lstat(pgEnv.PGSSLROOTCERT)).isFile(), 'DATABASE_TLS_CA', 'Protected database CA bundle is missing.'); }
    catch { throw new AdapterError('DATABASE_TLS_CA', 'Protected database CA bundle is missing.'); }
    const psqlVersion = await execute('psql', ['--version'], { cwd: sourceRoot, env: pgEnv, timeoutMs: 20_000 }, 'PSQL_UNAVAILABLE');
    requireThat(/^psql \(PostgreSQL\) 17(?:\.|\s)/u.test(psqlVersion.trim()), 'PSQL_VERSION', 'PostgreSQL 17 client is required for release execution.');
    const cliVersion = configuration.toolchain?.supabase ?? '2.109.1';
    const installed = await execute('supabase', ['--version'], { cwd: sourceRoot,
      env: safeProcessEnvironment(env, { SUPABASE_ACCESS_TOKEN: env.SUPABASE_ACCESS_TOKEN }), timeoutMs: 20_000 }, 'SUPABASE_CLI_UNAVAILABLE');
    requireThat(installed.trim() === cliVersion, 'SUPABASE_CLI_VERSION', 'Supabase CLI differs from the pinned release version.');
    deploymentPlan(await edgeManifest());
    const project = await supabase(environment, '');
    requireThat((project?.ref ?? project?.id) === value.supabase.projectRef && project.status === 'ACTIVE_HEALTHY',
      'SUPABASE_PROJECT_UNAVAILABLE', 'Supabase project identity or healthy active state did not verify.');
    const webProject = await vercelProject(environment);
    const predecessor = await canonicalDeploymentId(environment);
    predecessors.set(environment, predecessor);
    return result(environment, manifest, { scope: 'provider-and-tool-preflight', psqlMajor: 17,
      supabaseCliVersion: cliVersion, previousDeploymentId: predecessor,
      webNodeVersion: nodeRuntime(), providerProjectNodeVersion: webProject.nodeVersion ?? null,
      domainAssignment: 'disabled-on-create', publicationOwner: 'controlled-api' });
  }
  async function readPublication(environment, { allowAbsent = false } = {}) {
    await vercelProject(environment);
    const id = await canonicalDeploymentId(environment);
    if (id === null && allowAbsent === true && environment === 'staging' && !target(environment).vercel.canonicalOrigin) {
      return result(environment, undefined, { scope: 'current-publication', deploymentId: null,
        sourceCommit: null, publicationState: 'absent' });
    }
    requireThat(/^dpl_[a-zA-Z0-9]+$/u.test(id ?? ''), 'VERCEL_PUBLICATION_UNAVAILABLE', 'Current published deployment identity is unavailable.');
    const observed = await vercel(environment, `/v13/deployments/${id}?withGitRepoInfo=true`);
    const commit = observed?.gitSource?.sha ?? observed?.meta?.githubCommitSha;
    requireThat(COMMIT.test(commit ?? ''), 'VERCEL_PUBLICATION_UNAVAILABLE', 'Published source commit is unavailable.');
    const identity = checkDeployment(environment, { source: { commit } }, observed, { requireRuntimeVersion: false });
    if (!target(environment).vercel.canonicalOrigin) requireThat(observed.readySubstate === 'PROMOTED',
      'VERCEL_PUBLICATION_UNAVAILABLE', 'Staging provider current deployment is not promoted.');
    return result(environment, { source: { commit } }, { scope: 'current-publication', ...identity,
      origin: target(environment).vercel.canonicalOrigin ?? identity.deploymentUrl });
  }

  async function originDigest(environment) {
    // Management API `value` is a SHA-256 digest, never a recoverable plaintext
    // value. Only this public-origin setting is inspected or changed.
    const entries = await supabase(environment, 'secrets');
    requireThat(Array.isArray(entries) && entries.length <= 10_000,
      'ORIGIN_METADATA_INVALID', 'Supabase origin-setting metadata is unavailable.');
    const found = entries.filter((entry) => entry?.name === ORIGIN_SETTING);
    requireThat(found.length <= 1 && found.every((entry) => HASH.test(entry.value ?? '')),
      'ORIGIN_METADATA_INVALID', 'Supabase origin-setting metadata is incomplete or ambiguous.');
    return found[0]?.value ?? null;
  }
  function priorOriginStates(environment, receipt, originCheckpoint) {
    if (!receipt) return [];
    const { receiptSha256, ...content } = receipt;
    requireThat(receipt.schemaVersion === 1 && receipt.kind === 'econovaria-release-receipt' &&
      receipt.environment === environment && receipt.projectRef === target(environment).supabase.projectRef &&
      COMMIT.test(receipt.sourceCommit ?? '') && digest(content) === receiptSha256,
    'ORIGIN_RECEIPT_INVALID', 'Origin state requires an authenticated release receipt for this environment.');
    const states = [originCheckpoint, receipt.steps?.origins, receipt.originAdmission, receipt.steps?.preflight?.originAdmission].filter((state) =>
      state?.kind === 'release-web-origin-admission');
    const candidates = [];
    for (const state of states) {
      requireThat(state.schemaVersion === 1 && state.environment === environment &&
        state.projectRef === receipt.projectRef && state.sourceCommit === receipt.sourceCommit &&
        state.releaseId === receipt.releaseId && state.settingName === ORIGIN_SETTING && state.containsSecretValues === false,
      'ORIGIN_RECEIPT_INVALID', 'Origin admission state is bound to a different release or setting.');
      for (const candidate of [state, state.before].filter(Boolean)) {
        if (!Array.isArray(candidate.allowedOrigins) || !Array.isArray(candidate.baselineOrigins)) continue;
        const allowedOrigins = originList(candidate.allowedOrigins.join(','));
        const baselineOrigins = originList(candidate.baselineOrigins.join(','));
        requireThat(baselineOrigins.every((origin) => allowedOrigins.includes(origin)),
          'ORIGIN_RECEIPT_INVALID', 'The recorded approved baseline is not preserved in its admitted origins.');
        // Producer output uses canonical comma serialization. A first protected
        // baseline with different whitespace can still be authenticated below
        // using the original protected value, never by guessing serialization.
        if ((candidate.valueSha256 === null && allowedOrigins.length === 0) ||
          candidate.valueSha256 === hash(allowedOrigins.join(','))) {
          candidates.push({ valueSha256: candidate.valueSha256, allowedOrigins, baselineOrigins });
        }
      }
    }
    return candidates;
  }
  async function originBaseline(environment, { previousReceipt, qualifiedReceipt, originCheckpoint, continuation, manifest } = {}) {
    if (continuation) {
      const { proof } = validateContinuationEnvelope(continuation, { environment,
        projectRef: target(environment).supabase.projectRef, manifest });
      requireThat(previousReceipt && previousReceipt.receiptSha256 === proof.failed.receiptSha256 &&
        digest(previousReceipt) === digest(continuation.selected.receipt),
      'ORIGIN_RECEIPT_INVALID', 'Continuation origin state must use the authenticated selected failed receipt unchanged.');
      if (qualifiedReceipt) requireThat(proof.baseline && qualifiedReceipt.receiptSha256 === proof.baseline.receiptSha256 &&
        qualifiedReceipt.releaseId === proof.baseline.releaseId && qualifiedReceipt.sourceCommit === proof.baseline.sourceCommit &&
        qualifiedReceipt.candidateSha256 === proof.baseline.candidateSha256,
      'ORIGIN_RECEIPT_INVALID', 'The qualified origin predecessor differs from the authenticated continuation baseline.');
      if (originCheckpoint) requireThat(digest(originCheckpoint) === proof.failed.originAdmissionSha256 &&
        digest(originCheckpoint) === digest(continuation.selected.originAdmission),
      'ORIGIN_RECEIPT_INVALID', 'The independent origin checkpoint differs from the authenticated failed artifact.');
    } else requireThat(originCheckpoint === undefined || originCheckpoint === null,
      'ORIGIN_RECEIPT_INVALID', 'An independent origin checkpoint requires its authenticated continuation envelope.');
    if (qualifiedReceipt) requireThat(qualifiedReceipt.status === 'completed',
      'ORIGIN_RECEIPT_INVALID', 'The preserved runtime predecessor must have a completed qualified receipt.');
    const valueSha256 = await originDigest(environment);
    const previous = [...priorOriginStates(environment, previousReceipt, originCheckpoint),
      ...priorOriginStates(environment, qualifiedReceipt)];
    const matched = previous.find((candidate) => candidate.valueSha256 === valueSha256);
    if (matched) return { ...matched, provenance: 'authenticated-release-receipt' };
    const protectedValue = env[ORIGIN_SETTING];
    if (typeof protectedValue === 'string' && hash(protectedValue) === valueSha256) {
      const allowedOrigins = originList(protectedValue);
      return { valueSha256, allowedOrigins, baselineOrigins: allowedOrigins, provenance: 'protected-environment' };
    }
    if (!previous.length && protectedValue === undefined && (valueSha256 === null || valueSha256 === hash(''))) {
      return { valueSha256, allowedOrigins: [], baselineOrigins: [], provenance: 'provider-empty' };
    }
    throw new AdapterError('ORIGIN_BASELINE_REQUIRED',
      'The current allowed-origin value cannot be recovered from provider hashes. Supply its exact protected baseline or an authenticated matching release state; no existing origins were replaced.');
  }
  async function preflightOriginAdmission(environment, manifest, options = {}) {
    const baseline = await originBaseline(environment, { ...options, manifest });
    return result(environment, manifest, { schemaVersion: 1, kind: 'release-web-origin-admission',
      scope: 'origin-admission-baseline', settingName: ORIGIN_SETTING,
      valueSha256: baseline.valueSha256, baselineOriginCount: baseline.baselineOrigins.length,
      baselineOrigins: baseline.baselineOrigins, allowedOrigins: baseline.allowedOrigins,
      managedOrigins: baseline.allowedOrigins.filter((origin) => !baseline.baselineOrigins.includes(origin)),
      provenance: baseline.provenance, mutationAttempted: false, containsSecretValues: false });
  }
  async function admitWebOrigin(environment, manifest, { deploymentId, previousReceipt, qualifiedReceipt,
    originCheckpoint, continuation } = {}) {
    const baseline = await originBaseline(environment, { previousReceipt, qualifiedReceipt, originCheckpoint, continuation, manifest });
    const candidate = await verifyArtifactWeb(environment, manifest, { deploymentId });
    const currentId = await canonicalDeploymentId(environment);
    const current = currentId ? await readPublication(environment) : null;
    let previous;
    const qualified = qualifiedReceipt ?? (previousReceipt?.status === 'completed' ? previousReceipt : null);
    if (qualified) {
      const previousId = qualified.steps?.publication?.deploymentId ?? qualified.steps?.web?.deploymentId;
      requireThat(previousId, 'ORIGIN_PREDECESSOR_REQUIRED', 'The authenticated predecessor has no qualified web deployment identity.');
      previous = await verifyArtifactWeb(environment, { id: qualified.releaseId,
        source: { commit: qualified.sourceCommit } }, { deploymentId: previousId });
    }
    const requiredOrigins = originList([target(environment).vercel.canonicalOrigin, current?.origin,
      current?.deploymentUrl, previous?.origin, candidate.origin].filter(Boolean).join(','));
    const allowedOrigins = originList([...baseline.baselineOrigins, ...requiredOrigins].join(','));
    const value = allowedOrigins.join(',');
    const valueSha256 = hash(value);
    let record = { ...result(environment, manifest), schemaVersion: 1, kind: 'release-web-origin-admission',
      status: 'running', settingName: ORIGIN_SETTING, scope: 'exact-runtime-origin-admission',
      candidateDeploymentId: deploymentId, candidateOrigin: candidate.origin,
      baselineOrigins: baseline.baselineOrigins, allowedOrigins,
      managedOrigins: allowedOrigins.filter((origin) => !baseline.baselineOrigins.includes(origin)),
      removedManagedOrigins: baseline.allowedOrigins.filter((origin) => !allowedOrigins.includes(origin)),
      valueSha256, before: { valueSha256: baseline.valueSha256,
        allowedOrigins: baseline.allowedOrigins, baselineOrigins: baseline.baselineOrigins },
      provenance: baseline.provenance, mutationAttempted: false, containsSecretValues: false };
    const evidenceFile = path.join(evidenceDirectory, `origin-admission-${environment}-${hash(manifest.id)}.json`);
    const save = async () => writeJson(evidenceFile, record);
    try {
      await save();
      requireThat(await originDigest(environment) === baseline.valueSha256,
        'ORIGIN_STATE_CHANGED', 'Allowed-origin configuration changed before admission; no overwrite was attempted.');
      if (valueSha256 !== baseline.valueSha256) {
        record = { ...record, mutationAttempted: true, attemptedAt: new Date(now()).toISOString() };
        await save();
        // This is a one-name upsert. Session encryption, service credentials and
        // every other provider secret are deliberately absent from the request.
        await supabase(environment, 'secrets', { method: 'POST', body: [{ name: ORIGIN_SETTING, value }], raw: true });
      }
      const attempts = configuration.originPollAttempts ?? 10;
      const interval = configuration.originPollIntervalMs ?? 1000;
      requireThat(Number.isSafeInteger(attempts) && attempts > 0 && attempts <= 30 &&
        Number.isSafeInteger(interval) && interval > 0 && interval <= 5000,
      'ORIGIN_POLL_LIMIT', 'Origin readback polling must be bounded.');
      let matched = false;
      for (let attempt = 0; attempt < attempts; attempt++) {
        const observed = await originDigest(environment);
        if (observed === valueSha256) { matched = true; break; }
        requireThat(observed === baseline.valueSha256, 'ORIGIN_STATE_CHANGED', 'Origin readback observed an unrelated concurrent change.');
        if (attempt + 1 < attempts) await wait(interval);
      }
      requireThat(matched, 'ORIGIN_ADMISSION_UNVERIFIED', 'The provider did not verify the exact new origin configuration.');
      record = { ...record, status: 'verified', verifiedAt: new Date(now()).toISOString(), evidenceFile };
      await save();
      return record;
    } catch (error) {
      record = { ...record, status: 'unverified', failureCode: error.code ?? 'ORIGIN_ADMISSION_FAILED',
        failedAt: new Date(now()).toISOString(), evidenceFile };
      try { await save(); } catch { record.failureReceiptPersisted = false; }
      const failure = new AdapterError(error.code ?? 'ORIGIN_ADMISSION_FAILED',
        'Exact-origin admission did not verify. Review its sanitized attempt receipt before retrying.');
      failure.originAdmission = record;
      throw failure;
    }
  }
  async function verifyOriginAdmission(environment, manifest, { receipt, deploymentId, qualifiedReceipt,
    originCheckpoint, continuation } = {}) {
    const baseline = await originBaseline(environment, { previousReceipt: receipt, qualifiedReceipt,
      originCheckpoint, continuation, manifest: continuation ? undefined : manifest });
    const candidate = await verifyArtifactWeb(environment, manifest, { deploymentId });
    requireThat(baseline.allowedOrigins.includes(candidate.origin) &&
      (!target(environment).vercel.canonicalOrigin || baseline.allowedOrigins.includes(target(environment).vercel.canonicalOrigin)),
    'ORIGIN_NOT_ADMITTED', 'The exact rollback artifact origin is no longer admitted; read-only recovery cannot authorize an expired preview.');
    return result(environment, manifest, { schemaVersion: 1, kind: 'release-web-origin-admission',
      scope: 'existing-runtime-origin-admission', settingName: ORIGIN_SETTING,
      candidateDeploymentId: deploymentId, candidateOrigin: candidate.origin,
      baselineOrigins: baseline.baselineOrigins, allowedOrigins: baseline.allowedOrigins,
      managedOrigins: baseline.allowedOrigins.filter((origin) => !baseline.baselineOrigins.includes(origin)),
      removedManagedOrigins: [], valueSha256: baseline.valueSha256,
      provenance: baseline.provenance, mutationAttempted: false, containsSecretValues: false });
  }

  async function readLedger(environment) {
    const projectRef = target(environment).supabase.projectRef;
    return parseLedger(await sql(environment, `BEGIN TRANSACTION READ ONLY;\n${captureMigrationLedgerSql(projectRef)}\nROLLBACK;`), projectRef);
  }
  async function readSchema(environment) {
    target(environment);
    const outputs = {};
    for (const [name, file, version] of [
      ['schema', 'export-effective-schema-v2.sql', 'econovaria.release-integrity.raw-schema-evidence.v2'],
      ['catalog', 'export-runtime-catalog-v2.sql', 'econovaria.phase15.catalog-supplement.v2'],
    ]) {
      const query = await readFile(path.join(sourceRoot, 'scripts/release-pipeline/sql', file), 'utf8');
      let captured;
      try { captured = JSON.parse(await sql(environment, query)); }
      catch { throw new AdapterError('SCHEMA_CAPTURE_FAILED', 'Read-only effective schema or runtime catalog capture failed.'); }
      requireThat(captured?.schemaVersion === version, 'SCHEMA_CAPTURE_INVALID', 'Schema or runtime catalog returned an unsupported evidence shape.');
      outputs[name] = captured;
    }
    return outputs;
  }
  async function applyMigrations(environment, { sql: transaction, plan, manifest } = {}) {
    requireThat(plan?.target?.environment === environment && plan.target.projectRef === target(environment).supabase.projectRef &&
      Array.isArray(plan.pending) && /^BEGIN READ WRITE;/u.test(transaction ?? '') && /COMMIT;\s*$/u.test(transaction ?? ''),
    'MIGRATION_PLAN_BINDING', 'An exact environment-bound atomic migration plan is required.');
    await exactSource(manifest);
    await sql(environment, transaction, { readOnly: false, timeoutMs: configuration.migrationTimeoutMs ?? 600_000 });
    const ledger = await readLedger(environment);
    let verification;
    try { verification = verifyAppliedPlan(plan, ledger); }
    catch { throw new AdapterError('MIGRATION_AFTER_STATE', 'Migration ledger did not verify against the complete planned after-state.'); }
    return result(environment, manifest, { scope: 'migration-ledger', appliedCount: plan.pending.length,
      ledger, ledgerSha256: verification.ledgerSha256, effectiveSchemaVerified: false });
  }

  async function edgeManifest() {
    let inventory;
    try { inventory = JSON.parse(await readFile(path.join(sourceRoot, configuration.edgeInventoryPath ?? 'backend/supabase/edge-function-manifest.json'), 'utf8')); }
    catch { throw new AdapterError('EDGE_MANIFEST_INVALID', 'Canonical Edge inventory is unavailable.'); }
    requireThat(!inventory.environments && inventory.environmentConfiguration === 'config/release/environments.json',
      'EDGE_MANIFEST_TARGET', 'Edge source catalog must delegate target identities to the central release configuration.');
    return inventory;
  }
  async function verifyEdge(environment, manifest) {
    await exactSource(manifest);
    const inventory = await edgeManifest();
    const planned = deploymentPlan(inventory);
    assertRequiredWorkers(manifest, planned.map(entry => entry.slug));
    const actual = await supabase(environment, 'functions');
    const validation = validateInventory({ manifest: inventory, environment, inventory: actual });
    requireThat(validation.ok && validation.projectRef === target(environment).supabase.projectRef,
      'EDGE_INVENTORY_MISMATCH', 'Deployed Edge inventory, target, JWT policy, versions, or bundle digests differ from canonical inventory.');
    const functions = [];
    for (const entry of planned) {
      const metadata = actual.find((row) => row.slug === entry.slug);
      requireThat(metadata.status === 'ACTIVE', 'EDGE_NOT_ACTIVE', 'A canonical Edge function is not active.');
      const response = await supabase(environment, `functions/${entry.slug}/body`, { raw: true });
      let bytes;
      try { bytes = Buffer.from(await response.arrayBuffer()); }
      catch { throw new AdapterError('EDGE_SOURCE_UNAVAILABLE', 'Deployed Edge source could not be downloaded.'); }
      const files = parseEdgeSource({ body: bytes, contentType: response.headers.get('content-type'), slug: entry.slug });
      const verified = await verifyEdgeSource({ root: sourceRoot, slug: entry.slug, files });
      functions.push({ name: entry.slug, verifyJwt: entry.verifyJwt, version: metadata.version,
        bundleSha256: metadata.ezbr_sha256, sourceSha256: verified.sourceSha256, fileCount: verified.fileCount });
    }
    return result(environment, manifest, { scope: 'edge-source-and-inventory', functions,
      sourceInventorySha256: hash(JSON.stringify(functions.map(({ name, verifyJwt, sourceSha256 }) => ({ name, verifyJwt, sourceSha256 })))) });
  }
  async function deployEdge(environment, manifest) {
    target(environment);
    await exactSource(manifest);
    const inventory = await edgeManifest();
    const planned = deploymentPlan(inventory);
    assertRequiredWorkers(manifest, planned.map(entry => entry.slug));
    const cliVersion = configuration.toolchain?.supabase ?? '2.109.1';
    const cliEnv = safeProcessEnvironment(env, { SUPABASE_ACCESS_TOKEN: env.SUPABASE_ACCESS_TOKEN });
    requireThat(cliEnv.SUPABASE_ACCESS_TOKEN, 'PROVIDER_CREDENTIAL_REQUIRED', 'Supabase deployment credential is unavailable.');
    const version = await execute('supabase', ['--version'], { cwd: sourceRoot, env: cliEnv, timeoutMs: 20_000 }, 'SUPABASE_CLI_UNAVAILABLE');
    requireThat(version.trim() === cliVersion, 'SUPABASE_CLI_VERSION', 'Supabase CLI differs from the pinned release version.');
    for (const entry of planned) {
      await execute('supabase', ['functions', 'deploy', entry.slug, '--workdir', 'backend', '--project-ref',
        target(environment).supabase.projectRef, '--use-api', ...(entry.verifyJwt ? [] : ['--no-verify-jwt'])],
      { cwd: sourceRoot, env: cliEnv, timeoutMs: 180_000 }, 'EDGE_DEPLOYMENT_UNVERIFIED');
    }
    // Retirement is an explicit manifest change, not an automatic delete of unknown functions.
    return verifyEdge(environment, manifest);
  }

  function checkDeployment(environment, manifest, deployment, { requireRuntimeVersion = true } = {}) {
    const value = target(environment).vercel;
    const commit = deployment?.gitSource?.sha ?? deployment?.meta?.githubCommitSha;
    const repo = deployment?.gitSource?.repoId ?? deployment?.meta?.githubRepoId;
    requireThat(/^dpl_[a-zA-Z0-9]+$/u.test(deployment?.id ?? '') && deployment.projectId === value.projectId &&
      commit === sourceCommit(manifest) && String(repo) === String(configuration.repository.id) &&
      deployment.target === (value.target ?? 'production'),
    'VERCEL_DEPLOYMENT_IDENTITY', 'Vercel deployment project, source repository, commit, or target differs from the release.');
    requireThat(deployment.readyState === 'READY' && !deployment.aliasError,
      'VERCEL_DEPLOYMENT_NOT_READY', 'Exact-source Vercel deployment is not ready or alias assignment failed.');
    const observedNodeVersion = deployment.nodeVersion ?? deployment.projectSettings?.nodeVersion;
    if (requireRuntimeVersion) requireThat(observedNodeVersion === nodeRuntime(),
      'VERCEL_RUNTIME_VERSION', 'The deployment Node runtime differs from the qualified release major version.');
    return { deploymentId: deployment.id, deploymentUrl: `https://${deployment.url}`,
      projectId: value.projectId, target: deployment.target, sourceCommit: commit,
      nodeVersion: observedNodeVersion ?? null };
  }
  async function health(environment, manifest, origin) {
    let url;
    try { url = new URL(origin); } catch { throw new AdapterError('HEALTH_ORIGIN', 'Canonical runtime origin is unavailable.'); }
    const canonical = target(environment).vercel.canonicalOrigin;
    requireThat(url.protocol === 'https:' && !url.username && !url.password && !url.search && !url.hash && url.pathname === '/' &&
      (url.origin === canonical || url.hostname.endsWith('.vercel.app')),
    'HEALTH_ORIGIN', 'Runtime health must use an allowlisted canonical or Vercel deployment origin.');
    let response;
    try {
      response = await fetchImpl(new URL('/api/health', url), { method: 'GET', redirect: 'error',
        headers: { Accept: 'application/json', 'Cache-Control': 'no-cache',
          ...(env.VERCEL_AUTOMATION_BYPASS_SECRET ? { 'x-vercel-protection-bypass': env.VERCEL_AUTOMATION_BYPASS_SECRET } : {}) },
        signal: AbortSignal.timeout(15_000) });
    } catch { throw new AdapterError('RUNTIME_HEALTH_UNAVAILABLE', 'Runtime health could not be read.'); }
    requireThat(response.status === 200, 'RUNTIME_HEALTH_UNAVAILABLE', 'Runtime health is not available at the required origin.');
    let value;
    try { value = await response.json(); } catch { throw new AdapterError('RUNTIME_HEALTH_INVALID', 'Runtime health did not return metadata.'); }
    requireThat(value?.ok === true && value.status === 'ready' && value.environment === environment &&
      value.projectRef === target(environment).supabase.projectRef && value.sourceCommit === sourceCommit(manifest),
    'RUNTIME_IDENTITY_MISMATCH', 'Served runtime identity differs from the exact source and database target.');
    return { origin: url.origin, status: 'verified', environment, projectRef: value.projectRef, sourceCommit: value.sourceCommit };
  }
  async function deployment(environment, manifest, deploymentId) {
    if (deploymentId) {
      requireThat(/^dpl_[a-zA-Z0-9]+$/u.test(deploymentId), 'VERCEL_DEPLOYMENT_IDENTITY', 'Invalid deployment identity.');
      return vercel(environment, `/v13/deployments/${deploymentId}?withGitRepoInfo=true`);
    }
    const listing = await vercel(environment, `/v6/deployments?projectId=${target(environment).vercel.projectId}&target=production&limit=100`);
    requireThat(Array.isArray(listing?.deployments), 'VERCEL_METADATA_INVALID', 'Vercel deployment inventory is unavailable.');
    const match = listing.deployments.find((row) => (row.meta?.githubCommitSha ?? row.gitSource?.sha) === sourceCommit(manifest));
    if (!match) return null;
    return deployment(environment, manifest, match.uid ?? match.id);
  }
  async function verifyWeb(environment, manifest, { deploymentId, published = true } = {}) {
    const resolvedId = deploymentId ?? (published
      ? await canonicalDeploymentId(environment) : observedDeployments.get(environment));
    const observed = await deployment(environment, manifest, resolvedId);
    const identity = checkDeployment(environment, manifest, observed);
    const canonical = target(environment).vercel.canonicalOrigin;
    requireThat(environment === 'staging' || canonical, 'HEALTH_ORIGIN', 'Canonical production origin is required for release verification.');
    requireThat(published || (observed.autoAssignCustomDomains === false && observed.readySubstate !== 'PROMOTED'),
      'VERCEL_UNPUBLISHED_BUILD_REQUIRED', 'Candidate must be staged without automatically assigning custom domains.');
    const identityHealth = await health(environment, manifest, identity.deploymentUrl);
    const canonicalHealth = published && canonical ? await health(environment, manifest, canonical) : null;
    if (published) {
      requireThat(await canonicalDeploymentId(environment) === identity.deploymentId,
        'VERCEL_PUBLICATION_UNVERIFIED', 'Current publication does not serve the verified deployment identity.');
      if (!canonical) requireThat(observed.readySubstate === 'PROMOTED',
        'VERCEL_PUBLICATION_UNVERIFIED', 'Provider has not marked the staging deployment as promoted.');
    }
    return result(environment, manifest, { scope: 'web-deployment-and-runtime-identity', ...identity, identityHealth, canonicalHealth,
      origin: published && canonical ? canonical : identity.deploymentUrl, published, playerStaffAcceptanceVerified: false });
  }
  async function verifyArtifactWeb(environment, manifest, { deploymentId } = {}) {
    requireThat(/^dpl_[a-zA-Z0-9]+$/u.test(deploymentId ?? ''), 'VERCEL_DEPLOYMENT_IDENTITY',
      'Recovery acceptance requires the exact previously qualified deployment ID.');
    const observed = await deployment(environment, manifest, deploymentId);
    const identity = checkDeployment(environment, manifest, observed);
    const identityHealth = await health(environment, manifest, identity.deploymentUrl);
    return result(environment, manifest, { scope: 'immutable-web-artifact-identity', ...identity,
      identityHealth, origin: identity.deploymentUrl, playerStaffAcceptanceVerified: false });
  }
  async function awaitWeb(environment, manifest, options) {
    const attempts = configuration.webPollAttempts ?? 60;
    const interval = configuration.webPollIntervalMs ?? 5_000;
    requireThat(Number.isSafeInteger(attempts) && attempts > 0 && attempts <= 180 && Number.isSafeInteger(interval) && interval >= 1 && interval <= 30_000,
      'VERCEL_TIMEOUT', 'Vercel convergence polling must be bounded.');
    let last;
    for (let index = 0; index < attempts; index++) {
      try { return await verifyWeb(environment, manifest, options); }
      catch (error) {
        last = error;
        if (!['VERCEL_DEPLOYMENT_IDENTITY', 'VERCEL_DEPLOYMENT_NOT_READY', 'RUNTIME_HEALTH_UNAVAILABLE', 'RUNTIME_IDENTITY_MISMATCH', 'VERCEL_PUBLICATION_UNVERIFIED'].includes(error.code)) throw error;
      }
      if (index < attempts - 1) await wait(interval);
    }
    throw new AdapterError('VERCEL_CONVERGENCE_TIMEOUT', 'Exact-source deployment and canonical runtime did not converge.', { lastCode: last?.code });
  }
  async function deployWeb(environment, manifest) {
    await exactSource(manifest);
    const value = target(environment).vercel;
    const project = await vercelProject(environment);
    const current = await canonicalDeploymentId(environment);
    if (predecessors.has(environment)) requireThat(current === predecessors.get(environment),
      'VERCEL_PREDECESSOR_CHANGED', 'Canonical predecessor changed since preflight.');
    else predecessors.set(environment, current);
    // The official Vercel client CreateDeploymentOptions supports this flag;
    // production-target builds use production configuration but serve no custom
    // domains until the explicit /v10/projects/.../promote operation below.
    const created = await vercel(environment, '/v13/deployments', { method: 'POST', body: {
      name: project.name, project: value.projectId, target: value.target, autoAssignCustomDomains: false,
      projectSettings: { nodeVersion: nodeRuntime() },
      gitSource: { type: 'github', repoId: configuration.repository.id, ref: sourceCommit(manifest), sha: sourceCommit(manifest) },
      meta: { econovariaReleaseId: manifest.id, econovariaSourceCommit: sourceCommit(manifest) },
    } });
    requireThat(/^dpl_[a-zA-Z0-9]+$/u.test(created?.id ?? ''), 'VERCEL_DEPLOYMENT_UNVERIFIED', 'Vercel did not return a deployment identity.');
    observedDeployments.set(environment, created.id);
    const verified = await awaitWeb(environment, manifest, { deploymentId: created.id, published: false });
    return { ...verified, previousDeploymentId: current };
  }
  async function publishWeb(environment, manifest, { deploymentId, expectedPredecessor } = {}) {
    const value = target(environment).vercel;
    await vercelProject(environment);
    const staged = await verifyWeb(environment, manifest, { deploymentId, published: false });
    const predecessor = expectedPredecessor ?? predecessors.get(environment);
    requireThat(predecessor !== undefined && (predecessor === null || /^dpl_[a-zA-Z0-9]+$/u.test(predecessor)),
      'VERCEL_PREDECESSOR_REQUIRED', 'Publication requires the captured canonical deployment predecessor.');
    requireThat(await canonicalDeploymentId(environment) === predecessor,
      'VERCEL_PREDECESSOR_CHANGED', 'Canonical predecessor changed; publication was not attempted.');
    await vercel(environment, `/v10/projects/${value.projectId}/promote/${staged.deploymentId}`, { method: 'POST', body: {}, raw: true });
    return awaitWeb(environment, manifest, { deploymentId: staged.deploymentId, published: true });
  }
  async function verifyRuntime(environment, manifest, options = {}) {
    const edge = await verifyEdge(environment, manifest);
    const web = await verifyWeb(environment, manifest, options);
    return result(environment, manifest, { scope: 'runtime-identity-and-edge-source', edge, web,
      schemaCompatible: false, playerStaffAcceptanceVerified: false });
  }
  async function captureRecovery(environment, manifest, { backup, restore, recoveryPoint, capture, restoreQualification, procedureSha256 } = {}) {
    if (restoreQualification) return assessProductionRecovery({ environment, projectRef: target(environment).supabase.projectRef,
      manifest, backup, capture, restoreQualification, procedureSha256, now: now(), maxAgeMs: configuration.recovery.maxAgeMs,
      restoreQualificationMaxAgeMs: configuration.recovery.restoreQualificationMaxAgeMs });
    return assessRestore({ environment, projectRef: target(environment).supabase.projectRef, manifest,
      backup, restore, recoveryPoint, now: now(), maxAgeMs: configuration.recovery?.maxAgeMs });
  }
  function inspectScheduler(environment, options) {
    requireThat(environment === 'staging', 'STAGING_SCHEDULER_TARGET', 'Only staging has a disabled scheduler profile.');
    return inspectStagingScheduler({ ...options, target: target(environment), read: query => sql(environment, query) });
  }
  function registerScheduler(environment, options) {
    requireThat(environment === 'staging' && env.RELEASE_ENVIRONMENT === environment && env.RELEASE_OPERATION === 'staging',
      'STAGING_SCHEDULER_TARGET', 'Only the protected staging release can register the disabled scheduler.');
    return registerStagingScheduler({ ...options, target: target(environment), now,
      read: query => sql(environment, query), write: query => sql(environment, query, { readOnly: false }),
      checkpoint: receipt => checkpointWorkers({ env, environment, target: target(environment), receipt }) });
  }
  function maintenance(environment) {
    return createMaintenanceController({ environment, projectRef: target(environment).supabase.projectRef,
      policy: target(environment).maintenance ?? configuration.maintenance, evidenceDirectory, now, wait,
      checkpoint: receipt => checkpointWorkers({ env, environment, target: target(environment), receipt }),
      executeRead: (query) => sql(environment, query), executeWrite: (query) => sql(environment, query, { readOnly: false }) });
  }
  const holdWorkers = (environment, { manifest, callerEvidence } = {}) => maintenance(environment).hold({
    releaseId: manifest?.id, sourceCommit: sourceCommit(manifest), callerEvidence });
  const resumeWorkers = (environment, options) => maintenance(environment).resume(options);
  const restoreWorkerHold = (environment, hold, { manifest, callerEvidence } = {}) => maintenance(environment).restore(hold, {
    releaseId: manifest?.id ?? hold?.releaseId, sourceCommit: sourceCommit(manifest) ?? hold?.sourceCommit, callerEvidence });
  const continueWorkerHold = (environment, options) => maintenance(environment).continueHold(options);
  async function verifyWorkerHold(environment, { manifest, hold } = {}) {
    requireThat(typeof manifest?.id === 'string' && COMMIT.test(sourceCommit(manifest) ?? ''),
      'MAINTENANCE_RECEIPT_INVALID', 'The worker guard requires the exact current candidate identity.');
    const checked = validateWorkerHold(hold, { environment, projectRef: target(environment).supabase.projectRef,
      releaseId: manifest?.id, sourceCommit: sourceCommit(manifest), candidateSha256: manifest?.candidateSha256,
      policy: target(environment).maintenance ?? configuration.maintenance, now: now() });
    const guard = maintenanceGuardSql({ hold, policy: target(environment).maintenance ?? configuration.maintenance });
    await sql(environment, `BEGIN TRANSACTION READ ONLY;\n${guard}\nROLLBACK;`);
    return result(environment, manifest, { scope: 'current-worker-hold', priorStateSha256: hold.priorStateSha256,
      ...(checked.adopted ? { originalHoldSha256: checked.originalHoldSha256,
        continuationSha256: checked.continuationSha256 } : {}),
      ...(hold.callerEvidenceExpiresAt ? { callerEvidenceExpiresAt: hold.callerEvidenceExpiresAt } : {}) });
  }

  async function rollbackWeb(environment, manifest, { expectedPredecessor } = {}) {
    const value = target(environment).vercel;
    const id = manifest.deployment?.web?.deploymentId ?? manifest.web?.deploymentId;
    const previous = await deployment(environment, manifest, id);
    checkDeployment(environment, manifest, previous);
    requireThat(previous.readySubstate === 'PROMOTED', 'ROLLBACK_ARTIFACT_UNPUBLISHED', 'Rollback requires a previously promoted production-target artifact.');
    requireThat(expectedPredecessor !== undefined && await canonicalDeploymentId(environment) === expectedPredecessor,
      'ROLLBACK_PREDECESSOR_CHANGED', 'Canonical predecessor changed; artifact rollback was not attempted.');
    if (expectedPredecessor === previous.id) return { ...await verifyWeb(environment, manifest,
      { deploymentId: previous.id, published: true }), publicationAction: 'already_published' };
    // The same controlled provider owner restores a previously promoted artifact;
    // Vercel's rollback endpoint retains its build and environment snapshot.
    await vercel(environment, `/v9/projects/${value.projectId}/rollback/${previous.id}`, { method: 'POST', body: {}, raw: true });
    return awaitWeb(environment, manifest, { deploymentId: previous.id, published: true });
  }
  async function rollbackArtifacts(environment, options = {}) {
    const { manifest, previousManifest, compatibility, hold, sourceRoot: previousRoot } = options;
    requireThat(typeof previousRoot === 'string', 'ROLLBACK_SOURCE_REQUIRED', 'A separate checkout of the exact previous source is required.');
    validateArtifactRollback({ environment, projectRef: target(environment).supabase.projectRef,
      manifest, previousManifest, compatibility, hold, now: now() });
    requireThat(typeof verifyAcceptance === 'function', 'ROLLBACK_ADAPTER_REQUIRED', 'Player and Staff acceptance must be configured before rollback.');
    // All restoration capabilities and the observed publication predecessor are
    // checked before changing either artifact. Provider POST has no atomic CAS;
    // the canonical workflow concurrency group serializes this release owner.
    const previousDeployment = await deployment(environment, previousManifest,
      previousManifest.deployment?.web?.deploymentId ?? previousManifest.web?.deploymentId);
    checkDeployment(environment, previousManifest, previousDeployment);
    requireThat(previousDeployment.readySubstate === 'PROMOTED', 'ROLLBACK_ARTIFACT_UNPUBLISHED', 'Previous artifact was never promoted; no rollback mutation was attempted.');
    await vercelProject(environment);
    requireThat(options.expectedPredecessor !== undefined &&
      await canonicalDeploymentId(environment) === options.expectedPredecessor,
    'ROLLBACK_PREDECESSOR_CHANGED', 'Canonical predecessor changed; no rollback mutation was attempted.');
    if (hold) await verifyWorkerHold(environment, { manifest, hold });
    const previousAdapters = createAdapters({ root: previousRoot, env, configuration, run, fetch: fetchImpl, now, wait, verifyAcceptance });
    const unchangedEdge = manifest.artifacts.edge.sha256 === previousManifest.artifacts.edge.sha256;
    return runArtifactRollback({ environment, projectRef: target(environment).supabase.projectRef, manifest, previousManifest,
      compatibility, hold, now: now(), restoreEdge: (previous) => unchangedEdge
        ? previousAdapters.verifyEdge(environment, previous)
        : previousAdapters.deployEdge(environment, previous),
      restoreWeb: async (previous) => {
        if (hold) await verifyWorkerHold(environment, { manifest, hold });
        return rollbackWeb(environment, previous, { expectedPredecessor: options.expectedPredecessor });
      },
      verifyRuntime: (previous) => previousAdapters.verifyRuntime(environment, previous,
        { deploymentId: previousDeployment.id, published: true }), verifyAcceptance });
  }
  const enrollmentKey = 'ECONOVARIA_STAGING_ENROLLMENT';
  async function enrollmentObservation(manifest, id) {
    const project = await vercelProject('staging');
    requireThat(project.ssoProtection?.deploymentType === 'all' &&
      predecessors.has('staging') && await canonicalDeploymentId('staging') === predecessors.get('staging'),
    'ENROLLMENT_PROTECTION', 'Staging must remain protected with unchanged publication.');
    return { project, deployment: id ? await deployment('staging', manifest, id) : null };
  }
  async function bootstrapSource() {
    const metadata = await supabase('staging', 'functions/bootstrap-api');
    requireThat(metadata.slug === 'bootstrap-api' && metadata.status === 'ACTIVE' && metadata.verify_jwt === false,
      'ENROLLMENT_EDGE', 'Unexpected bootstrap identity or gateway policy.');
    const response = await supabase('staging', 'functions/bootstrap-api/body', { raw: true });
    const files = parseEdgeSource({ body: Buffer.from(await response.arrayBuffer()),
      contentType: response.headers.get('content-type'), slug: 'bootstrap-api' });
    return { metadata, files };
  }
  async function enrollmentBaseline() {
    await enrollmentObservation();
    const secrets = await supabase('staging', 'secrets');
    requireThat(Array.isArray(secrets) && !secrets.some(row => row.name === enrollmentKey),
      'ENROLLMENT_SETTING', 'Require absent enrollment binding before first setup.');
    const { metadata, files } = await bootstrapSource();
    requireThat(metadata.version === 35 && metadata.ezbr_sha256 === rollbackBundle && files.length === 46 &&
      new Set(files.map(file => file.name)).size === 46, 'ENROLLMENT_BASELINE', 'Expected the reviewed v35 bundle.');
    for (const file of files) {
      const name = canonicalEdgePath(file.name, 'bootstrap-api');
      requireThat(file.content.equals(Buffer.from(await git(['show', rollbackSource + ':backend/' + name]))),
        'ENROLLMENT_BASELINE', 'Rollback source differs from the deployed bootstrap.');
    }
    return metadata.ezbr_sha256;
  }
  async function installEnrollment(manifest, binding) {
    const verify = async () => {
      const web = await verifyWeb('staging', manifest, { deploymentId: binding.deploymentId, published: false });
      const checked = enrollmentBinding({ ...await enrollmentObservation(manifest, binding.deploymentId), web, manifest });
      requireThat(checked.origin === binding.origin && binding.expires > Date.now(), 'ENROLLMENT_CHANGED', 'Origin changed.');
    };
    await exactSource(manifest);
    await verify();
    const headers = { 'x-vercel-protection-bypass': env.VERCEL_AUTOMATION_BYPASS_SECRET };
    for (const file of ['auth/security-review.html', 'auth/security-review.js']) {
      const response = await fetchImpl(new URL('/' + file, binding.origin), {
        headers, redirect: 'error', signal: AbortSignal.timeout(15000) });
      requireThat(response.status === 200 && Buffer.from(await response.arrayBuffer()).equals(
        await readFile(path.join(sourceRoot, file))), 'ENROLLMENT_PAGE', 'Review page differs from candidate.');
    }
    const handler = await fetchImpl(new URL('/api/password-reset?operation=verify-auth', binding.origin), {
      headers, redirect: 'error', signal: AbortSignal.timeout(15000) });
    requireThat(handler.status === 405 && (await handler.json())?.error?.code === 'method_not_allowed',
      'ENROLLMENT_HANDLER', 'Expected the review handler to reject GET.');
    await execute('supabase', ['functions', 'deploy', 'bootstrap-api', '--workdir', 'backend', '--project-ref',
      target('staging').supabase.projectRef, '--use-api', '--no-verify-jwt'], { cwd: sourceRoot,
      env: safeProcessEnvironment(env, { SUPABASE_ACCESS_TOKEN: env.SUPABASE_ACCESS_TOKEN }), timeoutMs: 120000 }, 'ENROLLMENT_DEPLOY');
    const { files, metadata } = await bootstrapSource();
    requireThat(metadata.version === 36, 'ENROLLMENT_VERSION', 'Unexpected enrollment revision.');
    await verifyEdgeSource({ root: sourceRoot, slug: 'bootstrap-api', files });
    await verify();
    const value = JSON.stringify(binding);
    const entries = await supabase('staging', 'secrets');
    requireThat(Array.isArray(entries) && !entries.some(row => row.name === enrollmentKey),
      'ENROLLMENT_SETTING', 'Enrollment binding changed.');
    await supabase('staging', 'secrets', { method: 'POST', body: [{ name: enrollmentKey, value }], raw: true });
    const saved = await supabase('staging', 'secrets');
    requireThat(saved.some(row => row.name === enrollmentKey && row.value === hash(value)),
      'ENROLLMENT_SETTING', 'Enrollment binding readback failed.');
    await verify();
  }
  return { enrollmentBaseline, enrollmentObservation, installEnrollment,
    preflight, readPublication, preflightOriginAdmission, admitWebOrigin, verifyOriginAdmission,
    readLedger, readSchema, applyMigrations, deployEdge, verifyEdge, deployWeb, publishWeb, verifyWeb, verifyArtifactWeb, verifyRuntime,
    captureRecovery, inspectScheduler, registerScheduler, inspectWorkers: environment => maintenance(environment).snapshot(), holdWorkers, resumeWorkers, restoreWorkerHold, continueWorkerHold, verifyWorkerHold, rollbackArtifacts };
}
