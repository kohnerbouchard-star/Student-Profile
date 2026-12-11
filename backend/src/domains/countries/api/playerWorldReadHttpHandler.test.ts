import type { PlayerWorldReadRepository } from "../contracts/playerWorldReadContracts.ts";
import { handlePlayerWorldReadRequest } from "./playerWorldReadHttpHandler.ts";

declare const Deno: { test(name: string, run: () => void | Promise<void>): void };

const GAME = "00000000-0000-4000-8000-000000000001";
const OTHER_GAME = "00000000-0000-4000-8000-000000000002";
const SESSION = "00000000-0000-4000-8000-000000000011";
const PLAYER = "00000000-0000-4000-8000-000000000021";
const PROFILE = "00000000-0000-4000-8000-000000000031";
const NOW = new Date("2026-07-18T02:00:00.000Z");
const FIRST_BULLETIN = `mnb_${"e".repeat(64)}`;
const SECOND_BULLETIN = `mnb_${"c".repeat(64)}`;

Deno.test("countries, country detail, and news use the authenticated scope", async () => {
  const repository = worldRepository();
  const countries = await handlePlayerWorldReadRequest(
    request("/players/me/world/countries"),
    { kind: "countries" },
    dependencies(activeResolution(), repository),
  );
  assertEquals(countries.status, 200);
  const countriesBody = await countries.json();
  assertEquals(countriesBody.items[0].id, "NRC");
  assertNoUuid(JSON.stringify(countriesBody));

  const detail = await handlePlayerWorldReadRequest(
    request("/players/me/world/countries/NRC"),
    { kind: "country", countryIdentifier: "NRC" },
    dependencies(activeResolution(), repository),
  );
  assertEquals(detail.status, 200);
  assertEquals((await detail.json()).country.countryCode, "NRC");

  const news = await handlePlayerWorldReadRequest(
    request("/players/me/world/news?limit=1"),
    { kind: "news" },
    dependencies(activeResolution(), repository),
  );
  assertEquals(news.status, 200);
  const newsBody = await news.json();
  assertEquals(newsBody.page.returned, 1);
  assertEquals(newsBody.page.nextCursor, `v2.4.${FIRST_BULLETIN}`);
  assertEquals(newsBody.items[0].id, FIRST_BULLETIN);
  assertNoUuid(JSON.stringify(newsBody));

  const v1Response = await handlePlayerWorldReadRequest(
    request(`/players/me/world/news?limit=1&category=macro&cursor=${encodeURIComponent(`v1.4.story_market_news:${GAME}`)}`),
    { kind: "news" },
    dependencies(activeResolution(), repository),
  );
  assertEquals(v1Response.status, 200);
  const v1Body = await v1Response.json();
  assertEquals(v1Body.page.nextCursor, `v2.4.${FIRST_BULLETIN}`);
  assertNoUuid(JSON.stringify(v1Body));

  const exactRequest = request(`/players/me/world/news?bulletinRef=${SECOND_BULLETIN}`);
  const exact = await handlePlayerWorldReadRequest(exactRequest, { kind: "news" }, dependencies(activeResolution(), repository));
  assertEquals(exact.status, 200);
  const exactBody = await exact.json();
  assertEquals(exactBody.page, { limit: 1, returned: 1, nextCursor: null });
  assertEquals(exactBody.items, [{ ...newsBody.items[0], id: SECOND_BULLETIN, tick: { created: 3, expires: null } }]);
  assertNoUuid(JSON.stringify(exactBody));
});

Deno.test("world handlers distinguish empty feeds from unavailable services", async () => {
  const empty = await handlePlayerWorldReadRequest(
    request("/players/me/world/news"),
    { kind: "news" },
    dependencies(activeResolution(), worldRepository({ news: [] })),
  );
  assertEquals(empty.status, 200);
  assertEquals((await empty.json()).items, []);

  const unavailable = await handlePlayerWorldReadRequest(
    request("/players/me/world/news"),
    { kind: "news" },
    dependencies(activeResolution(), {
      ...worldRepository(),
      readNews: () => Promise.reject(new Error("database unavailable")),
    }),
  );
  assertEquals(unavailable.status, 500);
  assertEquals((await unavailable.json()).error.code, "player_world_read_failed");
});

