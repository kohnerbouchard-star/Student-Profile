import { readFile, writeFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";

const gameSession = { name: "Market test class", status: "active" };
const player = { playerIdentifier: "CARD-42", displayName: "Market test student", currencyCode: "ECO", status: "active" };
const expiresAt = "2099-08-28T03:00:00.000Z";
const csrf = "M".repeat(43);
const sessionCookie = "econovaria_player_session";
const stock = { sector: "Research", countryCode: "NORTHREACH", currentVolatility: 0.2, longRunVolatility: 0.4, changePct: 0, volume: 0 };
const assets = [
  {
    ...stock, assetId: "ARC", ticker: "ARC", companyName: "Arc Materials · 아크 소재 연구",
    listingCurrencyCode: "ECO", currentPrice: 0.0049, previousClose: 0.0049,
    openPrice: 0.0047, dayHigh: 0.0051, dayLow: 0.0041, marketCap: null,
  },
  {
    ...stock, assetId: "GROVE", ticker: "GROVE", companyName: "Grove Exchanges · 그로브 교실 거래소",
    countryCode: "ELDORAN", listingCurrencyCode: "ELD", currentPrice: 1.2345, previousClose: 1.2345,
    openPrice: 1.2345, dayHigh: 1.2501, dayLow: 1.2301, marketCap: 9_876_543_210.1234,
  },
];

test.use({ locale: "en-US" });

async function expectSessionCookie(page, headers, url) {
  const engine = page.context().browser()?.browserType().name();
  // WebKit can omit cookies from intercepted request metadata.
  if (engine === "webkit" && headers.cookie === undefined) {
    expect(await page.context().cookies(url)).toContainEqual(expect.objectContaining({
      name: sessionCookie, httpOnly: true, sameSite: "Strict",
    }));
    return;
  }
  expect(headers.cookie).toContain(`${sessionCookie}=`);
}

async function mountMarket(page, baseURL, testInfo, {
  initialStocks = [], directory = { assets, tickIndex: 42 }, trade, session = { expiresAt },
} = {}) {
  if (!session.keepViewport) await page.setViewportSize(testInfo.project.name.includes("mobile")
    ? { width: 320, height: 568 } : { width: 1024, height: 540 });
  await page.route("**/*", (route) => new URL(route.request().url()).origin === baseURL ? route.continue() : route.abort());
  await page.context().addCookies([{
    name: sessionCookie, value: "v1.market-value-fixture.http-only-envelope",
    url: baseURL, httpOnly: true, sameSite: "Strict",
  }]);
  await page.addInitScript((session) => {
    sessionStorage.setItem("econovaria.player.auth.v1", JSON.stringify(session));
  }, { authenticated: true, sessionExpiresAt: session.expiresAt, absoluteExpiresAt: session.expiresAt,
    csrfToken: csrf, gameSession, player, storedAt: new Date().toISOString() });
  const runtimeConfig = await readFile(new URL("../../../frontend/src/core/runtime-config.js", import.meta.url), "utf8");
  await page.route("**/frontend/src/core/runtime-config.js", (route) => route.fulfill({ contentType: "application/javascript", body: runtimeConfig }));
  await page.route("**/runtime-config.env.js", (route) => route.fulfill({
    contentType: "application/javascript",
    body: `window.__ECONOVARIA_RUNTIME_CONFIG__ = ${JSON.stringify({
      environment: "development", projectRef: "localdevelopment0000", supabaseUrl: baseURL,
      supabasePublishableKey: "sb_publishable_player_market_value_fixture",
    })};`,
  }));

  const requests = [];
  await page.route("**/functions/v1/player-web-session-api/proxy/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.split("/proxy")[1];
    requests.push({ path, method: request.method() });
    if (path === "/players/me") return route.fulfill({ json: {
      ok: true, player, gameSession, session: { status: "active", expiresAt: session.expiresAt }, balances: [],
    } });
    if (path === "/players/me/capabilities") return route.fulfill({ json: {
      ok: true, schemaVersion: 1, manifestVersion: "market-value-fixture", service: "classroom-api", servingService: "player-api",
      capabilities: { routes: { dashboard: true, market: true }, actions: trade ? { marketOrder: true } : {} },
      endpoints: [
        { key: "bootstrap", operations: [{ method: "GET", pathTemplate: "/players/me" }] },
        { key: "dashboard", operations: [{ method: "GET", pathTemplate: "/players/me/game/dashboard" }] },
        { key: "countries", operations: [{ method: "GET", pathTemplate: "/players/me/world/countries" }] },
        { key: "market", operations: [{ method: "GET", pathTemplate: "/players/me/stocks/assets" }] },
        ...(trade?.endpoints || []),
      ],
    } });
    if (path === "/players/me/game/dashboard") return route.fulfill({ json: {
      gameSession: trade ? { ...gameSession, marketStatus: "OPEN" } : gameSession,
      me: player, public: { market: { stocks: initialStocks, news: [] } },
    } });
    if (path === "/players/me/world/countries") return route.fulfill({ json: { countries: [] } });
    if (path === "/players/me/stocks/assets") {
      const headers = await request.allHeaders();
      expect(headers.authorization).toBeUndefined();
      expect(headers["x-player-session-token"]).toBeUndefined();
      await expectSessionCookie(page, headers, request.url());
      if (session.interruptedRead) {
        const pending = session.interruptedRead;
        session.interruptedRead = null;
        await pending.hold.promise;
        try { await route.abort("internetdisconnected"); }
        finally { pending.replied.resolve(); }
        return;
      }
      if (directory.unavailable || session.directoryUnavailable) return route.fulfill({ status: 503, json: { ok: false, code: "SERVICE_UNAVAILABLE" } });
      return route.fulfill({ json: {
        ok: true, availability: "available", tickIndex: directory.tickIndex, assets: directory.assets, sectors: ["Research"],
        pagination: { limit: 100, offset: 0, returned: directory.assets.length, hasMore: false, nextOffset: null },
      } });
    }
    return trade ? trade.respond(route, path) : route.fulfill({ status: 404, json: {} });
  });
  return requests;
}

test("installed Market rejects an unbound class hint and bounds cookie-session polling", async ({ page, baseURL }, testInfo) => {
  await page.clock.install();
  const directory = { assets, tickIndex: 42 };
  const requests = await mountMarket(page, baseURL, testInfo, { directory });
  const marketReads = () => requests.filter((request) => request.path === "/players/me/stocks/assets").length;
  const market = page.locator('[data-page="market"]');
  const price = market.locator(".player-terminal-selected-price strong");
  const setPrice = (currentPrice) => {
    directory.tickIndex += 1;
    directory.assets = [{ ...assets[0], currentPrice }, assets[1]];
  };
  await page.goto("/?api=1#market");
  await expect(price).toHaveText("ECO 0.0049");
  const initialReads = marketReads();

  const admittedForeignHint = await page.evaluate(() => {
    let visibility = "visible";
    Object.defineProperty(document, "visibilityState", { get: () => visibility });
    globalThis.setMarketFixtureVisibility = (next) => {
      visibility = next;
      document.dispatchEvent(new Event("visibilitychange"));
    };
    globalThis.signalMarketFixture = (gameSessionId) => dispatchEvent(new CustomEvent("econovaria:player-resources-invalidated", {
      detail: { gameSessionId, resources: ["market", "market"] },
    }));
    signalMarketFixture("unbound-fixture-class");
    return globalThis.Econovaria.playerTerminal.freshness.isPending("market");
  });
  expect(admittedForeignHint).toBe(false);
  setPrice(0.005);
  await page.clock.runFor(4_000);
  expect(marketReads()).toBe(initialReads);
  await page.clock.runFor(2_000);
  await expect(price).toHaveText("ECO 0.005");
  expect(marketReads()).toBe(initialReads + 1);

  await page.evaluate(() => setMarketFixtureVisibility("hidden"));
  setPrice(0.0051);
  await page.clock.runFor(13_000);
  expect(marketReads()).toBe(initialReads + 1);
  await expect(price).toHaveText("ECO 0.005");
  await page.evaluate(() => setMarketFixtureVisibility("visible"));
  await page.clock.runFor(500);
  await expect(price).toHaveText("ECO 0.0051");
  expect(marketReads()).toBe(initialReads + 2);

  setPrice(0.0052);
  await page.evaluate(() => { signalMarketFixture(""); signalMarketFixture(""); });
  await page.clock.runFor(500);
  await expect(price).toHaveText("ECO 0.0052");
  expect(marketReads()).toBe(initialReads + 3);

  await page.evaluate(() => globalThis.Econovaria.playerTerminal.navigate("profile"));
  await expect(page.locator('[data-page="profile"]')).toBeVisible();
  await expect(market).toHaveCount(0);
  await page.clock.runFor(13_000);
  expect(marketReads()).toBe(initialReads + 3);
});

test("installed Market keeps a flat move, zero volume, and an unavailable capitalization distinct", async ({ page, baseURL }, testInfo) => {
  const requests = await mountMarket(page, baseURL, testInfo);
  await page.goto("/?api=1#market");
  const market = page.locator('[data-page="market"]');
  const quote = market.locator(".player-terminal-selected-price");
  const fact = (label) => market.getByText(label, { exact: true }).locator("..").locator("strong");
  await expect(quote.locator("strong")).toHaveText("ECO 0.0049");
  await expect(quote.locator(".player-terminal-market-change")).toHaveText("+0.00%");
  await expect(quote.getByText("vs. reference price", { exact: true })).toBeVisible();
  await expect(market.getByText("Percentage moves use each listing’s reference price.", { exact: true })).toHaveCount(1);
  await expect(market.getByRole("button", { name: /Arc Materials/ }).locator(".player-terminal-asset-quote > strong")).toHaveText("ECO 0.0049");
  await expect(fact("VOLUME")).toHaveText("0");
  await expect(fact("MARKET CAP")).toHaveText("Unavailable");
  await expect(fact("LISTING OPEN")).toHaveText("ECO 0.0047");
  await expect(market.locator("[data-player-market-estimated-total]")).toHaveText("ECO 0.0049");
  await expect(market).toContainText("History unavailable");
  await fact("MARKET CAP").scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath("market-unavailable-capitalization.png") });

  await market.getByRole("button", { name: /Grove Exchanges/ }).click();
  await expect(quote.locator("strong")).toHaveText("ELD 1.2345");
  await expect(fact("LISTING HIGH")).toHaveText("ELD 1.2501");
  await expect(fact("MARKET CAP")).toHaveText("ELD 9,876,543,210.1234");
  await fact("MARKET CAP").scrollIntoViewIfNeeded();
  expect(await fact("MARKET CAP").evaluate((value) => {
    const card = value.parentElement.getBoundingClientRect();
    const content = document.createRange();
    content.selectNodeContents(value);
    const lines = [...content.getClientRects()];
    return lines.length > 0 && lines.every(({ left, right }) => left >= card.left && right <= card.right);
  })).toBe(true);
  await page.screenshot({ path: testInfo.outputPath("market-reported-capitalization.png") });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  expect(requests.some(({ path }) => path === "/players/me/stocks/assets")).toBe(true);
  expect(requests.every(({ method }) => method === "GET")).toBe(true);
});

test("installed Market explains a failed checking read separately from a loaded empty list", async ({ page, baseURL }, testInfo) => {
  const fxPath = "/players/me/banking/fx";
  let failed = false;
  const requests = await mountMarket(page, baseURL, testInfo, {
    trade: {
      endpoints: [
        { key: "bankingFx", operations: [{ method: "GET", pathTemplate: fxPath }] },
        { key: "marketOrder", operations: [{ method: "POST", pathTemplate: "/players/me/stocks/orders" }] },
      ],
      respond(route, path) {
        if (path !== fxPath) return route.fulfill({ status: 404, json: {} });
        if (failed) return route.fulfill({ status: 503, json: { ok: false, code: "SERVICE_UNAVAILABLE" } });
        return route.fulfill({ json: { ok: true, currencies: [{ currencyCode: "ECO", minorUnit: 2 }], balances: [] } });
      },
    },
  });
  await page.goto("/?api=1#market");
  const ticket = page.locator(".player-terminal-order-ticket");
  const empty = ticket.getByText("You need an eligible checking account to trade.", { exact: true });
  const unavailable = ticket.getByText("We couldn’t load your checking accounts. Refresh Market data before trading.", { exact: true });
  await expect(empty).toBeVisible();
  await expect(unavailable).toHaveCount(0);
  await expect(ticket.getByRole("button", { name: "Get a buy quote" })).toBeDisabled();

  failed = true;
  await page.evaluate(() => window.Econovaria.playerTerminal.refreshResources(["bankingFx"]));
  await expect(unavailable).toBeVisible();
  await expect(empty).toHaveCount(0);
  await expect(ticket.getByRole("button", { name: "Review sale" })).toBeDisabled();
  await unavailable.scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath("market-checking-read-unavailable.png"), scale: "css" });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(await page.evaluate(() => innerWidth));
  expect(requests.some(({ path }) => path === fxPath)).toBe(true);
  expect(requests.every(({ method }) => method === "GET")).toBe(true);
});

