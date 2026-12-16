import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { deploymentPlan, formatDeploymentPlan } from './deployment-plan.mjs';

const manifest = JSON.parse(readFileSync('backend/supabase/edge-function-manifest.json', 'utf8'));

test('plan covers canonical and compatibility functions with exact JWT settings', () => {
  const plan = deploymentPlan(manifest);
  assert.equal(plan.length, 22);
  assert.equal(plan.filter(({ verifyJwt }) => verifyJwt).length, 4);
  assert.deepEqual(plan, [...manifest.canonicalFunctions, ...manifest.compatibilityFunctions]
    .map(({ slug, verifyJwt }) => ({ slug, verifyJwt })));
  const excluded = [...manifest.sourceOnlyFunctions, ...manifest.temporaryStagingFunctions]
    .map(({ slug }) => slug).concat(manifest.retiredFunctions);
  assert.ok(plan.every(({ slug }) => !excluded.includes(slug)));
});

test('source catalog delegates environment identities to the canonical release configuration', () => {
  assert.equal(manifest.environmentConfiguration, 'config/release/environments.json');
  assert.equal(manifest.environments, undefined);
  assert.throws(() => deploymentPlan({ ...manifest, environments: { production: { projectRef: 'a'.repeat(20) } } }));
});

test('plan follows catalog additions without a second deployment list', () => {
  const fixture = structuredClone(manifest);
  fixture.canonicalFunctions.push({ slug: 'future-runtime', verifyJwt: true, entrypoint: 'backend/supabase/functions/future-runtime/index.ts' });
  assert.equal(deploymentPlan(fixture).length, 23);
  assert.match(formatDeploymentPlan(fixture), /future-runtime\ttrue\n/u);
});

const invalidCases = [
  ['duplicate canonical/compatibility slug', (m) => m.compatibilityFunctions.push(m.canonicalFunctions[0])],
  ['non-boolean JWT', (m) => { m.canonicalFunctions.at(-1).verifyJwt = 'false'; }],
  ['option-like slug', (m) => { m.canonicalFunctions.at(-1).slug = '--debug'; }],
  ['tab-delimited slug', (m) => { m.canonicalFunctions.at(-1).slug = 'bad\tfalse'; }],
  ['whitespace slug', (m) => { m.canonicalFunctions.at(-1).slug += ' '; }],
  ['mismatched source entrypoint', (m) => { m.canonicalFunctions.at(-1).entrypoint = 'backend/other.ts'; }],
  ['retired overlap', (m) => m.retiredFunctions.push(m.canonicalFunctions[0].slug)],
  ['source-only overlap', (m) => m.sourceOnlyFunctions.push(m.canonicalFunctions[0])],
  ['temporary overlap', (m) => m.temporaryStagingFunctions.push(m.canonicalFunctions[0])],
  ['missing canonical array', (m) => { delete m.canonicalFunctions; }],
  ['missing compatibility array', (m) => { delete m.compatibilityFunctions; }],
  ['empty deployment inventory', (m) => { m.canonicalFunctions = []; m.compatibilityFunctions = []; }],
  ['disabled JWT validation', (m) => { m.verifyJwtExactMatchRequired = false; }],
  ['unrecognized catalog', (m) => { m.manifestId = 'unknown'; }],
];

for (const [name, mutate] of invalidCases) {
  test(`rejects ${name} before emitting a partial deployment plan`, () => {
    const fixture = structuredClone(manifest);
    mutate(fixture);
    assert.throws(() => deploymentPlan(fixture));
    const directory = mkdtempSync(join(tmpdir(), 'edge-plan-'));
    try {
      const file = join(directory, 'manifest.json');
      writeFileSync(file, JSON.stringify(fixture));
      const result = spawnSync(process.execPath, ['scripts/edge-function-inventory/deployment-plan.mjs', file], { encoding: 'utf8' });
      assert.notEqual(result.status, 0);
      assert.equal(result.stdout, '');
    } finally { rmSync(directory, { recursive: true, force: true }); }
  });
}

test('CLI emits the exact validated tab-separated plan', () => {
  const result = spawnSync(process.execPath, ['scripts/edge-function-inventory/deployment-plan.mjs',
    'backend/supabase/edge-function-manifest.json'], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, formatDeploymentPlan(manifest));
});