Deno.test("world handlers reject missing, expired, revoked, and wrong-game sessions", async () => {
  const repository = worldRepository();
  const missing = await handlePlayerWorldReadRequest(
    request("/players/me/world/countries", { token: null }),
    { kind: "countries" },
    dependencies(activeResolution(), repository),
  );
  assertEquals(missing.status, 401);
  assertEquals((await missing.json()).error.code, "missing_player_session");

  for (const [resolution, code] of [
    [activeResolution({ expiresAt: "2026-07-17T00:00:00.000Z" }), "player_session_expired"],
    [activeResolution({ status: "revoked", revokedAt: NOW.toISOString() }), "player_session_revoked"],
  ] as const) {
    const response = await handlePlayerWorldReadRequest(
      request("/players/me/world/countries"),
      { kind: "countries" },
      dependencies(resolution, repository),
    );
    assertEquals(response.status, 401);
    assertEquals((await response.json()).error.code, code);
  }

  const wrongGame = await handlePlayerWorldReadRequest(
    request(`/players/me/world/countries?gameSessionId=${OTHER_GAME}`),
    { kind: "countries" },
    dependencies(activeResolution(), repository),
  );
  assertEquals(wrongGame.status, 401);
  assertEquals((await wrongGame.json()).error.code, "invalid_player_session_scope");
});

Deno.test("world handlers reject UUID ownership injection", async () => {
  for (const candidate of [
    request(`/players/me/world/countries?player_uuid=${PLAYER}`),
    request("/players/me/world/countries", { header: ["x-player-uuid", PLAYER] }),
    request("/players/me/world/news", { header: ["x-owner-uuid", PLAYER] }),
  ]) {
    const response = await handlePlayerWorldReadRequest(
      candidate,
      candidate.url.includes("news") ? { kind: "news" } : { kind: "countries" },
      dependencies(activeResolution(), worldRepository()),
    );
    assertEquals(response.status, 400);
    assertEquals((await response.json()).error.code, "invalid_player_request");
  }
});

function dependencies(resolution: ReturnType<typeof activeResolution>, repository: PlayerWorldReadRepository) {
  return {
    createServiceClient: () => ({}) as never,
    readSupabaseEnv: () => ({
      ok: true as const,
      value: {
        supabaseUrl: "http://localhost:54321",
        supabaseAnonKey: "anon",
        supabaseServiceRoleKey: "service",
      },
    }),
    hashSessionToken: (token: string) => Promise.resolve(`hash:${token}`),
    resolvePlayerSession: () => Promise.resolve(resolution),
    createRepository: () => repository,
    now: () => NOW,
  };
}

function worldRepository(options: { readonly news?: readonly ReturnType<typeof newsRecord>[] } = {}): PlayerWorldReadRepository {
  const country = countryRecord();
  const news = options.news ?? [newsRecord(FIRST_BULLETIN, 4), newsRecord(SECOND_BULLETIN, 3)];
  return {
    readCountries: (input) => Promise.resolve({
      gameId: input.gameId,
      playerUuid: input.playerUuid,
      playerCountryProfileUuid: PROFILE,
      countries: [country],
    }),
    readCountry: (input) => Promise.resolve({
      gameId: input.gameId,
      playerUuid: input.playerUuid,
      playerCountryProfileUuid: PROFILE,
      country,
    }),
    readNews: (input) => Promise.resolve({
      gameId: input.gameId,
      news,
    }),
    readNewsBulletin: ({ bulletinRef }) => Promise.resolve(news.find(({ publicId }) => publicId === bulletinRef) ?? null),
  };
}