async function checkOptionalCheckingControls(page, buy, accountKey, testInfo) {
  const usingTouch = testInfo.project.use.hasTouch;
  const funding = buy.locator("fieldset");
  const dimensions = [];
  for (const index of [2, 3]) {
    const select = funding.getByRole("combobox", { name: `CHECKING ACCOUNT ${index}` });
    await expect(select).toBeEnabled();
    await expect(select).toHaveJSProperty("tagName", "SELECT");
    await expect(select.locator("option:checked")).toHaveText("Optional");
    await expect(select).toHaveValue("");
    const bounds = await select.evaluate((element) => {
      const style = getComputedStyle(element);
      const canvas = document.createElement("canvas").getContext("2d");
      canvas.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
      const { x, width, height } = element.getBoundingClientRect();
      const text = element.selectedOptions[0].text;
      const textWidth = canvas.measureText(text).width + (parseFloat(style.letterSpacing) || 0) * text.length;
      return {
        x, width, height, viewportWidth: innerWidth, textWidth,
        contentWidth: element.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight),
        required: element.required,
      };
    });
    expect(bounds.required).toBe(false);
    expect(bounds.height).toBeGreaterThanOrEqual(44);
    expect(bounds.x).toBeGreaterThanOrEqual(0);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(bounds.viewportWidth);
    // Allow for the native dropdown indicator after the field padding.
    expect(bounds.textWidth + 20).toBeLessThanOrEqual(bounds.contentWidth);
    if (!usingTouch) {
      await funding.locator(`[name="targetAmount${index - 1}"]`).focus();
      await page.keyboard.press("Tab");
      await expect(select).toBeFocused();
    }
    await select.selectOption(accountKey);
    await expect(select).toHaveValue(accountKey);
    await select.selectOption("");
    if (!usingTouch) {
      await page.keyboard.press("Tab");
      await expect(funding.locator(`[name="targetAmount${index}"]`)).toBeFocused();
      await page.keyboard.press("Shift+Tab");
      await expect(select).toBeFocused();
    }
    await expect(select).toHaveValue("");
    dimensions.push(bounds);
  }
  await writeFile(testInfo.outputPath("market-optional-checking-layout.json"), JSON.stringify(dimensions));
  await funding.screenshot({ path: testInfo.outputPath("market-optional-checking.png"), scale: "css" });
}

async function checkMarketQuotePublication({ page, baseURL }, testInfo, { failFirst = false, minorUnit = 4 } = {}) {
  const first = minorUnit === 2 ? "0.03" : "0.0343";
  const second = minorUnit === 2 ? "0.04" : "0.0357";
  const remaining = minorUnit === 2 ? "0.01" : "0.0014";
  const shares = { ...assets[0], currentPriceDecimal: "0.0049" };
  const directory = { assets: [assets[1], shares], tickIndex: 42 };
  const accountKey = `bac_${"a".repeat(32)}`;
  const fxPath = "/players/me/banking/fx";
  const requests = await mountMarket(page, baseURL, testInfo, {
    directory,
    trade: {
      endpoints: [
        { key: "bankingFx", operations: [{ method: "GET", pathTemplate: fxPath }] },
        { key: "marketOrder", operations: [{ method: "POST", pathTemplate: "/players/me/stocks/orders" }] },
      ],
      respond(route, path) {
        if (path !== fxPath) return route.fulfill({ status: 404, json: {} });
        return route.fulfill({ json: { ok: true, currencies: [{ currencyCode: "ECO", minorUnit }], balances: [{
          accountKey, accountKind: "checking", currencyCode: "ECO", postedAmount: "100.00",
          heldAmount: "0.00", availableAmount: "100.00",
        }] } });
      },
    },
  });
  await page.goto("/?api=1#market");
  const market = page.locator('[data-page="market"]');
  const quote = market.locator(".player-terminal-selected-price > strong");
  const arc = market.getByRole("button", { name: /Arc Materials/ });
  const buy = market.locator('form[data-player-market-order-form="buy-quote"]');
  const quantity = buy.getByRole("spinbutton", { name: "BUY QUANTITY" });
  const allocation = buy.getByRole("spinbutton", { name: "TARGET AMOUNT 1" });
  const checking = buy.getByRole("combobox", { name: "CHECKING ACCOUNT 1" });
  const estimate = buy.locator("[data-player-market-estimated-total]");
  const submit = buy.getByRole("button", { name: "Get a buy quote" });
  const warning = market.locator("[data-player-market-quote-status]");
  const assertDraft = async () => {
    await expect(arc).toHaveAttribute("aria-pressed", "true");
    await expect(buy).toHaveAttribute("data-ticker", "ARC");
    await expect(quantity).toHaveValue("7");
    await expect(checking).toHaveValue(accountKey);
    await expect(allocation).toHaveValue(first);
  };
  await expect(quote).toHaveText("ELD 1.2345");
  if (testInfo.project.use.hasTouch) await arc.tap();
  else {
    await arc.focus();
    await page.keyboard.press("Enter");
  }
  await expect(quote).toHaveText("ECO 0.0049");
  await expect(arc).toHaveAttribute("aria-pressed", "true");
  await expect(quantity).toBeEditable();
  await expect(checking.locator(`option[value="${accountKey}"]`)).toHaveCount(1);
  await checking.selectOption(accountKey);
  await quantity.fill("7");
  await allocation.fill(first);
  await expect(estimate).toHaveText(`ECO ${first}`);
  await expect(submit).toBeEnabled();
  await quantity.scrollIntoViewIfNeeded();
  await quantity.focus();
  await expect(quantity).toBeFocused();

  const selectors = {
    root: "#playerTerminal .player-terminal-app-root",
    shell: "#playerTerminal .player-terminal-shell",
    sidebar: "#playerTerminal .player-terminal-left-menu",
    buy: 'form[data-player-market-order-form="buy-quote"]',
    quantity: 'form[data-player-market-order-form="buy-quote"] [name="quantity"]',
    submit: 'form[data-player-market-order-form="buy-quote"] button[type="submit"]',
  };
  const capture = (stage) => page.evaluate(({ selectors, stage }) => {
    const nodes = Object.fromEntries(Object.entries(selectors).map(([name, selector]) => [name, document.querySelector(selector)]));
    if (stage === "before") window.marketPublicationNodes = nodes;
    const measure = (node) => {
      const { x, y, width, height } = node.getBoundingClientRect();
      return { x, y, width, height };
    };
    return {
      nodesPreserved: Object.fromEntries(Object.entries(nodes).map(([name, node]) => [
        name, Boolean(node && node === window.marketPublicationNodes[name] && node.isConnected),
      ])),
      focusPreserved: document.activeElement === window.marketPublicationNodes.quantity,
      viewport: [innerWidth, innerHeight],
      document: document.documentElement.scrollWidth,
      scroll: [scrollX, scrollY],
      quantity: measure(nodes.quantity),
      submit: measure(nodes.submit),
    };
  }, { selectors, stage });
  const before = await capture("before");
  await page.screenshot({ path: testInfo.outputPath("market-draft-before-publication.png"), scale: "css" });
  const marketRead = { path: "/players/me/stocks/assets", method: "GET" };
  const refreshMarket = () => page.evaluate(() => window.Econovaria.playerTerminal.refreshResources(["market"]));
  const mountedNodes = { root: true, shell: true, sidebar: true, buy: true, quantity: true, submit: true };
  directory.assets[1] = { ...shares, currentPrice: 0.0051, currentPriceDecimal: "0.0051" };
  directory.tickIndex = 43;
  let failed;
  if (failFirst) {
    const failingRead = requests.length;
    directory.unavailable = true;
    await refreshMarket();
    const failureRequests = requests.slice(failingRead);
    expect(failureRequests.length).toBeGreaterThan(0);
    expect(failureRequests).toEqual(failureRequests.map(() => marketRead));
    await expect(warning).toBeVisible();
    await expect(warning).toContainText("Showing the last loaded quotes.");
    await expect(quote).toHaveText("ECO 0.0049");
    await expect(arc.locator(".player-terminal-asset-quote > strong")).toHaveText("ECO 0.0049");
    await expect(estimate).toHaveText(`ECO ${first}`);
    await assertDraft();
    failed = { ...await capture("failed"), requests: failureRequests };
    expect(failed.nodesPreserved).toEqual(mountedNodes);
    expect(failed.focusPreserved).toBe(true);
    directory.unavailable = false;
  }

  const successfulRead = requests.length;
  await refreshMarket();
  await expect(quote).toHaveText("ECO 0.0051");
  await expect(arc.locator(".player-terminal-asset-quote > strong")).toHaveText("ECO 0.0051");
  if (failFirst) await expect(warning).toBeHidden();
  const after = await capture("after");
  await writeFile(testInfo.outputPath("market-publication-layout.json"), JSON.stringify({ before, failed, after }));
  await page.screenshot({ path: testInfo.outputPath("market-draft-after-publication.png"), scale: "css" });

  expect(requests.slice(successfulRead)).toEqual([marketRead]);
  expect(after.nodesPreserved).toEqual(mountedNodes);
  expect(after.focusPreserved).toBe(true);
  expect(after.viewport).toEqual(testInfo.project.name.includes("mobile") ? [320, 568] : [1024, 540]);
  expect(after.document).toBeLessThanOrEqual(after.viewport[0] + 1);
  expect(after.scroll).toEqual(before.scroll);
  expect(after.quantity.y).toBeCloseTo(before.quantity.y, 0);
  for (const bounds of [after.quantity, after.submit]) {
    expect(bounds.x).toBeGreaterThanOrEqual(0);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(after.viewport[0] + 1);
    expect(bounds.height).toBeGreaterThanOrEqual(44);
  }
  await assertDraft();
  await expect(estimate).toHaveText(`ECO ${second}`);
  await expect(buy.locator("[data-player-market-funded-total]")).toHaveText(`ECO ${first}`);
  await expect(buy.locator("[data-player-market-remaining-total]")).toHaveText(`ECO ${remaining}`);
  await expect(submit).toBeDisabled();
  await allocation.fill(second);
  await expect(submit).toBeEnabled();
  if (!failFirst) {
    await checkOptionalCheckingControls(page, buy, accountKey, testInfo);
    await expect(submit).toBeEnabled();
  }
  expect(requests.every(({ method }) => method === "GET")).toBe(true);
}

test("installed Market quote publication preserves the compact frame and active order draft", async ({ page, baseURL }, testInfo) => {
  await checkMarketQuotePublication({ page, baseURL }, testInfo);
});

test("installed Market retains its quote and active order draft across a failed read and recovery", async ({ page, baseURL }, testInfo) => {
  await checkMarketQuotePublication({ page, baseURL }, testInfo, { failFirst: true });
});

test("quotes keep their price precision when payments round to cents", async ({ page, baseURL }, testInfo) => {
  await checkMarketQuotePublication({ page, baseURL }, testInfo, { minorUnit: 2 });
});

