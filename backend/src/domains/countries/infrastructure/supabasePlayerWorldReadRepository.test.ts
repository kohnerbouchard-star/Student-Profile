import { SupabasePlayerWorldReadRepository } from "./supabasePlayerWorldReadRepository.ts";

declare const Deno: { test(name: string, run: () => void | Promise<void>): void };

const GAME = "00000000-0000-4000-8000-000000000001";
const OTHER_GAME = "00000000-0000-4000-8000-000000000002";
const PLAYER = "00000000-0000-4000-8000-000000000011";
const OTHER_PLAYER = "00000000-0000-4000-8000-000000000012";
const PROFILE = "00000000-0000-4000-8000-000000000021";
const OTHER_PROFILE = "00000000-0000-4000-8000-000000000022";
const NOW = "2026-07-18T02:00:00.000Z";
const FIRST_EVENT = "00000000-0000-4000-8000-000000000050";
const SECOND_EVENT = "00000000-0000-4000-8000-000000000051";
const FIRST_BULLETIN = "mnb_004bc18dfcb9063d06939768372f4cc3494fe7c08ff29408e99064e26bfaa44b";
const SECOND_BULLETIN = "mnb_ab8ca1f2b3e8f8cd0c53528d8cec7c7e6291bb4f13809a20025d004be0f00b43";
const CURSOR_RPC = "read_public_market_bulletin_cursor_v1";
const BULLETIN_RPC = "resolve_public_market_bulletin_v1";

Deno.test("Supabase world repository scopes countries to authenticated game snapshots", async () => {
  const client = scriptedClient({
    country_profiles: [ok([
      country(PROFILE, "NRC", "Northreach", GAME, 2),
      country(OTHER_PROFILE, "SLV", "Silverreach", GAME, 1),
    ])],
    player_country_assignments: [ok({
      game_session_id: GAME,
      player_id: PLAYER,
      country_profile_id: PROFILE,
    })],
  });

  const result = await new SupabasePlayerWorldReadRepository(client as never).readCountries({
    gameId: GAME,
    playerUuid: PLAYER,
    effectiveAt: NOW,
  });

  assertEquals(result.countries.map((item) => item.countryCode), ["NRC", "SLV"]);
  assertEquals(result.countries[0]?.snapshot.sequence, 2);
  assertEquals(result.playerCountryProfileUuid, PROFILE);
  assertCall(client.calls, "country_profiles", "eq", ["status", "active"]);
  assertCall(client.calls, "country_profiles", "eq", ["latest_snapshot.game_session_id", GAME]);
  assertCall(client.calls, "country_profiles", "lte", ["latest_snapshot.effective_at", NOW]);
  const snapshotRelation = { ascending: false, referencedTable: "latest_snapshot" };
  assertCall(client.calls, "country_profiles", "order", ["effective_at", snapshotRelation]);
  assertCall(client.calls, "country_profiles", "order", ["snapshot_sequence", snapshotRelation]);
  assertCall(client.calls, "country_profiles", "limit", [1, { referencedTable: "latest_snapshot" }]);
  assertCall(client.calls, "player_country_assignments", "eq", ["player_id", PLAYER]);
});

Deno.test("country detail requires an active public country and a game snapshot", async () => {
  const client = scriptedClient({
    country_profiles: [ok(profile(PROFILE, "NRC", "Northreach"))],
    player_country_assignments: [ok(null)],
    country_economic_snapshots: [ok(null)],
  });

  const result = await new SupabasePlayerWorldReadRepository(client as never).readCountry({
    gameId: GAME,
    playerUuid: PLAYER,
    effectiveAt: NOW,
    countryCode: "NRC",
  });

  assertEquals(result.country, null);
  assertCall(client.calls, "country_profiles", "eq", ["country_code", "NRC"]);
  assertCall(client.calls, "country_profiles", "eq", ["status", "active"]);
  assertCall(client.calls, "country_economic_snapshots", "eq", ["game_session_id", GAME]);
});

