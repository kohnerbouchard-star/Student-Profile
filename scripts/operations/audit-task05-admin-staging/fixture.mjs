import { createHash, createHmac, randomBytes } from 'node:crypto';

export const cleanStagingProject = 'hyagywlfurjjscsfxhkr';
const sha = /^[a-f0-9]{40}$/u;
const digest = /^[a-f0-9]{64}$/u;
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/u;
export const previewAssetPath = '/admin/v2/src/routes/overview/OverviewNotifications.js';
const quote = value => `'${value.replaceAll("'", "''")}'`;
class ProbeFailure extends Error {}
const requireThat = (condition, code) => { if (!condition) throw new ProbeFailure(code); };
const asRows = (rows, code) => {
  requireThat(Array.isArray(rows), code);
  return rows;
};

function fingerprint(value) {
  return createHash('sha256').update(value).digest('hex');
}

function fixtureIdentity(runId, candidate) {
  requireThat(/^[1-9][0-9]{0,19}-[1-9][0-9]{0,5}$/u.test(runId) && sha.test(candidate), 'identity');
  const id = kind => fingerprint(`staging-task05:${candidate}:${runId}:${kind}`)
    .slice(0, 32).replace(/^(........)(....).(...).(...)(............)$/u, '$1-$2-4$3-8$4-$5');
  return {
    staffId: id('staff'), gameId: id('game'), unownedGameId: id('missing'),
    email: `audit-task05-${runId}@example.invalid`, marker: `TEST ONLY Task 05 Admin ${runId}`,
    authFixtureTag: fingerprint(`staging-task05:${runId}:${candidate}`),
  };
}

const dbAdmission = `if current_database()<>'postgres' or pg_is_in_recovery()
  or not pg_has_role(session_user,'postgres','SET') then raise exception 'TASK05_DB_ADMISSION'; end if;
  set local role postgres;
  set local lock_timeout='3s';
  set local statement_timeout='25s';
  perform pg_advisory_xact_lock(hashtextextended('econovaria:clean-staging:reviewed-sql-apply',0));
  lock table public.game_sessions in share row exclusive mode;
  lock table cron.job in access share mode;`;

const archivedGamesMatch = `not exists (
    select 1 from public.game_sessions g where g.status is distinct from 'archived'
      or g.lifecycle_state is distinct from 'archived' or g.provisioning_status is distinct from 'ready'
      or g.provisioning_pack_id is distinct from 'econovaria.beta-seed-pack.v1'
      or g.provisioning_pack_version is distinct from '1.0.0-beta'
      or g.provisioning_pack_sha256 is distinct from repeat('a',64)
      or g.provisioning_source_game_session_id is distinct from g.id
      or not exists (select 1 from public.staff_users s where s.id=g.owner_staff_user_id
        and s.display_name='Synthetic Task 04' and s.role='game_admin'
        and s.email='task04-staging-'||s.id::text||'@example.invalid'
        and g.name='task04-staging-'||s.id::text||'-'||g.id::text))`;
const cronIdle = 'not exists(select 1 from cron.job where active)';
const playerSessionsIdle = 'not exists(select 1 from public.player_sessions where revoked_at is null and expires_at>clock_timestamp())';
const noLiveOrUnknownGames = `${archivedGamesMatch} and ${cronIdle} and ${playerSessionsIdle}`;
const dbChecks = ['database_ready','writer_ready','archives_match','cron_idle','player_sessions_idle','auth_sessions_idle'];

