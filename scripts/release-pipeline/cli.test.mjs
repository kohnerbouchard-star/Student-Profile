import assert from 'node:assert/strict';
import test from 'node:test';
import { parseArguments, validateSource } from './cli.mjs';
import { acceptanceConfiguration, preflightAcceptance, totp } from './acceptance.mjs';
import { assertMutationContext, validateConfiguration } from './configuration.mjs';
import configuration from '../../config/release/environments.json' with { type: 'json' };

test('CLI rejects unknown commands, duplicate options, missing durable output, and invented legacy modes', () => {
  for (const args of [['force-production', '--output', '/tmp/x'], ['staging'], ['staging', '--candidate', 'a', '--candidate', 'b', '--output', '/tmp/x'],
    ['production', '--skip-acceptance', 'true', '--output', '/tmp/x']]) assert.throws(() => parseArguments(args));
  assert.equal(parseArguments(['staging', '--candidate', 'manifest.json', '--output', '/tmp/x']).command, 'staging');
});
test('only normal environment operations accept a paired exact continuation run and attempt', () => {
  for (const command of ['staging', 'production']) {
    const base = [command, '--candidate', 'manifest.json', '--output', '/tmp/continuation-fixture'];
    const parsed = parseArguments([...base, '--continue-from-run', '123', '--continue-from-attempt', '2']);
    assert.equal(parsed.options['continue-from-run'], '123');
    assert.equal(parsed.options['continue-from-attempt'], '2');
    for (const args of [ ['--continue-from-run', '123'], ['--continue-from-attempt', '2'],
      ['--continue-from-run', '123', '--continue-from-attempt', '0'],
      ['--continue-from-run', '1; false', '--continue-from-attempt', '2'],
      ['--continue-from-run', '9007199254740992', '--continue-from-attempt', '2'] ])
      assert.throws(() => parseArguments([...base, ...args]), error => error.code === 'CONTINUATION_SELECTION');
  }
  assert.throws(() => parseArguments(['recover', '--output', '/tmp/x', '--continue-from-run', '123', '--continue-from-attempt', '2']));
});
test('one target configuration rejects environment swaps, the retired staging target, or Git deployment mode', () => {
  for (const mutate of [config => { config.environments.staging = config.environments.production; },
    config => { config.environments.staging.supabase.projectRef = 'eecvbssdvarfcykcfrny'; },
    config => { config.environments.production.vercel.mode = 'git'; }]) {
    const copy = structuredClone(configuration); mutate(copy); assert.throws(() => validateConfiguration(copy));
  }
});
test('hosted mutation needs the main workflow and matching operation/environment binding', () => {
  const env = { GITHUB_ACTIONS: 'true', GITHUB_REPOSITORY: configuration.repository.fullName, GITHUB_REF: 'refs/heads/main',
    RELEASE_OPERATION: 'production', RELEASE_ENVIRONMENT: 'production' };
  assert.doesNotThrow(() => assertMutationContext('production', 'production', env, configuration));
  for (const changed of [{ GITHUB_ACTIONS: 'false' }, { GITHUB_REF: 'refs/heads/feature' }, { RELEASE_ENVIRONMENT: 'staging' },
    { SUPABASE_PROJECT_REF: configuration.environments.staging.supabase.projectRef }])
    assert.throws(() => assertMutationContext('production', 'production', { ...env, ...changed }, configuration));
});
test('Staff TOTP calculation matches RFC6238 SHA1 vector truncated to six digits', () => {
  assert.equal(totp('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ', 59000), '287082');
  assert.throws(() => totp('invalid-secret!'), /TOTP/);
});
test('missing persona credentials fail before opening a browser', async () => {
  assert.throws(() => acceptanceConfiguration({}), /fixtures/);
  let launched = false;
  await assert.rejects(preflightAcceptance({}, { launch: async () => { launched = true; } }));
  assert.equal(launched, false);
});
test('repository source validation enforces removed entrypoints and global Git auto-deploy opt-out', async () => {
  const result = await validateSource(process.cwd());
  assert.equal(result.status, 'verified'); assert.equal(result.hostedReleaseVerified, false);
  assert(result.retiredWorkflowCount >= 97); assert(result.retiredCodeCount >= 127);
});