Deno.test("world news preserves the scoped v1 cursor and projects opaque IDs for static and Story rows", async () => {
  const storyKey = `story_market_news:${GAME}:${FIRST_EVENT}:${"a".repeat(80)}`;
  const client = scriptedClient({
    stock_market_events: [ok([news(FIRST_EVENT, storyKey, 12), news(SECOND_EVENT, "event-a", 12)])],
  });

  const result = await new SupabasePlayerWorldReadRepository(client as never).readNews({
    gameId: GAME,
    limit: 2,
    category: "macro",
    cursor: { version: 1, createdTick: 13, shockId: "event-c" },
  });

  assertEquals(result.news.map((item) => item.publicId), [FIRST_BULLETIN, SECOND_BULLETIN]);
  assertEquals(result.news.map((item) => item.headline), ["Recorded market bulletin", "Recorded market bulletin"]);
  assertEquals(client.calls.some((call) => call.name === "rpc"), false);
  const selection = String(client.calls.find((call) => call.name === "select")?.args[0]).split(",");
  assertEquals(selection.includes("id"), true);
  assertEquals(selection.includes("shock_id"), false);
  assertEquals(JSON.stringify(result.news).includes(storyKey), false);
  assertEquals(JSON.stringify(result.news).includes(FIRST_EVENT), false);
  assertCall(client.calls, "stock_market_events", "eq", ["game_session_id", GAME]);
  assertCall(client.calls, "stock_market_events", "eq", ["visibility", "public"]);
  assertCall(client.calls, "stock_market_events", "eq", ["is_active", true]);
  assertCall(client.calls, "stock_market_events", "eq", ["category", "macro"]);
  assertCall(client.calls, "stock_market_events", "order", ["created_tick", { ascending: false }]);
  assertCall(client.calls, "stock_market_events", "order", ["shock_id", { ascending: false }]);
  assertCall(
    client.calls,
    "stock_market_events",
    "or",
    ['created_tick.lt.13,and(created_tick.eq.13,shock_id.lt."event-c")'],
  );
});

Deno.test("world news resolves the opaque cursor in its class and treats the stored key as one literal", async () => {
  const storedKey = 'news,archive("세관")\\key';
  const client = scriptedClient({
    [CURSOR_RPC]: [ok(storedKey)],
    stock_market_events: [ok([news(SECOND_EVENT, "event-a", 13)])],
  });
  const result = await new SupabasePlayerWorldReadRepository(client as never).readNews({
    gameId: GAME, limit: 2, category: "macro",
    cursor: { version: 2, createdTick: 13, bulletinRef: FIRST_BULLETIN },
  });

  assertEquals(client.calls[0], { table: CURSOR_RPC, name: "rpc", args: [{
    p_game_session_id: GAME, p_bulletin_ref: FIRST_BULLETIN, p_created_tick: 13,
  }] });
  assertCall(client.calls, "stock_market_events", "or", [
    String.raw`created_tick.lt.13,and(created_tick.eq.13,shock_id.lt."news,archive(\"세관\")\\key")`,
  ]);
  assertCall(client.calls, "stock_market_events", "eq", ["category", "macro"]);
  assertCall(client.calls, "stock_market_events", "limit", [2]);
  assertEquals(result.news.map((item) => item.publicId), [SECOND_BULLETIN]);
});

Deno.test("unresolved or unavailable v2 news anchors fail before reading events", async () => {
  for (const [response, expected] of [
    [ok(null), "invalid_player_world_request"],
    [ok(null, { code: "PGRST202", message: "private resolver details" }), "player_world_read_failed"],
    [ok({ unexpected: true }), "player_world_read_failed"],
  ] as const) {
    const client = scriptedClient({ [CURSOR_RPC]: [response] });
    try {
      await new SupabasePlayerWorldReadRepository(client as never).readNews({
        gameId: OTHER_GAME, limit: 2, category: null,
        cursor: { version: 2, createdTick: 13, bulletinRef: FIRST_BULLETIN },
      });
      throw new Error("Expected the opaque anchor to fail closed.");
    } catch (error) {
      assertEquals((error as { code?: string })?.code, expected);
    }
    assertEquals(client.calls.map((call) => call.table), [CURSOR_RPC]);
  }
});

