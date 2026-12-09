import { createHash, randomBytes } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { isDeepStrictEqual } from 'node:util';
import { requireCleanStagingAnonJwt, runTask05PlayerCapabilities } from './task05-stage-player-capabilities.mjs';

export const playerStageTarget = 'hyagywlfurjjscsfxhkr';
export const playerStageReviewedSources = {
  country: '38a9f63b0d8ca9f313644aecd951cba74c809498',
  metadata: '47aabff5805c3dfb5a9a1a9bc3ef0750015dcbaa',
  dispatch: '39297b8fe1749b977c05165686cb7837dd996c97',
};
const roots = ['player-api', 'classroom-api'];
const stocksPath = '/players/me/stocks';
const workforcePath = '/players/me/business/workforce/candidates';
const countryPath = '/players/me/world/countries';
const friendsPath = '/players/me/messages/friends';
const threadsPath = '/players/me/messages/threads';
const sha256 = value => createHash('sha256').update(value).digest('hex');
const sqlLiteral = value => `'${value.replaceAll("'", "''")}'`;
const uuidArray = ids => `array[${ids.map(sqlLiteral).join(',')}]::uuid[]`;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const candidateSha = /^[0-9a-f]{40}$/u;
const fixedCreatedAt = '2026-12-08T01:00:00Z';
const scopedDurableTables = [
  'player_sessions', 'country_economic_snapshots', 'game_session_stock_assets', 'stock_orders',
  'stock_trades', 'stock_holdings', 'bank_accounts', 'bank_transactions', 'bank_account_holds',
  'ledger_entries', 'inventory_events', 'business_entities', 'business_manufacturing_jobs',
  'business_operating_period_close_receipts', 'purchase_funding_receipts',
];

function requireProof(condition, code) {
  if (!condition) throw new Error(`TASK05_TASK06_${code}`);
}

// Call on the cumulative clean checkout before deploying either Edge artifact.
// The qualification controller must separately bind verified source bytes to each served artifact.
export function assertPlayerStagingSource({ checkout, candidate }) {
  requireProof(typeof candidate === 'string' && candidateSha.test(candidate), 'CANDIDATE_INVALID');
  const git = args => execFileSync('git', args, {
    cwd: checkout, encoding: 'utf8', timeout: 10_000, stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
  requireProof(git(['rev-parse', 'HEAD']) === candidate && !git(['status', '--porcelain']), 'CHECKOUT_INVALID');
  for (const [name, source] of Object.entries(playerStageReviewedSources)) {
    try {
      git(['merge-base', '--is-ancestor', source, candidate]);
    } catch {
      throw new Error(`TASK05_TASK06_REVIEWED_${name.toUpperCase()}_NOT_ANCESTOR`);
    }
  }
}

function pairFor(runId, candidate) {
  const id = purpose => {
    const digest = sha256(`econovaria:${playerStageTarget}:${candidate}:task05-task06:${runId}:${purpose}`);
    return `${digest.slice(0,8)}-${digest.slice(8,12)}-4${digest.slice(13,16)}-8${digest.slice(17,20)}-${digest.slice(20,32)}`;
  };
  const scope = [0, 1].map(index => ({ game: id(`game-${index}`), player: id(`player-${index}`),
    asset: id(`asset-${index}`), order: id(`order-${index}`), token: randomBytes(32).toString('base64url'),
    ticker: `SAUDIT${index + 1}`, idempotencyKey: `staging-player-audit-${index + 1}`, sequence: 5001 + index,
    publicId: `STAGE-${index + 1}`, name: index === 0 ? 'Synthetic Messaging Sender' : 'Synthetic Messaging Foreign',
    staff: id('staff'), staffAuth: id('staff-auth'), }));
  const peer = { game: scope[0].game, player: id('messaging-peer'), token: randomBytes(32).toString('base64url'),
    publicId: 'STAGE-PEER', name: 'Synthetic Messaging Peer' };
  return { scope, peer };
}

async function limitedBody(response, label) {
  const reader = response.body?.getReader();
  requireProof(reader, `${label}_BODY_MISSING`);
  const decoder = new TextDecoder();
  let size = 0;
  let value = '';
  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) return value + decoder.decode();
      size += chunk.value.byteLength;
      if (size > 24 * 1024) {
        void reader.cancel().catch(() => {});
        throw new Error(`TASK05_TASK06_${label}_RESPONSE_TOO_LARGE`);
      }
      value += decoder.decode(chunk.value, { stream: true });
    }
  } finally {
    reader.releaseLock();
  }
}

