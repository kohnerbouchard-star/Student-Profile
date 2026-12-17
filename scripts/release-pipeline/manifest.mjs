import { lstat, readFile } from 'node:fs/promises';
import path from 'node:path';
import { COMMIT, HASH, demand, digest, hash, run } from './common.mjs';
import { loadConfiguration } from './configuration.mjs';
import { discoverMigrations } from './migrations.mjs';
import { deploymentPlan } from '../edge-function-inventory/deployment-plan.mjs';

const WEB_ROOTS = ['index.html', 'frontend/', 'admin/', 'assets/', 'player-terminal/', 'auth/', 'api/', 'vercel.json',
  'scripts/build-vercel-runtime-config.mjs', 'scripts/write-runtime-environment-config.mjs', 'package.json', 'package-lock.json'];
const EDGE_ROOTS = ['backend/src/', 'backend/supabase/functions/', 'backend/deno.json', 'backend/deno.lock',
  'backend/supabase/config.toml', 'backend/supabase/config.next.toml', 'backend/supabase/edge-function-manifest.json', 'backend/import_map.json'];
const inRoots = (file, roots) => roots.some(root => root.endsWith('/') ? file.startsWith(root) : file === root);

export async function assertSource(root, commit, execute = run) {
  demand(COMMIT.test(commit ?? ''), 'SOURCE_SHA', 'A full immutable Git commit is required.');
  const actual = (await execute('git', ['rev-parse', 'HEAD'], { cwd: root })).trim();
  demand(actual === commit, 'SOURCE_CHECKOUT', 'Checkout does not match the requested source commit.');
  const changes = await execute('git', ['status', '--porcelain', '--untracked-files=all'], { cwd: root });
  demand(!changes.trim(), 'SOURCE_DIRTY', 'Source files changed or untracked files were introduced after checkout.');
}

async function sourceRows(root, execute) {
  const files = (await execute('git', ['ls-files', '-z'], { cwd: root })).split('\0').filter(Boolean).sort();
  const rows = [];
  for (const file of files.filter(file => inRoots(file, [...WEB_ROOTS, ...EDGE_ROOTS]))) {
    demand(!path.isAbsolute(file) && !file.split('/').includes('..'), 'SOURCE_PATH', 'Invalid tracked source path.');
    const full = path.join(root, file);
    demand((await lstat(full)).isFile(), 'SOURCE_FILE', 'Release inputs must be regular files, not links.');
    const bytes = await readFile(full);
    rows.push({ path: file, sha256: hash(bytes), size: bytes.length });
  }
  return rows;
}