export function buildAdminStagingFixtureSql({runId, candidate, projectRef, authId}) {
  requireThat(projectRef === cleanStagingProject, 'db-target');
  const fixture = fixtureIdentity(runId, candidate);
  const {staffId, gameId, email, marker, authFixtureTag} = fixture;
  const authOwner = `email=${quote(email)} and raw_user_meta_data->>'task05_staging_fixture'=${quote(authFixtureTag)}`;
  const preflight = `select current_database()='postgres' and not pg_is_in_recovery() as database_ready,
    pg_has_role(session_user,'postgres','SET') as writer_ready,
    ${archivedGamesMatch} as archives_match, ${cronIdle} as cron_idle, ${playerSessionsIdle} as player_sessions_idle,
    not exists(select 1 from auth.sessions where not_after is null or not_after>clock_timestamp()) as auth_sessions_idle,
    exists(select 1 from auth.users where email=${quote(email)}) as existing;`;
  const authLookup = `select id::text as id from auth.users where ${authOwner};`;
  if (authId === undefined) return {fixture, preflight, authLookup};
  requireThat(uuid.test(authId), 'auth-id');

  const removeFixture = `if exists(select 1 from public.game_sessions where id='${gameId}' and
      (owner_staff_user_id is distinct from '${staffId}'::uuid or name is distinct from ${quote(marker)}
        or provisioning_status is distinct from 'pending'))
      or exists(select 1 from public.staff_users where id='${staffId}' and
      (supabase_auth_user_id is distinct from '${authId}'::uuid or email is distinct from ${quote(email)}))
    then raise exception 'TASK05_SCOPE_MISMATCH'; end if;
    delete from public.game_sessions where id='${gameId}' and owner_staff_user_id='${staffId}' and name=${quote(marker)};
    delete from public.staff_users where id='${staffId}' and supabase_auth_user_id='${authId}' and email=${quote(email)};
    if exists(select 1 from public.game_sessions where id='${gameId}')
      or exists(select 1 from public.staff_users where id='${staffId}')
      or exists(select 1 from public.staff_permission_grants where staff_user_id='${staffId}')
    then raise exception 'TASK05_APP_RESIDUE'; end if;`;
  const seed = `do $task05_seed$ begin
    ${dbAdmission}
    if not (${noLiveOrUnknownGames})
      or not exists(select 1 from auth.users where id='${authId}' and ${authOwner} and email_confirmed_at is not null)
    then raise exception 'TASK05_UNSAFE_SEED'; end if;
    insert into public.staff_users(id,supabase_auth_user_id,email,display_name,status,role,mfa_required)
      values('${staffId}','${authId}',${quote(email)},${quote(marker)},'active','game_admin',true);
    delete from public.staff_permission_grants where staff_user_id='${staffId}'
       and permission not in ('account.read', 'game.read', 'store.manage');
    if (select array_agg(permission order by permission) from public.staff_permission_grants where staff_user_id='${staffId}')
      is distinct from array['account.read','game.read','store.manage']::text[]
    then raise exception 'TASK05_STAFF_GRANTS'; end if;
    insert into public.game_sessions(id,owner_staff_user_id,name,status,lifecycle_state,provisioning_status)
      values('${gameId}','${staffId}',${quote(marker)},'active','active','pending');
    begin
      ${removeFixture}
      raise sqlstate 'ZA105';
    exception when sqlstate 'ZA105' then null; end;
  end $task05_seed$;
  select permission_version,security_version from public.staff_users where id='${staffId}';`;
  const cleanup = `do $task05_cleanup$ begin
    ${dbAdmission}
    ${removeFixture}
  end $task05_cleanup$;
  select not exists(select 1 from public.game_sessions where id='${gameId}')
    and not exists(select 1 from public.staff_users where id='${staffId}')
    and not exists(select 1 from public.staff_permission_grants where staff_user_id='${staffId}') as clean;`;
  const authResidue = `select not exists(select 1 from auth.users where id='${authId}' or ${authOwner})
    and not exists(select 1 from auth.sessions where user_id='${authId}')
    and not exists(select 1 from auth.mfa_factors where user_id='${authId}') as clean;`;
  return {preflight, authLookup, seed, cleanup, authResidue};
}