Deno.test("exact World News resolves the opaque class key and reads only the still-public active row", async () => {
  const rawKey = `story_market_news:${GAME}:${FIRST_EVENT}`;
  const row = { ...news(FIRST_EVENT, rawKey, 12), visibility: "public", is_active: true };
  const client = scriptedClient({ [BULLETIN_RPC]: [ok(FIRST_EVENT)], stock_market_events: [ok(row)] });
  const repository = new SupabasePlayerWorldReadRepository(client as never);
  const result = await repository.readNewsBulletin({ gameId: GAME, bulletinRef: FIRST_BULLETIN });
  assertEquals(result?.publicId, FIRST_BULLETIN);
  assertEquals(result?.headline, row.headline);
  assertEquals(JSON.stringify(result).includes(rawKey), false);
  assertEquals(JSON.stringify(result).includes(FIRST_EVENT), false);
  assertEquals(client.calls[0], { table: BULLETIN_RPC, name: "rpc", args: [{
    p_game_session_id: GAME, p_bulletin_ref: FIRST_BULLETIN,
  }] });
  assertCall(client.calls, "stock_market_events", "eq", ["id", FIRST_EVENT]);
  assertCall(client.calls, "stock_market_events", "eq", ["game_session_id", GAME]);
  assertCall(client.calls, "stock_market_events", "eq", ["visibility", "public"]);
  assertCall(client.calls, "stock_market_events", "eq", ["is_active", true]);
  assertCall(client.calls, "stock_market_events", "maybeSingle", []);
  assertEquals(client.calls.some((call) => call.name === "order" || call.name === "or"), false);
});

Deno.test("exact World News returns empty for an absent scoped lookup or a removed row", async () => {
  const absent = scriptedClient({ [BULLETIN_RPC]: [ok(null)] });
  const withdrawn = scriptedClient({ [BULLETIN_RPC]: [ok(FIRST_EVENT)], stock_market_events: [ok(null)] });
  for (const client of [absent, withdrawn]) {
    const repository = new SupabasePlayerWorldReadRepository(client as never);
    assertEquals(await repository.readNewsBulletin({ gameId: GAME, bulletinRef: FIRST_BULLETIN }), null);
  }
  assertEquals(absent.calls.map(({ table }) => table), [BULLETIN_RPC]);
  assertCall(withdrawn.calls, "stock_market_events", "maybeSingle", []);
});

Deno.test("exact World News rejects malformed or mismatched data instead of reporting a miss", async () => {
  const row = { ...news(FIRST_EVENT, "story-shock", 12), visibility: "public", is_active: true };
  const failure = ok(null, { code: "XX000", message: "private fixture diagnostic" });
  for (const client of [
    ...[ok(SECOND_EVENT), ok("invalid-uuid"), ok({ id: FIRST_EVENT }), failure]
      .map((invalid) => scriptedClient({ [BULLETIN_RPC]: [invalid] })),
    ...[ok({ ...row, game_session_id: OTHER_GAME }), ok({ ...row, id: SECOND_EVENT }), ok({ ...row, is_active: false }),
      ok({ ...row, visibility: "hidden" }), ok({ ...row, headline: null }), failure].map((invalid) => scriptedClient({
      [BULLETIN_RPC]: [ok(FIRST_EVENT)], stock_market_events: [invalid],
    })),
  ]) {
    const repository = new SupabasePlayerWorldReadRepository(client as never);
    try {
      await repository.readNewsBulletin({ gameId: GAME, bulletinRef: FIRST_BULLETIN });
      throw new Error("Expected malformed World News data to fail closed.");
    } catch (error) {
      assertEquals((error as { code?: string })?.code, "player_world_read_failed");
    }
  }
});

