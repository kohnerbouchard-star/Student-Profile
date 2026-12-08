import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";

export const countryStagingProject = "hyagywlfurjjscsfxhkr";
export const countryCandidate = "38a9f63b0d8ca9f313644aecd951cba74c809498";
const origin = `https://${countryStagingProject}.supabase.co`;
const path = "/functions/v1/player-api/players/me/world/countries";
const expectedCodes = ["DRAVENLOK", "ELDORAN", "LUMENOR", "NORTHREACH", "SOLVEND", "SYNDALIS", "THALORIS", "VALERION", "XALVORIA", "YRETHIA"];
const sha256 = value => createHash("sha256").update(value).digest("hex");
const literal = value => `'${String(value).replaceAll("'", "''")}'`;
const uuidPattern = /[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/iu;
const markerFor = runId => `Econovaria Task 01 staging ${runId}`;

function assertDeployment(deployment, candidate, publishableKey) {
  assert.equal(deployment?.projectRef, countryStagingProject);
  assert.equal(deployment.functionSlug, "player-api");
  assert.equal(deployment.sourceCommit, candidate);
  assert.match(deployment.servedBundleSha256, /^[0-9a-f]{64}$/u);
  assert(Number.isSafeInteger(deployment.version) && deployment.version > 0, "Served Edge version is required.");
  assert(typeof publishableKey === "string" && publishableKey.startsWith("sb_publishable_"), "Staging publishable key is required.");
}

function fixtureId(runId, purpose, candidate) {
  const hash = sha256(`econovaria:${countryStagingProject}:${candidate}:task01:${runId}:${purpose}`);
  return `${hash.slice(0,8)}-${hash.slice(8,12)}-4${hash.slice(13,16)}-8${hash.slice(17,20)}-${hash.slice(20,32)}`;
}

// The caller must bind executeSql to the protected clean-staging SQL transport.
// IDs and the ownership marker can be reconstructed from the original run ID
// if transport failed after commit. Opaque session tokens only live in memory.
export function createCountryStagingProof({ runId, candidate = countryCandidate }) {
  assert.match(runId, /^[1-9][0-9]{0,18}-[1-9][0-9]{0,3}$/u, "Use the protected workflow run ID and attempt.");
  assert.match(candidate, /^[0-9a-f]{40}$/u, "Use the exact approved candidate SHA.");
  const marker = markerFor(runId);
  const staff = fixtureId(runId, "staff", candidate);
  const staffAuth = fixtureId(runId, "staff-auth", candidate);
  const games = ["main-game", "foreign-game"].map(name => fixtureId(runId, name, candidate));
  const players = ["main-player", "foreign-player"].map(name => fixtureId(runId, name, candidate));
  const tokens = games.map(() => randomBytes(32).toString("base64url"));
  const gameArray = `array[${games.map(literal)}]::uuid[]`;
  const playerArray = `array[${players.map(literal)}]::uuid[]`;
  const staffEmail = `audit-task01-${runId}@example.invalid`;

  const cleanupBody = `
    if exists(select 1 from public.game_sessions where id=any(${gameArray}) and
        (name is distinct from ${literal(marker)} or owner_staff_user_id is distinct from '${staff}'::uuid))
      or exists(select 1 from public.staff_users where id='${staff}' and
        (email is distinct from ${literal(staffEmail)} or supabase_auth_user_id is distinct from '${staffAuth}'::uuid))
      or exists(select 1 from public.players where game_session_id=any(${gameArray}) and id<>all(${playerArray}))
      or exists(select 1 from public.country_economic_snapshots where game_session_id=any(${gameArray})
        and snapshot_label is distinct from ${literal(marker)})
      then raise exception 'TASK01_CLEANUP_OWNERSHIP_MISMATCH'; end if;
    delete from public.player_sessions where game_session_id=any(${gameArray}) and player_id=any(${playerArray});
    delete from public.player_country_assignments where game_session_id=any(${gameArray}) and player_id=any(${playerArray});
    delete from public.player_reputation_scores where game_session_id=any(${gameArray}) and player_id=any(${playerArray});
    delete from public.player_progression_profiles where game_session_id=any(${gameArray}) and player_id=any(${playerArray});
    delete from public.inventory_accounts a using public.economic_parties p
      where a.game_session_id=p.game_session_id and a.party_id=p.id and p.game_session_id=any(${gameArray})
        and p.player_id=any(${playerArray});
    delete from public.economic_parties where game_session_id=any(${gameArray}) and player_id=any(${playerArray});
    delete from public.country_economic_snapshots where game_session_id=any(${gameArray}) and snapshot_label=${literal(marker)};
    delete from public.players where game_session_id=any(${gameArray}) and id=any(${playerArray});
    delete from public.game_sessions where id=any(${gameArray}) and owner_staff_user_id='${staff}' and name=${literal(marker)};
    delete from public.staff_users where id='${staff}' and email=${literal(staffEmail)};
    if exists(select 1 from public.game_sessions where id=any(${gameArray}))
      or exists(select 1 from public.player_sessions where game_session_id=any(${gameArray}))
      or exists(select 1 from public.country_economic_snapshots where game_session_id=any(${gameArray}))
      or exists(select 1 from public.staff_users where id='${staff}')
      or exists(select 1 from public.staff_permission_grants where staff_user_id='${staff}')
      then raise exception 'TASK01_FIXTURE_RESIDUE'; end if;`;

  const admission = `
    if current_database()<>'postgres' or pg_is_in_recovery()
      or not pg_has_role(session_user,'postgres','SET') or not pg_has_role(session_user,'service_role','SET')
      then raise exception 'TASK01_STAGING_DATABASE_OR_ROLE_MISMATCH'; end if;
    set local role postgres;
    set local lock_timeout='3s';
    set local statement_timeout='30s';
    perform pg_advisory_xact_lock(hashtextextended('econovaria:clean-staging:reviewed-sql-apply',0));
    lock table public.game_sessions, public.player_sessions in share row exclusive mode;`;

  const seedSql = `do $task01_seed$
  declare hot uuid; moment timestamptz:=clock_timestamp();
  begin
    ${admission}
    if exists(select 1 from public.game_sessions) or exists(select 1 from cron.job where active)
      or exists(select 1 from public.player_sessions where revoked_at is null and expires_at>clock_timestamp())
      then raise exception 'TASK01_REQUIRES_EMPTY_STAGING'; end if;
    if (select array_agg(country_code order by country_code) from public.country_profiles where status='active')
      is distinct from array[${expectedCodes.map(literal)}]::text[]
      then raise exception 'TASK01_CANONICAL_COUNTRY_SET_MISMATCH'; end if;
    select id into strict hot from public.country_profiles where status='active' order by id limit 1;
    insert into public.staff_users(id,supabase_auth_user_id,email,display_name)
    values('${staff}','${staffAuth}',${literal(staffEmail)},'Synthetic Task 01 staff');
    insert into public.game_sessions(id,owner_staff_user_id,name,status,lifecycle_state,provisioning_status)
    values ${games.map(game => `('${game}','${staff}',${literal(marker)},'active','active','pending')`).join(",")};
    insert into public.players(id,game_session_id,display_name,status,roster_label)
    values ${players.map((player,i) => `('${player}','${games[i]}','Synthetic Task 01 Player','archived','TASK01-${i+1}')`).join(",")};
    -- Assign before activation so the Country-only fixture does not provision immutable Banking accounts.
    insert into public.player_country_assignments(game_session_id,player_id,country_profile_id,assignment_reason)
    values ${players.map((player,i) => `('${games[i]}','${player}',hot,'synthetic_task01')`).join(",")};
    update public.players set status='active' where game_session_id=any(${gameArray}) and id=any(${playerArray});

    insert into public.country_economic_snapshots(game_session_id,country_profile_id,snapshot_sequence,effective_at,difficulty_preset,snapshot_label)
    select '${games[0]}'::uuid, hot, n, moment - make_interval(mins=>700-n), 'custom', ${literal(marker)}
    from generate_series(1,620) n;
    insert into public.country_economic_snapshots(game_session_id,country_profile_id,snapshot_sequence,effective_at,difficulty_preset,snapshot_label)
    select '${games[0]}'::uuid, cp.id, 1, moment-interval '1 minute', 'custom', ${literal(marker)}
    from public.country_profiles cp where cp.status='active' and cp.id<>hot;
    insert into public.country_economic_snapshots(game_session_id,country_profile_id,snapshot_sequence,effective_at,difficulty_preset,snapshot_label,inflation_rate)
    values ('${games[0]}',hot,621,moment-interval '1 minute','custom',${literal(marker)},0.03),
      ('${games[0]}',hot,622,moment-interval '1 minute','custom',${literal(marker)},0.04),
      ('${games[0]}',hot,623,moment-interval '2 minutes','custom',${literal(marker)},0.05),
      ('${games[0]}',hot,624,moment+interval '1 day','custom',${literal(marker)},0.06),
      ('${games[1]}',hot,999,moment,'custom',${literal(marker)},0.20);

    perform set_config('request.jwt.claim.role','service_role',true);
    set local role service_role;
    ${players.map((player, i) => `perform public.create_player_session_v2('${games[i]}','${player}',
      '${sha256(tokens[i])}',clock_timestamp()+interval '15 minutes');`).join("\n")}
    set local role postgres;
    -- Prove existing foreign keys and triggers allow only this cleanup before
    -- publishing even the synthetic rows to a separate Edge connection.
    begin
      ${cleanupBody}
      raise sqlstate 'ZA101';
    exception when sqlstate 'ZA101' then null;
    end;
  end
  $task01_seed$;
  select jsonb_build_object('country', (
    select cp.country_code from public.country_profiles cp join public.country_economic_snapshots h on h.country_profile_id=cp.id
    where h.game_session_id='${games[0]}' and h.snapshot_sequence=622),
    'eligibleHistory',(select count(*) from public.country_economic_snapshots h where h.game_session_id='${games[0]}' and h.effective_at<=clock_timestamp()),
    'activeSessions',(select count(*) from public.player_sessions where game_session_id=any(${gameArray})
      and player_id=any(${playerArray}) and status='active' and revoked_at is null and expires_at>clock_timestamp()
      and session_token_hash in (${tokens.map(token=>literal(sha256(token))).join(',')})),
    'legacyCountryCount',(select count(distinct country_profile_id) from (select country_profile_id from public.country_economic_snapshots
      where game_session_id='${games[0]}' and effective_at<=clock_timestamp()
      order by country_profile_id,effective_at desc,snapshot_sequence desc limit 500) old_collection)) as fixture;`;

  const cleanupSql = `do $task01_cleanup$
    begin
      ${admission}
      ${cleanupBody}
    end
  $task01_cleanup$;
  select jsonb_build_object('clean',true) as fixture;`;

  const absenceSql = `select jsonb_build_object('clean', not (
    exists(select 1 from public.game_sessions where id=any(${gameArray})) or
    exists(select 1 from public.players where id=any(${playerArray})) or
    exists(select 1 from public.player_sessions where game_session_id=any(${gameArray})) or
    exists(select 1 from public.country_economic_snapshots where game_session_id=any(${gameArray})) or
    exists(select 1 from public.staff_users where id='${staff}')
  )) as fixture;`;

  async function verify({ fixture, publishableKey, deployment, fetchImpl = fetch }) {
    assertDeployment(deployment, candidate, publishableKey);
    assert(expectedCodes.includes(fixture?.country), "Missing Country fixture witness.");
    assert.equal(fixture.eligibleHistory, 632);
    assert.equal(fixture.legacyCountryCount, 1);
    assert.equal(fixture.activeSessions, 2);

    async function get(label, tail, token, status) {
      const headers = { apikey: publishableKey };
      if (token) headers["x-player-session-token"] = token;
      const response = await fetchImpl(`${origin}${path}${tail}`, {
        headers, redirect: "error", cache: "no-store", signal: AbortSignal.timeout(15_000),
      });
      const body = await response.json().catch(() => null);
      const rawCode = body?.error?.code ?? body?.code;
      const code = typeof rawCode === 'string' && /^[a-zA-Z0-9_]{1,64}$/u.test(rawCode) ? rawCode : undefined;
      console.log(JSON.stringify({case:label,httpStatus:response.status,expectedStatus:status,code}));
      assert.equal(response.status, status, `${label} status`);
      assert(body, `${label} requires a JSON response`);
      assert(!uuidPattern.test(JSON.stringify(body)), `${label} disclosed an internal UUID`);
      return body;
    }

    const target = `/${encodeURIComponent(fixture.country)}`;
    const absent = expectedCodes.find(code => code !== fixture.country);
    await get("Unauthenticated collection", "", null, 401);
    const own = await get("Primary collection", "", tokens[0], 200);
    assert.equal(own.availability, "available");
    assert.deepEqual(own.items.map(item => item.id).sort(), expectedCodes);
    const selected = own.items.find(item => item.id === fixture.country);
    assert.equal(selected.isPlayerCountry, true);
    assert.equal(own.items.filter(item => item.isPlayerCountry).length, 1);
    assert.equal(selected.economy.sequence, 622);
    assert.equal(selected.economy.inflationRate, 0.04);
    const detail = await get("Primary detail", target, tokens[0], 200);
    assert.deepEqual(detail.country, selected);
    const foreign = await get("Second game's collection", "", tokens[1], 200);
    assert.deepEqual(foreign.items.map(item => [item.id, item.economy.sequence]), [[fixture.country, 999]]);
    await get("Second game cannot see primary-only country history", `/${absent}`, tokens[1], 404);
    return { target: countryStagingProject, sourceCommit: candidate, servedVersion: deployment.version,
      servedBundleSha256: deployment.servedBundleSha256, historicalRows: fixture.eligibleHistory,
      legacyCountries: fixture.legacyCountryCount, actualCountries: own.items.length, latestSequence: selected.economy.sequence,
      futureSnapshotExcluded: true, wrongGameSnapshotExcluded: true, publicDetailParity: true, unauthenticatedDenied: true };
  }

  return { seedSql, cleanupSql, absenceSql, verify };
}

// executeSql(sql, readOnly) must return the rows emitted by the final statement.
export async function qualifyCountryStaging({ runId, candidate = countryCandidate, deployment, publishableKey, executeSql, fetchImpl }) {
  assertDeployment(deployment, candidate, publishableKey);
  const proof = createCountryStagingProof({ runId, candidate });
  const unwrap = rows => {
    assert(Array.isArray(rows) && rows.length === 1, "Expected one protected SQL receipt.");
    return typeof rows[0].fixture === "string" ? JSON.parse(rows[0].fixture) : rows[0].fixture;
  };
  let evidence;
  try {
    const fixture = unwrap(await executeSql(proof.seedSql, false));
    console.log(JSON.stringify({phase:"scoped-fixture",activeSessions:fixture?.activeSessions,history:fixture?.eligibleHistory}));
    evidence = await proof.verify({ fixture, publishableKey, deployment, fetchImpl });
  } finally {
    // Retry uses the same deterministic scope if the seed response was lost.
    assert.equal(unwrap(await executeSql(proof.cleanupSql, false)).clean, true);
    assert.equal(unwrap(await executeSql(proof.absenceSql, true)).clean, true);
  }
  return { ...evidence, syntheticRowsRemoved: true };
}
