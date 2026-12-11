import assert from "node:assert/strict";
import { sha256Hex } from "../../../src/platform/supabase/edgeCrypto.ts";
import { buildPlayerRateLimitBuckets } from "../../../src/security/rateLimitKeying.ts";

import "../player-web-session-api/playerTravelRecoveryScope.test.ts";

type Handler = (request: Request) => Response | Promise<Response>;
type Root = "player-api" | "classroom-api";
type FetchCall = {
  path: string;
  method: string;
  query: URLSearchParams;
  body: unknown;
};

const GAME = "00000000-0000-4000-8000-000000000001";
const OTHER_GAME = "00000000-0000-4000-8000-000000000002";
const PLAYER = "00000000-0000-4000-8000-000000000021";
const SESSION = "00000000-0000-4000-8000-000000000031";
const STOCK_ORDER = "00000000-0000-4000-8000-000000000041";
const STOCK_ASSET = "00000000-0000-4000-8000-000000000051";
const BUSINESS = `biz_${"a".repeat(32)}`;
const PRODUCT = `bpr_${"b".repeat(32)}`;
const TOKEN = "parity-test-session-token";
const IP = "192.0.2.20";
const ERA = "2026-12-08T01:00:00.000Z";
const WORKFORCE = "/players/me/business/workforce/candidates";
const STOCKS = "/players/me/stocks/orders";
const TRAVEL_QUOTE = `trq_${"c".repeat(32)}`;
const TRAVEL_RECEIPT = `/players/me/travel/receipts/${TRAVEL_QUOTE}`;
const REWARD_HISTORY = "/players/me/contracts/item-rewards?storeItemKey=fixture_bundle";
const MANUFACTURING = `/players/me/businesses/${BUSINESS}/manufacturing/jobs`;
const SIMPLE_SCOPE = { p_game_session_id: GAME, p_player_id: PLAYER };
const ENV = {
  SUPABASE_URL: "https://parity-db.invalid",
  SUPABASE_PUBLISHABLE_KEY: "sb_publishable_parity_fixture",
  SUPABASE_SECRET_KEY: "sb_secret_parity_fixture",
  ECONOVARIA_RATE_LIMIT_HMAC_SECRET:
    "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789",
  ECONOVARIA_TRUSTED_CLIENT_IP_HEADER: "cf-connecting-ip",
};