test("installed Market publishes recorded history without replacing the compact chart or open review", async ({ page, baseURL }, testInfo) => {
  // Legacy numeric review also populates the adapter’s cached history. Exact reviews have an isolated read.
  const shares = { ...assets[0] };
  const detailPath = "/players/me/stocks/assets/ARC";
  const directoryPath = "/players/me/stocks/assets";
  const fxPath = "/players/me/banking/fx";
  const portfolioPath = "/players/me/stocks/portfolio";
  const orderPath = "/players/me/stocks/orders";
  const accountKey = `bac_${"a".repeat(32)}`;
  const directory = { assets: [assets[1], shares], tickIndex: 126 };
  const observedAt = (minute) => new Date(Date.UTC(2026, 11, 10, 0, minute)).toISOString();
  let history = Array.from({ length: 26 }, (_, index) => ({
    tickIndex: index + 101, createdAt: observedAt(index + (index >= 20 ? 4 : 0)),
    price: index % 2 ? 0.0049 : 0.0048, priceDecimal: index % 2 ? "0.0049" : "0.0048",
  }));
  let detailPrice = "0.0049";
  const requests = await mountMarket(page, baseURL, testInfo, {
    directory,
    trade: {
      endpoints: [
        { key: "bankingFx", operations: [{ method: "GET", pathTemplate: fxPath }] },
        { key: "portfolio", operations: [{ method: "GET", pathTemplate: portfolioPath }] },
        { key: "marketOrder", operations: [{ method: "POST", pathTemplate: orderPath }] },
      ],
      async respond(route, path) {
        if (path === detailPath) {
          expect(new URL(route.request().url()).searchParams.get("historyLimit")).toBe("200");
          await expectSessionCookie(page, await route.request().allHeaders(), route.request().url());
          return route.fulfill({ json: { ok: true, tickIndex: history.at(-1).tickIndex,
            asset: { ...shares, currentPrice: Number(detailPrice) }, history } });
        }
        if (path === portfolioPath) return route.fulfill({ json: { ok: true, holdings: [{
          stockAssetId: shares.assetId, ticker: shares.ticker, currencyCode: "ECO", quantity: 10,
          averageCost: 0.0042, currentPrice: 0.0049, marketValue: 0.049,
        }] } });
        if (path === fxPath) return route.fulfill({ json: { ok: true, currencies: [{ currencyCode: "ECO", minorUnit: 4 }], balances: [{
          accountKey, accountKind: "checking", currencyCode: "ECO", postedAmount: "100.00",
          heldAmount: "0.00", availableAmount: "100.00",
        }] } });
        return route.fulfill({ status: 404, json: {} });
      },
    },
  });
  await page.goto("/?api=1#market");
  const market = page.locator('[data-page="market"]');
  const activate = (control) => testInfo.project.use.hasTouch ? control.tap() : control.click();
  const arc = market.getByRole("button", { name: /Arc Materials/ });
  const quote = market.locator(".player-terminal-selected-price > strong");
  const sell = market.locator('form[data-player-market-order-form="sell-review"]');
  const buy = market.locator('form[data-player-market-order-form="buy-quote"]');
  const reviewSale = sell.getByRole("button", { name: "Review sale" });
  const dialog = page.locator("[data-player-market-order-dialog]");
  const close = dialog.getByRole("button", { name: "Close", exact: true });
  const confirm = dialog.getByRole("button", { name: "Confirm sale" });
  const chart = market.locator(".player-terminal-chart-panel");
  const coverage = chart.locator("[data-player-market-chart-coverage]");
  const latest = chart.locator("[data-player-market-chart-latest]");
  const recent = chart.locator('[data-player-local-action="chart-range"][data-range="recent"]');
  const refreshMarket = () => page.evaluate(() => window.Econovaria.playerTerminal.refreshResources(["market"]));
  const read = (path) => ({ path, method: "GET" });
  await arc.waitFor();
  await page.evaluate(() => document.fonts.ready);
  await activate(arc);
  await expect(arc).toHaveAttribute("aria-pressed", "true");
  await expect(reviewSale).toBeEnabled();
  await activate(reviewSale);
  await expect(dialog.getByText("Sale review", { exact: true })).toBeVisible();
  await activate(close);
  // The authenticated detail read caches history in the installed adapter.
  // The directory publishes the cached observations without carrying history itself.
  await refreshMarket();
  await expect(coverage).toHaveText("26 recorded observations · 2026-12-10 00:00:00 UTC to 2026-12-10 00:29:00 UTC · 1 gap in loaded history");
  if (testInfo.project.use.hasTouch) await recent.tap();
  else {
    await recent.focus();
    await recent.press("Enter");
  }
  await expect(recent).toHaveAttribute("aria-pressed", "true");
  await expect(coverage).toHaveText("24 recorded observations · 2026-12-10 00:02:00 UTC to 2026-12-10 00:29:00 UTC · 1 gap in loaded history");
  await expect(latest).toHaveText("ECO 0.0049");
  await buy.locator('[name="quantity"]').fill("7");
  await buy.locator('[name="targetAmount1"]').fill("0.0343");
  await sell.locator('[name="quantity"]').fill("2");
  await expect(buy.getByRole("button", { name: "Get a buy quote" })).toBeEnabled();

  history = [...history, { tickIndex: 127, createdAt: observedAt(33), price: 0.0051, priceDecimal: "0.0051" }];
  detailPrice = "0.0060";
  const beforeDetail = requests.length;
  await activate(reviewSale);
  await expect(dialog.getByText("Sale review", { exact: true })).toBeVisible();
  expect(requests.slice(beforeDetail)).toEqual([read(detailPath)]);
  const reviewedTerm = (label) => dialog.getByText(label, { exact: true }).locator("..").locator("dd");
  await expect(reviewedTerm("EXPECTED PRICE PER SHARE")).toHaveText("ECO 0.006");
  await expect(reviewedTerm("ESTIMATED PROCEEDS")).toHaveText("ECO 0.012");
  await confirm.focus();
  await expect(confirm).toBeFocused();
  const selectors = {
    root: ".player-terminal-app-root", shell: ".player-terminal-shell", navigation: ".player-terminal-left-menu",
    selected: ".player-terminal-asset-row.is-selected", chart: ".player-terminal-chart-panel",
    frame: ".player-terminal-chart-frame", line: ".player-terminal-chart-line",
    all: '[data-player-local-action="chart-range"][data-range="all"]',
    recent: '[data-player-local-action="chart-range"][data-range="recent"]',
    buy: 'form[data-player-market-order-form="buy-quote"]',
    quantity: 'form[data-player-market-order-form="buy-quote"] input[name="quantity"]',
    submit: 'form[data-player-market-order-form="buy-quote"] button[type="submit"]',
    review: "[data-player-market-order-dialog]", confirm: "[data-player-market-order-confirm]",
  };
  const capture = (before) => page.evaluate(({ selectors, before }) => {
    const nodes = Object.fromEntries(Object.entries(selectors).map(([name, selector]) => [name, document.querySelector(selector)]));
    if (before) window.marketHistoryPublicationNodes = nodes;
    const { x, width, height } = nodes.frame.getBoundingClientRect();
    const reviewBody = nodes.review?.querySelector(".player-terminal-modal-body");
    const sellOpener = document.querySelector('form[data-player-market-order-form="sell-review"] button[type="submit"]');
    return {
      nodesPreserved: Object.fromEntries(Object.entries(nodes).map(([name, node]) => [
        name, Boolean(node && node === window.marketHistoryPublicationNodes[name] && node.isConnected),
      ])),
      focusPreserved: document.activeElement === window.marketHistoryPublicationNodes.confirm,
      viewport: [innerWidth, innerHeight], document: document.documentElement.scrollWidth,
      scroll: [scrollX, scrollY], frame: { x, width, height },
      reviewScroll: reviewBody?.scrollTop ?? null,
      confirmTop: nodes.confirm?.getBoundingClientRect().top ?? null,
      openerTop: sellOpener.getBoundingClientRect().top,
      chartLine: nodes.line.getAttribute("d"),
      chartDots: nodes.frame.querySelector("[data-player-market-chart-isolated-dots]").getAttribute("d"),
      range: nodes.recent.getAttribute("aria-pressed"),
      history: JSON.parse(nodes.frame.dataset.playerMarketChartHistory),
      reviewTerms: nodes.review?.innerText ?? null,
    };
  }, { selectors, before });
  const before = await capture(true);
  directory.assets[1] = { ...shares, currentPrice: 0.0057 };
  directory.tickIndex = 127;
  const beforeDirectory = requests.length;
  await refreshMarket();
  await expect(latest).toHaveText("ECO 0.0051");
  await expect(quote).toHaveText("ECO 0.0057");
  await expect(reviewedTerm("EXPECTED PRICE PER SHARE")).toBeInViewport({ ratio: 0.99 });
  await expect(reviewedTerm("EXPECTED PRICE PER SHARE")).toHaveText("ECO 0.006");
  const after = await capture(false);
  await writeFile(testInfo.outputPath("market-chart-publication.json"), JSON.stringify({ before, after }));
  expect(requests.slice(beforeDirectory)).toEqual([read(directoryPath)]);
  expect(Object.values(after.nodesPreserved).every(Boolean)).toBe(true);
  expect(after.focusPreserved).toBe(true);
  expect(after.scroll[0]).toBe(before.scroll[0]);
  expect(after.reviewScroll).toBe(before.reviewScroll);
  expect(after.confirmTop).toBeCloseTo(before.confirmTop, 0);
  expect(after.range).toBe("true");
  expect(after.history).toEqual(history);
  expect(after.chartLine).not.toBe(before.chartLine);
  expect(before.chartDots).toBe("");
  expect(after.chartDots).toMatch(/^M/);
  expect(after.reviewTerms).toBe(before.reviewTerms);
  expect(after.document).toBe(after.viewport[0]);
  expect(after.frame.x).toBeGreaterThanOrEqual(0);
  expect(after.frame.x + after.frame.width).toBeLessThanOrEqual(after.viewport[0] + 1);
  await expect(coverage).toHaveText("24 recorded observations · 2026-12-10 00:03:00 UTC to 2026-12-10 00:33:00 UTC · 2 gaps in loaded history");
  await expect(chart.locator("[data-player-market-history-status]")).toHaveText("Last loaded history");
  await expect(market.locator('[data-player-market-select="ARC"]')).toHaveAttribute("aria-pressed", "true");
  await expect(buy.locator('[name="quantity"]')).toHaveValue("7");
  await expect(buy.locator('[name="targetAmount1"]')).toHaveValue("0.0343");
  await activate(close);
  await expect(reviewSale).toBeFocused();
  await chart.locator(".player-terminal-chart-frame").scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath("market-recorded-history-publication.png"), scale: "css" });
  expect(requests.every(({ method }) => method === "GET")).toBe(true);
});

