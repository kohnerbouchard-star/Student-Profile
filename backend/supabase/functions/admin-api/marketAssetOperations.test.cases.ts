import assert from "node:assert/strict";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.108.2/denonext/supabase-js.mjs";
import { SupabasePlayerStockAssetDetailRepository } from "../../../src/domains/stocks/infrastructure/supabasePlayerStockAssetDetailRepository.ts";
import { SupabasePlayerStockAssetListRepository } from "../../../src/domains/stocks/infrastructure/supabasePlayerStockAssetListRepository.ts";
import { SupabaseStockMarketReadRepository } from "../../../src/domains/stocks/infrastructure/supabaseStockMarketReadRepository.ts";
import { PlayerStockAssetDetailService } from "../../../src/domains/stocks/services/playerStockAssetDetailService.ts";
import { toPlayerStockAssetDto } from "../../../src/domains/stocks/services/playerStockAssetDtoMapper.ts";
import { loadMarket } from "./gameResourceReadModels.ts";
import { handleMarketAssetReadOperation } from "./marketAssetOperations.ts";

declare const Deno: {
  test(name: string, run: () => void | Promise<void>): void;
};

const gameId = "00000000-0000-4000-8000-000000000001";
const assetId = "00000000-0000-4000-8000-000000000002";
const price = "9876543210.1234";

Deno.test("the Staff Market checkpoint reads only its admitted active class and does not expose its UUID", async () => {
  const calls: unknown[] = [];
  const market = {
    from() {
      throw new Error("Checkpoint must use the one revision owner");
    },
    rpc(name: string, args?: unknown) {
      calls.push({ name, args });
      return Promise.resolve({ data: "9007199254740993", error: null });
    },
  };
  const suffix = "/market/checkpoint";
  const request = new Request(`https://fixture.invalid/games/${gameId}${suffix}`);
  const scoped = await handleMarketAssetReadOperation(market, { request, gameId, suffix, operationalStatus: "active" });
  assert.equal(scoped.handled, true);
  assert.equal(scoped.status, 200);
  const { checkpoint } = (scoped.body as { data: { checkpoint: Record<string, unknown> } }).data;
  assert.equal(checkpoint.version, 1);
  assert.match(String(checkpoint.classRef), /^smc_[0-9a-f]{64}$/u);
  assert.equal(checkpoint.revision, "9007199254740993");
  assert.ok(!JSON.stringify(scoped.body).includes(gameId));
  assert.deepEqual(calls, [{ name: "read_stock_observation_revision_v1", args: { p_game_session_id: gameId } }]);

  const inactive = await handleMarketAssetReadOperation(market, { request, gameId, suffix, operationalStatus: "disabled" });
  assert.equal(inactive.status, 409);
  const filtered = await handleMarketAssetReadOperation(market, {
    request: new Request(request.url + "?ticker=ARC"), gameId, suffix, operationalStatus: "active",
  });
  assert.equal(filtered.status, 400);
  assert.equal(calls.length, 1);
});

