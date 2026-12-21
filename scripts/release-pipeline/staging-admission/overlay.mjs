// Generate files in a fresh directory for a separately reviewed staging build.
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { deploymentPlan } from '../../edge-function-inventory/deployment-plan.mjs';

const runtime = 'scripts/release-pipeline/staging-admission';
const shared = 'backend/supabase/functions/_shared/staging-admission';
// Generate imports exclusively from reviewed source constants. Directory
// enumeration can reject a drifted tree, but never supplies JavaScript text.
const webEntries = {
  'web-player-writes': [
    '_runtime-health.js', 'player-proxy.js', 'player-session-proxy.js',
    'player-session/[...path].js', 'player/[...path].js'
  ],
  'web-staff-writes': [
    'admin-logout.js', 'admin-proxy.js', 'admin-session/[...path].js', 'admin-session/mfa/enroll.js',
    'admin-session/mfa/verify.js', 'admin/[...path].js', 'admin/session/bootstrap.js', 'password-reset.js'
  ]
};
const webHelpers = ['_canonical-bff-path.js', '_bounded-response-reader.js', '_admin-bff-proxy.js', '_player-bff-proxy.js'];

async function verifyWebFiles(root) {
  const api = path.join(root, 'api');
  const expected = new Set([...Object.values(webEntries).flat(), ...webHelpers]);
  for (const entry of await readdir(api, { recursive: true, withFileTypes: true })) {
    if (entry.isDirectory()) continue;
    const file = path.relative(api, path.join(entry.parentPath, entry.name)).split(path.sep).join('/');
    if (!entry.isFile() || !expected.delete(file)) throw Error('Unreviewed web entry point');
  }
  if (expected.size) throw Error('Missing reviewed web source');
}

function edgeEntry(id, businessFile) {
  return `import postgres from 'npm:postgres@3.4.7';
import { stagingConnection } from '../_shared/staging-admission/admission.mjs';
import { serveStagingEdge } from '../_shared/staging-admission/edge.mjs';
const caller = "${id}";
let connection: ReturnType<typeof stagingConnection>;
serveStagingEdge(caller,
  () => connection ??= stagingConnection(postgres, (key: string) => Deno.env.get(key), caller),
  () => import("./${businessFile}"));
`;
}

export async function buildStagingOverlay(root, output) {
  const source = file => readFile(path.join(root, file), 'utf8');
  const configuration = JSON.parse(await source('config/release/environments.json'));
  const manifest = JSON.parse(await source('backend/supabase/edge-function-manifest.json'));
  const ids = configuration.environments.staging.maintenance.externalCallers;
  const planned = deploymentPlan(manifest).map(({ slug }) => 'edge-' + slug);
  const required = [...planned, 'web-player-writes', 'web-staff-writes', 'business-worker', 'standard-fx-worker'];
  if (ids.length !== required.length || !required.every(id => ids.includes(id))) {
    throw Error('Staging admission inventory differs from deployment and producer inventory');
  }
  await verifyWebFiles(root);
  await mkdir(output); // Refuse to overwrite a prior artifact.
  async function put(file, bytes) {
    const target = path.join(output, file);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, bytes, { flag: 'wx' });
  }
  for (const file of ['edge.mjs', 'admission.mjs']) {
    await put(path.join(shared, file), await source(path.join(runtime, file)));
  }
  for (const id of planned) {
    const dir = 'backend/supabase/functions/' + id.slice(5);
    await put(dir + '/business-entry.ts', await source(dir + '/index.ts'));
    await put(dir + '/index.ts', edgeEntry(id, 'business-entry.ts'));
    if (id === 'edge-web-session-api') {
      const adapter = await source(dir + '/staging-entrypoint.ts');
      const registration = 'await import("./index.ts");';
      if (adapter.split(registration).length !== 2) throw Error('Unexpected staging session adapter');
      await put(dir + '/business-adapter.ts', adapter.replace(registration, 'await import("./business-entry.ts");'));
      await put(dir + '/staging-entrypoint.ts', edgeEntry(id, 'business-adapter.ts'));
    }
  }

  for (const file of webHelpers) {
    await put('staging-business-api/' + file, await source('api/' + file));
  }
  for (const [caller, files] of Object.entries(webEntries)) {
    for (const file of files) {
      const from = path.posix.dirname('api/' + file);
      const modulePath = path.posix.relative(from, runtime + '/node-entry.mjs');
      const businessPath = path.posix.relative(from, 'staging-business-api/' + file);
      await put('staging-business-api/' + file, await source('api/' + file));
      await put('api/' + file, `module.exports = async (req, res) => {
  const { web } = await import("${modulePath}");
  return web("${caller}", () => require("${businessPath}"), req, res);
};
`);
    }
  }

  const producer = 'scripts/run-economy-worker-tick.mjs';
  const original = await source(producer);
  const start = 'export async function runEconomyWorkerTick(';
  if (original.split(start).length !== 2) throw Error('Staging producer registration changed');
  const guarded = `import { worker } from './release-pipeline/staging-admission/node-entry.mjs';
export async function runEconomyWorkerTick(options) {
  if (options.target !== 'staging') throw Error('Staging target required');
  return worker(options.job, () => dispatchWorker(options));
}
async function dispatchWorker(`;
  await put(producer, original.replace(start, guarded));
}