function decodeReceipt(rows) {
  requireProof(Array.isArray(rows) && rows.length === 1 && rows[0]?.fixture != null, 'SQL_RECEIPT_INVALID');
  return typeof rows[0].fixture === 'string' ? JSON.parse(rows[0].fixture) : rows[0].fixture;
}

function assertDeployments(deployments, candidate) {
  requireProof(Array.isArray(deployments) && deployments.length === roots.length, 'DEPLOYMENT_ATTESTATIONS_REQUIRED');
  const selected = roots.map(slug => deployments.find(row => row?.functionSlug === slug));
  requireProof(selected.every(row => row?.projectRef === playerStageTarget && row.sourceCommit === candidate
    && row.verifyJwt === (row.functionSlug === 'classroom-api')
    && /^[0-9a-f]{64}$/u.test(row.servedBundleSha256) && Number.isSafeInteger(row.version) && row.version > 0),
  'DEPLOYMENT_ATTESTATION_MISMATCH');
  return selected.map(({ functionSlug, version, servedBundleSha256, verifyJwt }) => ({ functionSlug, version, servedBundleSha256, verifyJwt }));
}

export function createPlayerStagingProof({ runId, candidate, archivedTask04GameIds = [] }) {
  requireProof(typeof runId === 'string' && /^[1-9][0-9]{0,18}-[1-9][0-9]{0,3}$/u.test(runId), 'RUN_ID_INVALID');
  requireProof(typeof candidate === 'string' && candidateSha.test(candidate), 'CANDIDATE_INVALID');
  // Obtain exact ID pairs only from the verified protected Task 04 receipt. The SQL
  // additionally requires their archived state, common owner, and tool-generated tags.
  requireProof(Array.isArray(archivedTask04GameIds) && [0, 2, 4].includes(archivedTask04GameIds.length)
    && archivedTask04GameIds.every(id => typeof id === 'string' && uuid.test(id))
    && new Set(archivedTask04GameIds).size === archivedTask04GameIds.length, 'TASK04_RECEIPT_SCOPE_INVALID');
  const { scope, peer } = pairFor(runId, candidate);
  const [sender] = scope;
  const { staff, staffAuth } = sender;
  const roster = [...scope, peer];
  const marker = `Econovaria Task 05-06 staging ${runId}`;
  const markerSql = sqlLiteral(marker);
  const staffEmail = `audit-task05-task06-${runId}@example.invalid`;
  const staffEmailSql = sqlLiteral(staffEmail);
  const games = uuidArray(scope.map(row => row.game));
  const players = uuidArray(roster.map(row => row.player));
  const orders = uuidArray(scope.map(row => row.order));
  const assets = uuidArray(scope.map(row => row.asset));
  const archived = uuidArray([...archivedTask04GameIds].sort());
  const friendPair = uuidArray([sender.player, peer.player]);
  const threadKey = `task05-task06-friendship-${runId}`;
  const threadTitle = 'Synthetic friendship qualification';
  const messageBody = 'Synthetic authorized direct message';
  const ownedFriendship = `f.game_session_id='${sender.game}' and f.player_low=any(${friendPair})
    and f.player_high=any(${friendPair}) and f.requested_by='${sender.player}'`;
  const ownedThread = `t.game_session_id='${sender.game}' and t.created_by_type='player'
    and t.created_by_player_id='${sender.player}' and t.creation_idempotency_key=${sqlLiteral(threadKey)}
    and t.title=${sqlLiteral(threadTitle)} and t.thread_type='player'`;
  const ownedMessage = `m.game_session_id=t.game_session_id and m.thread_id=t.id
    and m.sender_type='player' and m.sender_player_id='${sender.player}'
    and m.idempotency_key=${sqlLiteral(`${threadKey}:initial`)} and m.body=${sqlLiteral(messageBody)}`;
  const ownedNotification = `n.game_session_id=t.game_session_id
    and n.source_type='message' and n.notification_type='message_received'
    and n.source_id=m.public_message_id and n.payload->>'threadId'=t.public_thread_id
    and n.payload->>'messageId'=m.public_message_id`;
  const exclusive = `
    if coalesce((select array_agg(id order by id) from public.game_sessions where id<>all(${games})),array[]::uuid[]) <> ${archived}
      or exists (select 1 from public.game_sessions g where g.id=any(${archived}) and (
        g.status is distinct from 'archived' or g.lifecycle_state is distinct from 'archived'
        or not exists (select 1 from public.staff_users s where s.id=g.owner_staff_user_id
          and s.email='task04-staging-'||s.id::text||'@example.invalid'
          and g.name='task04-staging-'||s.id::text||'-'||g.id::text)))
      or (select count(distinct owner_staff_user_id) from public.game_sessions where id=any(${archived})) <> ${archivedTask04GameIds.length/2}
      or exists (select 1 from cron.job where active)
      or exists (select 1 from private.runtime_scheduler_tokens where scheduler_name='econovaria-fx-runtime-scheduler-v1')
      or exists (select 1 from vault.secrets where name='econovaria-fx-runtime-scheduler-v1')
      or exists (select 1 from public.player_sessions where game_session_id<>all(${games})
        and revoked_at is null and expires_at>clock_timestamp())
      then raise exception 'TASK05_TASK06_STAGING_EXCLUSIVITY_FAILED'; end if;`;
  const admission = `
    if current_database()<>'postgres' or pg_is_in_recovery()
      or not pg_has_role(session_user,'postgres','SET') or not pg_has_role(session_user,'service_role','SET')
      then raise exception 'TASK05_TASK06_STAGING_DATABASE_OR_ROLE_MISMATCH'; end if;
    set local role postgres;
    set local lock_timeout='3s';
    set local statement_timeout='30s';
    perform pg_advisory_xact_lock(hashtextextended('econovaria:clean-staging:reviewed-sql-apply',0));
    perform pg_advisory_xact_lock(hashtextextended('econovaria:task04:clean-staging',0));
    lock table public.game_sessions, public.player_sessions in share row exclusive mode;`;
  const absence = `
    exists(select 1 from public.game_sessions where id=any(${games}))
    or exists(select 1 from public.players where id=any(${players}))
    or exists(select 1 from public.player_sessions where game_session_id=any(${games}))
    or exists(select 1 from public.country_economic_snapshots where game_session_id=any(${games}))
    or exists(select 1 from public.stock_orders where id=any(${orders}) or game_session_id=any(${games}))
    or exists(select 1 from public.game_session_stock_assets where id=any(${assets}) or game_session_id=any(${games}))
    or exists(select 1 from public.staff_users where id='${staff}')
    or exists(select 1 from public.staff_permission_grants where staff_user_id='${staff}')
    or exists(select 1 from public.message_player_friendships where game_session_id=any(${games}))
    or exists(select 1 from public.message_threads where game_session_id=any(${games}))
    or exists(select 1 from public.message_thread_participants where game_session_id=any(${games}))
    or exists(select 1 from public.messages where game_session_id=any(${games}))
    or exists(select 1 from public.notifications where game_session_id=any(${games}))
    or exists(select 1 from public.notification_deliveries where game_session_id=any(${games}))`;
  const cleanupBody = `
    if exists(select 1 from public.game_sessions where id=any(${games}) and
        (name is distinct from ${markerSql} or owner_staff_user_id is distinct from '${staff}'::uuid))
      or exists(select 1 from public.staff_users where id='${staff}' and
        (email is distinct from ${staffEmailSql} or supabase_auth_user_id is distinct from '${staffAuth}'::uuid))
      or exists(select 1 from public.players where game_session_id=any(${games}) and id<>all(${players}))
      or exists(select 1 from public.country_economic_snapshots where game_session_id=any(${games}) and snapshot_label is distinct from ${markerSql})
      or exists(select 1 from public.game_session_stock_assets where game_session_id=any(${games}) and id<>all(${assets}))
      or exists(select 1 from public.stock_orders where game_session_id=any(${games}) and id<>all(${orders}))
      or exists(select 1 from public.bank_accounts where game_session_id=any(${games}))
      or exists(select 1 from public.bank_transactions where game_session_id=any(${games}))
      or exists(select 1 from public.message_player_friendships f where f.game_session_id=any(${games})
        and (${ownedFriendship}) is not true)
      or exists(select 1 from public.message_threads t where t.game_session_id=any(${games})
        and (${ownedThread}) is not true)
      or exists(select 1 from public.message_thread_participants p where p.game_session_id=any(${games})
        and not (p.player_id=any(${friendPair}) and exists(select 1 from public.message_threads t
          where p.game_session_id=t.game_session_id and p.thread_id=t.id and ${ownedThread})))
      or exists(select 1 from public.messages m where m.game_session_id=any(${games})
        and not exists(select 1 from public.message_threads t where ${ownedThread} and ${ownedMessage}))
      or exists(select 1 from public.notifications n where n.game_session_id=any(${games})
        and not exists(select 1 from public.message_threads t, public.messages m
          where ${ownedThread} and ${ownedMessage} and ${ownedNotification}))
      or exists(select 1 from public.notification_deliveries d where d.game_session_id=any(${games})
        and not (d.player_id='${peer.player}' and exists(select 1 from public.notifications n
          where n.game_session_id=d.game_session_id and n.id=d.notification_id)))
      then raise exception 'TASK05_TASK06_CLEANUP_OWNERSHIP_MISMATCH'; end if;
    delete from public.notifications n using public.message_threads t, public.messages m
      where ${ownedThread} and ${ownedMessage} and ${ownedNotification};
    delete from public.message_threads t where ${ownedThread};
    delete from public.message_player_friendships f where ${ownedFriendship};
    delete from public.stock_orders where game_session_id=any(${games}) and id=any(${orders});
    delete from public.game_session_stock_assets where game_session_id=any(${games}) and id=any(${assets});
    delete from public.player_sessions where game_session_id=any(${games}) and player_id=any(${players});
    delete from public.player_country_assignments where game_session_id=any(${games}) and player_id=any(${players});
    delete from public.player_reputation_scores where game_session_id=any(${games}) and player_id=any(${players});
    delete from public.player_progression_profiles where game_session_id=any(${games}) and player_id=any(${players});
    delete from public.inventory_accounts a using public.economic_parties p
      where a.game_session_id=p.game_session_id and a.party_id=p.id and p.game_session_id=any(${games})
        and p.player_id=any(${players});
    delete from public.economic_parties where game_session_id=any(${games}) and player_id=any(${players});
    delete from public.country_economic_snapshots where game_session_id=any(${games}) and snapshot_label=${markerSql};
    delete from public.players where game_session_id=any(${games}) and id=any(${players});
    delete from public.game_sessions where id=any(${games}) and owner_staff_user_id='${staff}' and name=${markerSql};
    delete from public.staff_users where id='${staff}' and email=${staffEmailSql};
    if ${absence} then raise exception 'TASK05_TASK06_FIXTURE_RESIDUE'; end if;`;

  const seedSql = `do $player_audit_seed$
  declare country public.country_profiles%rowtype; moment timestamptz:=clock_timestamp();
  begin
    ${admission}
    ${exclusive}
    if ${absence} then raise exception 'TASK05_TASK06_FIXTURE_COLLISION'; end if;
    select * into strict country from public.country_profiles where status='active' and country_code='NORTHREACH' and currency_code='NRC';
    insert into public.staff_users(id,supabase_auth_user_id,email,display_name)
    values('${staff}','${staffAuth}',${staffEmailSql},'Synthetic Player audit staff');
    insert into public.game_sessions(id,owner_staff_user_id,name,status,lifecycle_state,provisioning_status)
    values ${scope.map(({game}) => `('${game}','${staff}',${markerSql},'active','active','pending')`).join(',')};
    insert into public.players(id,game_session_id,display_name,status,roster_label,player_identifier,player_identifier_normalized)
    values ${roster.map(({game,player,name,publicId}) => `('${player}','${game}',${sqlLiteral(name)},'archived',
      ${sqlLiteral(publicId)},${sqlLiteral(publicId)},${sqlLiteral(publicId)})`).join(',')};
    -- Assignment before activation avoids canonical immutable Banking provisioning.
    insert into public.player_country_assignments(game_session_id,player_id,country_profile_id,assignment_reason)
    values ${roster.map(({game,player}) => `('${game}','${player}',country.id,'synthetic_task05_task06')`).join(',')};
    update public.players set status='active' where game_session_id=any(${games}) and id=any(${players});
    insert into public.country_economic_snapshots(game_session_id,country_profile_id,snapshot_sequence,effective_at,difficulty_preset,snapshot_label)
    values ${scope.map(({game,sequence}) => `('${game}',country.id,${sequence},moment-interval '1 minute','custom',${markerSql})`).join(',')};
    insert into public.game_session_stock_assets(id,game_session_id,ticker,company_name,sector_key,country_code,listing_currency_code,
      current_price,previous_close,open_price,day_high,day_low,beta,liquidity,current_volatility,long_run_volatility)
    values ${scope.map(({game,asset,ticker}) => `('${asset}','${game}','${ticker}','Synthetic audit stock','technology',country.country_code,country.currency_code,20,20,20,20,20,1,1,0.02,0.02)`).join(',')};
    perform set_config('request.jwt.claim.role','service_role',true);
    set local role service_role;
    ${roster.map(({game,player,token}) => `perform public.create_player_session_v2('${game}','${player}','${sha256(token)}',moment+interval '15 minutes');`).join('\n    ')}
    set local role postgres;
    insert into public.stock_orders(id,game_session_id,player_session_id,player_id,stock_asset_id,ticker,side,quantity,
      status,rejection_reason,idempotency_key,cash_currency_code,listing_currency_code,created_at)
    select a.order_id,p.game_session_id,p.id,p.player_id,a.asset_id,a.ticker,'buy',1,'rejected','synthetic_audit_rejection',
      a.idempotency_key,country.currency_code,country.currency_code,'${fixedCreatedAt}'::timestamptz
    from public.player_sessions p join (values ${scope.map(({game,player,asset,order,ticker,idempotencyKey}) =>
      `('${game}'::uuid,'${player}'::uuid,'${asset}'::uuid,'${order}'::uuid,'${ticker}','${idempotencyKey}')`).join(',')})
      a(game_id,player_id,asset_id,order_id,ticker,idempotency_key) on p.game_session_id=a.game_id and p.player_id=a.player_id;
    -- Rehearse deletion in a subtransaction before exposing any synthetic sessions to Edge.
    begin
      ${cleanupBody}
      raise sqlstate 'ZA506';
    exception when sqlstate 'ZA506' then null;
    end;
  end
  $player_audit_seed$;
  select jsonb_build_object('activeSessions',(select count(*) from public.player_sessions where game_session_id=any(${games}) and status='active'),
    'orders',(select count(*) from public.stock_orders where game_session_id=any(${games})),
    'countrySnapshots',(select count(*) from public.country_economic_snapshots where game_session_id=any(${games}))) as fixture;`;
  const snapshotSql = `select jsonb_build_object(${scopedDurableTables.map(table => `${sqlLiteral(table)}, (
    select jsonb_build_object('rows',count(*),'digest',encode(sha256(convert_to(coalesce(string_agg(
      to_jsonb(t)::text, E'\\n' order by to_jsonb(t)::text),''),'UTF8')),'hex'))
    from public.${table} t where t.game_session_id=any(${games}))`).join(',\n')}) as fixture;`;
  const messagingSql = `select jsonb_build_object(
    'friendships',(select count(*) from public.message_player_friendships where game_session_id=any(${games})),
    'acceptedPair',(select count(*) from public.message_player_friendships f where ${ownedFriendship}
      and f.status='accepted' and f.revision=2),
    'threads',(select count(*) from public.message_threads where game_session_id=any(${games})),
    'messages',(select count(*) from public.messages where game_session_id=any(${games})),
    'participants',(select count(*) from public.message_thread_participants where game_session_id=any(${games})),
    'notifications',(select count(*) from public.notifications where game_session_id=any(${games})),
    'deliveries',(select count(*) from public.notification_deliveries where game_session_id=any(${games})),
    'ownedDelivery',(select count(*) from public.notification_deliveries d, public.notifications n,
      public.messages m, public.message_threads t where ${ownedThread} and ${ownedMessage} and ${ownedNotification}
      and d.notification_id=n.id and d.game_session_id=n.game_session_id and d.player_id='${peer.player}')) as fixture;`;
  const cleanupSql = `do $player_audit_cleanup$
  begin
    ${admission}
    ${cleanupBody}
  end $player_audit_cleanup$;
  select jsonb_build_object('clean',true) as fixture;`;
  const absenceSql = `select jsonb_build_object('clean',not (${absence}),
    'archivedTask04GameCount',(select count(*) from public.game_sessions where id=any(${archived})
      and status='archived' and lifecycle_state='archived'),
    'totalGameCount',(select count(*) from public.game_sessions)) as fixture;`;

  async function verify({ publishableKey, classroomGatewayAnonJwt, fetchImpl }) {
    const capability = await runTask05PlayerCapabilities({ environment: {
      SUPABASE_PUBLISHABLE_KEY: publishableKey,
      TASK05_CLASSROOM_GATEWAY_ANON_JWT: classroomGatewayAnonJwt,
      TASK05_SYNTHETIC_PLAYER_SESSION: scope[0].token,
      TASK05_PROTECTED_STAGE_READ: playerStageTarget,
    }, fetchImpl });
    let checks = 0;
    async function request(root, path, token, status, label, headers = {}, content) {
      const response = await fetchImpl(`https://${playerStageTarget}.supabase.co/functions/v1/${root}${path}`, {
        method: content === undefined ? 'GET' : 'POST', headers: { apikey: publishableKey,
          ...(root === 'classroom-api' ? { authorization: `Bearer ${classroomGatewayAnonJwt}` } : {}),
          ...(content === undefined ? {} : { 'content-type': 'application/json' }),
          ...(token ? { 'x-player-session-token': token } : {}), ...headers },
        ...(content === undefined ? {} : { body: JSON.stringify(content) }),
        redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(10_000),
      });
      requireProof(response.status === status, `${label}_STATUS_${response.status}`);
      const cache = response.headers.get('cache-control')?.split(',').map(value => value.trim()).sort();
      requireProof(isDeepStrictEqual(cache, ['no-store', 'private'])
        || isDeepStrictEqual(cache, ['max-age=0', 'no-store', 'private']), `${label}_CACHE`);
      const bytes = await limitedBody(response, label);
      requireProof(!/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/iu.test(bytes)
        && !roster.some(row => bytes.includes(row.token)) && !bytes.includes(classroomGatewayAnonJwt), `${label}_RESPONSE_PRIVACY`);
      let body;
      try { body = JSON.parse(bytes); } catch { throw new Error(`TASK05_TASK06_${label}_JSON_INVALID`); }
      checks++;
      return body;
    }
    const get = (root, path, token, status, label, headers) => request(root, path, token, status, label, headers);
    const post = (root, path, token, status, label, body) => request(root, path, token, status, label, {}, body);
    for (const root of roots) {
      for (const row of scope) {
        const response = await get(root, `${stocksPath}/orders?limit=1`, row.token, 200, 'SCOPED_STOCK_ORDERS');
        requireProof(response?.ok === true && response.action === 'read_orders' && response.orders?.length === 1,
          'STOCK_ORDER_RESPONSE_CONTRACT');
        const { createdAt, ...order } = response.orders[0];
        requireProof(Date.parse(createdAt) === Date.parse(fixedCreatedAt) && isDeepStrictEqual(order, {
          ticker: row.ticker, side: 'buy', quantity: 1, executionPrice: 0, grossValue: 0,
          status: 'rejected', rejectionReason: 'synthetic_audit_rejection', idempotencyKey: row.idempotencyKey,
        }), 'STOCK_ORDER_SESSION_ISOLATION');
      }
      const token = scope[0].token;
      const trades = await get(root, `${stocksPath}/trades?limit=1`, token, 200, 'STOCK_TRADES');
      requireProof(isDeepStrictEqual(trades, { ok: true, action: 'read_trades', trades: [] }), 'STOCK_TRADES_CONTRACT');
      const workforce = await get(root, workforcePath, token, 200, 'WORKFORCE_CANDIDATES');
      requireProof(workforce.businessKey === '' && Number.isFinite(Date.parse(workforce.generatedAt))
        && isDeepStrictEqual(workforce.candidates, []), 'WORKFORCE_RESPONSE_CONTRACT');
      const missing = await get(root, `${stocksPath}/orders`, null, 401, 'MISSING_SESSION');
      requireProof(missing?.error?.code === 'missing_player_session', 'MISSING_SESSION_ERROR_CODE');
      const forged = await get(root, `${stocksPath}/orders?player_uuid=${scope[1].player}`, token, 400, 'FORGED_PLAYER');
      requireProof(forged?.error?.code === 'invalid_player_request', 'FORGED_PLAYER_ERROR_CODE');
      const wrongGame = await get(root, `${stocksPath}/orders`, token, 401, 'FOREIGN_GAME', {
        'x-econovaria-game-id': scope[1].game,
      });
      requireProof(wrongGame?.error?.code === 'invalid_player_session_scope', 'FOREIGN_GAME_ERROR_CODE');
    }
    for (const row of scope) {
      const countries = await get('player-api', countryPath, row.token, 200, 'RETAINED_COUNTRY');
      requireProof(countries?.availability === 'available' && countries.items?.length === 1
        && countries.items[0].id === 'NORTHREACH' && countries.items[0].isPlayerCountry === true
        && countries.items[0].economy?.sequence === row.sequence, 'RETAINED_COUNTRY_CONTRACT');
    }
    const dispatchReadChecks = checks;
    const list = (root, owner) => post(root, friendsPath, owner.token, 200, 'FRIENDS_LIST', { operation: 'list' });
    const assertList = (body, people) => requireProof(isDeepStrictEqual(body, {
      ok: true, data: { people, canRequest: true },
    }), 'FRIENDSHIP_PUBLIC_CONTRACT');
    const person = (row, relationship, revision) => ({ playerId: row.publicId, name: row.name, relationship, revision });
    const thread = { recipientPlayerId: peer.publicId, title: threadTitle, body: messageBody, idempotencyKey: threadKey };
    for (const root of roots) {
      assertList(await list(root, sender), []);
      assertList(await post(root, friendsPath, sender.token, 200, 'FRIENDS_SEARCH',
        { operation: 'search', prefix: 'Synthetic Messaging' }), [person(peer, 'none', 0)]);
      const denied = await post(root, threadsPath, sender.token, 403, 'UNRELATED_DIRECT_THREAD', thread);
      requireProof(denied?.error?.code === 'player_message_friendship_required', 'FRIENDSHIP_REQUIRED_ERROR_CODE');
    }
    const requested = await post('player-api', friendsPath, sender.token, 200, 'FRIEND_REQUEST',
      { operation: 'request', recipientPlayerId: peer.publicId, revision: 0 });
    requireProof(requested?.ok === true && requested.data?.updated === true, 'FRIEND_REQUEST_CONTRACT');
    assertList(await list('classroom-api', peer), [person(sender, 'incoming', 1)]);
    const accepted = await post('classroom-api', friendsPath, peer.token, 200, 'FRIEND_ACCEPT',
      { operation: 'accept', recipientPlayerId: sender.publicId, revision: 1 });
    requireProof(accepted?.ok === true && accepted.data?.updated === true, 'FRIEND_ACCEPT_CONTRACT');
    for (const root of roots) {
      assertList(await list(root, sender), [person(peer, 'friend', 2)]);
      assertList(await list(root, peer), [person(sender, 'friend', 2)]);
      assertList(await list(root, scope[1]), []);
    }
    const sent = await post('player-api', threadsPath, sender.token, 201, 'FRIEND_DIRECT_THREAD', thread);
    const data = sent?.data;
    requireProof(sent?.ok === true && data?.outcome === 'applied' && /^thr_[0-9a-f]{32}$/u.test(data.threadId)
      && /^msg_[0-9a-f]{32}$/u.test(data.messageId) && data.recipientPlayerId === peer.publicId
      && data.title === threadTitle && Number.isFinite(Date.parse(data.createdAt)), 'FRIEND_DIRECT_THREAD_CONTRACT');
    const replay = await post('classroom-api', threadsPath, sender.token, 200, 'FRIEND_THREAD_REPLAY', thread);
    requireProof(isDeepStrictEqual(replay, { ok: true, data: { ...data, outcome: 'replayed' } }), 'FRIEND_THREAD_REPLAY_CONTRACT');
    return { metadata: capability, dispatchReadChecks, scopedOrderReceipts: 4,
      forgedPlayerDeniedOnBothRoots: true, foreignGameDeniedOnBothRoots: true,
      countryScopeRetained: true, friendship: { routeChecks: checks - dispatchReadChecks,
        deniedUnrelatedOnBothRoots: true, acceptedOnBothRoots: true, directThreadReplayed: true } };
  }
  return { seedSql, snapshotSql, messagingSql, cleanupSql, absenceSql, verify };
}