test("installed Market retires a late selected-asset history and refreshes only the current graph", async ({ page, baseURL }, testInfo) => {
  const arcPath = "/players/me/stocks/assets/ARC";
  const grovePath = "/players/me/stocks/assets/GROVE";
  const fxPath = "/players/me/banking/fx";
  const accountKey = `bac_${"b".repeat(32)}`;
  const directory = { assets, tickIndex: 42 };
  const observedAt = (minute) => new Date(Date.UTC(2026, 11, 10, 0, minute)).toISOString();
  let groveHistory = Array.from({ length: 26 }, (_, index) => ({
    tickIndex: index + 101, createdAt: observedAt(index + (index >= 20 ? 4 : 0)),
    price: index % 2 ? 0.0049 : 0.0048, priceDecimal: index % 2 ? "0.0049" : "0.0048",
  }));
  let releaseArc;
  let finishArc;
  let groveGate;
  const heldArc = new Promise((resolve) => { releaseArc = resolve; });
  const finishedArc = new Promise((resolve) => { finishArc = resolve; });
  const requests = await mountMarket(page, baseURL, testInfo, {
    directory,
    trade: {
      endpoints: [
        { key: "marketAsset", operations: [{ method: "GET", pathTemplate: "/players/me/stocks/assets/:assetId" }] },
        { key: "bankingFx", operations: [{ method: "GET", pathTemplate: fxPath }] },
        { key: "marketOrder", operations: [{ method: "POST", pathTemplate: "/players/me/stocks/orders" }] },
      ],
      async respond(route, path) {
        if (path === arcPath || path === grovePath) {
          const request = route.request();
          expect(request.method()).toBe("GET");
          expect(new URL(request.url()).searchParams.get("historyLimit")).toBe("200");
          await expectSessionCookie(page, await request.allHeaders(), request.url());
          if (path === grovePath) {
            const observations = groveHistory;
            const gate = groveGate;
            groveGate = null;
            try {
              if (gate) await gate.wait;
              await route.fulfill({ json: {
                ok: true, asset: { ...assets[1], currentPrice: 9, currentPriceDecimal: "9.0000" },
                tickIndex: observations.at(-1).tickIndex, history: observations,
              } });
            } finally {
              gate?.delivered();
            }
            return;
          }
          await heldArc;
          try {
            await route.fulfill({ json: {
              ok: true, asset: assets[0], tickIndex: 900,
              history: [{ tickIndex: 900, createdAt: observedAt(59), price: 7, priceDecimal: "7.0000" }],
            } });
          } finally {
            finishArc();
          }
          return;
        }
        if (path === fxPath) return route.fulfill({ json: { ok: true, currencies: [{ currencyCode: "ELD", minorUnit: 2 }], balances: [{
          accountKey, accountKind: "checking", currencyCode: "ELD", postedAmount: "100.00",
          heldAmount: "0.00", availableAmount: "100.00",
        }] } });
        return route.fulfill({ status: 404, json: {} });
      },
    },
  });
  await page.goto("/?api=1#market");
  const market = page.locator('[data-page="market"]');
  const grove = market.locator('[data-player-market-select="GROVE"]');
  const quote = market.locator(".player-terminal-selected-price > strong");
  const chart = market.locator(".player-terminal-chart-panel");
  const latest = chart.locator("[data-player-market-chart-latest]");
  const coverage = chart.locator("[data-player-market-chart-coverage]");
  const frame = chart.locator(".player-terminal-chart-frame");
  const recent = chart.locator('[data-player-local-action="chart-range"][data-range="recent"]');
  const refresh = market.getByRole("button", { name: "Refresh price history", exact: true });
  const buy = market.locator('form[data-player-market-order-form="buy-quote"]');
  const read = (path) => ({ path, method: "GET" });
  const activate = async (control) => {
    if (testInfo.project.use.hasTouch) {
      await control.evaluate(async (element) => {
        await document.fonts.ready;
        element.scrollIntoView({ block: "center", behavior: "instant" });
        await new Promise(requestAnimationFrame);
      });
      await expect(control).toBeInViewport({ ratio: 0.95 });
      await control.tap();
    }
    else {
      await control.focus();
      await control.press("Enter");
    }
  };
  await expect.poll(() => requests.filter(({ path }) => path === arcPath)).toEqual([read(arcPath)]);
  await activate(grove);
  await expect(grove).toHaveAttribute("aria-pressed", "true");
  await expect(latest).toHaveText("ELD 0.0049");
  await expect(quote).toHaveText("ELD 1.2345");
  releaseArc();
  await finishedArc;
  await activate(recent);
  await expect(coverage).toHaveText("24 recorded observations · 2026-12-10 00:02:00 UTC to 2026-12-10 00:29:00 UTC · 1 gap in loaded history");
  await expect(latest).toHaveText("ELD 0.0049");
  await expect(grove).toHaveAttribute("aria-pressed", "true");
  const readTick = () => page.evaluate(() => window.Econovaria.playerTerminal.getState().data.market.tickIndex);
  expect(await readTick()).toBe(42);
  await buy.locator('[name="quantity"]').fill("7");
  await buy.locator('[name="targetAmount1"]').fill("8.6415");
  const submit = buy.getByRole("button", { name: "Get a buy quote" });
  await expect(submit).toBeEnabled();
  const selectors = [
    ".player-terminal-app-root", ".player-terminal-shell", ".player-terminal-left-menu",
    ".player-terminal-chart-frame", ".player-terminal-chart-line", '[data-range="recent"]',
    "[data-player-market-history-refresh]",
    '[data-player-market-select="GROVE"]', 'form[data-player-market-order-form="buy-quote"]',
    'form[data-player-market-order-form="buy-quote"] button[type="submit"]',
  ];
  const beforeLine = await frame.locator(".player-terminal-chart-line").getAttribute("d");
  await page.evaluate((selectors) => {
    window.managedHistoryPublicationNodes = selectors.map((selector) => document.querySelector(selector));
  }, selectors);
  groveHistory = [...groveHistory, { tickIndex: 127, createdAt: observedAt(33), price: 0.0051, priceDecimal: "0.0051" }];
  const beforeRefresh = requests.length;
  await activate(refresh);
  await expect(latest).toHaveText("ELD 0.0051");
  expect(requests.slice(beforeRefresh)).toEqual([read(grovePath)]);
  expect(requests.filter(({ path }) => path === arcPath || path === grovePath)).toEqual([read(arcPath), read(grovePath), read(grovePath)]);
  await expect(coverage).toHaveText("24 recorded observations · 2026-12-10 00:03:00 UTC to 2026-12-10 00:33:00 UTC · 2 gaps in loaded history");
  await expect(recent).toHaveAttribute("aria-pressed", "true");
  await expect(grove).toHaveAttribute("aria-pressed", "true");
  await expect(quote).toHaveText("ELD 1.2345");
  expect(await readTick()).toBe(42);
  expect(await frame.evaluate((element) => JSON.parse(element.dataset.playerMarketChartHistory))).toEqual(groveHistory);
  expect(await frame.locator(".player-terminal-chart-line").getAttribute("d")).not.toBe(beforeLine);
  await expect(frame.locator("[data-player-market-chart-isolated-dots]")).toHaveAttribute("d", /^M/);
  expect(await page.evaluate((selectors) => selectors.every((selector, index) => {
    const node = window.managedHistoryPublicationNodes[index];
    return node?.isConnected && node === document.querySelector(selector);
  }), selectors)).toBe(true);
  await expect(buy.locator('[name="quantity"]')).toHaveValue("7");
  await expect(buy.locator('[name="targetAmount1"]')).toHaveValue("8.6415");
  await expect(submit).toBeEnabled();
  expect(requests.every(({ method }) => method === "GET")).toBe(true);
  await frame.scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath("market-managed-history.png"), scale: "css" });

  let releaseGrove;
  let finishGrove;
  const hold = new Promise((resolve) => { releaseGrove = resolve; });
  const finishedGrove = new Promise((resolve) => { finishGrove = resolve; });
  groveGate = { wait: hold, delivered: finishGrove };
  const currentHistory = groveHistory;
  groveHistory = [...currentHistory, { tickIndex: 128, createdAt: observedAt(34), price: 0.0099, priceDecimal: "0.0099" }];
  const beforeLeaving = requests.length;
  await activate(refresh);
  await expect.poll(() => requests.slice(beforeLeaving)).toEqual([read(grovePath)]);
  const [aborted] = await Promise.all([
    page.waitForEvent("requestfailed", (request) => new URL(request.url()).pathname.endsWith(grovePath)),
    page.waitForResponse((response) => response.ok() && new URL(response.url()).pathname.endsWith("/players/me/game/dashboard")),
    page.evaluate(() => window.Econovaria.playerTerminal.navigate("dashboard")),
  ]);
  expect(aborted.failure()?.errorText).toMatch(/^(?:net::ERR_ABORTED|cancelled)$/iu);
  await expect(page).toHaveURL(/#dashboard$/);
  await expect(page.locator('[data-page="dashboard"]')).toBeVisible();
  // Finish the new route's own reads before recording which shell the retired reply must leave intact.
  await expect.poll(() => page.evaluate(() => {
    const terminal = window.Econovaria.playerTerminal;
    return !terminal.getState().routeLoading.dashboard
      && ["dashboard", "countries"].every((resource) => !terminal.freshness.isPending(resource));
  })).toBe(true);
  const dashboardState = (capture) => page.evaluate(async (capture) => {
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const { route, status, data } = window.Econovaria.playerTerminal.getState();
    const root = document.querySelector(".player-terminal-app-root");
    if (capture) window.historyRetirementDashboard = root;
    return {
      route, status, lastPoint: data.marketHistory?.points.at(-1)?.priceDecimal ?? null,
      sameRoot: root === window.historyRetirementDashboard,
    };
  }, capture);
  const beforeLate = await dashboardState(true);
  expect(beforeLate).toEqual({ route: "dashboard", status: "ready", lastPoint: "0.0051", sameRoot: true });
  releaseGrove();
  await finishedGrove;
  expect(await dashboardState(false)).toEqual(beforeLate);

  groveHistory = [...currentHistory, { tickIndex: 129, createdAt: observedAt(35), price: 0.0054, priceDecimal: "0.0054" }];
  const beforeReturn = requests.length;
  await page.evaluate(() => window.Econovaria.playerTerminal.navigate("market"));
  await expect(latest).toHaveText("ELD 0.0054");
  await expect(grove).toHaveAttribute("aria-pressed", "true");
  expect(requests.slice(beforeReturn).filter(({ path }) => path === arcPath || path === grovePath)).toEqual([read(grovePath)]);
  expect(requests.every(({ method }) => method === "GET")).toBe(true);
});

for (const exact of [false, true]) {
  test(`installed Market reviews and receipts retain a sub-cent price through ${exact ? "decimal" : "numeric"} trade commands`,
    async ({ page, baseURL }, testInfo) => checkSubCentTrade(page, baseURL, testInfo, exact));
}