function checkPreview(candidate, preview) {
  requireThat(sha.test(candidate) && preview?.projectName === 'econovaria-staging-clean' &&
    preview.projectRef === cleanStagingProject && preview.sourceCommit === candidate &&
    /^dpl_[a-z\d]+$/iu.test(preview.deploymentId) && digest.test(preview.servedArtifactSha256), 'preview-identity');
  const origin = new URL(preview.origin);
  requireThat(origin.origin === preview.origin && origin.protocol === 'https:' && !origin.port &&
    /^econovaria-staging-clean-[a-z0-9]+-[a-z0-9-]+\.vercel\.app$/u.test(origin.hostname), 'preview-origin');
  return origin.origin;
}

function checkAdminEdge(candidate, adminEdge) {
  requireThat(adminEdge?.projectRef === cleanStagingProject && adminEdge.functionSlug === 'admin-api' &&
    adminEdge.sourceCommit === candidate && digest.test(adminEdge.servedBundleSha256) &&
    Number.isSafeInteger(adminEdge.version) && adminEdge.version > 0, 'edge-identity');
}

function validServiceKey(key) {
  if (typeof key !== 'string') return false;
  if (/^sb_secret_[a-z0-9_-]{20,}$/iu.test(key)) return true;
  try {
    const claims = JSON.parse(Buffer.from(key.split('.')[1], 'base64url'));
    return key.split('.').length === 3 && claims.ref === cleanStagingProject && claims.role === 'service_role';
  } catch { return false; }
}

function totp(secret) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  requireThat(/^[A-Z2-7]{16,128}$/u.test(secret), 'totp');
  const code = [];
  let value = 0, bits = 0;
  for (const char of secret) {
    value = (value << 5) | alphabet.indexOf(char);
    bits += 5;
    if (bits >= 8) code.push((value >>> (bits -= 8)) & 255);
  }
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)));
  const key = Buffer.from(code);
  const hmac = createHmac('sha1', key).update(counter).digest();
  const digits = String((hmac.readUInt32BE(hmac[19] & 15) & 0x7fffffff) % 1_000_000).padStart(6, '0');
  key.fill(0);
  hmac.fill(0);
  return digits;
}

function stepResponse(page, origin, path, method) {
  const pending = page.waitForResponse(response => response.url() === `${origin}${path}` && response.request().method() === method,
    {timeout: 35_000});
  pending.catch(() => {});
  return pending;
}

async function appJson(response, code, status = 200) {
  if (response.status() !== status) {
    const failureCode = await anonymousFailureCode(response);
    requireThat(false, `${code}-http-${response.status()}${failureCode ? `-${failureCode}` : ''}`);
  }
  return response.json();
}

const anonymousErrorCodes = new Set([
  'admin_bff_authentication_failed',
  'admin_bff_configuration_invalid',
  'admin_bff_identity_unavailable',
  'admin_bff_network_metadata_unavailable',
  'admin_bff_replay_protection_unavailable',
  'invalid_publishable_key',
  'origin_not_allowed',
  'staff_login_unavailable',
  'trusted_client_ip_unavailable',
  'web_session_unavailable',
]);

export async function anonymousFailureCode(response) {
  try {
    if (!/^application\/json(?:\s*;|$)/iu.test(response.headers()['content-type'] ?? '')) return null;
    const bytes = await response.body();
    if (bytes.length > 8192) return null;
    const code = JSON.parse(bytes.toString('utf8'))?.error?.code;
    return anonymousErrorCodes.has(code) ? code : null;
  } catch { return null; }
}

function checkPreviewAccess(origin, {shareUrl, cookie, automationBypass}) {
  requireThat([shareUrl, cookie, automationBypass].filter(Boolean).length === 1, 'preview-access');
  if (shareUrl) {
    const url = new URL(shareUrl);
    const entries = [...url.searchParams];
    requireThat(url.origin === origin && !url.username && !url.password && !url.hash && url.pathname === '/' &&
      entries.length === 1 && entries[0][0] === '_vercel_share' && /^[\w.-]{16,2048}$/u.test(entries[0][1]), 'share-url');
    return {shareUrl: url.href};
  }
  if (cookie) {
    const match = /^(_vercel_(?:jwt|share))=([\w.%~+/-]{16,8192})$/u.exec(cookie);
    requireThat(match, 'share-cookie');
    return {cookie: {name: match[1], value: match[2], url: origin, httpOnly: true, secure: true, sameSite: 'Lax'}};
  }
  requireThat(/^[A-Za-z0-9_-]{20,512}$/u.test(automationBypass), 'automation-token');
  return {automationBypass};
}

