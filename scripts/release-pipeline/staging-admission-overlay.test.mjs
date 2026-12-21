import assert from 'node:assert/strict';
import { access, cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { Script } from 'node:vm';
import configuration from '../../config/release/environments.json' with { type: 'json' };
import scheduler from '../../ops/worker-schedulers/economy-workers-v1.json' with { type: 'json' };
import { buildStagingOverlay } from './staging-admission/overlay.mjs';

test('offline staging overlay guards all configured dispatch surfaces and preserves business sources', async t => {
  const root = path.resolve(import.meta.dirname, '../..');
  const temp = await mkdtemp(path.join(tmpdir(), 'staging-overlay-'));
  t.after(() => rm(temp, { recursive: true, force: true }));
  const out = path.join(temp, 'files');
  await buildStagingOverlay(root, out);
  await assert.rejects(buildStagingOverlay(root, out), { code: 'EEXIST' });
  const read = (base, file) => readFile(path.join(base, file), 'utf8');
  const ids = configuration.environments.staging.maintenance.externalCallers;
  const edges = ids.filter(id => id.startsWith('edge-'));
  assert.equal(new Set(ids).size, 26);
  assert.equal(edges.length, 22);
  for (const id of edges) {
    const dir = 'backend/supabase/functions/' + id.slice(5);
    const wrapper = await read(out, dir + '/index.ts');
    assert.ok(wrapper.includes(JSON.stringify(id)));
    assert.ok(wrapper.includes('() => import("./business-entry.ts")'));
    assert.equal(await read(out, dir + '/business-entry.ts'), await read(root, dir + '/index.ts'));
  }
  const session = 'backend/supabase/functions/web-session-api/';
  assert.match(await read(out, session + 'staging-entrypoint.ts'), /serveStagingEdge/);
  assert.match(await read(out, session + 'business-adapter.ts'), /await import\("\.\/business-entry\.ts"\)/);

  const api = path.join(root, 'api');
  const idsSeen = new Set();
  for (const file of await readdir(api, { recursive: true })) {
    if (!file.endsWith('.js')) continue;
    const source = await read(api, file);
    assert.equal(await read(out, 'staging-business-api/' + file), source);
    if (!/module\.exports\s*=\s*(?:async )?function/u.test(source)) continue;
    const wrapper = await read(out, 'api/' + file);
    new Script(wrapper, { filename: file }); // Parse the generated CommonJS entry point.
    const match = /return web\("(web-(?:player|staff)-writes)", \(\) => require\("([^"]+)"\)/u.exec(wrapper);
    assert.ok(match, file);
    assert.equal(path.resolve(out, 'api', path.dirname(file), match[2]), path.join(out, 'staging-business-api', file));
    idsSeen.add(match[1]);
  }
  assert.deepEqual([...idsSeen].sort(), ['web-player-writes', 'web-staff-writes']);
  assert.equal(scheduler.jobs['standard-fx-settlement'].functionSlug, 'banking-fx-orchestrator');
  assert.equal(scheduler.jobs['business-operating-periods'].functionSlug, 'business-operations-worker');
  const producer = await read(out, 'scripts/run-economy-worker-tick.mjs');
  assert.match(producer, /return worker\(options\.job, \(\) => dispatchWorker\(options\)\)/);
  assert.match(producer, /await runEconomyWorkerTick\(\{ job, target \}\)/);
});

test('rejects Edge and web inventory drift before creating output', async t => {
  const root = path.resolve(import.meta.dirname, '../..');
  const temp = await mkdtemp(path.join(tmpdir(), 'staging-overlay-'));
  t.after(() => rm(temp, { recursive: true, force: true }));
  const changed = structuredClone(configuration);
  const ids = changed.environments.staging.maintenance.externalCallers;
  ids[ids.indexOf('edge-banking-fx-orchestrator')] = 'edge-unregistered';
  await mkdir(path.join(temp, 'config/release'), { recursive: true });
  await writeFile(path.join(temp, 'config/release/environments.json'), JSON.stringify(changed));
  const manifest = 'backend/supabase/edge-function-manifest.json';
  await cp(path.join(root, manifest), path.join(temp, manifest));
  const output = path.join(temp, 'files');
  await assert.rejects(buildStagingOverlay(temp, output), /inventory differs/);
  await assert.rejects(access(output), { code: 'ENOENT' });

  await writeFile(path.join(temp, 'config/release/environments.json'), JSON.stringify(configuration));
  await cp(path.join(root, 'api'), path.join(temp, 'api'), { recursive: true });
  const extra = path.join(temp, 'api/new-route.js');
  await writeFile(extra, 'module.exports = () => {};');
  await assert.rejects(buildStagingOverlay(temp, output), /Unreviewed web entry point/);
  await rm(extra);
  await rm(path.join(temp, 'api/player-proxy.js'));
  await assert.rejects(buildStagingOverlay(temp, output), /Missing reviewed web source/);
  await assert.rejects(access(output), { code: 'ENOENT' });
});