async function checkSubCentTrade(page, baseURL, testInfo, exact, session) {
  const price = 0.0049;
  const quantity = 100;
  const gross = 0.49;
  const code = "NRC";
  const shares = { ...assets[0], listingCurrencyCode: code, currentPrice: price, ...(exact && { currentPriceDecimal: "0.0049" }) };
  const accountKey = "bac_" + "a".repeat(32);
  const quoteKey = "sbq_" + "b".repeat(32);
  const detailPath = "/players/me/stocks/assets/ARC";
  const ordersPath = "/players/me/stocks/orders";
  const portfolioPath = "/players/me/stocks/portfolio";
  const ledgerPath = "/players/me/ledger";
  const fxPath = "/players/me/banking/fx";
  const tradePaths = [
    { key: "marketOrder", method: "POST", pathTemplate: ordersPath },
    { key: "portfolio", method: "GET", pathTemplate: portfolioPath },
    { key: "banking", method: "GET", pathTemplate: ledgerPath },
    { key: "bankingFx", method: "GET", pathTemplate: fxPath },
  ];
  const balance = { accountKey, accountKind: "checking", currencyCode: code };
  const funding = { ...(exact && {
    funding_context_kind: "stocks.immediate-buy", funding_context_key: quoteKey,
    target_currency_code: code, target_minor_unit: 2, target_amount: "0.49", quote_key: "pfq_" + "f".repeat(32),
  }), lines: [{
    ...(exact && { source_minor_unit: 2, target_minor_unit: 2 }),
    source_account_key: accountKey, source_currency_code: code, target_currency_code: code,
    source_debit: "0.49", target_contribution: "0.49", requires_fx: false,
  }] };
  const common = { ticker: shares.ticker, listingCurrencyCode: code, quantity, priceTickIndex: 43, grossValue: gross,
    ...(exact && { quantityDecimal: "100.0000", grossValueDecimal: "0.4900" }) };
  const directory = { assets: [shares], tickIndex: 42 };
  const posts = [];
  let held = 0;
  const trade = {
    endpoints: tradePaths.map(({ key, ...operation }) => ({ key, operations: [operation] })),
    async respond(route, path) {
      const request = route.request();
      if (path === detailPath && request.method() === "GET") {
        expect(new URL(request.url()).searchParams.get("historyLimit")).toBe("200");
        return route.fulfill({ json: { ok: true, asset: shares, tickIndex: common.priceTickIndex, history: [] } });
      }
      if (path === portfolioPath) {
        return route.fulfill({ json: { ok: true, holdings: held ? [{
          stockAssetId: shares.assetId, ticker: shares.ticker, currencyCode: code, quantity: held,
          averageCost: price, currentPrice: price, marketValue: gross,
        }] : [] } });
      }
      if (path === ledgerPath || path === fxPath) {
        const postedAmount = held ? "99.51" : "100.00";
        const balances = [{ ...balance, postedAmount, heldAmount: "0.00", availableAmount: postedAmount }];
        return route.fulfill({ json: path === ledgerPath
          ? { ok: true, currentBalances: balances, ledgerEntries: [] }
          : { ok: true, balances, currencies: [{ currencyCode: code, minorUnit: 2 }] } });
      }
      if (path !== ordersPath || request.method() !== "POST") return route.fulfill({ status: 404, json: {} });
      const headers = await request.allHeaders();
      const body = request.postDataJSON();
      posts.push({ body, headers, url: request.url() });
      const { action } = body;
      if (action === "create_buy_quote") {
        return route.fulfill({ status: 201, json: {
          ok: true, action, quote: { ...common, quoteKey, quotedPrice: price, ...(exact && { quotedPriceDecimal: "0.0049" }), expiresAt, funding },
        } });
      }
      if (!["settle_buy_quote", "settle_sell"].includes(action)) return route.fulfill({ status: 400, json: {} });
      if (session?.revoke) return route.fulfill({ status: 401, json: { code: "SESSION_REVOKED" } });
      if (session?.hold) await session.hold.promise;
      if (session?.denyAfterHold) {
        return route.fulfill({ status: 401, json: { code: "SESSION_REVOKED" } }).finally(() => session.replied.resolve());
      }
      const isSell = action === "settle_sell";
      if (isSell && session?.changedPrice) {
        shares.currentPrice = 0.0051;
        shares.currentPriceDecimal = "0.0051";
        directory.tickIndex = common.priceTickIndex = 44;
        return route.fulfill({ status: 409, json: { ok: false, code: "stale_stock_price", message: "PRIVATE_FIXTURE_DETAIL" } });
      }
      held = isSell ? 0 : quantity;
      return route.fulfill({ json: { ok: true, action, settlement: {
        ...common, executionPrice: price, averageCostAfter: price, holdingQuantityAfter: held,
        ...(exact && { executionPriceDecimal: "0.0049", averageCostAfterDecimal: "0.0049", holdingQuantityAfterDecimal: String(held) }),
        filledAt: "2026-07-18T04:04:04.000Z", alreadyCompleted: false,
        ...(isSell ? { destinationAccountKey: accountKey, settlementTransactionKey: "btx_" + "c".repeat(32) }
          : { quoteKey, funding }),
      } } }).finally(() => session?.replied?.resolve());
    },
  };
  const requests = await mountMarket(page, baseURL, testInfo, { directory, trade, session });
  await page.goto("/?api=1#market");
  expect(await page.evaluate(() => document.cookie)).not.toContain(sessionCookie);
  const buy = page.locator('form[data-player-market-order-form="buy-quote"]');
  const sell = page.locator('form[data-player-market-order-form="sell-review"]');
  const dialog = page.locator("[data-player-market-order-dialog]");
  const detail = (label) => dialog.getByText(label, { exact: true }).locator("..").locator("dd");
  const activate = (control) => testInfo.project.use.hasTouch ? control.tap() : control.click();
  const assertContained = async () => {
    const layout = await dialog.evaluate((element) => {
      const bounds = element.getBoundingClientRect();
      const body = element.querySelector(".player-terminal-modal-body");
      return { width: window.innerWidth, height: window.innerHeight, left: bounds.left, right: bounds.right,
        top: bounds.top, bottom: bounds.bottom, overflow: body.scrollWidth - body.clientWidth };
    });
    expect.soft(layout.left).toBeGreaterThanOrEqual(0);
    expect.soft(layout.right).toBeLessThanOrEqual(layout.width + 1);
    expect.soft(layout.top).toBeGreaterThanOrEqual(0);
    expect.soft(layout.bottom).toBeLessThanOrEqual(layout.height + 1);
    expect.soft(layout.overflow).toBeLessThanOrEqual(1);
  };

  await buy.locator('[name="quantity"]').fill(String(quantity));
  await buy.locator('[name="sourceAccountKey1"]').selectOption(accountKey);
  await buy.locator('[name="targetAmount1"]').fill(String(gross));
  await activate(buy.getByRole("button", { name: "Get a buy quote" }));
  await expect(dialog.getByText("Buy quote", { exact: true })).toBeVisible();
  await expect.soft(detail("PRICE PER SHARE")).toHaveText("NRC 0.0049", { timeout: 1000 });
  await expect(detail("TRADE TOTAL")).toHaveText("NRC 0.49");
  await expect(detail("FUNDED")).toHaveText("NRC 0.49");
  await expect(detail("REMAINING")).toHaveText(exact ? "NRC 0.00" : "NRC 0");
  await expect(dialog.getByText(/NRC 0\.49 → NRC 0\.49 · Same currency/)).toBeVisible();
  await assertContained();
  expect(posts).toHaveLength(1);
  if (session && !session.sale) return { dialog, posts, requests, accountKey };
  await page.screenshot({ path: testInfo.outputPath("market-sub-cent-buy-quote.png") });

  await activate(dialog.getByRole("button", { name: "Confirm purchase" }));
  await expect(dialog.getByText("Trade receipt", { exact: true })).toBeVisible();
  await expect.soft(detail("PRICE PER SHARE")).toHaveText("NRC 0.0049", { timeout: 1000 });
  await expect.soft(detail("AVERAGE COST")).toHaveText("NRC 0.0049", { timeout: 1000 });
  await expect(detail("RESULTING HOLDING")).toHaveText("100 shares");
  await assertContained();
  await page.screenshot({ path: testInfo.outputPath("market-sub-cent-buy-receipt.png") });
  await activate(dialog.getByRole("button", { name: "Close receipt" }));
  await expect(dialog).toHaveCount(0);

  await sell.locator('[name="quantity"]').fill(String(quantity));
  await activate(sell.getByRole("button", { name: "Review sale" }));
  await expect.poll(() => requests.filter(({ path }) => path === detailPath).length).toBe(2);
  await expect(dialog.getByText("Sale review", { exact: true })).toBeVisible();
  await expect(dialog).toContainText("Sale proceeds go to your NRC checking account. This sale does not convert currencies.");
  await expect.soft(detail("EXPECTED PRICE PER SHARE")).toHaveText("NRC 0.0049", { timeout: 1000 });
  await expect(detail("ESTIMATED PROCEEDS")).toHaveText("NRC 0.49");
  await expect(detail("DESTINATION")).toHaveText("NRC Checking");
  await expect(detail("EXPECTED PRICE PER SHARE")).toBeInViewport({ ratio: 0.99 });
  await page.screenshot({ path: testInfo.outputPath("sale-before-scroll.png") });
  const reviewDetails = dialog.getByRole("region", { name: "Sale review details" });
  if (exact && !session) {
    // Double computed text sizes without changing the order or submitting it.
    const overflow = await reviewDetails.evaluate(region => {
      const nodes = [...region.querySelectorAll("*")].map(node => ({
        node, original: node.style.fontSize, size: parseFloat(getComputedStyle(node).fontSize),
      }));
      try {
        for (const { node, size } of nodes) node.style.fontSize = (size * 2) + "px";
        return region.scrollWidth - region.clientWidth;
      } finally {
        for (const { node, original } of nodes) node.style.fontSize = original;
      }
    });
    expect(overflow).toBeLessThanOrEqual(1);
  }
  await reviewDetails.focus();
  await reviewDetails.press("End");
  await expect(detail("DESTINATION")).toBeInViewport({ ratio: 0.99 });
  await expect(reviewDetails).toBeFocused();
  await reviewDetails.press("Home");
  await expect(detail("EXPECTED PRICE PER SHARE")).toBeInViewport({ ratio: 0.99 });
  const support = dialog.locator("details");
  await expect(support.getByText(accountKey, { exact: true })).toBeHidden();
  await activate(support.locator("summary"));
  await expect(support.getByText(accountKey, { exact: true })).toBeVisible();
  await assertContained();
  expect(posts).toHaveLength(2);
  if (session?.sale) return { dialog, posts, requests, accountKey };
  await activate(dialog.getByRole("button", { name: "Confirm sale" }));
  await expect(dialog.getByText("Trade receipt", { exact: true })).toBeVisible();
  await expect.soft(detail("PRICE PER SHARE")).toHaveText("NRC 0.0049", { timeout: 1000 });
  await expect.soft(detail("AVERAGE COST")).toHaveText("NRC 0.0049", { timeout: 1000 });
  await expect(detail("TRADE TOTAL")).toHaveText("NRC 0.49");
  await expect(detail("RESULTING HOLDING")).toHaveText("0 shares");
  await expect(detail("DESTINATION")).toHaveText("NRC Checking");
  await assertContained();

  expect(requests.filter(({ path }) => path === detailPath || path === ordersPath)).toEqual([
    { method: "GET", path: detailPath }, { method: "POST", path: ordersPath },
    { method: "POST", path: ordersPath }, { method: "GET", path: detailPath }, { method: "POST", path: ordersPath },
  ]);
  const reviewed = { ticker: shares.ticker, quantity, ...(exact ? { expectedPriceDecimal: "0.0049" } : { expectedPrice: price }), expectedTickIndex: common.priceTickIndex };
  expect(posts.map(({ body }) => body)).toEqual([
    { action: "create_buy_quote", ...reviewed, allocations: [{ sourceAccountKey: accountKey, ...(exact ? { targetAmountDecimal: "0.49" } : { targetAmount: gross }) }], idempotencyKey: expect.any(String) },
    { action: "settle_buy_quote", quoteKey, idempotencyKey: expect.any(String) },
    { action: "settle_sell", ...reviewed, destinationAccountKey: accountKey, idempotencyKey: expect.any(String) },
  ]);
  expect(new Set(posts.map(({ body }) => body.idempotencyKey)).size).toBe(3);
  for (const { body, headers, url } of posts) {
    expect(headers["idempotency-key"]).toBe(body.idempotencyKey);
    expect(headers["x-econovaria-csrf-token"]).toBe(csrf);
    expect(headers.authorization).toBeUndefined();
    expect(headers["x-player-session-token"]).toBeUndefined();
    await expectSessionCookie(page, headers, url);
  }
}

for (const failedRead of [false, true]) {
  test(`installed Market returns a declined Sale to the updated price without resubmitting${failedRead ? " after a failed read" : ""}`,
    async ({ page, baseURL }, testInfo) => checkDeclinedSale(page, baseURL, testInfo, failedRead));
}

test("installed Market recovers the same Sale after reconnecting during refresh",
  async ({ page, baseURL }, testInfo) => checkDeclinedSale(page, baseURL, testInfo, true, true));

async function checkDeclinedSale(page, baseURL, testInfo, failedRead, reconnect = false) {
  // Count the explicit retry separately from the five-second background poll.
  // Timers still run for the real read backoff. Overlapping polls have their own test.
  await page.clock.setFixedTime(new Date());
  const session = { expiresAt, keepViewport: true, sale: true, changedPrice: true };
  const { dialog, posts, requests } = await checkSubCentTrade(page, baseURL, testInfo, true, session);
  const activate = button => testInfo.project.use.hasTouch ? button.tap() : button.press("Enter");
  const large = await page.addStyleTag({ content: ".player-terminal-market-order-dialog :is(p,dt,dd,button) { font-size: 1.5rem !important; }" });
  await activate(dialog.getByRole("button", { name: "Confirm sale" }));
  const error = dialog.locator("[data-player-market-order-outcome]");
  await expect(error).toHaveText("The price changed. Close this review and check the new price.");
  await expect(error).toBeFocused();
  await expect(error).toBeInViewport({ ratio: 0.99 });
  await expect(dialog.getByRole("button", { name: "Confirm sale" })).toBeDisabled();
  await expect(dialog).not.toContainText(/PRIVATE_FIXTURE_DETAIL|stale_stock_price|unconfirmed/i);
  await page.screenshot({ path: testInfo.outputPath("declined.png"), scale: "css" });
  const before = requests.length;
  await activate(dialog.getByRole("button", { name: "Close review" }));
  const refresh = page.getByRole("button", { name: "Refresh Market", exact: true });
  await expect(refresh).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("refresh.png"), scale: "css" });
  await expect(refresh).toBeFocused();
  await expect(refresh).toBeInViewport({ ratio: 0.99 });
  const sale = page.locator('form[data-player-market-order-form="sell-review"]');
  const directoryRead = { method: "GET", path: "/players/me/stocks/assets" };
  if (failedRead) {
    session.directoryUnavailable = true;
    const notice = page.locator("[data-player-recovery-region]");
    const hold = Promise.withResolvers();
    const replied = Promise.withResolvers();
    if (reconnect) session.interruptedRead = { hold, replied };
    await activate(refresh);
    if (reconnect) {
      await expect.poll(() => session.interruptedRead === null).toBe(true);
      await page.evaluate(() => dispatchEvent(new Event("offline")));
      await expect(notice).toContainText(/offline|connection/i);
      await expect(sale.locator('[name="quantity"]')).toHaveValue("100");
      await page.evaluate(() => dispatchEvent(new Event("online")));
      await expect(page.locator(".player-terminal-toast")).toHaveText("Back online. Check any pending results.");
      hold.resolve();
      await replied.promise;
    }
    await expect(notice).toContainText("We couldn’t refresh prices.");
    await expect(notice).not.toContainText(/SERVICE_UNAVAILABLE|unconfirmed|503/);
    await expect(refresh).toBeFocused();
    await expect(refresh).toBeInViewport({ ratio: 0.99 });
    await expect(sale.locator('[name="quantity"]')).toHaveValue("100");
    // One original GET and two bounded retries, with no second transport loop.
    expect(requests.slice(before)).toEqual(Array(3).fill(directoryRead));
    await page.screenshot({ path: testInfo.outputPath("retry.png"), scale: "css" });
    session.directoryUnavailable = false;
  }
  await activate(refresh);
  // The button changes its name while the directory read is still pending.
  await expect(page.locator("[data-player-recovery-region]")).toHaveCount(0);
  expect(requests.slice(before)).toEqual(Array(failedRead ? 4 : 1).fill(directoryRead));
  await expect(sale.locator('[name="quantity"]')).toHaveValue("100");
  await expect(sale.locator("[data-player-market-sell-proceeds]")).toHaveText("NRC 0.51");
  await activate(sale.getByRole("button", { name: "Review sale" }));
  await expect(dialog).toContainText("NRC 0.0051");
  await expect(dialog).toContainText("NRC 0.51");
  await expect(dialog.getByRole("button", { name: "Confirm sale" })).toBeEnabled();
  expect(posts.map(({ body }) => body.action)).toEqual(["create_buy_quote", "settle_buy_quote", "settle_sell"]);
  await large.evaluate(node => node.remove());
}