async function authorizePreview(context, origin, access, noRedirect) {
  const healthUrl = `${origin}/api/health`;
  if (access.cookie) {
    await context.addCookies([access.cookie]);
  } else {
    const settings = access.shareUrl ? noRedirect : {...noRedirect, headers: {
      'x-vercel-protection-bypass': access.automationBypass, 'x-vercel-set-bypass-cookie': 'true',
    }};
    const protection = await context.request.get(access.shareUrl || healthUrl, settings);
    if (protection.status() >= 300 && protection.status() < 400) {
      const location = protection.headers().location;
      requireThat(location && new URL(location, origin).href === (access.shareUrl ? `${origin}/` : healthUrl), 'protection-redirect');
    } else {
      requireThat(protection.status() === 200, `protection-http-${protection.status()}`);
    }
  }
  return appJson(await context.request.get(healthUrl, noRedirect), 'health');
}

function unconfigured(data, code) {
  requireThat(data && data.implementationStatus === 'not_configured' &&
    data.notificationCount === 0 && Array.isArray(data.notifications) && data.notifications.length === 0, code);
}

/** Inputs use independently verified provider deployment evidence and a protected SQL adapter fixed to clean staging.
 * executeSql(sql, readOnly) returns Management row arrays, executing each packet atomically.
 * browser is a fresh Playwright browser. The function does no screenshots, traces or credential logging.
 */