function countryRecord() {
  return {
    countryProfileUuid: PROFILE,
    countryCode: "NRC",
    countryName: "Northreach",
    capitalName: "Frostholm",
    currencyCode: "NRC",
    status: "active" as const,
    flagUrl: "/assets/flags/nrc.svg",
    mapRegion: "northreach",
    mapColor: "#123456",
    snapshot: {
      gameId: GAME,
      countryProfileUuid: PROFILE,
      sequence: 1,
      effectiveAt: NOW.toISOString(),
      gdpGrowthRate: 0.02,
      inflationRate: 0.03,
      unemploymentRate: 0.04,
      interestRate: 0.05,
      consumerConfidenceIndex: 101,
      businessConfidenceIndex: 99,
      exchangeRateIndex: 1,
      marketRiskIndex: 0.8,
      politicalStabilityIndex: 1.1,
    },
  };
}

function newsRecord(publicId: string, createdTick: number) {
  return {
    gameId: GAME,
    publicId,
    category: "macro",
    sentiment: "neutral",
    source: "system",
    scope: "global",
    targetKey: null,
    headline: "Recorded market bulletin",
    explanation: "News",
    magnitude: 0.1,
    confidence: 0.9,
    volatilityImpact: null,
    volumeImpact: null,
    createdTick,
    expiresTick: null,
    publishedAt: NOW.toISOString(),
    updatedAt: NOW.toISOString(),
    imageUrl: null,
  };
}

function activeResolution(overrides: {
  readonly status?: string;
  readonly expiresAt?: string;
  readonly revokedAt?: string | null;
} = {}) {
  return {
    ok: true as const,
    session: {
      id: SESSION,
      game_session_id: GAME,
      player_id: PLAYER,
      status: overrides.status ?? "active",
      expires_at: overrides.expiresAt ?? "2026-07-19T00:00:00.000Z",
      revoked_at: overrides.revokedAt ?? null,
    },
    gameSession: { id: GAME, name: "Period 1", status: "active" },
    player: { id: PLAYER, display_name: "Avery", roster_label: "A-1", status: "active" },
  };
}

function request(path: string, options: {
  readonly token?: string | null;
  readonly header?: readonly [string, string];
} = {}): Request {
  const headers = new Headers();
  if (options.token !== null) headers.set("x-player-session-token", options.token ?? "player-token");
  if (options.header) headers.set(options.header[0], options.header[1]);
  return new Request(`https://example.test${path}`, { method: "GET", headers });
}

function assertNoUuid(value: string): void {
  if (/[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/i.test(value)) {
    throw new Error(`Browser DTO exposed UUID: ${value}`);
  }
}

function assertEquals(actual: unknown, expected: unknown): void {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(`Assertion failed: ${JSON.stringify(actual)} !== ${JSON.stringify(expected)}`);
  }
}

Deno.test("AUDIT-20261208-01 country collection returns all ten countries with 400 eligible histories", async () => {
  await assertCountryHistoryCollection(Array.from({ length: 10 }, () => 40));
});

Deno.test("AUDIT-20261208-01 country collection returns all ten countries with 625 skewed histories", async () => {
  const lengths = [180, 130, 100, 60, 55, 40, 25, 20, 10, 5];
  const { client, readCountry } = await assertCountryHistoryCollection(lengths);

  assertEquals(client.embeddedReads, 1);
  const detail = await readCountry("CT9");
  assertEquals(detail.status, 200);
  const detailBody = await detail.json();
  assertEquals(detailBody.country.countryCode, "CT9");
  assertEquals(detailBody.country.economy.sequence, 3);
  assertEquals(detailBody.country.isPlayerCountry, true);
  assertNoUuid(JSON.stringify(detailBody));

  for (const code of ["EMPTY", "FUTURE", "OTHER", "INACTIVE"]) {
    const unavailable = await readCountry(code);
    assertEquals(unavailable.status, 404);
    assertEquals((await unavailable.json()).error.code, "player_world_country_not_found");
  }
  assertEquals(client.embeddedReads, 1);
});

