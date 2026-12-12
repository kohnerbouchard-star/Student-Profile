import {
  handlePlayerStockAssetListRequest,
} from "./playerStockAssetListHttpHandler.ts";
import {
  createPlayerRequestApplicationContext,
  resolvePlayerRequestScope,
} from "../../players/index.ts";
import type {
  PlayerStockAssetListRepository,
  PlayerStockAssetRecord,
} from "../contracts/playerStockAssetListContracts.ts";

declare const Deno: {
  test(name: string, run: () => void | Promise<void>): void;
};

const GAME_ID = "00000000-0000-4000-8000-000000000001";
const PLAYER_UUID = "00000000-0000-4000-8000-000000000010";
const PLAYER_SESSION_ID = "00000000-0000-4000-8000-000000000020";
const ASSET_UUID = "00000000-0000-4000-8000-000000000101";
const NOW = new Date("2026-07-18T05:00:00.000Z");

Deno.test("player stock asset list derives player scope and returns browser-safe watchlist state", async () => {
  const repository = new FakeRepository();
  const response = await handlePlayerStockAssetListRequest(
    request("/players/me/stocks/assets?limit=25&offset=5"),
    { kind: "assets" },
    dependencies(repository),
  );
  const body = await response.json();

  assertEquals(response.status, 200);
  assertEquals(response.headers.get("cache-control"), "private, no-store");
  assertEquals(
    response.headers.get("vary"),
    "authorization, x-player-session-token",
  );
  assertEquals(repository.inputs, [{
    gameId: GAME_ID,
    playerUuid: PLAYER_UUID,
    limit: 26,
    offset: 5,
  }]);
  assertEquals(body.assets[0].assetId, "AURA");
  assertEquals(body.assets[0].listingCurrencyCode, "XAL");
  assertEquals(body.assets[0].isWatchlisted, true);
  assertEquals(body.sectors, ["All", "AI_AEROSPACE"]);
  const serialized = JSON.stringify(body);
  assertEquals(serialized.includes(ASSET_UUID), false);
  assertEquals(serialized.includes(GAME_ID), false);
  assertEquals(serialized.includes(PLAYER_UUID), false);
  assertEquals(serialized.includes(PLAYER_SESSION_ID), false);
});

Deno.test("player stock asset list rejects missing sessions and client game selection", async () => {
  const missing = await handlePlayerStockAssetListRequest(
    request("/players/me/stocks/assets", { playerToken: null }),
    { kind: "assets" },
    dependencies(),
  );
  await assertError(missing, 401, "missing_player_session");

  const gameSelected = await handlePlayerStockAssetListRequest(
    request(`/players/me/stocks/assets?gameSessionId=${GAME_ID}`),
    { kind: "assets" },
    dependencies(),
  );
  await assertError(
    gameSelected,
    400,
    "invalid_player_stock_asset_list_request",
  );
});

Deno.test("player stock asset reads reject runner secrets, malformed paths, and writes", async () => {
  const secret = await handlePlayerStockAssetListRequest(
    request("/players/me/stocks/assets", { runnerSecret: "secret" }),
    { kind: "assets" },
    dependencies(),
  );
  await assertError(secret, 400, "stock_runner_secret_not_allowed");

  const malformed = await handlePlayerStockAssetListRequest(
    request("/players/me/stocks/assets/AURA/extra"),
    { kind: "malformed" },
    dependencies(),
  );
  await assertError(
    malformed,
    400,
    "invalid_player_stock_asset_detail_request",
  );

  const post = await handlePlayerStockAssetListRequest(
    request("/players/me/stocks/assets", { method: "POST" }),
    { kind: "assets" },
    dependencies(),
  );
  await assertError(post, 405, "method_not_allowed");
});

Deno.test("Player checkpoint reads the authorized class and returns an exact opaque observation revision", async () => {
  const calls: unknown[] = [];
  const base = dependencies();
  base.createServiceClient = () => ({
    rpc(name: string, params: unknown) {
      calls.push({ name, params });
      return Promise.resolve({ data: "9007199254740993", error: null });
    },
  });
  const path = "/players/me/stocks/checkpoint";
  const route = { kind: "checkpoint" } as const;
  const response = await handlePlayerStockAssetListRequest(
    request(path),
    route,
    base,
  );
  const body = await response.json();
  assertEquals(response.status, 200);
  assertEquals(response.headers.get("cache-control"), "private, no-store");
  assertEquals(body.ok, true);
  assertEquals(Object.keys(body.checkpoint).sort(), [
    "classRef",
    "revision",
    "version",
  ]);
  assertEquals(body.checkpoint.version, 1);
  assertEquals(body.checkpoint.revision, "9007199254740993");
  assertEquals(/^smc_[0-9a-f]{64}$/u.test(body.checkpoint.classRef), true);
  assertEquals(JSON.stringify(body).includes(GAME_ID), false);
  assertEquals(calls, [{
    name: "read_stock_observation_revision_v1",
    params: { p_game_session_id: GAME_ID },
  }]);

  await assertError(
    await handlePlayerStockAssetListRequest(
      request(path, { playerToken: null }),
      route,
      base,
    ),
    401,
    "missing_player_session",
  );
  const wrongClass = request(path);
  wrongClass.headers.set(
    "x-econovaria-game-id",
    "00000000-0000-4000-8000-000000000002",
  );
  await assertError(
    await handlePlayerStockAssetListRequest(wrongClass, route, base),
    401,
    "invalid_player_session_scope",
  );
  await assertError(
    await handlePlayerStockAssetListRequest(
      request(`${path}?ticker=AURA`),
      route,
      base,
    ),
    400,
    "invalid_stock_observation_checkpoint_request",
  );
  const resolve = base.resolvePlayerSession;
  base.resolvePlayerSession = async () => {
    const result = await resolve();
    return { ...result, session: { ...result.session, status: "expired" } };
  };
  await assertError(
    await handlePlayerStockAssetListRequest(request(path), route, base),
    401,
    "player_session_expired",
  );
  assertEquals(calls.length, 1);
});