Deno.test("cross-game rows fail closed and unsafe media is removed", async () => {
  const crossGame = scriptedClient({
    country_profiles: [ok([country(PROFILE, "NRC", "Northreach", OTHER_GAME, 1)])],
    player_country_assignments: [ok(null)],
  });
  await assertRejects(() => new SupabasePlayerWorldReadRepository(crossGame as never).readCountries({
    gameId: GAME,
    playerUuid: PLAYER,
    effectiveAt: NOW,
  }));

  const unsafe = scriptedClient({
    country_profiles: [ok({
      ...profile(PROFILE, "NRC", "Northreach"),
      metadata: { flagUrl: "javascript:alert(1)", mapColor: "red" },
    })],
    player_country_assignments: [ok(null)],
    country_economic_snapshots: [ok(snapshot(PROFILE, GAME, 1))],
  });
  const detail = await new SupabasePlayerWorldReadRepository(unsafe as never).readCountry({
    gameId: GAME,
    playerUuid: PLAYER,
    effectiveAt: NOW,
    countryCode: "NRC",
  });
  assertEquals(detail.country?.flagUrl, null);
  assertEquals(detail.country?.mapColor, null);
});

Deno.test("REF031 shared reference preserves distinct game snapshots and Player assignments", async () => {
  const client = scriptedClient({
    country_profiles: [ok([country(PROFILE, "NRC", "Northreach", GAME, 2)]), ok([country(PROFILE, "NRC", "Northreach", OTHER_GAME, 9)])],
    player_country_assignments: [ok({ game_session_id: GAME, player_id: PLAYER, country_profile_id: PROFILE }), ok(null)],
  });
  const repository = new SupabasePlayerWorldReadRepository(client as never);
  const first = await repository.readCountries({ gameId: GAME, playerUuid: PLAYER, effectiveAt: NOW });
  const second = await repository.readCountries({ gameId: OTHER_GAME, playerUuid: OTHER_PLAYER, effectiveAt: NOW });
  assertEquals(first.countries[0]?.countryCode, second.countries[0]?.countryCode);
  assertEquals([first.countries[0]?.snapshot.sequence, second.countries[0]?.snapshot.sequence], [2, 9]);
  assertEquals([first.playerCountryProfileUuid, second.playerCountryProfileUuid], [PROFILE, null]);
  assertEquals(client.calls.filter(call => call.name === "select").map(call => call.table), [
    "country_profiles", "player_country_assignments",
    "country_profiles", "player_country_assignments",
  ]);
  for (const game of [GAME, OTHER_GAME]) {
    assertCall(client.calls, "country_profiles", "eq", ["latest_snapshot.game_session_id", game]);
    assertCall(client.calls, "player_country_assignments", "eq", ["game_session_id", game]);
  }
  assertCall(client.calls, "player_country_assignments", "eq", ["player_id", OTHER_PLAYER]);
  const selection = client.calls.find(call => call.table === "country_profiles" && call.name === "select")?.args[0];
  if (typeof selection !== "string" || !selection.startsWith(
    "id,country_code,country_name,capital_name,currency_code,status,metadata,latest_snapshot:country_economic_snapshots!inner(",
  )) throw new Error("Expected the active profile projection with an inner snapshot embed.");
  assertCall(client.calls, "country_profiles", "order", ["country_name", { ascending: true }]);
  assertCall(client.calls, "country_profiles", "limit", [51]);
});

Deno.test("REF031 missing reference skips detail snapshot and retains assignment", async () => {
  const client = scriptedClient({
    country_profiles: [ok(null)],
    player_country_assignments: [ok({ game_session_id: GAME, player_id: PLAYER, country_profile_id: PROFILE })],
  });
  const result = await new SupabasePlayerWorldReadRepository(client as never).readCountry({
    gameId: GAME, playerUuid: PLAYER, effectiveAt: NOW, countryCode: "NRC",
  });
  assertEquals(result, { gameId: GAME, playerUuid: PLAYER, playerCountryProfileUuid: PROFILE, country: null });
  assertEquals(client.calls.filter(call => call.name === "select").map(call => call.table), ["country_profiles", "player_country_assignments"]);
  assertCall(client.calls, "country_profiles", "limit", [1]);
});