async function assertCountryHistoryCollection(lengths: readonly number[]) {
  const fixture = countryHistoryFixture(lengths);
  const client = countryHistoryClient(fixture.tables);
  const defaultHandlerDependencies = {
    createServiceClient: () => client as never,
    readSupabaseEnv: () => ({
      ok: true as const,
      value: {
        supabaseUrl: "http://localhost:54321",
        supabaseAnonKey: "anon",
        supabaseServiceRoleKey: "service",
      },
    }),
    hashSessionToken: (token: string) => Promise.resolve(`hash:${token}`),
    resolvePlayerSession: () => Promise.resolve(activeResolution()),
    now: () => NOW,
  };
  const response = await handlePlayerWorldReadRequest(
    request("/players/me/world/countries"),
    { kind: "countries" },
    defaultHandlerDependencies,
  );
  assertEquals(response.status, 200);
  const body = await response.json();
  const items = body.items as readonly {
    id: string;
    economy: { sequence: number; effectiveAt: string };
    isPlayerCountry: boolean;
  }[];
  assertEquals(body.availability, "available");
  assertEquals(items.map((item) => item.id), fixture.expectedCodes);
  assertEquals(items.map((item) => item.economy.sequence), lengths.map((length) => length - 2));
  assertEquals(items.map((item) => item.economy.effectiveAt), lengths.map(() => NOW.toISOString()));
  assertEquals(items.filter((item) => item.isPlayerCountry).map((item) => item.id), ["CT9"]);
  assertNoUuid(JSON.stringify(body));
  return {
    client,
    readCountry: (code: string) => handlePlayerWorldReadRequest(
      request(`/players/me/world/countries/${code}`),
      { kind: "country", countryIdentifier: code },
      defaultHandlerDependencies,
    ),
  };
}

type CountryHistoryRow = Record<string, string | number>;

function countryHistoryFixture(lengths: readonly number[]) {
  const codes = [...lengths.map((_, index) => `CT${index}`), "EMPTY", "FUTURE", "OTHER", "INACTIVE"];
  const profiles = codes.map((code, index) => ({
    id: `00000000-0000-4000-8000-${String(100 + index).padStart(12, "0")}`,
    country_code: code,
    country_name: `Country ${code}`,
    capital_name: `Capital ${code}`,
    currency_code: "USD",
    status: code === "INACTIVE" ? "disabled" : "active",
  }));
  const cutoff = NOW.toISOString();
  const earlier = "2026-07-17T02:00:00.000Z";
  const future = "2026-07-20T02:00:00.000Z";
  const histories = profiles.flatMap(({ id, country_code }, index) => {
    switch (country_code) {
      case "EMPTY": return [];
      case "FUTURE": return [countryHistorySnapshot(id, GAME, 1, future)];
      case "OTHER": return [countryHistorySnapshot(id, OTHER_GAME, 1, cutoff)];
      case "INACTIVE": return [countryHistorySnapshot(id, GAME, 1, cutoff)];
    }
    const length = lengths[index]!;
    return [
      countryHistorySnapshot(id, GAME, length, future),
      countryHistorySnapshot(id, OTHER_GAME, length + 1, cutoff),
      ...Array.from({ length }, (_, sequence) => countryHistorySnapshot(
        id,
        GAME,
        sequence,
        sequence === length - 3 || sequence === length - 2 ? cutoff : earlier,
      )),
    ];
  });
  const playerAssignment = {
    game_session_id: GAME,
    player_id: PLAYER,
    country_profile_id: profiles[9]!.id,
    status: "active",
    assigned_at: earlier,
  };
  return {
    expectedCodes: codes.slice(0, lengths.length),
    tables: {
      country_profiles: profiles,
      country_economic_snapshots: histories,
      player_country_assignments: [
        playerAssignment,
        { ...playerAssignment, game_session_id: OTHER_GAME, country_profile_id: profiles[0]!.id, assigned_at: cutoff },
      ],
    },
  };
}