export async function buildManifest({ root, source, execute = run, now = new Date() }) {
  await assertSource(root, source, execute);
  const { configuration, sha256 } = await loadConfiguration(root);
  const tree = (await execute('git', ['rev-parse', `${source}^{tree}`], { cwd: root })).trim();
  demand(COMMIT.test(tree), 'SOURCE_TREE', 'Git source tree is unavailable.');
  const files = await sourceRows(root, execute);
  const edgeFiles = files.filter(file => inRoots(file.path, EDGE_ROOTS));
  const webFiles = files.filter(file => inRoots(file.path, WEB_ROOTS));
  const shared = edgeFiles.filter(file => !/^backend\/supabase\/functions\/[^/]+\//u.test(file.path));
  const catalog = JSON.parse(await readFile(path.join(root, 'backend/supabase/edge-function-manifest.json'), 'utf8'));
  const functions = deploymentPlan(catalog).map(({ slug: name, verifyJwt }) => {
      demand(edgeFiles.some(file => file.path === `backend/supabase/functions/${name}/index.ts`),
        'SOURCE_FUNCTION_MISSING', 'A canonical deployed function is missing from the tracked release source.');
      // Include every shared module and backend source in each function digest.
      // This conservatively captures transitive imports without guessing a graph.
      const inputs = edgeFiles.filter(row => row.path.startsWith(`backend/supabase/functions/${name}/`) ||
        row.path.startsWith('backend/supabase/functions/_') || shared.includes(row));
      return { name, path: `backend/supabase/functions/${name}`, verifyJwt, sha256: digest(inputs), files: inputs };
    });
  demand(functions.length > 0 && webFiles.length > 0, 'SOURCE_ARTIFACTS', 'Release source artifacts are incomplete.');
  const content = {
    schemaVersion: 1, kind: 'econovaria-release-candidate',
    repository: configuration.repository, source: { commit: source, tree },
    configuration: { path: 'config/release/environments.json', sha256 },
    migrations: discoverMigrations(root),
    artifacts: {
      edge: { sha256: digest(edgeFiles), files: edgeFiles, functions },
      web: { sha256: digest(webFiles), files: webFiles },
    },
    // Effective risk is derived from the live pending plan and the previous
    // qualified artifact set, and is recorded separately in the execution receipt.
    risk: { class: 'C', requiresMaintenance: true, requiredWorkers: functions.map(item => item.name), affectedCallers: [] },
  };
  const candidateSha256 = digest(content);
  return { ...content, id: `release-${source.slice(0, 12)}-${candidateSha256.slice(0, 16)}`,
    candidateSha256, createdAt: now.toISOString() };
}

export function validateManifest(manifest) {
  demand(manifest?.schemaVersion === 1 && manifest.kind === 'econovaria-release-candidate' &&
    COMMIT.test(manifest.source?.commit ?? '') && COMMIT.test(manifest.source?.tree ?? '') &&
    HASH.test(manifest.configuration?.sha256 ?? ''), 'MANIFEST_SHAPE', 'Invalid release candidate.');
  const { id, candidateSha256, createdAt, ...content } = manifest;
  demand(digest(content) === candidateSha256 && id === `release-${manifest.source.commit.slice(0, 12)}-${candidateSha256.slice(0, 16)}` &&
    Number.isFinite(Date.parse(createdAt)), 'MANIFEST_DIGEST', 'Candidate content or identity changed.');
  demand(Array.isArray(manifest.migrations) && manifest.migrations.length > 0 &&
    HASH.test(manifest.artifacts?.web?.sha256 ?? '') && HASH.test(manifest.artifacts?.edge?.sha256 ?? ''),
  'MANIFEST_ARTIFACTS', 'Candidate artifacts are incomplete.');
  return manifest;
}

export async function verifyManifestSource({ root, manifest, execute = run }) {
  validateManifest(manifest);
  const actual = await buildManifest({ root, source: manifest.source.commit, execute, now: new Date(manifest.createdAt) });
  demand(actual.candidateSha256 === manifest.candidateSha256, 'MANIFEST_SOURCE_DRIFT', 'Candidate differs from the checked out source and configuration.');
  return manifest;
}

export function executionRisk(manifest, plan, previousManifest) {
  const classes = ['A', 'B', 'C'];
  let runtimeClass = 'C'; // First deployment needs an explicit, qualified baseline.
  if (previousManifest) {
    validateManifest(previousManifest);
    const edgeChanged = previousManifest.artifacts.edge.sha256 !== manifest.artifacts.edge.sha256;
    const oldApi = previousManifest.artifacts.web.files.filter(row => row.path.startsWith('api/'));
    const newApi = manifest.artifacts.web.files.filter(row => row.path.startsWith('api/'));
    runtimeClass = edgeChanged ? 'C' : digest(oldApi) !== digest(newApi) ? 'B' : 'A';
  }
  const migrationClass = plan.riskClass;
  demand(classes.includes(migrationClass), 'MIGRATION_RISK', 'The pending migration plan requires a reviewed risk class.');
  const riskClass = classes[Math.max(classes.indexOf(runtimeClass), classes.indexOf(migrationClass))];
  return { class: riskClass, requiresMaintenance: riskClass === 'C' || plan.requiresMaintenance,
    requiredWorkers: [...new Set([...(plan.requiredWorkers ?? []), ...(runtimeClass === 'C' ? manifest.artifacts.edge.functions.map(row => row.name) : [])])].sort(),
    affectedCallers: plan.affectedCallers ?? [],
    reason: previousManifest ? 'Pending migrations and changes since the last qualified target release.' : 'First canonical deployment has no qualified predecessor.' };
}

/** Risk metadata names deployed Edge functions, including obligations retained
 * from failed attempts. A source correction cannot retire one implicitly. */
export function assertRequiredWorkers(manifest, functionNames) {
  const required = manifest?.risk?.requiredWorkers === undefined ? [] : manifest.risk.requiredWorkers;
  const validName = name => typeof name === 'string' && name.length <= 100 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/u.test(name);
  demand(Array.isArray(required) && required.length <= 100 && required.every(validName) &&
    new Set(required).size === required.length && Array.isArray(functionNames) && functionNames.every(validName),
  'EDGE_REQUIRED_WORKERS_INVALID', 'Required workers must name explicit canonical Edge functions.');
  demand(required.every(name => functionNames.includes(name)),
    'EDGE_REQUIRED_WORKER_MISSING', 'A worker required by the current or unresolved release is absent from the canonical deployment inventory.');
  return [...required];
}