export async function qualifyAdminNotificationsStaging({runId, candidate, preview, adminEdge, attestAdminEdge, beforeAppAccess, executeSql,
  serviceKey, previewAccess, vercelBypass, browser, fetchImpl = globalThis.fetch}) {
  const origin = checkPreview(candidate, preview);
  const access = checkPreviewAccess(origin, previewAccess ?? {automationBypass: vercelBypass});
  requireThat(Boolean(adminEdge) !== (typeof attestAdminEdge === 'function'), 'edge-inputs');
  if (adminEdge) checkAdminEdge(candidate, adminEdge);
  requireThat(validServiceKey(serviceKey) && typeof executeSql === 'function' &&
    typeof browser?.newContext === 'function' && typeof fetchImpl === 'function', 'protected-inputs');
  const baseSql = buildAdminStagingFixtureSql({runId, candidate, projectRef: cleanStagingProject});
  const fixture = baseSql.fixture;
  const password = `Audit!9${randomBytes(32).toString('base64url')}`;
  const noRedirect = {maxRedirects: 0, timeout: 25_000};
  const authRequest = (method, path = '', body) =>
    fetchImpl(`https://${cleanStagingProject}.supabase.co/auth/v1/admin/users${path}`,
      {method, headers: {apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, 'content-type': 'application/json'},
        body: body === undefined ? undefined : JSON.stringify(body), redirect: 'error', cache: 'no-store',
        signal: AbortSignal.timeout(20_000)});
  const auth = async (method, path = '', body) => {
    const response = await authRequest(method, path, body);
    requireThat(response.ok, `auth-${method.toLowerCase()}-http-${response.status}`);
    return method === 'DELETE' ? null : response.json();
  };
  const sql = async (statement, readOnly = true) => asRows(await executeSql(statement, readOnly), 'sql-shape');
  let checkpoint = 'target-admission', authAttempted = false, seedAttempted = false;
  let context, authId, fixtureSql, result, failure, cleanupFailure;
  try {
    context = await browser.newContext({viewport: {width: 1280, height: 800}, serviceWorkers: 'block'});
    await context.route('**/*', route => {
      const request = route.request();
      const url = new URL(request.url());
      if (url.origin !== origin) return route.abort();
      const sessionWrite = request.method() === 'POST' &&
        /^\/api\/admin-session\/(?:login|mfa\/(?:enroll|verify))$/u.test(url.pathname);
      return sessionWrite || ['GET', 'HEAD'].includes(request.method()) ? route.continue() : route.abort();
    });
    const health = await authorizePreview(context, origin, access, noRedirect);
    requireThat(health.ok && health.environment === 'staging' && health.projectRef === cleanStagingProject &&
      health.sourceCommit === candidate, 'health-identity');
    const previewAsset = await context.request.get(`${origin}${previewAssetPath}`, noRedirect);
    requireThat(previewAsset.status() === 200 && fingerprint(await previewAsset.body()) === preview.servedArtifactSha256, 'preview-asset');
    // This SELECT attests the same provider writer role used by the later SQL.
    // The separate read-only Management transport can use a different database role.
    const [db] = await sql(baseSql.preflight, false);
    for (const check of dbChecks) requireThat(db?.[check] === true, `clean-db-${check.replaceAll('_','-')}`);
    requireThat(db.existing === false, 'clean-db-auth-collision');

    if (attestAdminEdge) {
      checkpoint = 'staging-auth-key';
      const authPreflight = await authRequest('GET', `/${fixture.unownedGameId}`);
      const denied = await authPreflight.json().catch(() => null);
      requireThat(authPreflight.status === 404 && (denied?.error_code === 'user_not_found' ||
        denied?.code === 'user_not_found' || denied?.msg === 'User not found'), `auth-key-http-${authPreflight.status}`);
    }
    if (beforeAppAccess) {
      checkpoint = 'temporary-web-origin';
      await beforeAppAccess();
    }

    const dashboardPath = `/api/admin/games/${fixture.gameId}/dashboard`;
    const notificationsPath = '/api/admin/notifications?scope=admin-console';
    checkpoint = 'anonymous-denied';
    for (const [path, code] of [[notificationsPath, 'anonymous-notifications'], [dashboardPath, 'anonymous-dashboard']]) {
      const response = await context.request.get(`${origin}${path}`,noRedirect);
      const failureCode = response.status() === 401 ? null : await anonymousFailureCode(response);
      const denied = await appJson(response,failureCode ? `${code}-${failureCode}` : code,401);
      requireThat(denied.ok === false && typeof denied.error?.code === 'string', code);
    }

    const page = await context.newPage();
    page.setDefaultTimeout(30_000);
    await page.goto(`${origin}/?mode=admin`, {waitUntil: 'domcontentloaded', timeout: 35_000});
    requireThat(new URL(page.url()).origin === origin && await page.evaluate(ref => {
      const config = window.EconovariaRuntimeConfig;
      return config?.environment === 'staging' && config.projectRef === ref && config.apiTransport === 'same-origin-bff';
    }, cleanStagingProject), 'browser-runtime');

    if (attestAdminEdge) {
      checkpoint = 'reviewed-edge-readback';
      adminEdge = await attestAdminEdge();
      checkAdminEdge(candidate, adminEdge);
    }

    checkpoint = 'synthetic-auth-and-game';
    authAttempted = true;
    const created = await auth('POST', '', {email: fixture.email, password, email_confirm: true,
      user_metadata: {task05_staging_fixture: fixture.authFixtureTag}});
    const [owned] = await sql(baseSql.authLookup, false);
    authId = created.id ?? created.user?.id;
    requireThat(uuid.test(authId) && owned?.id === authId, 'auth-ownership');
    fixtureSql = buildAdminStagingFixtureSql({runId, candidate, projectRef: cleanStagingProject, authId});
    seedAttempted = true;
    const [versions] = await sql(fixtureSql.seed, false);
    const permission_version = Number(versions?.permission_version), security_version = Number(versions?.security_version);
    requireThat(Number.isSafeInteger(permission_version) && permission_version > 0 &&
      Number.isSafeInteger(security_version) && security_version > 0, 'staff-versions');
    await auth('PUT', `/${authId}`, {app_metadata: {econovaria_role: 'game_admin', permission_version, security_version}});

    checkpoint = 'real-app-login';
    const loginResponse = stepResponse(page, origin, '/api/admin-session/login', 'POST');
    await page.locator('#adminEmail').fill(fixture.email);
    await page.locator('#adminAccessCode').fill(password);
    await page.locator('#adminForm button[type="submit"]').click();
    const login = await appJson(await loginResponse, 'login');
    requireThat(login.ok && login.user?.id === fixture.staffId && login.session?.mfaRequired === true &&
      login.session.assuranceLevel === 'aal1', 'real-aal1');
    const liveCookie = (await context.cookies(origin)).find(cookie => cookie.name === '__Host-econovaria_admin_session');
    requireThat(liveCookie?.httpOnly && liveCookie.secure && liveCookie.sameSite === 'Strict' && liveCookie.path === '/', 'session-cookie');

    checkpoint = 'real-app-mfa';
    const host = page.locator('#econovariaAdminMfaStep:not(.hidden)');
    const secret = (await host.locator('.econovaria-mfa-secret').innerText()).replace(/[\s=]/gu, '').toUpperCase();
    await host.locator('.econovaria-mfa-setup-continue').click();
    const form = host.locator('.econovaria-mfa-form:not(.hidden)');
    const secondsRemaining = 30 - (Math.floor(Date.now() / 1000) % 30);
    if (secondsRemaining < 7) await new Promise(resolve => setTimeout(resolve, (secondsRemaining + 1) * 1000));
    const verifiedResponse = stepResponse(page, origin, '/api/admin-session/mfa/verify', 'POST');
    await form.locator('.econovaria-mfa-code').fill(totp(secret));
    await form.locator('.econovaria-mfa-submit').click();
    const verified = await appJson(await verifiedResponse, 'mfa');
    requireThat(verified.ok && verified.verified && verified.session?.assuranceLevel === 'aal2', 'real-aal2');
    const status = await appJson(await context.request.get(`${origin}/api/admin-session/status`, noRedirect), 'session');
    requireThat(status.ok && status.session?.assuranceLevel === 'aal2' && status.activeGameSessions?.length === 1 &&
      status.activeGameSessions[0].id === fixture.gameId && status.activeGameSessions[0].name === fixture.marker, 'owned-session');

    checkpoint = 'authenticated-admin-api';
    const dashboard = await appJson(await context.request.get(`${origin}${dashboardPath}`, noRedirect), 'dashboard');
    unconfigured(dashboard.data, 'dashboard-contract');
    requireThat(dashboard.data.game?.id === fixture.gameId && dashboard.data.game.name === fixture.marker, 'dashboard-game');
    const notifications = await appJson(await context.request.get(`${origin}${notificationsPath}`, noRedirect), 'notifications');
    unconfigured(notifications.data, 'notifications-contract');
    requireThat(notifications.data.notificationPreferences &&
      Object.getPrototypeOf(notifications.data.notificationPreferences) === Object.prototype &&
      Object.keys(notifications.data.notificationPreferences).length === 0, 'notifications-preferences');
    const missing = await appJson(await context.request.get(`${origin}/api/admin/games/${fixture.unownedGameId}/dashboard`, noRedirect),
      'missing-dashboard', 404);
    requireThat(missing.code === 'game_not_found', 'missing-game-denied');

    checkpoint = 'mounted-notifications';
    const renderedDashboard = stepResponse(page, origin, dashboardPath, 'GET');
    const renderedNotifications = stepResponse(page, origin, notificationsPath, 'GET');
    await page.locator('#adminGameList .game-row').filter({hasText: fixture.marker}).click();
    await page.waitForURL(url => url.origin === origin &&
      ['/admin/', '/admin/v2.html'].includes(url.pathname) && url.searchParams.get('game') === fixture.gameId,
    {timeout: 35_000});
    unconfigured((await appJson(await renderedDashboard, 'browser-dashboard')).data, 'browser-dashboard-contract');
    unconfigured((await appJson(await renderedNotifications, 'browser-notifications')).data, 'browser-notifications-contract');
    const panel = page.getByRole('region', {name: 'Administrator notifications', exact: true});
    await panel.getByText('Notifications are not configured', {exact: true}).waitFor({state: 'visible'});
    const metric = page.locator('.admin-overview-route__metric').filter({hasText: 'Alerts'});
    requireThat(await metric.locator('output').innerText() === '—', 'alerts-metric');
    const bell = page.getByRole('button', {name: 'Open notifications, not configured', exact: true});
    requireThat(await bell.locator('.admin-topbar__notification-count').isHidden(), 'bell-count');
    await bell.click();
    const drawer = page.getByRole('dialog').last();
    await drawer.getByText('Notifications are not configured', {exact: true}).waitFor({state: 'visible'});
    await page.keyboard.press('Escape');
    await drawer.waitFor({state: 'hidden'});

    checkpoint = 'logout';
    const logout = await appJson(await context.request.post(`${origin}/api/admin-logout`, {
      ...noRedirect, headers: {origin, 'x-econovaria-csrf-token': status.csrfToken}, data: {},
    }), 'logout');
    requireThat(logout.ok === true, 'logout-confirmation');
    await appJson(await context.request.get(`${origin}/api/admin-session/status`, noRedirect), 'signed-out-status', 401);
    result = {outcome: 'TASK05_ADMIN_STAGING_PASSED', sourceCommit: candidate, projectRef: cleanStagingProject,
      deploymentId: preview.deploymentId, previewArtifactSha256: preview.servedArtifactSha256,
      adminApiVersion: adminEdge.version, adminApiBundleSha256: adminEdge.servedBundleSha256,
      anonymousStatus: 401, authorizedStatus: 200, missingGameStatus: 404, assuranceLevel: 'aal2',
      dashboardNotifications: 'not_configured', globalNotifications: 'not_configured', mountedAlerts: 'unavailable',
      unreadBadge: false, drawerStatus: 'not_configured', logoutStatus: 200, signedOutStatus: 401};
  } catch (error) {
    const message = error instanceof ProbeFailure ? ` (${error.message})` : '';
    failure = new Error(`Task 05 staging check failed at ${checkpoint}${message}.`);
  } finally {
    if (context) await context.close().catch(() => {});
    if (authAttempted) {
      try {
        // Recover a successfully created identity even if the Auth response was lost.
        const owned = await sql(baseSql.authLookup, false);
        requireThat(owned.length <= 1, 'cleanup-auth-scope');
        if (owned.length === 1) {
          const ownedId = owned[0].id;
          requireThat(uuid.test(ownedId) && (!fixtureSql || ownedId === authId), 'cleanup-auth-id');
          fixtureSql ??= buildAdminStagingFixtureSql({runId, candidate, projectRef: cleanStagingProject, authId: ownedId});
          if (seedAttempted) {
            try {
              const [removed] = await sql(fixtureSql.cleanup, false);
              requireThat(removed?.clean === true, 'cleanup-app-residue');
            } catch {
              cleanupFailure = new Error('Task 05 staging synthetic application teardown could not be verified.');
            }
          }
          await auth('DELETE', `/${ownedId}`, {should_soft_delete: false});
        } else if (seedAttempted) {
          const [removed] = await sql(fixtureSql.cleanup, false);
          requireThat(removed?.clean === true, 'cleanup-app-residue');
        }
        if (fixtureSql) {
          const [removed] = await sql(fixtureSql.authResidue, false);
          requireThat(removed?.clean === true, 'cleanup-auth-residue');
        }
      } catch {
        cleanupFailure = new Error('Task 05 staging synthetic teardown could not be verified.');
      }
    }
  }
  if (cleanupFailure) throw new Error([failure?.message, cleanupFailure.message].filter(Boolean).join(' '));
  if (failure) throw failure;
  return {...result, syntheticFixtureClean: true};
}
