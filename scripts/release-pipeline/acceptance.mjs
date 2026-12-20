import { createHmac, randomUUID } from 'node:crypto';
import { demand, hash, HASH, stable, ReleaseError } from './common.mjs';

// A short-lived proof for one exact request. The controller must also enforce
// enrolled fixture identities and reject replay. Never forward across redirects.
export function probeHeaders({ env, origin, request, persona, manifest, now }) {
  const address = new URL(request.url());
  demand(address.origin === origin && address.protocol === 'https:' && ['player', 'staff'].includes(persona) &&
    HASH.test(env.RELEASE_INGRESS_HMAC ?? ''), 'PROBE_CONTEXT', 'Exact protected fixture origin required.');
  const proof = { environment: env.RELEASE_ENVIRONMENT, runId: env.GITHUB_RUN_ID, runAttempt: env.GITHUB_RUN_ATTEMPT,
    sourceCommit: manifest.source.commit, persona, origin, method: request.method(),
    pathSha256: hash(address.pathname + address.search), bodySha256: hash(request.postDataBuffer() ?? ''),
    nonce: randomUUID(), issuedAt: new Date(now()).toISOString() };
  const bytes = stable(proof);
  return { 'x-econovaria-release-probe': Buffer.from(bytes).toString('base64url'),
    'x-econovaria-release-signature': createHmac('sha256', Buffer.from(env.RELEASE_INGRESS_HMAC, 'hex'))
      .update('probe\n' + bytes).digest('hex') };
}

function enrolledSecret(secret) {
  const normalized = String(secret ?? '').toUpperCase().replace(/[\s=]/gu, '');
  demand(/^[A-Z2-7]{16,128}$/u.test(normalized), 'ACCEPTANCE_TOTP', 'An enrolled Staff fixture TOTP secret is required.');
  return normalized;
}

export function totp(secret, now = Date.now()) {
  const normalized = enrolledSecret(secret);
  let bits = '';
  for (const letter of normalized) bits += 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(letter).toString(2).padStart(5, '0');
  const bytes = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) bytes.push(parseInt(bits.slice(i, i + 8), 2));
  const counter = Buffer.alloc(8); counter.writeBigUInt64BE(BigInt(Math.floor(now / 30000)));
  const code = createHmac('sha1', Buffer.from(bytes)).update(counter).digest();
  return String((code.readUInt32BE(code.at(-1) & 15) & 0x7fffffff) % 1000000).padStart(6, '0');
}

export function acceptanceConfiguration(env) {
  const names = ['RELEASE_PLAYER_GAME_CODE', 'RELEASE_PLAYER_ID', 'RELEASE_PLAYER_ACCESS_CODE',
    'RELEASE_STAFF_EMAIL', 'RELEASE_STAFF_PASSWORD', 'RELEASE_STAFF_TOTP_SECRET', 'RELEASE_STAFF_GAME_ID'];
  const missing = names.filter(name => typeof env[name] !== 'string' || !env[name].trim());
  demand(!missing.length, 'ACCEPTANCE_FIXTURE_REQUIRED', 'Protected Player and enrolled Staff release fixtures are required.', { missing });
  enrolledSecret(env.RELEASE_STAFF_TOTP_SECRET);
  demand(/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/iu.test(env.RELEASE_STAFF_GAME_ID), 'ACCEPTANCE_GAME', 'Staff acceptance must select the configured fixture game.');
  return Object.fromEntries(names.map(name => [name, env[name]]));
}

export async function preflightAcceptance(env = process.env, chromium) {
  acceptanceConfiguration(env);
  const engine = chromium ?? (await import('playwright')).chromium;
  let browser;
  try { browser = await engine.launch({ headless: true }); }
  catch { throw new ReleaseError('ACCEPTANCE_BROWSER_UNAVAILABLE', 'Install the pinned Playwright browser and its system dependencies before release.'); }
  finally { if (browser) await browser.close(); }
}

