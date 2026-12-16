import { handlePlayerStockMarketTradingRequest } from "./playerStockMarketTradingHttpHandler.ts";
import { StockMarketTradingError } from "../contracts/stockMarketTradingContracts.ts";
import {
  A,
  assertEquals,
  assertNoUuid,
  B,
  deps,
  expectError,
  G,
  MockRepository,
  P,
  Q,
  quoteBody,
  req,
} from "./playerStockMarketTradingHttpHandlerTestSupport.ts";

declare const Deno: { test(name: string, run: () => void | Promise<void>): void };

Deno.test("player Stock gateway derives scope and creates C3B quotes", async () => {
  const repo = new MockRepository();
  const response = await handlePlayerStockMarketTradingRequest(
    req(quoteBody({
      ticker: "aura",
      allocations: [
        { sourceAccountKey: A, targetAmount: 200 },
        { sourceAccountKey: B, targetAmount: 100 },
      ],
    })),
    deps({ repo }),
  );
  const body = await response.json();
  assertEquals(response.status, 201);
  assertEquals(repo.inputs[0], {
    operation: "quote", gameSessionId: G, playerId: P, ticker: "AURA",
    quantity: 3, expectedPrice: 100, expectedTickIndex: 42,
    allocations: [
      { sourceAccountKey: A, targetAmount: 200 },
      { sourceAccountKey: B, targetAmount: 100 },
    ],
    idempotencyKey: "stock-op-0001",
  });
  assertEquals([body.action, body.quote.quoteKey], ["create_buy_quote", Q]);
  assertEquals(response.headers.get("cache-control"), "private, no-store, max-age=0");
  assertNoUuid(body);
});

Deno.test("player Stock gateway buy-now composes the certified C3B quote and C3C settlement", async () => {
  const repo = new MockRepository();
  const response = await handlePlayerStockMarketTradingRequest(
    req({
      action: "buy_now",
      ticker: "aura",
      quantity: 3,
      expectedPrice: 100,
      expectedTickIndex: 42,
      allocations: [
        { sourceAccountKey: A, targetAmount: 200 },
        { sourceAccountKey: B, targetAmount: 100 },
      ],
      idempotencyKey: "stock-buy-now-0001",
    }),
    deps({ repo }),
  );
  const body = await response.json();

  assertEquals(response.status, 200);
  assertEquals(repo.inputs, [
    {
      operation: "quote", gameSessionId: G, playerId: P, ticker: "AURA",
      quantity: 3, expectedPrice: 100, expectedTickIndex: 42,
      allocations: [
        { sourceAccountKey: A, targetAmount: 200 },
        { sourceAccountKey: B, targetAmount: 100 },
      ],
      idempotencyKey: "stock-buy-now-0001",
    },
    {
      operation: "buy", gameSessionId: G, playerId: P, quoteKey: Q,
      idempotencyKey: "stock-buy-now-0001",
    },
  ]);
  assertEquals(
    [body.action, body.quote.quoteKey, body.settlement.quoteKey],
    ["buy_now", Q, Q],
  );
  assertEquals(response.headers.get("cache-control"), "private, no-store, max-age=0");
  assertNoUuid(body);
});

Deno.test("player Stock gateway settles C3C buys and C3D sells with public keys", async () => {
  const repo = new MockRepository();
  const buy = await handlePlayerStockMarketTradingRequest(req({
    action: "settle_buy_quote", quoteKey: Q.toUpperCase(),
    idempotencyKey: "stock-buy-settle-0001",
  }), deps({ repo }));
  const sell = await handlePlayerStockMarketTradingRequest(req({
    action: "settle_sell", ticker: "aura", quantity: 2,
    expectedPrice: 105, expectedTickIndex: 43,
    destinationAccountKey: A.toUpperCase(),
  }, { idempotency: "stock-sell-settle-0001" }), deps({ repo }));
  assertEquals([buy.status, sell.status], [200, 200]);
  assertEquals(repo.inputs.slice(0, 2), [
    { operation: "buy", gameSessionId: G, playerId: P, quoteKey: Q, idempotencyKey: "stock-buy-settle-0001" },
    {
      operation: "sell", gameSessionId: G, playerId: P, ticker: "AURA",
      quantity: 2, expectedPrice: 105, expectedTickIndex: 43,
      destinationAccountKey: A, idempotencyKey: "stock-sell-settle-0001",
    },
  ]);
  assertNoUuid(await buy.json());
  assertNoUuid(await sell.json());
});

Deno.test("player Stock gateway forwards adjacent exact review terms and same-mode replays", async () => {
  const repo = new MockRepository();
  const common = { ticker: "AURA", quantity: 1, expectedTickIndex: 42 };
  const exactQuote = {
    ...common,
    action: "create_buy_quote",
    expectedPriceDecimal: "999999999999.9997",
    allocations: [
      { sourceAccountKey: A, targetAmountDecimal: "999999999998.9997" },
      { sourceAccountKey: B, targetAmountDecimal: "1.0000" },
    ],
    idempotencyKey: "stock-exact-quote-0001",
  };
  const exactSale = {
    ...common,
    action: "settle_sell",
    expectedPriceDecimal: "999999999999.9998",
    destinationAccountKey: A,
    idempotencyKey: "stock-exact-sale-0001",
  };
  const replayQuote = {
    ...exactQuote,
    allocations: [exactQuote.allocations[0], { sourceAccountKey: B, targetAmountDecimal: "1" }],
  };

  for (const [input, status] of [[exactQuote, 201], [replayQuote, 201], [exactSale, 200]] as const) {
    const response = await handlePlayerStockMarketTradingRequest(req(input), deps({ repo }));
    assertEquals(response.status, status);
    assertNoUuid(await response.json());
  }
  assertEquals(Number(exactQuote.expectedPriceDecimal), Number(exactSale.expectedPriceDecimal));
  assertEquals(repo.inputs[0], {
    operation: "quote", gameSessionId: G, playerId: P, ticker: "AURA",
    quantity: 1, expectedPrice: "999999999999.9997", expectedTickIndex: 42,
    allocations: [
      { sourceAccountKey: A, targetAmount: "999999999998.9997" },
      { sourceAccountKey: B, targetAmount: "1" },
    ],
    idempotencyKey: exactQuote.idempotencyKey,
  });
  assertEquals(repo.inputs[1], repo.inputs[0]);
  assertEquals(repo.inputs[2], {
    operation: "sell", gameSessionId: G, playerId: P, ticker: "AURA",
    quantity: 1, expectedPrice: "999999999999.9998", expectedTickIndex: 42,
    destinationAccountKey: A,
    idempotencyKey: exactSale.idempotencyKey,
  });
});

Deno.test("player Stock gateway preserves certified repository conflicts", async () => {
  for (const code of ["stock_market_closed", "insufficient_cash", "insufficient_shares", "stock_quote_expired"] as const) {
    const error = new StockMarketTradingError(code, "conflict", 409);
    await expectError(await handlePlayerStockMarketTradingRequest(
      req(quoteBody()), deps({ repo: new MockRepository(error) })), 409, code);
  }
});