Deno.test("real Player and classroom economy roots preserve shared dispatch and entry-specific auth", async (t) => {
  const originalServe = Deno.serve;
  const originalFetch = globalThis.fetch;
  const previousEnv = Object.keys(ENV).map((key) =>
    [key, Deno.env.get(key)] as const
  );
  const roots = {} as Record<Root, Handler>;
  const calls: FetchCall[] = [];
  const tokenHash = await sha256Hex(TOKEN);
  const expiresAt = new Date(Date.now() + 3_600_000).toISOString();
  let rateState: "allowed" | "limited" | "unavailable" = "allowed";

  try {
    for (const [key, value] of Object.entries(ENV)) Deno.env.set(key, value);
    globalThis.fetch = async (input, init) => {
      const request = new Request(input, init);
      const url = new URL(request.url);
      assert.equal(
        url.origin,
        ENV.SUPABASE_URL,
        "Only disposable PostgREST traffic is allowed",
      );
      assert.equal(request.headers.get("apikey"), ENV.SUPABASE_SECRET_KEY);
      const path = url.pathname.replace("/rest/v1/", "");
      const body = request.body ? await request.json() : undefined;
      calls.push({
        path,
        method: request.method,
        query: url.searchParams,
        body,
      });

      switch (path) {
        case "player_sessions": {
          const hash = url.searchParams.get("session_token_hash");
          if (hash && hash !== `eq.${tokenHash}`) return Response.json([]);
          if (!hash) {
            assert.equal(url.searchParams.get("game_session_id"), `eq.${GAME}`);
            assert.equal(url.searchParams.get("id"), `eq.${SESSION}`);
          }
          return Response.json([{
            id: SESSION,
            game_session_id: GAME,
            player_id: PLAYER,
            status: "active",
            expires_at: expiresAt,
            revoked_at: null,
          }]);
        }
        case "game_sessions":
          assert.equal(url.searchParams.get("id"), `eq.${GAME}`);
          assert.equal(url.searchParams.get("status"), "eq.active");
          return Response.json([{
            id: GAME,
            name: "Disposable classroom",
            status: "active",
          }]);
        case "players":
          assert.equal(url.searchParams.get("game_session_id"), `eq.${GAME}`);
          assert.equal(url.searchParams.get("id"), `eq.${PLAYER}`);
          return Response.json([{
            id: PLAYER,
            display_name: "Test Player",
            roster_label: null,
            status: "active",
          }]);
        case "rpc/consume_request_rate_limits_v1": {
          if (rateState === "unavailable") {
            return Response.json({
              message: "Unavailable in the disposable fixture",
            }, { status: 500 });
          }
          const rateAllowed = rateState === "allowed";
          return Response.json([{
            allowed: rateAllowed,
            retry_after_seconds: rateAllowed ? 0 : 7,
            limiting_dimension: rateAllowed ? null : "action",
            limit_count: 1,
            remaining_count: 0,
            reset_at: expiresAt,
          }]);
        }
        case "rpc/read_owned_business_workforce_candidates_v2":
          return Response.json({
            businessKey: BUSINESS,
            generatedAt: ERA,
            candidates: [],
          });
        case "rpc/list_player_business_manufacturing_jobs_v2":
          return Response.json([]);
        case "store_items":
          assert.equal(url.searchParams.get("game_session_id"), `eq.${GAME}`);
          assert.equal(url.searchParams.get("item_key"), "eq.fixture_bundle");
          return Response.json([]);
        case "player_travel_journeys":
          assert.equal(url.searchParams.get("game_session_id"), `eq.${GAME}`);
          assert.equal(url.searchParams.get("player_id"), `eq.${PLAYER}`);
          assert.ok([...url.searchParams.values()].includes(`eq.${TRAVEL_QUOTE}`));
          return Response.json([]);
        case "stock_orders":
          assert.equal(url.searchParams.get("game_session_id"), `eq.${GAME}`);
          assert.equal(
            url.searchParams.get("player_session_id"),
            `eq.${SESSION}`,
          );
          assert.equal(url.searchParams.get("player_id"), `eq.${PLAYER}`);
          return Response.json([{
            id: STOCK_ORDER,
            stock_asset_id: STOCK_ASSET,
            ticker: "AURA",
            side: "buy",
            quantity: 1,
            execution_price: 20,
            gross_value: 20,
            status: "filled",
            rejection_reason: null,
            idempotency_key: "stock-test-order-01",
            created_at: ERA,
          }]);
        default:
          throw new Error(`Unexpected PostgREST path ${path}`);
      }
    };

    function capture(root: Root) {
      Deno.serve = ((handler: Handler) => {
        roots[root] = handler;
        return {};
      }) as typeof Deno.serve;
    }
    capture("player-api");
    await import("../player-api/index.ts");
    capture("classroom-api");
    await import("../classroom-api/index.ts");
    Deno.serve = originalServe;

    async function invoke(root: Root, path: string, options: {
      readonly publishable?: boolean;
      readonly token?: string | null;
      readonly method?: string;
      readonly body?: Record<string, unknown>;
      readonly headers?: Record<string, string>;
    } = {}) {
      const start = calls.length;
      const response = await roots[root](
        new Request(`https://parity-edge.invalid/functions/v1/${root}${path}`, {
          method: options.method ?? "GET",
          headers: {
            ...(options.publishable === false
              ? {}
              : { apikey: ENV.SUPABASE_PUBLISHABLE_KEY }),
            ...(options.token === null
              ? {}
              : { "x-player-session-token": options.token ?? TOKEN }),
            ...(options.body ? { "content-type": "application/json" } : {}),
            "cf-connecting-ip": IP,
            ...options.headers,
          },
          ...(options.body ? { body: JSON.stringify(options.body) } : {}),
        }),
      );
      return {
        response,
        json: await response.json(),
        calls: calls.slice(start),
      };
    }

    async function assertRateLimit(
      rows: readonly FetchCall[],
      action: string,
      profile: "read" | "sensitive",
    ) {
      const limiter = rows.filter(({ path }) =>
        path === "rpc/consume_request_rate_limits_v1"
      );
      assert.equal(limiter.length, 1);
      assert.deepEqual(limiter[0].body, {
        p_buckets: await buildPlayerRateLimitBuckets({
          action,
          profile,
          gameUuid: GAME,
          playerUuid: PLAYER,
          ipAddress: IP,
        }, ENV.ECONOVARIA_RATE_LIMIT_HMAC_SECRET),
      });
    }

    await t.step("item reward history is an authenticated, distinct protected read in both roots", async () => {
      for (const root of ["player-api", "classroom-api"] as const) {
        const read = await invoke(root, REWARD_HISTORY);
        assert.equal(read.response.status, 200, JSON.stringify({ root, body: read.json }));
        assert.equal(read.response.headers.get("cache-control"), "private, no-store");
        assert.deepEqual(read.json, { ok: true, coverage: "unavailable", receipts: [] });
        await assertRateLimit(read.calls, "player.contracts.item_rewards.read", "read");
        assert.equal(read.calls.filter(({ path }) => path === "store_items").length, 1);
        assert.ok(read.calls.every(({ method, path }) => method === "GET" || path === "rpc/consume_request_rate_limits_v1"));
        const unsigned = await invoke(root, REWARD_HISTORY, { token: null });
        assert.equal(unsigned.response.status, 401);
        assert.ok(unsigned.calls.every(({ path }) => path !== "store_items"));
      }
    });

    await t.step("both roots protect the read-only travel receipt and preserve an unknown outcome", async () => {
      for (const root of ["player-api", "classroom-api"] as const) {
        const read = await invoke(root, TRAVEL_RECEIPT);
        assert.equal(read.response.status, 200, JSON.stringify({ root, body: read.json }));
        assert.match(read.response.headers.get("cache-control") ?? "", /no-store/u);
        assert.deepEqual(read.json, { receipt: null });
        await assertRateLimit(read.calls, "player.world.travel.receipt.read", "read");
        assert.equal(read.calls.filter(({ path }) => path === "player_travel_journeys").length, 1);
        assert.ok(read.calls.every(({ method, path }) => method === "GET" || path === "rpc/consume_request_rate_limits_v1"));
        const anonymous = await invoke(root, TRAVEL_RECEIPT, { token: null });
        assert.equal(anonymous.response.status, 401);
        assert.ok(anonymous.calls.every(({ path }) => path !== "player_travel_journeys"));
        const limited = await (async () => {
          rateState = "limited";
          try {
            return await invoke(root, TRAVEL_RECEIPT);
          } finally {
            rateState = "allowed";
          }
        })();
        assert.equal(limited.response.status, 429);
        assert.ok(limited.calls.every(({ path }) => path !== "player_travel_journeys"));
      }
    });

    await t.step("entry-point key requirements remain distinct", async () => {
      const player = await invoke("player-api", WORKFORCE, {
        publishable: false,
      });
      assert.equal(player.response.status, 401);
      assert.equal(player.json.error.code, "invalid_publishable_key");
      assert.deepEqual(player.calls, []);
      const bearer = await invoke("player-api", WORKFORCE, {
        headers: { authorization: `Bearer ${ENV.SUPABASE_PUBLISHABLE_KEY}` },
      });
      assert.equal(bearer.response.status, 401);
      assert.equal(bearer.json.error.code, "publishable_key_bearer_prohibited");
      assert.deepEqual(bearer.calls, []);
      const classroom = await invoke("classroom-api", WORKFORCE, {
        publishable: false,
      });
      assert.equal(classroom.response.status, 200);
      assert.deepEqual(classroom.json, {
        businessKey: BUSINESS,
        generatedAt: ERA,
        candidates: [],
      });
    });

    for (const root of ["player-api", "classroom-api"] as const) {
      await t.step(
        `${root} workforce, manufacturing and working stock reads retain scoped contracts`,
        async () => {
          const workforce = await invoke(root, WORKFORCE);
          assert.equal(workforce.response.status, 200);
          assert.match(
            workforce.response.headers.get("cache-control") ?? "",
            /private, no-store/u,
          );
          assert.deepEqual(workforce.json, {
            businessKey: BUSINESS,
            generatedAt: ERA,
            candidates: [],
          });
          // The Business dispatcher owns the current path in both roots. The
          // fallback dispatcher keys do not consume a second workforce bucket.
          await assertRateLimit(
            workforce.calls,
            "player.business.read",
            "read",
          );
          assert.deepEqual(workforce.calls.at(-1)?.body, SIMPLE_SCOPE);
          assert.equal(
            workforce.calls.at(-1)?.path,
            "rpc/read_owned_business_workforce_candidates_v2",
          );

          const manufacturing = await invoke(root, MANUFACTURING);
          assert.equal(manufacturing.response.status, 200);
          assert.deepEqual(manufacturing.json, { jobs: [] });
          await assertRateLimit(
            manufacturing.calls,
            "player.business.manufacturing.jobs.read",
            "read",
          );
          assert.deepEqual(manufacturing.calls.at(-1)?.body, {
            ...SIMPLE_SCOPE,
            p_business_key: BUSINESS,
            p_limit: 100,
          });
          assert.equal(
            manufacturing.calls.at(-1)?.path,
            "rpc/list_player_business_manufacturing_jobs_v2",
          );

          const stock = await invoke(root, `${STOCKS}?limit=3`);
          assert.equal(stock.response.status, 200);
          assert.deepEqual(stock.json, {
            ok: true,
            action: "read_orders",
            orders: [{
              ticker: "AURA",
              side: "buy",
              quantity: 1,
              executionPrice: 20,
              grossValue: 20,
              status: "filled",
              rejectionReason: null,
              idempotencyKey: "stock-test-order-01",
              createdAt: ERA,
            }],
          });
          await assertRateLimit(stock.calls, "player.portfolio.read", "read");
          assert.equal(stock.calls.at(-1)?.path, "stock_orders");
          assert.equal(stock.calls.at(-1)?.query.get("limit"), "3");
        },
      );

      await t.step(
        `${root} denies ownership forgery and preserves retirement without writes`,
        async () => {
          const missing = await invoke(root, WORKFORCE, { token: null });
          assert.equal(missing.response.status, 401);
          assert.equal(missing.json.error.code, "missing_player_session");
          assert.deepEqual(missing.calls, []);
          const invalid = await invoke(root, WORKFORCE, {
            token: "invalid-session",
          });
          assert.equal(invalid.response.status, 401);
          assert.equal(invalid.json.error.code, "invalid_player_session");
          assert.deepEqual(invalid.calls.map(({ path }) => path), [
            "player_sessions",
          ]);
          const identity = await invoke(
            root,
            `${MANUFACTURING}?player_uuid=${PLAYER}`,
          );
          assert.equal(identity.response.status, 400);
          assert.equal(identity.json.error.code, "invalid_player_request");
          assert.deepEqual(identity.calls, []);
          const game = await invoke(root, WORKFORCE, {
            headers: { "x-econovaria-game-id": OTHER_GAME },
          });
          assert.equal(game.response.status, 401);
          assert.equal(game.json.error.code, "invalid_player_session_scope");
          assert.deepEqual(game.calls.map(({ path }) => path), [
            "player_sessions",
            "game_sessions",
            "players",
          ]);

          const retired = await invoke(
            root,
            "/players/me/business/production-runs",
            {
              method: "POST",
              body: {
                businessKey: BUSINESS,
                productKey: PRODUCT,
                quantity: 1,
                idempotencyKey: "retired-production-01",
              },
            },
          );
          assert.equal(retired.response.status, 410);
          assert.equal(
            retired.json.error.code,
            "business_instant_production_retired",
          );
          await assertRateLimit(
            retired.calls,
            "player.business.production.run",
            "sensitive",
          );
          assert.equal(
            retired.calls.at(-1)?.path,
            "rpc/consume_request_rate_limits_v1",
          );
          assert.equal(
            (await invoke(root, "/players/another/business/production-runs"))
              .response.status,
            404,
          );
          assert.equal(
            (await invoke(root, "/players/me/markets/orders")).response.status,
            404,
          );
          const unsupported = await invoke(root, STOCKS, { method: "PUT" });
          assert.equal(unsupported.response.status, 405);
          assert.deepEqual(unsupported.calls, []);
        },
      );

      await t.step(
        `${root} stock order denies execution when rate limited or limiter unavailable`,
        async () => {
          try {
            for (
              const [state, status, code] of [
                ["limited", 429, "rate_limit_exceeded"],
                ["unavailable", 503, "rate_limit_service_unavailable"],
              ] as const
            ) {
              rateState = state;
              const order = await invoke(root, STOCKS, {
                method: "POST",
                body: { ticker: "AURA", side: "buy", quantity: 1 },
              });
              assert.equal(order.response.status, status);
              assert.equal(order.json.error.code, code);
              if (state === "limited") {
                assert.equal(order.response.headers.get("retry-after"), "7");
              }
              await assertRateLimit(
                order.calls,
                "player.market.order",
                "sensitive",
              );
              assert.deepEqual(order.calls.map(({ path }) => path), [
                "player_sessions",
                "game_sessions",
                "players",
                "rpc/consume_request_rate_limits_v1",
              ]);
            }
          } finally {
            rateState = "allowed";
          }
        },
      );
    }
  } finally {
    Deno.serve = originalServe;
    globalThis.fetch = originalFetch;
    for (const [key, value] of previousEnv) {
      if (value === undefined) Deno.env.delete(key);
      else Deno.env.set(key, value);
    }
  }
});