for (const result of ["receipt", "denial", "interrupted refresh"]) {
  const interrupted = result === "interrupted refresh";
  for (const side of interrupted ? ["Sale"] : ["Buy", "Sale"]) {
    test(interrupted ? "installed Market isolates an interrupted refresh after class replacement"
      : `installed Market isolates a late ${side} ${result} after class replacement`, async ({ page, baseURL }, testInfo) => {
      const hold = Promise.withResolvers();
      const replied = Promise.withResolvers();
      const session = { expiresAt, keepViewport: true, sale: side === "Sale" };
      const { dialog, posts, accountKey } = await checkSubCentTrade(page, baseURL, testInfo, true, session);
      if (interrupted) session.changedPrice = true;
      else Object.assign(session, { hold, replied, denyAfterHold: result === "denial" });
      const actions = ["create_buy_quote", "settle_buy_quote"];
      if (session.sale) actions.push("settle_sell");
      const next = {
        gameSession: { ...gameSession, name: "New trade class" },
        player: { ...player, playerIdentifier: "CARD-76", displayName: "New trader" },
      };
      await dialog.getByRole("button", { name: session.sale ? "Confirm sale" : "Confirm purchase" }).press("Enter");
      await expect.poll(() => posts.map(({ body }) => body.action)).toEqual(actions);
      if (interrupted) {
        await expect(dialog).toContainText("The price changed.");
        await dialog.getByRole("button", { name: "Close review" }).press("Enter");
        session.interruptedRead = { hold, replied };
        await page.getByRole("button", { name: "Refresh Market", exact: true }).press("Enter");
        await expect.poll(() => session.interruptedRead === null).toBe(true);
        await page.evaluate(() => dispatchEvent(new Event("offline")));
        await expect(page.locator("[data-player-recovery-region]")).toContainText(/offline|connection/i);
      }
      await page.screenshot({ path: testInfo.outputPath("pending.png") });
      await page.route("**/proxy/players/me", route => route.fulfill({ json: {
        ...next, ok: true, session: { status: "active", expiresAt }, balances: [],
      } }));
      await page.route("**/proxy/players/me/game/dashboard", route => route.fulfill({ json: {
        gameSession: { ...next.gameSession, marketStatus: "OPEN" },
        me: next.player, public: { market: { stocks: [], news: [] } },
      } }));
      await page.evaluate(next => {
        const key = "econovaria.player.auth.v1";
        const detail = { ...JSON.parse(sessionStorage.getItem(key)), ...next, csrfToken: "B".repeat(43) };
        sessionStorage.setItem(key, JSON.stringify(detail));
        dispatchEvent(new CustomEvent("econovaria:player-session-ready", { detail }));
      }, next);
      if (interrupted) await page.evaluate(() => dispatchEvent(new Event("online")));
      await expect(dialog).toHaveCount(0);
      const buy = page.locator('form[data-player-market-order-form="buy-quote"]');
      await expect(buy.getByRole("button", { name: "Get a buy quote" })).toBeVisible();
      const input = buy.locator('[name="quantity"]');
      if (testInfo.project.use.hasTouch) await input.tap();
      else await input.click();
      await input.fill("7");
      const visibleInput = async () => {
        await expect(input).toBeInViewport({ ratio: 0.99 });
        expect(await input.evaluate(el => {
          const r=el.getBoundingClientRect();
          return document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)===el;
        })).toBe(true);
      };
      await visibleInput();
      hold.resolve();
      await replied.promise;
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      await expect(input).toBeFocused();
      await expect(input).toHaveValue("7");
      await visibleInput();
      await expect(dialog).toHaveCount(0);
      await expect(page.locator("[data-player-session-exiting]")).toHaveCount(0);
      await expect(page.locator("body")).not.toContainText(/Trade receipt|Trade unconfirmed|Order declined|Market test class|Market test student/);
      if (interrupted) await expect(page.getByRole("button", { name: "Refresh Market", exact: true })).toHaveCount(0);
      await expect(page.locator("body")).not.toContainText(accountKey);
      expect(await page.evaluate(() => {
        const state = window.Econovaria.playerTerminal.getState();
        const auth = JSON.parse(sessionStorage.getItem("econovaria.player.auth.v1"));
        return [state.status, auth?.player?.playerIdentifier, auth?.gameSession?.name];
      })).toEqual(["ready", next.player.playerIdentifier, next.gameSession.name]);
      expect(posts.map(({ body }) => body.action)).toEqual(actions);
      await page.screenshot({ path: testInfo.outputPath("replaced.png") });
    });
  }
}

for (const scenario of ["late settlement", "revoked settlement", "replacement session"]) {
  test(`installed Market retires the old review during a ${scenario}`, async ({ page, baseURL }, testInfo) => {
    const deadline = Date.now() + 60_000;
    await page.clock.install();
    const hold = Promise.withResolvers();
    const session = { expiresAt: new Date(deadline).toISOString(), keepViewport: true, hold, revoke: scenario === "revoked settlement" };
    const { dialog, posts, requests, accountKey } = await checkSubCentTrade(page, baseURL, testInfo, true, session);
    await page.clock.pauseAt(new Date(deadline - 1000));
    await dialog.locator("summary").press("Enter");
    await expect(dialog.getByText(accountKey, { exact: true })).toBeVisible();
    const mount = page.locator("#playerTerminal");
    const ended = page.locator("[data-player-session-exiting]");
    if (scenario === "replacement session") {
      session.expiresAt = expiresAt;
      const loading = Promise.withResolvers();
      await page.route("**/proxy/players/me", async route => {
        loading.resolve();
        await hold.promise;
        await route.fallback();
      });
      await page.evaluate(absoluteExpiresAt => {
        const key = "econovaria.player.auth.v1";
        const detail = { ...JSON.parse(sessionStorage.getItem(key)), csrfToken: "B".repeat(43),
          sessionExpiresAt: absoluteExpiresAt, absoluteExpiresAt };
        sessionStorage.setItem(key, JSON.stringify(detail));
        dispatchEvent(new CustomEvent("econovaria:player-session-ready", { detail }));
      }, expiresAt);
      await loading.promise;
      await expect(dialog).toHaveCount(0);
      await page.clock.fastForward(1050);
      await expect(ended).toHaveCount(0);
      hold.resolve();
      await page.clock.resume();
      await expect.poll(() => page.evaluate(() => {
        const state = window.Econovaria.playerTerminal.getState();
        return state.error ?? state.status;
      })).toBe("ready");
      await expect(page.getByRole("button", { name: "Get a buy quote" })).toBeVisible();
      await expect(ended).toHaveCount(0);
      expect(posts).toHaveLength(1);
      return;
    }
    await dialog.getByRole("button", { name: "Confirm purchase" }).press("Enter");
    await expect.poll(() => posts.map(({ body }) => body.action)).toEqual(["create_buy_quote", "settle_buy_quote"]);
    if (!session.revoke) await page.clock.fastForward(760);
    await expect(ended).toHaveJSProperty("inert", true);
    const alert = page.getByRole("alert");
    await expect(alert).toContainText("Sign in again and check any recent actions before repeating them.");
    await expect(alert).toBeInViewport({ ratio: 0.99 });
    expect(await alert.evaluate(node => {
      const { left, top, right, bottom } = node.querySelector("p").getBoundingClientRect();
      return left >= 0 && top >= 0 && right <= innerWidth && bottom <= innerHeight;
    })).toBe(true);
    expect(await alert.evaluate(node => node.closest("[hidden],[inert],[aria-busy=true]") === null)).toBe(true);
    await expect(dialog).toHaveCount(0);
    const before = requests.length;
    hold.resolve();
    await page.evaluate(() => { location.hash = "#dashboard"; });
    await page.clock.runFor(65);
    await expect(mount).toBeEmpty();
    await expect(page.locator("body")).not.toContainText(accountKey);
    await expect(page.locator("body")).not.toContainText(/Trade receipt|were not sent/);
    expect(await page.evaluate(() => {
      const host = window.ECONOVARIA_PLAYER_TERMINAL_CONFIG;
      return !sessionStorage.getItem("econovaria.player.auth.v1") && !window.ECONOVARIA_PLAYER_SESSION
        && !host.authenticated && !host.csrfToken && !host.sessionExpiresAt;
    })).toBe(true);
    expect(requests.length).toBe(before);
    expect(posts).toHaveLength(2);
    await page.screenshot({ path: testInfo.outputPath("session-ended.png"), scale: "css" });
  });
}

test("installed Dashboard and Market display full-range decimal readings from the existing read contracts", async ({ page, baseURL }, testInfo) => {
  const rounded = 100_000_000_000_000;
  const snapshotStock = { ...assets[0], assetId: "BOOT", ticker: "BOOT", currentPrice: rounded, currentPriceDecimal: "99999999999999.9997" };
  const exactStock = {
    ...assets[0], currentPrice: rounded, currentPriceDecimal: "99999999999999.9999",
    previousClose: rounded, previousCloseDecimal: "99999999999999.9998",
    openPrice: rounded, dayOpenDecimal: "99999999999999.9997", dayHigh: rounded,
    dayHighDecimal: "99999999999999.9999", dayLow: rounded, dayLowDecimal: "99999999999999.9996",
    marketCap: 10_000_000_000_000_000, marketCapDecimal: "9999999999999999.9999",
  };
  const exactZeroStock = {
    ...assets[1], currentPrice: rounded, currentPriceDecimal: "99999999999999.9998",
    marketCap: null, marketCapDecimal: "0.0000", dayOpenDecimal: null,
  };
  const requests = await mountMarket(page, baseURL, testInfo, {
    initialStocks: [snapshotStock], directory: { assets: [exactStock, exactZeroStock], tickIndex: 42 },
  });
  await page.goto("/?api=1#dashboard");
  const ticker = page.getByLabel("Market ticker").locator("span").filter({ hasText: "BOOT" }).first();
  await expect(ticker.locator("b")).toHaveText("ECO 99,999,999,999,999.9997");
  await page.getByRole("button", { name: "Review market", exact: true }).click();

  const market = page.locator('[data-page="market"]');
  const quote = market.locator(".player-terminal-selected-price > strong");
  const fact = (label) => market.getByText(label, { exact: true }).locator("..").locator("strong");
  await expect(quote).toHaveText("ECO 99,999,999,999,999.9999");
  const originalViewport = page.viewportSize();
  await page.setViewportSize(testInfo.project.use.viewport);
  const listing = market.locator('[data-player-market-select="ARC"]');
  const amount = listing.locator(".player-terminal-asset-quote > strong");
  await expect(amount).toHaveText("ECO 99,999,999,999,999.9999");
  await listing.scrollIntoViewIfNeeded();
  await expect.poll(() => amount.evaluate(element => {
    const row = element.closest("button").getBoundingClientRect();
    const digits = document.createRange();
    digits.selectNodeContents(element);
    digits.setStart(element.firstChild, element.textContent.indexOf(" ") + 1);
    const lines = [...digits.getClientRects()];
    return lines.length === 1 && lines[0].left >= row.left && lines[0].right <= row.right;
  })).toBe(true);
  await expect(listing).toHaveAttribute("aria-pressed", "true");
  await page.screenshot({ path: testInfo.outputPath("market-directory-decimal.png"), scale: "css" });
  await page.setViewportSize(originalViewport);
  await expect(fact("REFERENCE PRICE")).toHaveText("ECO 99,999,999,999,999.9998");
  await expect(fact("LISTING OPEN")).toHaveText("ECO 99,999,999,999,999.9997");
  await expect(fact("LISTING LOW")).toHaveText("ECO 99,999,999,999,999.9996");
  await expect(fact("MARKET CAP")).toHaveText("ECO 9,999,999,999,999,999.9999");
  for (const amount of [quote, fact("REFERENCE PRICE"), fact("LISTING OPEN"), fact("LISTING HIGH"), fact("LISTING LOW"), fact("MARKET CAP")]) {
    const overflow = await amount.evaluate((value) => {
      const card = value.parentElement.getBoundingClientRect();
      const panel = value.closest(".player-terminal-chart-panel").getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(value);
      const lines = [...range.getClientRects()];
      return lines.filter(({ left, right }) => (
        left < Math.max(card.left, panel.left) - 1 || right > Math.min(card.right, panel.right) + 1
      )).map(() => value.textContent);
    });
    expect(overflow).toEqual([]);
  }
  await fact("MARKET CAP").scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath("market-full-range-decimal.png") });
  await market.getByRole("button", { name: /Grove Exchanges/ }).click();
  await expect(quote).toHaveText("ELD 99,999,999,999,999.9998");
  await expect(fact("MARKET CAP")).toHaveText("ELD 0");
  await expect(fact("LISTING OPEN")).toHaveText("Unavailable");
  await expect(market.getByText("REFERENCE PRICE", { exact: true })).toHaveCount(0);
  const buy = market.locator('[data-player-form="market-buy"]');
  await expect(buy.locator('input[name="expectedPrice"]')).toHaveCount(0);
  await expect(buy.getByRole("button", { name: "Get a buy quote" })).toBeDisabled();
  await expect(buy.getByRole("status")).toContainText("outside the supported buy range");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  expect(requests.some(({ path }) => path === "/players/me/game/dashboard")).toBe(true);
  expect(requests.some(({ path }) => path === "/players/me/stocks/assets")).toBe(true);
  expect(requests.every(({ method }) => method === "GET")).toBe(true);
});