// The protected controller must bind executeSql(sql, readOnly) and readDeployments()
// to the exact clean-staging project, independently attest the reviewed checkout,
// and supply only the two game IDs traced to a verified Task 04 receipt.
export async function qualifyPlayerStaging({ runId, candidate, archivedTask04GameIds = [], publishableKey,
  classroomGatewayAnonJwt, executeSql, readDeployments, fetchImpl = fetch }) {
  requireProof(typeof publishableKey === 'string' && /^sb_publishable_[A-Za-z0-9_-]{8,128}$/u.test(publishableKey), 'PUBLISHABLE_KEY_INVALID');
  requireCleanStagingAnonJwt(classroomGatewayAnonJwt);
  const proof = createPlayerStagingProof({ runId, candidate, archivedTask04GameIds });
  const served = assertDeployments(await readDeployments(), candidate);
  let evidence;
  try {
    const seeded = decodeReceipt(await executeSql(proof.seedSql, false));
    requireProof(isDeepStrictEqual(seeded, { orders: 2, activeSessions: 3, countrySnapshots: 2 }), 'SEED_RECEIPT_MISMATCH');
    const before = decodeReceipt(await executeSql(proof.snapshotSql, true));
    requireProof(before.stock_orders?.rows === 2 && before.stock_trades?.rows === 0 && before.bank_accounts?.rows === 0,
      'SEED_ECONOMIC_BASELINE_INVALID');
    evidence = await proof.verify({ publishableKey, classroomGatewayAnonJwt, fetchImpl });
    const after = decodeReceipt(await executeSql(proof.snapshotSql, true));
    requireProof(isDeepStrictEqual(before, after), 'SCOPED_DURABLE_STATE_CHANGED');
    const messaging = decodeReceipt(await executeSql(proof.messagingSql, true));
    requireProof(isDeepStrictEqual(messaging, { friendships: 1, acceptedPair: 1, threads: 1, messages: 1,
      participants: 2, notifications: 1, deliveries: 1, ownedDelivery: 1 }), 'SCOPED_MESSAGING_RECEIPT_MISMATCH');
    requireProof(isDeepStrictEqual(served, assertDeployments(await readDeployments(), candidate)), 'SERVED_EDGE_CHANGED');
  } finally {
    requireProof(decodeReceipt(await executeSql(proof.cleanupSql, false)).clean === true, 'CLEANUP_FAILED');
    const final = decodeReceipt(await executeSql(proof.absenceSql, true));
    requireProof(final.clean === true && final.archivedTask04GameCount === archivedTask04GameIds.length
      && final.totalGameCount === archivedTask04GameIds.length, 'FINAL_SCOPE_MISMATCH');
  }
  // Existing rate limiter may advance TTL-bounded counters. No scoped economic rows changed.
  return { status: 'PASS', target: playerStageTarget, cumulativeSource: candidate, served,
    ...evidence, scopedDurableTablesUnchanged: scopedDurableTables.length,
    retainedArchivedTask04GameCount: archivedTask04GameIds.length, syntheticRowsRemoved: true };
}