// Dedicated fixture identities are supplied by the protected environment.
// No responses are mocked and no screenshots, bodies, cookies,
// local storage, credentials, or student records are written into artifacts.
export async function verifyAcceptance({ environment, projectRef, manifest, origin, env = process.env,
  chromium, now = Date.now }) {
  const fixtures = acceptanceConfiguration(env);
  const url = new URL(origin);
  demand(url.protocol === 'https:' && !url.username && !url.password && !url.search && !url.hash,
    'ACCEPTANCE_ORIGIN', 'Acceptance needs the exact verified HTTPS deployment origin.');
  const engine = chromium ?? (await import('playwright')).chromium;
  const browser = await engine.launch({ headless: true });
  const counters = { player: { authenticated: 0, reads: 0, failures: 0, pageErrors: 0 }, staff: { authenticated: 0, reads: 0, failures: 0, pageErrors: 0 } };
  const enrollmentBlocked = Promise.withResolvers();
  function isStaffEnrollment(address) {
    const path = address.pathname.replace(/\/$/u, '');
    if (address.origin === url.origin && path === '/api/admin-session/mfa/enroll') return true;
    return (address.origin === url.origin || address.origin === `https://${projectRef}.supabase.co`) &&
      (path === '/functions/v1/web-session-api/mfa/enroll' || path === '/functions/v1/staff-mfa-api/staff/mfa/enroll');
  }
  async function session(persona) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce', serviceWorkers: 'block' });
    if (env.VERCEL_AUTOMATION_BYPASS_SECRET || env.RELEASE_INGRESS_HMAC)
      await context.route(address => address.origin === url.origin, async route => {
        const request = route.request();
        const headers = { ...request.headers() };
        if (env.VERCEL_AUTOMATION_BYPASS_SECRET) headers['x-vercel-protection-bypass'] = env.VERCEL_AUTOMATION_BYPASS_SECRET;
        if (env.RELEASE_INGRESS_HMAC) Object.assign(headers, probeHeaders({ env, origin: url.origin, request, persona, manifest, now }));
        await route.fulfill({ response: await route.fetch({ headers, maxRedirects: 0 }) });
      });
    // Playwright runs the last matching handler first. The UI can try to
    // enroll before displaying a challenge, even without ingress headers.
    await context.route(isStaffEnrollment, async route => {
      enrollmentBlocked.reject(new ReleaseError('ACCEPTANCE_MFA_ENROLLMENT_BLOCKED',
        'Staff acceptance requires an already enrolled fixture. Enrollment was blocked.'));
      await route.abort('blockedbyclient');
    });
    const page = await context.newPage();
    page.setDefaultTimeout(45000);
    page.on('pageerror', () => { counters[persona].pageErrors++; });
    page.on('response', response => {
      const address = new URL(response.url());
      const api = address.origin === url.origin && (address.pathname.startsWith('/api/') || address.pathname.includes('/functions/v1/'));
      if (!api) return;
      const status = response.status();
      const method = response.request().method();
      if (status >= 500 || (counters[persona].authenticated && [401, 403].includes(status))) counters[persona].failures++;
      // A session status or unrelated API response is not evidence that the
      // authenticated terminal can read the selected classroom.
      if (!counters[persona].authenticated || method !== 'GET' || status !== 200) return;
      const dashboard = persona === 'player'
        ? address.pathname === '/api/player/players/me/game/dashboard'
        : address.pathname === `/api/admin/games/${fixtures.RELEASE_STAFF_GAME_ID}/dashboard` &&
          response.request().headers()['x-econovaria-game-id'] === fixtures.RELEASE_STAFF_GAME_ID;
      if (dashboard) counters[persona].reads++;
    });
    return { context, page };
  }
  async function runJourneys() {
    const player = await session('player');
    await player.page.goto(`${url.origin}/?mode=player&gameCode=${encodeURIComponent(fixtures.RELEASE_PLAYER_GAME_CODE)}`, { waitUntil: 'domcontentloaded' });
    await player.page.locator('#playerId').fill(fixtures.RELEASE_PLAYER_ID);
    await player.page.locator('#playerAccessCode').fill(fixtures.RELEASE_PLAYER_ACCESS_CODE);
    await player.page.locator('#playerForm button[type="submit"]').click();
    await player.page.waitForURL(/\/player-terminal\/(?:index\.html)?(?:#.*)?$/u);
    counters.player.authenticated++;
    await player.page.locator('.player-terminal-app-root').waitFor({ state: 'visible' });
    // Reload the authenticated read surface to observe real post-login requests.
    await player.page.reload({ waitUntil: 'networkidle' });
    await player.page.locator('.player-terminal-app-root').waitFor({ state: 'visible' });

    const staff = await session('staff');
    await staff.page.goto(`${url.origin}/?mode=admin`, { waitUntil: 'domcontentloaded' });
    await staff.page.locator('#adminEmail').fill(fixtures.RELEASE_STAFF_EMAIL);
    await staff.page.locator('#adminAccessCode').fill(fixtures.RELEASE_STAFF_PASSWORD);
    await staff.page.locator('#adminForm button[type="submit"]').click();
    // A fixture must already be enrolled; never create a factor during release.
    await staff.page.locator('.econovaria-mfa-form:not(.hidden)').waitFor({ state: 'visible' });
    await staff.page.locator('.econovaria-mfa-code').fill(totp(fixtures.RELEASE_STAFF_TOTP_SECRET, now()));
    await staff.page.locator('.econovaria-mfa-submit').click();
    await staff.page.locator('#adminGamesStep:not(.hidden)').waitFor({ state: 'visible' });
    counters.staff.authenticated++;
    const game = staff.page.locator(`#adminGameList [data-game-id="${fixtures.RELEASE_STAFF_GAME_ID}"]`);
    // Search bounded pagination instead of selecting a different live classroom.
    for (let index = 0; index < 20 && !(await game.count()); index++) {
      const next = staff.page.locator('#nextAdminGames');
      if (!(await next.isEnabled())) break;
      await next.click();
    }
    await game.click();
    await staff.page.waitForURL(/\/admin\//u);
    await staff.page.locator('[data-admin-section]').first().waitFor({ state: 'visible' });
    await staff.page.reload({ waitUntil: 'networkidle' });
    await staff.page.locator('[data-admin-section]').first().waitFor({ state: 'visible' });
    for (const [persona, observed] of Object.entries(counters)) demand(observed.authenticated === 1 &&
      observed.reads > 0 && observed.failures === 0 && observed.pageErrors === 0,
    'ACCEPTANCE_FAILED', `The ${persona} fixture did not complete authenticated runtime acceptance.`);
    return { status: 'verified', environment, projectRef, releaseId: manifest.id, sourceCommit: manifest.source.commit,
      scope: 'authenticated-player-and-staff-read-journeys', player: 'passed', staff: 'passed',
      fixtureMutations: 'login_sessions_only', observed: counters, verifiedAt: new Date(now()).toISOString() };
  }
  try {
    return await Promise.race([runJourneys(), enrollmentBlocked.promise]);
  } catch (error) {
    if (error instanceof ReleaseError) throw error;
    throw new ReleaseError('ACCEPTANCE_FAILED', 'Authenticated Player or Staff acceptance failed. Sensitive browser output has been withheld.');
  } finally { await browser.close(); }
}
