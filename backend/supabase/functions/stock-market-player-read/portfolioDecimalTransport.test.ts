import { createClient } from "https://esm.sh/@supabase/supabase-js@2.108.2/denonext/supabase-js.mjs";
import { SupabaseStockMarketPlayerReadRepository } from "../../../src/domains/stocks/infrastructure/supabaseStockMarketPlayerReadRepository.ts";
import {
  assertEquals,
  assetRow,
  cashRow,
  GAME_SESSION_ID,
  holdingRow,
  OTHER_STOCK_ASSET_ID,
  PLAYER_ID,
  PLAYER_SESSION_ID,
  playerSessionRow,
} from "../../../src/domains/stocks/infrastructure/supabaseStockMarketPlayerReadRepository.test.fixtures.support.ts";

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