Deno.test("REF031 empty inner embed returns no country and empty news stays scoped", async () => {
  const client = scriptedClient({ country_profiles: [ok([])], player_country_assignments: [ok(null)], stock_market_events: [ok([])] });
  const repository = new SupabasePlayerWorldReadRepository(client as never);
  const countries = await repository.readCountries({ gameId: GAME, playerUuid: PLAYER, effectiveAt: NOW });
  assertEquals(countries.countries, []);
  assertEquals(await repository.readNews({ gameId: GAME, limit: 5, category: null, cursor: null }), { gameId: GAME, news: [] });
  assertEquals(client.calls.filter(call => call.name === "select").map(call => call.table), ["country_profiles", "player_country_assignments", "stock_market_events"]);
  assertCall(client.calls, "stock_market_events", "eq", ["game_session_id", GAME]);
});

for (const code of ["42P01", "XX000"]) {
  Deno.test(`REF031 reference failure preserves ${code} mapping without scoped snapshot`, async () => {
    const client = scriptedClient({ country_profiles: [ok(null, { code, message: "fixture error" })], player_country_assignments: [ok(null)] });
    let error: unknown;
    try {
      await new SupabasePlayerWorldReadRepository(client as never).readCountry({ gameId: GAME, playerUuid: PLAYER, effectiveAt: NOW, countryCode: "NRC" });
    } catch (caught) { error = caught; }
    assertEquals((error as { code?: string })?.code, code === "42P01" ? "player_world_schema_not_applied" : "player_world_read_failed");
    assertEquals(client.calls.filter(call => call.table === "country_economic_snapshots").length, 0);
  });
}

Deno.test("REF031 reference collection still rejects an oversized result", async () => {
  const client = scriptedClient({
    player_country_assignments: [ok(null)],
    country_profiles: [ok(Array.from({ length: 51 }, (_, index) => country(
      `00000000-0000-4000-8000-${String(100 + index).padStart(12, "0")}`, `CT${index}`, `Country ${index}`, GAME, 1,
    )))],
  });
  await assertRejects(() => new SupabasePlayerWorldReadRepository(client as never).readCountries({ gameId: GAME, playerUuid: PLAYER, effectiveAt: NOW }));
});

Deno.test("country collection fails closed on a malformed or out-of-scope embedded snapshot", async () => {
  const reference = profile(PROFILE, "NRC", "Northreach");
  const eligible = snapshot(PROFILE, GAME, 1);
  for (const latest_snapshot of [
    [],
    [eligible, eligible],
    [snapshot(OTHER_PROFILE, GAME, 1)],
    [{ ...eligible, effective_at: "2026-07-19T02:00:00.000Z" }],
  ]) {
    const client = scriptedClient({ country_profiles: [ok([{ ...reference, latest_snapshot }])], player_country_assignments: [ok(null)] });
    await assertRejects(() => new SupabasePlayerWorldReadRepository(client as never).readCountries({
      gameId: GAME, playerUuid: PLAYER, effectiveAt: NOW,
    }));
  }
});

interface Call { readonly table: string; readonly name: string; readonly args: readonly unknown[] }

function scriptedClient(script: Record<string, readonly ReturnType<typeof ok>[]>) {
  const queues = new Map(Object.entries(script).map(([table, values]) => [table, [...values]]));
  const calls: Call[] = [];
  return {
    calls,
    rpc(name: string, args: unknown) {
      calls.push({ table: name, name: "rpc", args: [args] });
      return Promise.resolve(next(name, queues));
    },
    from(table: string) {
      return {
        select(columns: string) {
          calls.push({ table, name: "select", args: [columns] });
          return query(table, queues, calls);
        },
      };
    },
  };
}