Deno.test("Scoped Market owners preserve adjacent full-range decimals through the pinned SDK", async () => {
  const higher = "99999999999999.9999";
  const lower = "99999999999999.9998";
  const cap = "9999999999999999.9999";
  const playerUuid = "00000000-0000-4000-8000-000000000003";
  const now = "2026-12-10T00:01:00.000Z";
  const calls: string[] = [];
  const period = {
    status: "verified_close",
    tradingDay: "2026-12-09",
    timezone: "UTC",
    opensAt: "2026-12-09T08:00:00+00:00",
    closesAt: "2026-12-09T17:00:00+00:00",
    finalizedAt: "2026-12-09T17:00:01+00:00",
    observedAt: "2026-12-09T16:59:42.123456+00:00",
    priceDecimal: lower,
    listingCurrencyCode: "NRC",
  };
  let closeUnavailable = false;
  const client = createClient(
    "https://fixture.invalid",
    "synthetic-market-fixture-key",
    {
      auth: { persistSession: false },
      global: {
        async fetch(input, init) {
          const request = new Request(input, init);
          const url = new URL(request.url);
          const path = url.pathname;
          const query = url.searchParams.get("select") || "";
          calls.push(path);
          if (path.endsWith("/game_sessions")) {
            return Response.json([{
              id: gameId,
            }]);
          }
          if (path.endsWith("/game_session_stock_assets")) {
            assert.equal(request.method, "GET");
            assert.equal(
              url.searchParams.get("game_session_id"),
              `eq.${gameId}`,
            );
            assert.match(query, /current_price_decimal:current_price::text/);
            assert.match(query, /market_cap_decimal:market_cap::text/);
            const row = {
              id: assetId,
              game_session_id: gameId,
              ticker: "ARC",
              is_active: true,
              company_name: "Arctic Market",
              sector_key: "industry",
              country_code: "NOR",
              listing_currency_code: "NRC",
              current_price: "raw_higher",
              current_price_decimal: higher,
              previous_close: "raw_lower",
              previous_close_decimal: lower,
              day_low: Number(lower),
              day_low_decimal: lower,
              day_high: Number(higher),
              day_high_decimal: higher,
              open_price: Number(lower),
              open_price_decimal: lower,
              market_cap: "raw_cap",
              market_cap_decimal: cap,
              current_volatility: 0.01,
              long_run_volatility: 0.02,
            };
            const content =
              request.headers.get("accept")?.includes("vnd.pgrst.object")
                ? row
                : [row];
            return rawJson(content);
          }
          if (path.endsWith("/read_stock_market_previous_listing_period_v1")) {
            assert.equal(request.method, "POST");
            assert.deepEqual(await request.json(), {
              p_game_session_id: gameId,
              p_stock_asset_id: assetId,
            });
            return closeUnavailable
              ? Response.json({ message: "Close read failed" }, { status: 503 })
              : Response.json({ ...period, assetId, gameId });
          }
          if (path.endsWith("/read_stock_market_history_v2")) {
            assert.equal(request.method, "POST");
            const args = await request.json();
            assert.equal(args.p_game_session_id, gameId);
            assert.ok(
              args.p_stock_asset_id === assetId || args.p_ticker === "ARC",
            );
            assert.match(query, /price_decimal:price::text/);
            assert.match(query, /high_decimal:high::text/);
            const common = {
              game_session_id: gameId,
              stock_asset_id: assetId,
              ticker: "ARC",
              previous_price: "raw_lower",
              previous_price_decimal: lower,
              open: "raw_lower",
              open_decimal: lower,
              low: "raw_lower",
              low_decimal: lower,
              volume: 0,
              change_pct: 0,
              created_at: now,
            };
            return rawJson([
              {
                ...common,
                tick_index: 2,
                price: "raw_higher",
                price_decimal: higher,
                close: "raw_higher",
                close_decimal: higher,
                high: "raw_higher",
                high_decimal: higher,
                source_kind: "tick",
              },
              {
                ...common,
                tick_index: 1,
                price: "raw_lower",
                price_decimal: lower,
                close: "raw_lower",
                close_decimal: lower,
                high: "raw_lower",
                high_decimal: lower,
                source_kind: "candle",
                timeframe: "5m",
              },
            ]);
          }
          assert.ok(
            [
              "/read_latest_stock_market_ticks_for_game",
              "/player_stock_watchlist",
              "/stock_trades",
              "/stock_market_events",
            ]
              .some((suffix) => path.endsWith(suffix)),
            `Unexpected Market read ${path}`,
          );
          return Response.json([]);
        },
      },
    },
  );
  const rawJson = (value: unknown) =>
    new Response(
      JSON.stringify(value)
        .replaceAll('"raw_higher"', higher)
        .replaceAll('"raw_lower"', lower)
        .replaceAll('"raw_cap"', cap),
      { headers: { "content-type": "application/json" } },
    );

  const request = new Request("https://fixture.invalid");
  const service = client as unknown as Parameters<
    typeof handleMarketAssetReadOperation
  >[0];
  const admin = await handleMarketAssetReadOperation(service, {
    request,
    gameId,
    suffix: "/market/assets",
  });
  const profile = await handleMarketAssetReadOperation(service, {
    request,
    gameId,
    suffix: `/market/assets/${assetId}/profile`,
  });
  const history = await handleMarketAssetReadOperation(service, {
    request,
    gameId,
    suffix: `/market/assets/${assetId}/chart`,
  });
  const aggregate = await loadMarket(client, gameId);
  const list = await new SupabasePlayerStockAssetListRepository(client as never)
    .listAssets({ gameId, playerUuid, limit: 5, offset: 0 });
  const detail = await new PlayerStockAssetDetailService(
    new SupabasePlayerStockAssetDetailRepository(client as never),
  )
    .readAsset({ gameId, playerUuid, effectiveAt: now }, {
      assetId: "ARC",
      historyLimit: 5,
    });
  const board = await new SupabaseStockMarketReadRepository(client as never)
    .read({
      gameSessionId: gameId,
      ticker: "ARC",
      includeHistory: true,
      historyLimit: 5,
    });

  const adminAssets =
    (admin.body as { data: { assets: Record<string, unknown>[] } }).data.assets;
  const adminAsset =
    (profile.body as { data: { asset: Record<string, unknown> } }).data.asset;
  for (
    const asset of [
      ...adminAssets,
      adminAsset,
      aggregate.assets[0],
      toPlayerStockAssetDto(list.assets[0], 0),
      detail.asset,
      ...board.stocks,
    ]
  ) {
    assert.equal(asset.currentPrice, Number(higher));
    assert.equal(asset.previousClose, Number(higher));
    assert.equal(asset.currentPriceDecimal, higher);
    assert.equal(asset.previousCloseDecimal, lower);
    assert.equal(asset.marketCapDecimal, cap);
    assert.equal(asset.listingCurrencyCode, "NRC");
  }
  const { candles: chart, previousListingPeriod } =
    (history.body as { data: { candles: { closeDecimal?: string }[]; previousListingPeriod: unknown } }).data;
  assert.deepEqual(chart.map(({ closeDecimal }) => closeDecimal), [
    lower,
    higher,
  ]);
  assert.deepEqual(previousListingPeriod, period);
  assert.deepEqual(
    detail.history.map((
      { priceDecimal, highDecimal },
    ) => [priceDecimal, highDecimal]),
    [[lower, lower], [higher, higher]],
  );
  assert.equal(detail.history[0].resolution, "5m");
  assert.deepEqual(board.history?.map(({ priceDecimal }) => priceDecimal), [
    lower,
    higher,
  ]);
  assert.equal(
    calls.filter((path) => path.endsWith("/read_stock_market_history_v2"))
      .length,
    3,
  );
  closeUnavailable = true;
  const historyWithoutClose = await handleMarketAssetReadOperation(service, {
    request,
    gameId,
    suffix: `/market/assets/${assetId}/chart`,
  });
  assert.equal(historyWithoutClose.status, 200);
  assert.deepEqual(
    (historyWithoutClose.body as { data: unknown }).data,
    { candles: chart, chart, previousListingPeriod: { status: "unavailable" } },
  );
});