test("selected Market history updates while reviewed trade terms stay in place", async ({ page, baseURL }, testInfo) => {
  const viewport = page.viewportSize();
  await page.clock.install();
  const shares = { ...assets[0], currentPriceDecimal: "0.0049" };
  const detailPath = "/players/me/stocks/assets/ARC";
  const portfolioPath = "/players/me/stocks/portfolio";
  const fxPath = "/players/me/banking/fx";
  const accountKey = `bac_${"c".repeat(32)}`;
  const observations = Array.from({ length: 26 }, (_, index) => ({
    tickIndex: index + 1, createdAt: new Date(Date.UTC(2026, 11, 10, 0, index)).toISOString(),
    price: 0.0049, priceDecimal: "0.0049",
  }));
  let history = observations;
  let detailPrice = "0.0049";
  let denied = false;
  let paused = false;
  const periodBounds = {
    tradingDay: "2026-12-09", timezone: "Etc/UTC",
    opensAt: "2026-12-09T09:00:00Z", closesAt: "2026-12-09T16:00:00Z", finalizedAt: "2026-12-09T16:01:00Z",
  };
  let previousListingPeriod = {
    ...periodBounds, status: "verified_close", observedAt: "2026-12-09T15:58:00.123456Z",
    priceDecimal: "0.0048", listingCurrencyCode: "ECO",
  };
  const requests = await mountMarket(page, baseURL, testInfo, {
    directory: { assets: [shares, assets[1]], tickIndex: 26 },
    trade: {
      endpoints: [
        { key: "marketAsset", operations: [{ method: "GET", pathTemplate: "/players/me/stocks/assets/:assetId" }] },
        { key: "bankingFx", operations: [{ method: "GET", pathTemplate: fxPath }] },
        { key: "portfolio", operations: [{ method: "GET", pathTemplate: portfolioPath }] },
        { key: "marketOrder", operations: [{ method: "POST", pathTemplate: "/players/me/stocks/orders" }] },
      ],
      async respond(route, path) {
        if (path === detailPath) {
          await expectSessionCookie(page, await route.request().allHeaders(), route.request().url());
          expect(new URL(route.request().url()).searchParams.get("historyLimit")).toBe("200");
          if (denied) return route.fulfill({ status: 403, json: { code: "PERMISSION_DENIED" } });
          if (paused) return route.fulfill({ status: 429, headers: { "retry-after": "20" }, json: { code: "RATE_LIMITED" } });
          return route.fulfill({ json: { ok: true, asset: { ...shares, currentPrice: Number(detailPrice), currentPriceDecimal: detailPrice },
            tickIndex: history.at(-1)?.tickIndex ?? 26, history, previousListingPeriod } });
        }
        if (path === portfolioPath) return route.fulfill({ json: { ok: true, holdings: [{
          stockAssetId: shares.assetId, ticker: shares.ticker, currencyCode: "ECO", quantity: 10,
          averageCost: 0.0042, currentPrice: 0.0049, marketValue: 0.049,
        }] } });
        if (path === fxPath) return route.fulfill({ json: { ok: true, currencies: [{ currencyCode: "ECO", minorUnit: 2 }], balances: [{
          accountKey, accountKind: "checking", currencyCode: "ECO", postedAmount: "100.00", heldAmount: "0.00", availableAmount: "100.00",
        }] } });
        return route.fulfill({ status: 404, json: {} });
      },
    },
  });
  if (viewport) await page.setViewportSize(viewport);
  await page.goto("/?api=1#market");
  const market = page.locator('[data-page="market"]');
  const chart = market.locator("[data-player-market-chart-history]");
  const latest = market.locator("[data-player-market-chart-latest]");
  const recent = market.locator('[data-range="recent"]');
  const buyQuantity = market.locator('form[data-player-market-order-form="buy-quote"] input[name="quantity"]');
  const sale = market.locator('form[data-player-market-order-form="sell-review"]');
  const dialog = page.locator("[data-player-market-order-dialog]");
  const confirm = dialog.getByRole("button", { name: "Confirm sale" });
  const countReads = () => requests.filter(({ path }) => path === detailPath).length;
  await expect(latest).toHaveText("ECO 0.0049");
  await expect(market.locator("[data-player-market-period-price]")).toHaveText("ECO 0.0048");
  await recent.click();
  await buyQuantity.fill("7");
  await sale.locator('input[name="quantity"]').fill("2");
  await sale.getByRole("button", { name: "Review sale" }).click();
  await expect(dialog.getByText("Sale review", { exact: true })).toBeVisible();
  await expect(dialog).toHaveCSS("background-color", "rgb(6, 16, 33)");
  await expect(sale).toContainText("Sale proceeds go to a checking account in ECO. This sale does not convert currencies.");
  await expect(dialog).toContainText("Sale proceeds go to your ECO checking account. This sale does not convert currencies.");
  await expect(dialog.getByText("ECO Checking", { exact: true })).toBeVisible();
  const support = dialog.locator("details");
  await expect(support).toHaveJSProperty("open", false);
  await expect(support.getByText(accountKey, { exact: true })).toBeHidden();
  await confirm.focus();
  await expect(confirm).toBeFocused();
  const selectors = [".player-terminal-shell", "[data-player-market-chart-history]", '[data-range="recent"]',
    'form[data-player-market-order-form="buy-quote"] input[name="quantity"]', "[data-player-market-order-dialog]"];
  await page.evaluate((selectors) => {
    window.selectedHistoryNodes = selectors.map((selector) => document.querySelector(selector));
    let visibility = "visible";
    Object.defineProperty(document, "visibilityState", { get: () => visibility });
    window.setSelectedHistoryVisibility = (next) => {
      visibility = next;
      document.dispatchEvent(new Event("visibilitychange"));
    };
  }, selectors);
  const reviewText = await dialog.innerText();
  const originalLine = await chart.locator(".player-terminal-chart-line").getAttribute("d");
  const before = countReads();
  const newObservation = { tickIndex: 27, createdAt: new Date(Date.UTC(2026, 11, 10, 0, 26)).toISOString(), price: 0.0051, priceDecimal: "0.0051" };
  history = [...observations, newObservation];
  detailPrice = "0.0060";
  previousListingPeriod = { ...periodBounds, status: "incomplete" };
  await page.clock.fastForward(5_000);
  expect(countReads()).toBe(before);
  await page.clock.fastForward(16_000);
  await expect(latest).toHaveText("ECO 0.0051");
  await expect(market.locator("[data-player-market-period-close]"))
    .toContainText("The close could not be verified for this trading session.");
  expect(countReads()).toBe(before + 1);
  await expect(market.locator(".player-terminal-selected-price > strong")).toHaveText("ECO 0.0049");
  await expect(chart.locator(".player-terminal-chart-line")).not.toHaveAttribute("d", originalLine);
  await expect(recent).toHaveAttribute("aria-pressed", "true");
  await expect(buyQuantity).toHaveValue("7");
  await expect(confirm).toBeFocused();
  expect(await dialog.innerText()).toBe(reviewText);
  expect(await page.evaluate((selectors) => selectors.every((selector, index) => window.selectedHistoryNodes[index]
    === document.querySelector(selector)), selectors)).toBe(true);

  await page.evaluate(() => window.setSelectedHistoryVisibility("hidden"));
  history = [];
  await page.clock.fastForward(35_000);
  expect(countReads()).toBe(before + 1);
  await page.evaluate(() => window.setSelectedHistoryVisibility("visible"));
  await page.clock.runFor(1_500);
  await expect(market.getByText("No prices came back in the latest check. Showing the last loaded history.")).toBeVisible();
  await expect(market.locator("[data-player-market-history-status]")).toHaveText("Last loaded history");
  await expect(latest).toHaveText("ECO 0.0051");
  expect(countReads()).toBe(before + 2);
  expect(requests.every(({ method }) => method === "GET")).toBe(true);
  await page.screenshot({ path: testInfo.outputPath("selected-market-history-active-review.png"), scale: "css" });
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  await page.evaluate(() => window.Econovaria.playerTerminal.requestRender());
  await expect(recent).toHaveAttribute("aria-pressed", "true");
  await expect(market.locator("[data-player-market-chart-coverage]")).toHaveText(/24 recorded observations/);
  await expect(buyQuantity).toHaveValue("7");

  // A new review must receive the same exact price the directory is showing.
  detailPrice = "0.0049";
  await sale.getByRole("button", { name: "Review sale" }).click();
  await expect(dialog).toContainText("ECO 0.0049");
  await confirm.focus();
  const reviewedTerms = await dialog.innerText();
  const retained = await page.evaluateHandle(() => ({
    shell: document.querySelector(".player-terminal-shell"),
    dialog: document.querySelector("[data-player-market-order-dialog]"),
    chart: document.querySelector("[data-player-market-chart-history]"),
  }));
  paused = true;
  await page.clock.fastForward(21_000);
  const feedback = market.locator("[data-player-market-chart-feedback]");
  await expect(feedback).toContainText(/You can refresh.* at .*\(local time\)/);
  await expect(confirm).toBeFocused();
  expect(await dialog.innerText()).toBe(reviewedTerms);
  paused = false;
  history = [...observations, newObservation];
  detailPrice = "0.0051";
  await page.clock.fastForward(21_000);
  await expect(market.locator(".player-terminal-selected-price > strong")).toHaveText("ECO 0.0051");
  await expect(feedback).toBeHidden();
  await expect(confirm).toBeFocused();
  expect(await dialog.innerText()).toBe(reviewedTerms);
  denied = true;
  await page.clock.fastForward(21_000);
  await expect(chart).toContainText("You don’t have permission");
  await expect(latest).toHaveCount(0);
  await expect(market.locator(".player-terminal-selected-price > strong")).toHaveText("ECO 0.0049");
  await expect(buyQuantity).toHaveValue("7");
  await expect(confirm).toBeFocused();
  expect(await dialog.innerText()).toBe(reviewedTerms);
  expect(await retained.evaluate((nodes) => Object.values(nodes).every((node) => node.isConnected))).toBe(true);
  expect(requests.every(({ method }) => method === "GET")).toBe(true);
});

