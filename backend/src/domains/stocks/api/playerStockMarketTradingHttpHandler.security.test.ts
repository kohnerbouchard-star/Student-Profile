import { handlePlayerStockMarketTradingRequest } from "./playerStockMarketTradingHttpHandler.ts";
import {
  A,
  deps,
  expectError,
  G,
  retiredOrderBody,
  MockRepository,
  quoteBody,
  req,
} from "./playerStockMarketTradingHttpHandlerTestSupport.ts";

declare const Deno: { test(name: string, run: () => void | Promise<void>): void };

Deno.test("player Stock gateway enforces method, session, runner, and auth-before-cutover", async () => {
  await expectError(await handlePlayerStockMarketTradingRequest(
    req(quoteBody(), { method: "GET" }), deps()), 405, "method_not_allowed");
  await expectError(await handlePlayerStockMarketTradingRequest(
    req(quoteBody(), { token: null }), deps()), 401, "invalid_player_session");
  await expectError(await handlePlayerStockMarketTradingRequest(
    req(quoteBody(), { runner: true }), deps()), 400, "stock_runner_secret_not_allowed");
  await expectError(await handlePlayerStockMarketTradingRequest(
    req(retiredOrderBody()),
    deps({ resolve: () => Promise.resolve({
      ok: false, status: 401,
      error: { code: "invalid_player_session", message: "invalid", retryable: false },
    }) }),
  ), 401, "invalid_player_session");
  const repo = new MockRepository();
  await expectError(await handlePlayerStockMarketTradingRequest(
    req(retiredOrderBody()), deps({ repo })), 410, "stock_market_trading_retired");
  if (repo.inputs.length) throw new Error("Retired command reached repository");
});

Deno.test("player Stock gateway rejects private scope, UUIDs, query scope, and bad funding", async () => {
  const invalid = [
    quoteBody({ gameSessionId: "private" }),
    quoteBody({ note: G }),
    quoteBody({ ticker: "bad ticker" }),
    quoteBody({ expectedTickIndex: -1 }),
    quoteBody({ allocations: [] }),
    quoteBody({ allocations: [
      { sourceAccountKey: A, targetAmount: 100 },
      { sourceAccountKey: A, targetAmount: 200 },
    ] }),
    quoteBody({ allocations: [{ sourceAccountKey: "bad", targetAmount: 300 }] }),
    quoteBody({ idempotencyKey: "short" }),
  ];
  for (const body of invalid) {
    await expectError(await handlePlayerStockMarketTradingRequest(
      req(body), deps()), 400, "invalid_stock_market_trading_request");
  }
  await expectError(await handlePlayerStockMarketTradingRequest(
    req(quoteBody(), { query: "?playerId=private" }), deps()),
  400, "invalid_stock_market_trading_request");
});

Deno.test("player Stock gateway rejects malformed or mixed exact review before any repository call", async () => {
  const repo = new MockRepository();
  const exactQuote = {
    action: "create_buy_quote", ticker: "AURA", quantity: 1,
    expectedPriceDecimal: "1", expectedTickIndex: 42,
    allocations: [{ sourceAccountKey: A, targetAmountDecimal: "1" }],
    idempotencyKey: "stock-exact-quote-0001",
  };
  const invalidPrice = [
    null, 1, "0.0000", "-1", "+1", "1e0", "01", " 1", "1\n", "1.00001", "1000000000000",
  ];
  const invalidAmount = [null, 1, "0", "1e0", "1.00001", "999999999999999"];
  const invalid = [
    ...invalidPrice.map((expectedPriceDecimal) => ({ ...exactQuote, expectedPriceDecimal })),
    ...invalidAmount.map((targetAmountDecimal) => ({
      ...exactQuote, allocations: [{ sourceAccountKey: A, targetAmountDecimal }],
    })),
    { ...exactQuote, expectedPrice: 1 },
    { ...exactQuote, action: "buy_now" },
    { ...exactQuote, allocations: [{ sourceAccountKey: A, targetAmount: 1 }] },
    { ...exactQuote, allocations: [{ sourceAccountKey: A, targetAmountDecimal: "1", targetAmount: 1 }] },
    { ...exactQuote, allocations: [...exactQuote.allocations, ...exactQuote.allocations] },
    { ...exactQuote, quantity: "1" },
    quoteBody({ allocations: exactQuote.allocations }),
    quoteBody({ expectedPrice: "100" }),
    { action: "settle_sell", ticker: "AURA", quantity: 1, expectedPriceDecimal: "1000000000000",
      expectedTickIndex: 42, destinationAccountKey: A, idempotencyKey: "stock-exact-sale-0001" },
    { action: "settle_sell", ticker: "AURA", quantity: 1, expectedPriceDecimal: "1",
      expectedTickIndex: 42, destinationAccountKey: G, idempotencyKey: "stock-exact-sale-0001" },
  ];
  for (const input of invalid) {
    await expectError(await handlePlayerStockMarketTradingRequest(req(input), deps({ repo })),
      400, "invalid_stock_market_trading_request");
  }
  await expectError(await handlePlayerStockMarketTradingRequest(req(exactQuote, { token: null }), deps({ repo })),
    401, "invalid_player_session");
  if (repo.inputs.length) throw new Error("Invalid exact review reached repository");
});