Deno.test("the checkpoint reuses the scope already admitted by the Player request guard", async () => {
  const base = dependencies();
  const checkpointRequest = request("/players/me/stocks/checkpoint");
  const scope = await resolvePlayerRequestScope(checkpointRequest, {
    hashSessionToken: base.hashSessionToken,
    resolvePlayerSession: base.resolvePlayerSession,
    now: () => NOW,
  });
  base.resolvePlayerSession = () => {
    throw new Error(
      "the authenticated checkpoint must not resolve another session",
    );
  };
  base.createServiceClient = () => ({
    rpc: (_name: string, params: unknown) => {
      assertEquals(params, { p_game_session_id: GAME_ID });
      return Promise.resolve({ data: "17", error: null });
    },
  });

  const response = await handlePlayerStockAssetListRequest(
    checkpointRequest,
    { kind: "checkpoint" },
    base,
    createPlayerRequestApplicationContext({
      scope,
      requestId: "checkpoint-test",
    }),
  );
  assertEquals(response.status, 200);
  assertEquals((await response.json()).checkpoint.revision, "17");
});

Deno.test("a missing or malformed Player checkpoint remains unavailable", async () => {
  for (
    const data of [null, 0, "01", "-1", "9223372036854775808", {
      revision: "12",
    }]
  ) {
    const base = dependencies();
    base.createServiceClient = () => ({
      rpc: () => Promise.resolve({ data, error: null }),
    });
    await assertError(
      await handlePlayerStockAssetListRequest(
        request("/players/me/stocks/checkpoint"),
        { kind: "checkpoint" },
        base,
      ),
      503,
      "stock_observation_checkpoint_unavailable",
    );
  }
});

class FakeRepository implements PlayerStockAssetListRepository {
  readonly inputs: unknown[] = [];

  async listAssets(input: {
    gameId: string;
    playerUuid: string;
    limit: number;
    offset: number;
  }) {
    this.inputs.push(input);
    return {
      gameId: GAME_ID,
      playerUuid: PLAYER_UUID,
      assets: [asset()],
      latestTicks: [{
        gameId: GAME_ID,
        internalAssetUuid: ASSET_UUID,
        tickIndex: 42,
        volume: 1000,
      }],
      watchlistedAssetUuids: [ASSET_UUID],
    };
  }
}

function dependencies(repository = new FakeRepository()): any {
  return {
    createServiceClient: () => ({}),
    readSupabaseEnv: () => ({
      ok: true as const,
      value: {
        supabaseUrl: "https://example.supabase.co",
        supabaseAnonKey: "anon",
        supabaseServiceRoleKey: "service-role",
      },
    }),
    hashSessionToken: async () => "hashed-token",
    resolvePlayerSession: async () => ({
      ok: true as const,
      session: {
        id: PLAYER_SESSION_ID,
        game_session_id: GAME_ID,
        player_id: PLAYER_UUID,
        status: "active",
        expires_at: "2999-01-01T00:00:00.000Z",
        revoked_at: null,
      },
      gameSession: {
        id: GAME_ID,
        name: "Period 1",
        status: "active",
      },
      player: {
        id: PLAYER_UUID,
        display_name: "Avery",
        roster_label: "A-1",
        status: "active",
      },
    }),
    createRepository: () => repository,
    now: () => NOW,
  };
}

function request(
  path: string,
  options: {
    method?: string;
    playerToken?: string | null;
    runnerSecret?: string;
  } = {},
): Request {
  const headers = new Headers();
  if (options.playerToken !== null) {
    headers.set(
      "x-player-session-token",
      options.playerToken ?? "raw-player-session-token",
    );
  }
  if (options.runnerSecret) {
    headers.set("x-stock-market-runner-secret", options.runnerSecret);
  }
  return new Request(`https://example.test${path}`, {
    method: options.method ?? "GET",
    headers,
  });
}

function asset(): PlayerStockAssetRecord {
  return {
    internalAssetUuid: ASSET_UUID,
    gameId: GAME_ID,
    ticker: "AURA",
    companyName: "Aurora Aerospace Systems",
    sector: "AI_AEROSPACE",
    countryCode: "SOLVEND",
    listingCurrencyCode: "XAL",
    description: "Public company description",
    currentPrice: 105,
    previousClose: 100,
    openPrice: 100,
    dayHigh: 106,
    dayLow: 99,
    marketCap: 105000000,
    currentVolatility: 0.05,
    longRunVolatility: 0.04,
  };
}

async function assertError(
  response: Response,
  status: number,
  code: string,
): Promise<void> {
  const body = await response.json();
  assertEquals(response.status, status);
  assertEquals(body.error?.code, code);
}

function assertEquals(actual: unknown, expected: unknown): void {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(
      `Assertion failed. Actual: ${JSON.stringify(actual)} Expected: ${
        JSON.stringify(expected)
      }`,
    );
  }
}