function query(table: string, queues: Map<string, ReturnType<typeof ok>[]>, calls: Call[]) {
  const builder = {
    eq(column: string, value: unknown) { calls.push({ table, name: "eq", args: [column, value] }); return builder; },
    in(column: string, value: readonly unknown[]) { calls.push({ table, name: "in", args: [column, value] }); return builder; },
    lte(column: string, value: unknown) { calls.push({ table, name: "lte", args: [column, value] }); return builder; },
    or(value: string) { calls.push({ table, name: "or", args: [value] }); return builder; },
    order(column: string, options?: { readonly ascending?: boolean; readonly referencedTable?: string }) { calls.push({ table, name: "order", args: [column, options] }); return builder; },
    limit(value: number, options?: { readonly referencedTable?: string }) { calls.push({ table, name: "limit", args: options ? [value, options] : [value] }); return builder; },
    maybeSingle() { calls.push({ table, name: "maybeSingle", args: [] }); return Promise.resolve(next(table, queues)); },
    then<TResult1 = unknown, TResult2 = never>(
      fulfilled?: ((value: unknown) => TResult1 | PromiseLike<TResult1>) | null,
      rejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
    ) { return Promise.resolve(next(table, queues)).then(fulfilled, rejected); },
  };
  return builder;
}

function next(table: string, queues: Map<string, ReturnType<typeof ok>[]>): ReturnType<typeof ok> {
  const item = queues.get(table)?.shift();
  if (!item) throw new Error(`Missing scripted response for ${table}.`);
  return item;
}

function ok(data: unknown, error: { readonly message: string; readonly code?: string } | null = null) { return { data, error }; }

function profile(id: string, code: string, name: string) {
  return {
    id,
    country_code: code,
    country_name: name,
    capital_name: `${name} City`,
    currency_code: code,
    status: "active",
    metadata: { flagUrl: `/assets/flags/${code.toLowerCase()}.svg`, mapRegion: code.toLowerCase(), mapColor: "#123456" },
  };
}

function country(id: string, code: string, name: string, gameId: string, sequence: number) {
  return { ...profile(id, code, name), latest_snapshot: [snapshot(id, gameId, sequence)] };
}

function snapshot(countryProfileId: string, gameSessionId: string, sequence: number) {
  return {
    game_session_id: gameSessionId,
    country_profile_id: countryProfileId,
    snapshot_sequence: sequence,
    effective_at: NOW,
    gdp_growth_rate: 0.02,
    inflation_rate: 0.03,
    unemployment_rate: 0.04,
    interest_rate: 0.05,
    consumer_confidence_index: 101,
    business_confidence_index: 99,
    exchange_rate_index: 1,
    market_risk_index: 0.8,
    political_stability_index: 1.1,
  };
}

function news(id: string, shockId: string, createdTick: number) {
  return {
    id,
    game_session_id: GAME,
    shock_id: shockId,
    category: "macro",
    sentiment: "neutral",
    source: "system",
    scope: "global",
    target_key: null,
    headline: "Recorded market bulletin",
    explanation: "Player-visible event.",
    magnitude: 0.1,
    confidence: 0.9,
    volatility_impact: null,
    volume_impact: null,
    created_tick: createdTick,
    expires_tick: null,
    created_at: NOW,
    updated_at: NOW,
    metadata: { imageUrl: "https://cdn.example.test/news/event.svg" },
  };
}

function assertCall(calls: readonly Call[], table: string, name: string, args: readonly unknown[]): void {
  if (!calls.some((call) => call.table === table && call.name === name && JSON.stringify(call.args) === JSON.stringify(args))) {
    throw new Error(`Missing ${table}.${name}(${JSON.stringify(args)}).`);
  }
}

async function assertRejects(run: () => Promise<unknown>): Promise<void> {
  try { await run(); } catch { return; }
  throw new Error("Expected rejection.");
}

function assertEquals(actual: unknown, expected: unknown): void {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(`Assertion failed: ${JSON.stringify(actual)} !== ${JSON.stringify(expected)}`);
  }
}