test("installed Market shows only a scoped verified previous session close and retains the recorded range", async ({ page, baseURL }, testInfo) => {
  const desktop = !testInfo.project.name.includes("mobile");
  const detailPath = "/players/me/stocks/assets/ARC";
  const otherPath = "/players/me/stocks/assets/GROVE";
  const fxPath = "/players/me/banking/fx";
  const accountKey = `bac_${"b".repeat(32)}`;
  const bounds = {
    tradingDay: "2026-12-10",
    timezone: "America/New_York",
    opensAt: "2026-12-10T14:30:00+00:00",
    closesAt: "2026-12-10T21:00:00+00:00",
    finalizedAt: "2026-12-10T21:00:00.000001+00:00",
  };
  const verified = {
    ...bounds, status: "verified_close", observedAt: "2026-12-10T20:59:59.999999+00:00",
    priceDecimal: "99999999999999.9999", listingCurrencyCode: "ECO",
  };
  let receipt = verified;
  let releaseOld;
  const holdOld = new Promise((release) => { releaseOld = release; });
  const observed = Array.from({ length: 27 }, (_, index) => ({
    tickIndex: index + 50, createdAt: new Date(Date.UTC(2026, 11, 11, 14, 30 + index)).toISOString(),
    price: index < 8 ? 0.0048 : 0.0049, priceDecimal: index < 8 ? "0.0048" : "0.0049",
  }));
  const selected = { ...assets[0], currentPriceDecimal: "0.0049", previousCloseDecimal: "0.0048" };
  const requests = await mountMarket(page, baseURL, testInfo, {
    directory: { assets: [selected, assets[1]], tickIndex: 76 },
    trade: {
      endpoints: [
        { key: "marketAsset", operations: [{ method: "GET", pathTemplate: "/players/me/stocks/assets/:assetId" }] },
        { key: "bankingFx", operations: [{ method: "GET", pathTemplate: fxPath }] },
        { key: "marketOrder", operations: [{ method: "POST", pathTemplate: "/players/me/stocks/orders" }] },
      ],
      async respond(route, path) {
        if (path === detailPath || path === otherPath) {
          await expectSessionCookie(page, await route.request().allHeaders(), route.request().url());
          const current = path === otherPath
            ? { ...verified, priceDecimal: "8.2501", listingCurrencyCode: "ELD" } : receipt;
          if (current === "held") {
            await holdOld;
            await route.fulfill({ json: {
              ok: true, asset: selected, history: observed, tickIndex: 76,
              previousListingPeriod: { ...verified, priceDecimal: "99.9999" },
            } }).catch(() => {});
            return;
          }
          return route.fulfill({ json: {
            ok: true, asset: path === otherPath ? assets[1] : selected,
            history: observed, tickIndex: 76,
            ...(current === undefined ? {} : { previousListingPeriod: current }),
          } });
        }
        if (path === fxPath) return route.fulfill({ json: {
          ok: true, currencies: [{ currencyCode: "ECO", minorUnit: 2 }], balances: [{ accountKey,
            accountKind: "checking", currencyCode: "ECO", postedAmount: "100.00", heldAmount: "0.00", availableAmount: "100.00" }],
        } });
        return route.fulfill({ status: 404, json: {} });
      },
    },
  });
  await page.goto("/?api=1#market");
  const market = page.locator('[data-page="market"]');
  const panel = market.getByRole("region", { name: "Previous session close" });
  const price = panel.locator("[data-player-market-period-price]");
  const comparison = market.getByRole("region", { name: "Price change in this range" });
  const refresh = market.getByRole("button", { name: "Refresh price history" });
  const recent = market.getByRole("button", { name: "Last 24 observations" });
  const buyQuantity = market.locator('form[data-player-market-order-form="buy-quote"] input[name="quantity"]');
  const detailReads = () => requests.filter(({ path }) => path === detailPath).length;
  const activate = async (control) => {
    if (desktop) {
      await control.focus();
      await control.press("Enter");
    } else {
      await control.tap();
    }
  };
  await expect(price).toHaveText("ECO 99,999,999,999,999.9999");
  await expect(panel.getByText("Trading day 2026-12-10 · America/New_York")).toBeVisible();
  await expect(panel.locator('time[datetime="2026-12-10T20:59:59.999999+00:00"]')).toHaveText("2026-12-10 20:59:59.999999 UTC");
  await expect(panel.locator('time[datetime="2026-12-10T21:00:00+00:00"]')).toHaveText("2026-12-10 21:00:00 UTC");
  await expect(comparison.getByText("First in this range", { exact: true })).toBeVisible();
  await expect(comparison.getByText("Latest in this range", { exact: true })).toBeVisible();
  await activate(recent);
  await buyQuantity.fill("7");
  await expect(recent).toHaveAttribute("aria-pressed", "true");

  const selectors = [".player-terminal-shell", "[data-player-market-chart-history]",
    '[data-range="recent"]', "[data-player-market-period-close]", "[data-player-market-history-refresh]",
    'form[data-player-market-order-form="buy-quote"] input[name="quantity"]'];
  await page.evaluate((selectors) => {
    window.priorPeriodRetainedNodes = selectors.map((selector) => document.querySelector(selector));
  }, selectors);
  await panel.scrollIntoViewIfNeeded();
  const boundsAtViewport = await panel.evaluate((section) => {
    const rect = section.getBoundingClientRect();
    return { left: rect.left, right: rect.right, viewport: innerWidth, document: document.documentElement.scrollWidth };
  });
  expect(boundsAtViewport.left).toBeGreaterThanOrEqual(0);
  expect(boundsAtViewport.right).toBeLessThanOrEqual(boundsAtViewport.viewport + 1);
  expect(boundsAtViewport.document).toBe(boundsAtViewport.viewport);
  await panel.screenshot({ path: testInfo.outputPath("verified-previous-session-close.png"), scale: "css" });

  for (const [next, message] of [
    [{ ...bounds, status: "incomplete" }, "The close could not be verified for this trading session."],
    [{ ...bounds, status: "empty" }, "This session closed without a recorded price for this listing."],
    [{ status: "no_receipt" }, "No close record is available for the last ended trading session."],
    [{ status: "unavailable" }, "We couldn’t check the previous session close."],
    [{ ...verified, listingCurrencyCode: "ELD" }, "We couldn’t check the previous session close."],
    [{ ...verified, observedAt: verified.closesAt }, "We couldn’t check the previous session close."],
    [{ ...verified, tradingDay: "2026-02-30" }, "We couldn’t check the previous session close."],
    [undefined, "We couldn’t check the previous session close."],
  ]) {
    const count = detailReads();
    receipt = next;
    await activate(refresh);
    await expect.poll(detailReads).toBe(count + 1);
    await expect(panel.getByText(message, { exact: true })).toBeVisible();
    await expect(refresh).toBeEnabled();
    await expect(price).toBeHidden();
    if (desktop) await expect(refresh).toBeFocused();
  }
  expect(await page.evaluate((selectors) => selectors.every((selector, index) =>
    document.querySelector(selector) === window.priorPeriodRetainedNodes[index]), selectors)).toBe(true);
  await expect(recent).toHaveAttribute("aria-pressed", "true");
  await expect(buyQuantity).toHaveValue("7");

  const count = detailReads();
  receipt = "held";
  await activate(refresh);
  await expect.poll(detailReads).toBe(count + 1);
  await activate(market.locator('[data-player-market-select="GROVE"]'));
  await expect(price).toHaveText("ELD 8.2501");
  releaseOld();
  await expect(price).toHaveText("ELD 8.2501");
  await expect(panel.getByText("ECO 99.9999", { exact: true })).toHaveCount(0);
  expect(requests.every(({ method }) => method === "GET")).toBe(true);
});

test("a newer selected listing updates the price and chart without replacing the draft", async ({ page, baseURL }, testInfo) => {
  const shares = { ...assets[0], currentPrice: 8.1251, currentPriceDecimal: "8.1251", changePct: 1.5 };
  const directory = { assets: [shares], tickIndex: 42 };
  const fxPath = "/players/me/banking/fx";
  const portfolioPath = "/players/me/stocks/portfolio";
  let detail = { ...shares };
  const history = [{ tickIndex: 42, createdAt: "2026-12-10T00:42:00.000Z", price: 8.1251, priceDecimal: "8.1251" }];
  const requests = await mountMarket(page, baseURL, testInfo, {
    directory,
    trade: {
      endpoints: [
        { key: "marketAsset", operations: [{ method: "GET", pathTemplate: "/players/me/stocks/assets/:assetId" }] },
        { key: "bankingFx", operations: [{ method: "GET", pathTemplate: fxPath }] },
        { key: "portfolio", operations: [{ method: "GET", pathTemplate: portfolioPath }] },
        { key: "marketOrder", operations: [{ method: "POST", pathTemplate: "/players/me/stocks/orders" }] },
      ],
      respond(route, path) {
        if (path === fxPath) return route.fulfill({ json: { ok: true, currencies: [{ currencyCode: "ECO", minorUnit: 2 }], balances: [{
          accountKey: "bac_" + "a".repeat(32), accountKind: "checking", currencyCode: "ECO", postedAmount: "100.00",
          heldAmount: "0.00", availableAmount: "100.00",
        }] } });
        if (path === portfolioPath) return route.fulfill({ json: { ok: true, holdings: [{
          stockAssetId: shares.assetId, ticker: shares.ticker, currencyCode: "ECO", quantity: 10,
          averageCost: 8, currentPrice: shares.currentPrice, marketValue: 81.251,
        }] } });
        expect(path).toBe("/players/me/stocks/assets/ARC");
        return route.fulfill({ json: { ok: true, asset: detail, tickIndex: history.at(-1).tickIndex, history } });
      },
    },
  });
  await page.setViewportSize(testInfo.project.use.viewport);
  await page.goto("/?api=1#market");
  const latest = page.locator("[data-player-market-chart-latest]");
  const refresh = page.getByRole("button", { name: "Refresh price history" });
  const price = page.locator(".player-terminal-selected-price > strong");
  const row = page.locator('[data-player-market-select="ARC"] .player-terminal-asset-quote');
  const buy = page.locator('form[data-player-market-order-form="buy-quote"]');
  const sell = page.locator('form[data-player-market-order-form="sell-review"]');
  const quantity = buy.locator("[name=quantity]");
  const amount = buy.locator("[name=targetAmount1]");
  const getQuote = buy.getByRole("button", { name: "Get a buy quote" });
  const estimated = buy.locator("[data-player-market-estimated-total]");
  const remaining = buy.locator("[data-player-market-remaining-total]");
  const proceeds = sell.locator("[data-player-market-sell-proceeds]");
  const note = page.locator("[data-player-market-estimate-source]");
  await expect(latest).toHaveText("ECO 8.1251");
  await expect(price).toHaveText("ECO 8.1251");
  await quantity.fill("7");
  const input = await quantity.elementHandle();
  const header = await price.elementHandle();
  detail = { ...shares, currentPriceDecimal: "8.2500", currentPrice: 8.25, changePct: 3.125 };
  history.push({ tickIndex: 43, createdAt: "2026-12-10T00:43:00.000Z", price: 8.25, priceDecimal: "8.2500" });
  await refresh.focus();
  await refresh.press("Enter");
  await expect(latest).toHaveText("ECO 8.25");
  await expect(price).toHaveText("ECO 8.25");
  await expect(row.locator("strong")).toHaveText("ECO 8.25");
  await expect(row).toContainText("+3.13%");
  await expect(note).toContainText("ECO 8.1251");
  await expect(quantity).toHaveValue("7");
  expect(await input.evaluate(node => node.isConnected)).toBe(true);
  expect(await header.evaluate(node => node.isConnected)).toBe(true);
  await expect(refresh).toBeFocused();
  expect(await page.evaluate(() => window.Econovaria.playerTerminal.getState().data.market.tickIndex)).toBe(42);
  await price.scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath("selected-listing.png"), scale: "css" });
  expect(requests.every(({ method }) => method === "GET")).toBe(true);

  // The ticket still uses the directory price. Editing a draft must not switch it to the newer chart tick.
  await quantity.fill("2");
  await amount.fill("16.25");
  await sell.locator("[name=quantity]").fill("2");
  await expect(note).toContainText("ECO 8.1251");
  await expect(estimated).toHaveText("ECO 16.25");
  await expect(proceeds).toHaveText("ECO 16.25");
  await expect(remaining).toHaveText("ECO 0.00");
  await expect(getQuote).toBeEnabled();
  await expect(buy.locator("[name=expectedTickIndex]")).toHaveValue("42");
  await getQuote.click();
  await expect(page.getByText("The price changed. Refresh market data and check your payments before requesting a quote.", { exact: true })).toBeVisible();
  await expect(amount).toHaveValue("16.25");
  await expect(page.locator("[data-player-market-order-dialog]")).toHaveCount(0);
  await quantity.fill("7");
  await expect(getQuote).toBeDisabled();
  await amount.fill("56.88");
  await expect(estimated).toHaveText("ECO 56.88");
  await expect(getQuote).toBeEnabled();

  // An explicit review has its own fresh read. It must keep that result when the directory catches up.
  const review = sell.getByRole("button", { name: "Review sale" });
  if (testInfo.project.use.hasTouch) await review.tap();
  else await review.click();
  const dialog = page.locator("[data-player-market-order-dialog]");
  const confirm = dialog.getByRole("button", { name: "Confirm sale" });
  await expect(dialog.getByText("ECO 8.25", { exact: true })).toBeVisible();
  await expect(dialog.getByText("ECO 16.50", { exact: true })).toBeVisible();
  await confirm.focus();
  const terms = await dialog.innerText();
  const reviewNode = await dialog.elementHandle();
  directory.assets = [detail];
  directory.tickIndex = 43;
  await page.evaluate(() => window.Econovaria.playerTerminal.refreshResources(["market"]));
  await expect(note).toBeHidden();
  await expect(estimated).toHaveText("ECO 57.75");
  await expect(proceeds).toHaveText("ECO 16.50");
  await expect(remaining).toHaveText("ECO 0.87");
  await expect(buy.locator("[name=expectedTickIndex]")).toHaveValue("43");
  await expect(amount).toHaveValue("56.88");
  await expect(quantity).toHaveValue("7");
  expect(await input.evaluate(node => node.isConnected)).toBe(true);
  expect(await reviewNode.evaluate(node => node.isConnected)).toBe(true);
  expect(await dialog.innerText()).toBe(terms);
  await expect(confirm).toBeFocused();
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  await expect(getQuote).toBeDisabled();
  await amount.fill("57.75");
  await expect(getQuote).toBeEnabled();
  expect(requests.every(({ method }) => method === "GET")).toBe(true);
});
