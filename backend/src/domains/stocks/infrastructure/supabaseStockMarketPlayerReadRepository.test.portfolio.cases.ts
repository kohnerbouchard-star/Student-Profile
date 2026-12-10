import { SupabaseStockMarketPlayerReadRepository } from "./supabaseStockMarketPlayerReadRepository.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.108.2/denonext/supabase-js.mjs";
import {
  assertEquals,
  assertTableFilter,
  assetRow,
  cashRow,
  defaultTables,
  FakeClient,
  GAME_SESSION_ID,
  holdingRow,
  OTHER_PLAYER_ID,
  OTHER_PLAYER_SESSION_ID,
  OTHER_SESSION_ID,
  OTHER_STOCK_ASSET_ID,
  PLAYER_ID,
  PLAYER_SESSION_ID,
  playerSessionRow,
  repositoryWithTables,
  STOCK_ASSET_ID,
} from "./supabaseStockMarketPlayerReadRepository.test.fixtures.support.ts";
declare const Deno: {
  test(name: string, run: () => void | Promise<void>): void;
};

Deno.test("portfolio preserves exact projected decimals when the pinned SDK rounds numeric fields together", async () => {
  const quantity = "9999999999999999.9999";
  const price = "99999999999999.9999";
  const cost = "99999999999999.9998";
  const fractionalBasis = "0.333333333333333333333333";
  const syntheticNumbers = [
    ["large-quantity", quantity],
    ["asset-price", price],
    ["ordinary-cost", cost],
    ["business-quantity", "9007199254740993"],
    ["business-basis", fractionalBasis],
  ];
  let quoteAvailable = true;
  const client = createClient(
    "https://portfolio-fixture.invalid",
    "portfolio-fixture-key",
    {
      auth: { persistSession: false },
      global: {
        async fetch(input: RequestInfo | URL, init?: RequestInit) {
          const request = new Request(input, init);
          const url = new URL(request.url);
          function response(rows: unknown[]) {
            let json = JSON.stringify(rows);
            for (const [marker, amount] of syntheticNumbers) {
              json = json.replaceAll(JSON.stringify(marker), amount);
            }
            return new Response(json, {
              headers: { "content-type": "application/json" },
            });
          }
          if (url.pathname.endsWith("/read_player_stock_positions_v1")) {
            assertEquals(request.method, "POST");
            assertEquals(await request.json(), {
              p_game_session_id: GAME_SESSION_ID,
              p_player_id: PLAYER_ID,
            });
            assertEquals(
              url.searchParams.get("select"),
              [
                "*",
                "quantity_decimal:quantity::text",
                "average_cost_decimal:average_cost::text",
                "realized_pnl_decimal:realized_pnl::text",
              ].join(","),
            );
            return response([
              holdingRow({
                quantity: "large-quantity",
                quantity_decimal: quantity,
                average_cost: "ordinary-cost",
                average_cost_decimal: cost,
                realized_pnl: -0.0001,
                realized_pnl_decimal: "-0.0001",
              }),
              holdingRow({
                stock_asset_id: OTHER_STOCK_ASSET_ID,
                ticker: "BIZ",
                quantity: "business-quantity",
                quantity_decimal: "9007199254740993",
                average_cost: "business-basis",
                average_cost_decimal: fractionalBasis,
                realized_pnl: 0,
                realized_pnl_decimal: "0.0000",
              }),
            ]);
          }
          assertEquals(
            url.searchParams.get("game_session_id"),
            `eq.${GAME_SESSION_ID}`,
          );
          if (url.pathname.endsWith("/player_sessions")) {
            return response([
              playerSessionRow(),
            ]);
          }
          if (url.pathname.endsWith("/account_balances")) {
            return response([
              cashRow(),
            ]);
          }
          assertEquals(
            url.pathname.endsWith("/game_session_stock_assets"),
            true,
          );
          assertEquals(
            url.searchParams.get("select")?.includes(
              "current_price_decimal:current_price::text",
            ),
            true,
          );
          return response([
            ...(quoteAvailable
              ? [assetRow({
                current_price: "asset-price",
                current_price_decimal: price,
              })]
              : []),
            assetRow({
              id: OTHER_STOCK_ASSET_ID,
              ticker: "BIZ",
              listing_currency_code: "NRC",
              current_price: 1.0001,
              current_price_decimal: "1.0001",
            }),
          ]);
        },
      },
    },
  );
  const repository = new SupabaseStockMarketPlayerReadRepository(
    client as never,
  );
  const input = {
    action: "read_portfolio",
    gameSessionId: GAME_SESSION_ID,
    playerSessionId: PLAYER_SESSION_ID,
    limit: 100,
  } as const;
  const result = await repository.read(input);
  if (result.action !== "read_portfolio") {
    throw new Error("Expected portfolio.");
  }
  const [ordinary, business] = result.holdings;
  assertEquals(ordinary.currentPrice, ordinary.averageCost);
  assertEquals(ordinary.unrealizedPnl, 0);
  assertEquals(ordinary.quantityDecimal, quantity);
  assertEquals(ordinary.currentPriceDecimal, price);
  assertEquals(ordinary.averageCostDecimal, cost);
  assertEquals(
    ordinary.marketValueDecimal,
    "999999999999999998990000000000.00000001",
  );
  assertEquals(
    ordinary.costBasisDecimal,
    "999999999999999997990000000000.00000002",
  );
  assertEquals(ordinary.unrealizedPnlDecimal, "999999999999.99999999");
  assertEquals(ordinary.realizedPnlDecimal, "-0.0001");
  assertEquals(business.quantityDecimal, "9007199254740993");
  assertEquals(business.averageCostDecimal, fractionalBasis);
  assertEquals(
    business.costBasisDecimal,
    "3002399751580330.999999996997600248419669",
  );
  assertEquals(result.summary.byCurrency?.map((value) => value.currencyCode), [
    "ECO",
    "NRC",
  ]);
  assertEquals(
    result.summary.byCurrency?.[0]?.unrealizedPnlDecimal,
    ordinary.unrealizedPnlDecimal,
  );
  assertEquals(
    result.summary.byCurrency?.[1]?.marketValueDecimal,
    "9008099974666467.0993",
  );
  assertEquals(result.cash.balance, 9500);

  quoteAvailable = false;
  const partial = await repository.read(input);
  if (partial.action !== "read_portfolio") {
    throw new Error("Expected portfolio.");
  }
  assertEquals(partial.holdings[0].marketValue, 0);
  assertEquals(partial.holdings[0].marketValueDecimal, null);
  assertEquals(partial.holdings[0].unrealizedPnlDecimal, null);
  assertEquals(
    partial.summary.byCurrency?.find((value) =>
      value.currencyCode === "UNKNOWN"
    )?.marketValueDecimal,
    null,
  );
});