function countryHistorySnapshot(profileId: string, gameId: string, sequence: number, effectiveAt: string) {
  return {
    game_session_id: gameId,
    country_profile_id: profileId,
    snapshot_sequence: sequence,
    effective_at: effectiveAt,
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

function countryHistoryClient(tables: ReturnType<typeof countryHistoryFixture>["tables"]) {
  const client = {
    embeddedReads: 0,
    from(tableName: keyof typeof tables) {
      return { select(columns: string) {
        if (tableName === "country_profiles" && columns.includes("latest_snapshot:country_economic_snapshots!inner(")) {
          client.embeddedReads++;
          return countryHistoryQuery(tables.country_profiles, tables.country_economic_snapshots);
        }
        return countryHistoryQuery(tables[tableName]);
      } };
    },
  };
  return client;
}

interface CountryQueryModifiers {
  readonly predicates: ((row: CountryHistoryRow) => boolean)[];
  readonly sorting: { column: string; ascending: boolean }[];
  cap: number;
}

function countryHistoryQuery(rows: readonly CountryHistoryRow[], snapshots?: readonly CountryHistoryRow[]) {
  const parent: CountryQueryModifiers = { predicates: [], sorting: [], cap: Infinity };
  const child: CountryQueryModifiers = { predicates: [], sorting: [], cap: Infinity };

  function ordered(records: readonly CountryHistoryRow[], modifiers: CountryQueryModifiers) {
    return records.filter((row) => modifiers.predicates.every((predicate) => predicate(row))).sort((left, right) => {
      for (const { column, ascending } of modifiers.sorting) {
        const first = left[column]!;
        const second = right[column]!;
        if (first !== second) return (first < second ? -1 : 1) * (ascending ? 1 : -1);
      }
      return 0;
    });
  }

  function read() {
    const parents = ordered(rows, parent);
    if (!snapshots) return parents.slice(0, parent.cap);
    return parents.flatMap((profile) => {
      const matching = snapshots.filter((snapshot) => snapshot.country_profile_id === profile.id);
      const latest = ordered(matching, child).slice(0, child.cap);
      return latest.length ? [{ ...profile, latest_snapshot: latest }] : [];
    }).slice(0, parent.cap);
  }

  function filter(column: string, matches: (value: string | number) => boolean) {
    const prefix = "latest_snapshot.";
    if (column.startsWith(prefix)) child.predicates.push((row) => matches(row[column.slice(prefix.length)]!));
    else parent.predicates.push((row) => matches(row[column]!));
  }

  const query = {
    eq(column: string, value: string) {
      filter(column, (actual) => actual === value);
      return query;
    },
    in(column: string, values: readonly string[]) {
      filter(column, (actual) => values.includes(String(actual)));
      return query;
    },
    lte(column: string, value: string) {
      filter(column, (actual) => actual <= value);
      return query;
    },
    order(column: string, { ascending = true, referencedTable }: { ascending?: boolean; referencedTable?: string } = {}) {
      (referencedTable === "latest_snapshot" ? child : parent).sorting.push({ column, ascending });
      return query;
    },
    limit(value: number, { referencedTable }: { referencedTable?: string } = {}) {
      (referencedTable === "latest_snapshot" ? child : parent).cap = value;
      return query;
    },
    maybeSingle() {
      return Promise.resolve({ data: read()[0] ?? null, error: null });
    },
    then<TResult1 = unknown, TResult2 = never>(
      fulfilled?: ((value: unknown) => TResult1 | PromiseLike<TResult1>) | null,
      rejected?: ((value: unknown) => TResult2 | PromiseLike<TResult2>) | null,
    ) {
      return Promise.resolve({ data: read(), error: null }).then(fulfilled, rejected);
    },
  };
  return query;
}