for (
  const [sourceCap, expectedCap] of [[null, null], ["0", 0], [
    price,
    Number(price),
  ]] as const
) {
  Deno.test(`Admin Market catalog, profile and aggregate preserve capitalization ${String(sourceCap)}`, async () => {
    const rows = [{
      id: assetId,
      ticker: "ARC",
      is_active: true,
      market_cap: sourceCap,
      current_price: price,
      previous_close: price,
    }];
    const scopes: string[] = [];
    const service = {
      from(table: string) {
        const result = {
          data: table === "game_session_stock_assets" ? rows : [],
          error: null,
        };
        const query = {
          select() {
            return query;
          },
          eq(column: string, value: string) {
            if (column === "game_session_id") scopes.push(value);
            return query;
          },
          order() {
            return query;
          },
          limit() {
            return Promise.resolve(result);
          },
          maybeSingle() {
            return Promise.resolve({ data: result.data[0], error: null });
          },
          then(resolve: (value: typeof result) => void) {
            return Promise.resolve(result).then(resolve);
          },
        };
        return query;
      },
      rpc() {
        throw new Error("Market value reads should not invoke a command");
      },
    };
    const request = new Request("https://fixture.invalid");
    const directory = await handleMarketAssetReadOperation(service, {
      request,
      gameId,
      suffix: "/market/assets",
    });
    const detail = await handleMarketAssetReadOperation(service, {
      request,
      gameId,
      suffix: `/market/assets/${assetId}/profile`,
    });
    const aggregate = await loadMarket(service, gameId);
    if (directory.status !== 200 || detail.status !== 200) {
      throw new Error("Expected ready Admin Market reads");
    }
    const directoryBody = directory.body as {
      data: { assets: Record<string, unknown>[] };
    };
    const detailBody = detail.body as {
      data: { asset: Record<string, unknown> };
    };
    for (
      const value of [
        directoryBody.data.assets[0],
        detailBody.data.asset,
        aggregate.assets[0],
      ]
    ) {
      if (
        value.marketCap !== expectedCap ||
        value.currentPrice !== Number(price) || value.change !== 0
      ) {
        throw new Error(
          `Incorrect observed capitalization, price or movement: ${
            JSON.stringify(value)
          }`,
        );
      }
    }
    if (scopes.length !== 5 || scopes.some((scope) => scope !== gameId)) {
      throw new Error("A fixture query lost the selected class scope");
    }
  });
}