Deno.test("stock player read repository maps cash, holdings, and portfolio math", async () => {
  const client = new FakeClient(defaultTables());
  const repository = new SupabaseStockMarketPlayerReadRepository(
    client as any,
    {
      now: () => new Date("2026-06-24T00:00:00.000Z"),
    },
  );
  const result = await repository.read({
    action: "read_portfolio",
    gameSessionId: GAME_SESSION_ID,
    playerSessionId: PLAYER_SESSION_ID,
    limit: 100,
  });

  assertEquals(result, {
    action: "read_portfolio",
    gameSessionId: GAME_SESSION_ID,
    playerSessionId: PLAYER_SESSION_ID,
    playerId: PLAYER_ID,
    cash: {
      accountType: "checking",
      currencyCode: "ECO",
      balance: 9500,
    },
    summary: {
      currencyCode: "ECO",
      valuationStatus: "complete",
      byCurrency: [{
        currencyCode: "ECO",
        marketValue: 625,
        costBasis: 500,
        unrealizedPnl: 125,
        realizedPnl: 30,
      }],
      cashBalance: 9500,
      holdingsMarketValue: 625,
      totalEquity: 10125,
      totalCostBasis: 500,
      unrealizedPnl: 125,
      realizedPnl: 30,
      positionsCount: 1,
    },
    holdings: [{
      stockAssetId: STOCK_ASSET_ID,
      ticker: "AURA",
      companyName: "Aurora Aerospace Systems",
      sector: "AI_AEROSPACE",
      countryCode: "SOLVEND",
      currencyCode: "ECO",
      quantity: 5,
      averageCost: 100,
      currentPrice: 125,
      marketValue: 625,
      costBasis: 500,
      unrealizedPnl: 125,
      unrealizedPnlPct: 25,
      realizedPnl: 30,
    }],
  });
});

Deno.test("stock player read repository queries only requested game and player data", async () => {
  const client = new FakeClient({
    ...defaultTables(),
    stock_holdings: [
      holdingRow(),
      holdingRow({
        game_session_id: OTHER_SESSION_ID,
        player_session_id: OTHER_PLAYER_SESSION_ID,
        player_id: PLAYER_ID,
        stock_asset_id: OTHER_STOCK_ASSET_ID,
        ticker: "LEAK",
      }),
      holdingRow({
        player_id: OTHER_PLAYER_ID,
        stock_asset_id: OTHER_STOCK_ASSET_ID,
        ticker: "OTHR",
      }),
    ],
    game_session_stock_assets: [
      assetRow(),
      assetRow({
        id: OTHER_STOCK_ASSET_ID,
        game_session_id: OTHER_SESSION_ID,
        ticker: "LEAK",
        current_price: 999,
      }),
    ],
  });
  const repository = new SupabaseStockMarketPlayerReadRepository(
    client as any,
    {
      now: () => new Date("2026-06-24T00:00:00.000Z"),
    },
  );
  const result = await repository.read({
    action: "read_holdings",
    gameSessionId: GAME_SESSION_ID,
    playerSessionId: PLAYER_SESSION_ID,
    limit: 100,
  });

  if (result.action !== "read_holdings") {
    throw new Error("Expected read_holdings result.");
  }

  assertEquals(result.holdings.map((holding) => holding.ticker), ["AURA"]);
  assertTableFilter(
    client,
    "player_sessions",
    "game_session_id",
    GAME_SESSION_ID,
  );
  assertTableFilter(client, "player_sessions", "id", PLAYER_SESSION_ID);
  assertEquals(client.rpcCalls, [{
    functionName: "read_player_stock_positions_v1",
    args: { p_game_session_id: GAME_SESSION_ID, p_player_id: PLAYER_ID },
  }]);
  assertTableFilter(
    client,
    "game_session_stock_assets",
    "game_session_id",
    GAME_SESSION_ID,
  );
});

Deno.test("stock player read repository handles zero cost basis PnL percentage safely", async () => {
  const repository = repositoryWithTables({
    ...defaultTables(),
    stock_holdings: [
      holdingRow({ quantity: 2, average_cost: 0, realized_pnl: 0 }),
    ],
    game_session_stock_assets: [assetRow({ current_price: 25 })],
  });
  const result = await repository.read({
    action: "read_holdings",
    gameSessionId: GAME_SESSION_ID,
    playerSessionId: PLAYER_SESSION_ID,
    limit: 100,
  });

  if (result.action !== "read_holdings") {
    throw new Error("Expected read_holdings result.");
  }

  assertEquals(result.holdings[0].costBasis, 0);
  assertEquals(result.holdings[0].unrealizedPnl, 50);
  assertEquals(result.holdings[0].unrealizedPnlPct, 0);
});
