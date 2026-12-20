import assert from 'node:assert/strict';
import test from 'node:test';
import { parseArguments, validateSource } from './cli.mjs';
import { acceptanceConfiguration, preflightAcceptance, totp, verifyAcceptance } from './acceptance.mjs';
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
test('disposable data policy is explicit and staging-only; recovery point and restore cadence stay separate', () => {
  assert.equal(configuration.environments.staging.dataPolicy, 'disposable');
  assert.equal(configuration.environments.production.dataPolicy, 'preserve');
  assert.equal(configuration.recovery.maxAgeMs, 86400000);
  assert.equal(configuration.recovery.restoreQualificationMaxAgeMs, 30 * 86400000);
  const preserved = structuredClone(configuration);
  preserved.environments.staging.dataPolicy = 'preserve';
  assert.doesNotThrow(() => validateConfiguration(preserved));
  for (const mutate of [config => { delete config.environments.staging.dataPolicy; },
    config => { config.environments.staging.dataPolicy = 'unknown'; },
    config => { config.environments.production.dataPolicy = 'disposable'; },
    config => { config.recovery.maxAgeMs = 30 * 86400000; },
    config => { config.recovery.restoreQualificationMaxAgeMs = 31 * 86400000; },
    config => { config.recovery.restoreQualificationMaxAgeMs = 0; }]) {
    const invalid = structuredClone(configuration); mutate(invalid);
    assert.throws(() => validateConfiguration(invalid));
  }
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

// Exercise the acceptance entry point offline. As in Playwright, the newest
// matching route handles a request and an unmatched request goes to the wire.
const gameId = '00000000-0000-4000-8000-000000000001';
const staffRead = `/api/admin/games/${gameId}/dashboard`;
const playerRead = '/api/player/players/me/game/dashboard';
function acceptanceBrowser({ enroll, protectedOrigin, playerPath = playerRead, staffPath = staffRead, gameHeader = gameId }) {
  const origin = 'https://release.example.org';
  const sent = [], blocked = [];
  let closed = false;
  const browser = {
    async close() { closed = true; },
    async newContext(options) {
      assert.equal(options.serviceWorkers, 'block');
      const routes = [];
      let respond, staff;
      async function request(path, method = 'GET') {
        const address = new URL(path, origin);
        const req = { url: () => address.href, method: () => method, headers: () => staff ? ({ 'x-econovaria-game-id': gameHeader }) : ({}), postDataBuffer: () => null };
        const send = settings => {
          sent.push({ path, settings });
          respond({ url: req.url, request: () => req, status: () => 200 });
        };
        const route = routes.find(item => item.matches(address));
        if (!route) return send();
        await route.handle({ request: () => req, abort: () => blocked.push(path),
          fetch: send, fulfill() {}, continue: send });
      }
      return {
        route(matches, handle) { routes.unshift({ matches, handle }); },
        newPage: () => ({
          setDefaultTimeout() {}, waitForURL() {},
          on(name, listener) { if (name === 'response') respond = listener; },
          goto(url) { staff = new URL(url).searchParams.get('mode') === 'admin'; },
          reload: () => request(staff ? staffPath : playerPath),
          locator: selector => ({
            fill() {}, count: () => 1, first() { return this; },
            waitFor() { if (blocked.length) throw new Error('No challenge after an aborted enrollment'); },
            async click() {
              if (selector === '#adminForm button[type="submit"]') {
                await request('/api/admin-session/login', 'POST');
                await request('/api/admin-session/mfa');
                if (enroll) await request(enroll, 'POST');
              }
              if (selector === '.econovaria-mfa-submit') await request('/api/admin-session/mfa/verify', 'POST');
            }
          })
        })
      };
    }
  };
  const env = { RELEASE_PLAYER_GAME_CODE: 'demo', RELEASE_PLAYER_ID: 'fixture', RELEASE_PLAYER_ACCESS_CODE: 'fixture',
    RELEASE_STAFF_EMAIL: 'fixture@example.org', RELEASE_STAFF_PASSWORD: 'fixture', RELEASE_STAFF_TOTP_SECRET: 'GEZDGNBVGY3TQOJQ',
    RELEASE_STAFF_GAME_ID: gameId, RELEASE_ENVIRONMENT: 'staging', GITHUB_RUN_ID: '1', GITHUB_RUN_ATTEMPT: '1' };
  if (protectedOrigin) Object.assign(env, { VERCEL_AUTOMATION_BYPASS_SECRET: 'fixture', RELEASE_INGRESS_HMAC: 'a'.repeat(64) });
  const run = () => verifyAcceptance({ environment: 'staging', projectRef: 'fixture', origin, env,
    manifest: { id: 'fixture', source: { commit: 'a'.repeat(40) } }, chromium: { launch: () => browser }, now: () => 59000 });
  return { run, env, sent, blocked, closed: () => closed };
}

test('a six-digit code cannot qualify as the enrolled Staff secret at preflight', async () => {
  const { env } = acceptanceBrowser({});
  await assert.rejects(preflightAcceptance({ ...env, RELEASE_STAFF_TOTP_SECRET: '123456' },
    { launch() { throw new Error('must not launch'); } }), { code: 'ACCEPTANCE_TOTP' });
});

test('session status, unrelated game reads and mismatched Staff headers cannot prove dashboard access', async () => {
  for (const options of [{ playerPath: '/api/player-session/status' }, { staffPath: '/api/admin-session/status' },
    { staffPath: staffRead.replace(gameId, '00000000-0000-4000-8000-000000000002') },
    { gameHeader: '' }, { gameHeader: '00000000-0000-4000-8000-000000000002' }]) {
    const browser = acceptanceBrowser(options);
    await assert.rejects(browser.run(), { code: 'ACCEPTANCE_FAILED' });
    assert(browser.closed());
  }
});

test('automatic Staff enrollment is aborted before network forwarding, with or without protected headers', async () => {
  for (const protectedOrigin of [false, true]) {
    for (const enroll of ['/api/admin-session/mfa/enroll', '/api/admin-session/mfa/enroll/?attempt=1',
      '/functions/v1/web-session-api/mfa/enroll', 'https://fixture.supabase.co/functions/v1/web-session-api/mfa/enroll',
      'https://fixture.supabase.co/functions/v1/staff-mfa-api/staff/mfa/enroll']) {
      const browser = acceptanceBrowser({ enroll, protectedOrigin });
      await assert.rejects(browser.run(), { code: 'ACCEPTANCE_MFA_ENROLLMENT_BLOCKED' });
      assert.deepEqual(browser.blocked, [enroll]);
      assert(!browser.sent.some(item => item.path === enroll));
      assert(browser.closed());
    }
  }
});

test('enrolled Staff sign-in, verification and both authenticated reads still pass acceptance', async () => {
  for (const protectedOrigin of [false, true]) {
    const browser = acceptanceBrowser({ protectedOrigin });
    const receipt = await browser.run();
    assert.equal(receipt.status, 'verified');
    assert.equal(receipt.observed.player.reads, 1);
    assert.equal(receipt.observed.staff.reads, 1);
    assert.deepEqual(browser.blocked, []);
    assert.deepEqual(browser.sent.map(item => item.path), [playerRead, '/api/admin-session/login',
      '/api/admin-session/mfa', '/api/admin-session/mfa/verify', staffRead]);
    for (const { settings } of browser.sent) {
      if (protectedOrigin) {
        assert.equal(settings.maxRedirects, 0);
        assert.equal(settings.headers['x-vercel-protection-bypass'], 'fixture');
        assert.match(settings.headers['x-econovaria-release-signature'], /^[a-f0-9]{64}$/u);
      } else assert.equal(settings, undefined);
    }
    assert(browser.closed());
  }
});

test('repository source validation enforces removed entrypoints and global Git auto-deploy opt-out', async () => {
  const result = await validateSource(process.cwd());
  assert.equal(result.status, 'verified'); assert.equal(result.hostedReleaseVerified, false);
  assert(result.retiredWorkflowCount >= 97); assert(result.retiredCodeCount >= 127);
});
