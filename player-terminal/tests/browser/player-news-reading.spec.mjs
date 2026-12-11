import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";

const newsPath = "/players/me/world/news";
const dashboardPath = "/players/me/game/dashboard";
const countriesPath = "/players/me/world/countries";
const marketPath = "/players/me/stocks/assets";
const proxy = "/functions/v1/player-web-session-api/proxy";
const expiry = "2099-08-28T03:00:00.000Z";
const instant = "2026-12-11T10:15:18.123456Z";
const bulletin = (sequence, headline, category = "finance", explanation = "Public information from the classroom bulletin.") => ({
  id: `mnb_${sequence.repeat(64)}`, headline, category, explanation,
  scope: "global", publishedAt: instant, createdAt: instant, impact: { magnitude: 0.25, confidence: 0.5 },
});
const latest = bulletin("a", "Harbour deliveries resume");
const policy = bulletin("b", "Manufacturing plans · 교실 생산 계획", "policy",
  "Review the next delivery window and report revised classroom demand.\n교실 생산 계획은 다음 물류 일정과 함께 확인하세요.");
const older = bulletin("c", "Older shipping notice");
const linked = bulletin("d", "Northreach warehouse briefing", "sector",
  "The original classroom briefing identifies the food storage bottleneck.\n이번 공지는 창고 정리와 다음 보급 시기를 설명합니다.");
const missing = bulletin("e", "Previously published briefing");
const retired = bulletin("f", "Retired class bulletin");
const replacement = bulletin("0", "New class market briefing", "policy");
const olderPolicy = bulletin("8", "Earlier classroom policy briefing", "policy");
const countryStory = { ...bulletin("1", "Northreach artisan supply report", "country"), scope: "country", targetKey: "NORTHREACH" };
const tickerStory = { ...bulletin("2", "Arcfield delivery and financing update"), scope: "ticker", targetKey: "ARC.B" };
const missingTickerStory = { ...bulletin("3", "Earlier market announcement"), scope: "ticker", targetKey: "LAST" };
const laterCountryStory = { ...countryStory, id: `mnb_${"4".repeat(64)}`, headline: "Later Northreach freight report" };
const countryRecord = {
  id: "NORTHREACH", countryCode: "NORTHREACH", countryName: "Northreach Assembly",
  capitalName: "Frostwharf", currencyCode: "NRC", flagUrl: null, map: { region: null, color: "cyan" },
  availability: "available", isPlayerCountry: false,
  economy: {
    sequence: 17, effectiveAt: instant, gdpGrowthRate: 0.0125, inflationRate: 0.025, unemploymentRate: 0.041,
    interestRate: 0.012, consumerConfidenceIndex: 1.02, businessConfidenceIndex: 1.05, exchangeRateIndex: 1.01,
    marketRiskIndex: 0.93, politicalStabilityIndex: 1.45,
  },
};
const otherCountry = { ...countryRecord, id: "SOLVEND", countryCode: "SOLVEND", countryName: "Solvend", currencyCode: "SLV" };
const instrument = {
  ticker: "ARC.B", assetId: "ARC.B", companyName: "Arcfield Foundry · 아크필드 주조소", sector: "Industrial",
  countryCode: "NORTHREACH", listingCurrencyCode: "NRC", currentPrice: 42.125, currentPriceDecimal: "42.1250",
  previousClose: 41.875, changePct: 0.5969, openPrice: 42, dayHigh: 43, dayLow: 41.875,
  volume: 231, currentVolatility: 0.01, longRunVolatility: 0.02, marketCap: null,
  description: "An independently listed maker of classroom manufacturing equipment.", isWatchlisted: false,
};
const otherInstrument = { ...instrument, assetId: "AURA", ticker: "AURA", companyName: "Aurora Shipping" };
const instrumentSnapshot = "2026-12-11T10:16:18.000Z";
const observedPriceTime = "2026-12-11T10:10:00.000Z";
const firstPage = [latest, ...Array.from({ length: 48 }, (_, index) => ({
  ...bulletin("9", `Classroom shipping update ${index + 1}`),
  id: `mnb_${(index + 1).toString(16).padStart(64, "0")}`,
})), policy];
const olderCursor = `v2.42.${policy.id}`;

function response(items, nextCursor = null, limit = 50) {
  return { json: { ok: true, generatedAt: instant, availability: "available", page: { limit, returned: items.length, nextCursor }, items } };
}

const unavailable = { status: 503, json: { error: { code: "fixture_unavailable", retryable: true } } };
const countryResponse = { json: { ok: true, availability: "available", generatedAt: instant, country: countryRecord } };

function instrumentResponse(limit) {
  return {
    json: { ok: true, availability: "available", generatedAt: instrumentSnapshot, tickIndex: 42, asset: instrument,
      historyLimit: limit, historyReturned: 1, history: [{
        tickIndex: 42, createdAt: observedPriceTime, price: 41.875, priceDecimal: "41.8750",
        previousPrice: 41.75, changePct: 0.2994, volume: 231, resolution: "5m",
      }] },
  };
}

function hold() {
  const started = Promise.withResolvers();
  const released = Promise.withResolvers();
  const finished = Promise.withResolvers();
  return {
    started, released, finished,
    async reply(value) {
      started.resolve();
      await released.promise;
      return { ...value, finished: finished.resolve };
    },
  };
}

async function mountNews(page, baseURL, project, { route = "news", dashboardNews = [], read, related = {} }) {
  await page.setViewportSize(project.includes("mobile") ? { width: 320, height: 568 } : { width: 1024, height: 540 });
  const requests = [];
  const cookie = (scope) => `v1.news-reading-${scope}.http-only-fixture`;
  const classState = (scope) => ({
    gameSession: { name: scope === "original" ? "Harbour planning class" : "Replacement planning class", status: "active" },
    player: { playerIdentifier: scope === "original" ? "CARD-42" : "CARD-84", displayName: scope === "original" ? "Harbour Planner" : "Coastal Planner", status: "active", currencyCode: "ECO" },
  });
  const snapshot = (scope) => ({
    authenticated: true, sessionExpiresAt: expiry, absoluteExpiresAt: expiry, storedAt: new Date().toISOString(),
    csrfToken: (scope === "original" ? "N" : "R").repeat(43), ...classState(scope),
  });
  let scope = "original";
  await page.route("**/*", (route) => new URL(route.request().url()).origin === baseURL ? route.continue() : route.abort());
  const setCookie = () => page.context().addCookies([{
    name: "econovaria_player_session", value: cookie(scope), httpOnly: true, sameSite: "Strict", url: baseURL,
  }]);
  await setCookie();
  await page.addInitScript((session) => sessionStorage.setItem("econovaria.player.auth.v1", JSON.stringify(session)), snapshot(scope));
  const runtime = await readFile(new URL("../../../frontend/src/core/runtime-config.js", import.meta.url), "utf8");
  await page.route("**/frontend/src/core/runtime-config.js", (route) => route.fulfill({ contentType: "application/javascript", body: runtime }));
  await page.route("**/runtime-config.env.js", (route) => route.fulfill({
    contentType: "application/javascript",
    body: `window.__ECONOVARIA_RUNTIME_CONFIG__ = ${JSON.stringify({
      environment: "development", projectRef: "localdevelopment0000", supabaseUrl: baseURL,
      supabasePublishableKey: "sb_publishable_news_reading_fixture",
    })};`,
  }));
  await page.route("**/functions/v1/player-web-session-api/proxy/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.slice(proxy.length);
    const requestScope = scope;
    const { player, gameSession } = classState(requestScope);
    const headers = await request.allHeaders();
    expect(headers.authorization).toBeUndefined();
    expect(headers["x-player-session-token"]).toBeUndefined();
    expect(request.method()).toBe("GET");
    requests.push({ scope: requestScope, path, query: Object.fromEntries(url.searchParams) });
    const json = (body) => route.fulfill({ json: body });
    if (path === "/players/me") return json({ ok: true, player, gameSession, session: { status: "active", expiresAt: expiry }, balances: [] });
    if (path === "/players/me/capabilities") return json({
      ok: true, schemaVersion: 1, manifestVersion: "news-reading-fixture", service: "classroom-api", servingService: "player-api",
      capabilities: { routes: { dashboard: true, news: true, ...(related.market ? { market: true } : {}) }, actions: {} },
      endpoints: [["bootstrap", "/players/me"], ["dashboard", dashboardPath], ["news", newsPath], ["countries", countriesPath],
        ...(related.country ? [["country", `${countriesPath}/:countryCode`]] : []),
        ...(related.market ? [["market", marketPath]] : []),
        ...(related.ticker ? [["marketAsset", `${marketPath}/:ticker`]] : [])]
        .map(([key, pathTemplate]) => ({ key, operations: [{ method: "GET", pathTemplate }] })),
    });
    if (path === dashboardPath) return json({ gameSession, me: player, public: { market: { stocks: [], news: dashboardNews } } });
    if (path === countriesPath) return json({ ok: true, availability: "available", generatedAt: instant, items: related.countries || [] });
    if (path === marketPath && related.market) return json({
      ok: true, availability: "available", generatedAt: instant, tickIndex: 42, sectors: ["Industrial"], assets: [otherInstrument],
      pagination: { limit: 100, offset: 0, returned: 1, hasMore: false, nextOffset: null }, emptyState: null,
    });
    if ((path.startsWith(`${countriesPath}/`) && related.country) || (path.startsWith(`${marketPath}/`) && related.ticker)) {
      if (page.context().browser()?.browserType().name() !== "webkit") expect(headers.cookie).toContain(cookie(requestScope));
      const reference = path.slice(path.lastIndexOf("/") + 1);
      const params = [...url.searchParams.keys()];
      const isCountry = path.startsWith(`${countriesPath}/`);
      expect(params).toEqual(isCountry ? [] : ["historyLimit"]);
      const result = isCountry ? await related.country(reference, requestScope)
        : await related.ticker(reference, Number(url.searchParams.get("historyLimit")), requestScope);
      const { finished, ...reply } = result;
      try { return await route.fulfill(reply); } catch { return; } finally { finished?.(); }
    }
    if (path === newsPath) {
      if (page.context().browser()?.browserType().name() !== "webkit") expect(headers.cookie).toContain(cookie(requestScope));
      const bulletinRef = url.searchParams.get("bulletinRef");
      const cursor = url.searchParams.get("cursor");
      const category = url.searchParams.get("category");
      if (bulletinRef) expect([...url.searchParams.keys()]).toEqual(["bulletinRef"]);
      else {
        expect(url.searchParams.get("limit")).toBe("50");
        expect([...url.searchParams.keys()].sort()).toEqual(category ? ["category", "cursor", "limit"] : cursor ? ["cursor", "limit"] : ["limit"]);
      }
      const { finished, ...reply } = await read({ bulletinRef, cursor, category, scope: requestScope });
      try { return await route.fulfill(reply); } catch { return; } finally { finished?.(); }
    }
    return route.fulfill({ status: 404, json: {} });
  });
  await page.goto(`/?api=1#${route}`);
  return {
    requests,
    async handoff() {
      scope = "replacement";
      await setCookie();
      await page.evaluate((session) => {
        sessionStorage.setItem("econovaria.player.auth.v1", JSON.stringify(session));
        dispatchEvent(new CustomEvent("econovaria:player-session-ready", { detail: session }));
      }, snapshot(scope));
    },
  };
}

function newsView(page) {
  const pageView = page.locator('[data-page="news"]');
  const feed = pageView.getByRole("region", { name: "News feed" });
  const detail = pageView.locator("#news-story");
  return { pageView, feed, detail,
    row: (item) => feed.locator(`[data-player-news-select="${item.id}"]`),
    heading: detail.locator("#news-story-heading"),
    olderButton: feed.locator('[data-player-action="load-older-news"]'),
  };
}

async function capture(page, element, testInfo, name) {
  await element.evaluate((node) => node.scrollIntoView({ block: "center", behavior: "instant" }));
  await expect(element).toBeInViewport();
  const width = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
  expect(width[0]).toBe(width[1]);
  await page.screenshot({ path: testInfo.outputPath(name), animations: "disabled", scale: "css" });
}

async function expectRelatedPane(dialog, testInfo) {
  const geometry = await dialog.evaluate((element) => {
    const { top, left, right, bottom } = element.getBoundingClientRect();
    const swatch = document.createElement("canvas");
    const context = swatch.getContext("2d");
    context.fillStyle = getComputedStyle(element).backgroundColor;
    context.fillRect(0, 0, 1, 1);
    const alpha = context.getImageData(0, 0, 1, 1).data[3];
    return { top, left, right, bottom, alpha, width: innerWidth, height: innerHeight };
  });
  expect(geometry.alpha).toBe(255);
  expect(geometry.right).toBeCloseTo(geometry.width, 0);
  expect(geometry.bottom).toBeCloseTo(geometry.height, 0);
  if (testInfo.project.name.includes("mobile")) {
    expect(geometry.left).toBeCloseTo(0, 0);
    expect(geometry.top).toBeGreaterThan(0);
  } else {
    expect(geometry.left).toBeGreaterThan(0);
    expect(geometry.top).toBeCloseTo(0, 0);
  }
  await expect(dialog.getByRole("button", { name: "Close", exact: true }).first()).toBeInViewport({ ratio: 1 });
  const metricsFit = await dialog.locator(".player-terminal-country-indicators > span").evaluateAll((cards) =>
    cards.length > 0 && cards.every((card) => {
      const bounds = card.getBoundingClientRect();
      const range = document.createRange();
      return [...card.querySelectorAll("small, strong")].every((text) => {
        range.selectNodeContents(text);
        return [...range.getClientRects()].every((rect) => rect.left >= bounds.left - 1 && rect.right <= bounds.right + 1);
      });
    }));
  expect(metricsFit).toBe(true);
}

async function expireFeedCache(page) {
  await page.clock.setFixedTime(await page.evaluate(() => Date.now()) + 31_000);
}

test("News keeps the open article and feed controls through older-page recovery", async ({ page, baseURL }, testInfo) => {
  let failPage = true;
  const pagination = hold();
  const { requests } = await mountNews(page, baseURL, testInfo.project.name, {
    read: ({ cursor }) => {
      if (!cursor) return response(firstPage, olderCursor);
      expect(cursor).toBe(olderCursor);
      return failPage ? pagination.reply(unavailable) : response([older]);
    },
  });
  const { feed, detail, heading, row, olderButton } = newsView(page);
  await expect(row(latest)).toBeVisible();
  await row(policy).press("Enter");
  await expect(heading).toHaveText(policy.headline);
  await expect(row(policy)).toHaveAttribute("aria-current", "true");
  await expect(detail.locator(".player-terminal-news-lead")).toHaveJSProperty("textContent", policy.explanation);
  await expect(feed.getByText("Categories reflect the stories loaded so far.")).toBeVisible();
  expect(requests.filter(({ path }) => path === newsPath)).toHaveLength(1);
  const rowFits = await feed.locator("[data-player-news-select]").evaluateAll((items) =>
    items.every((item) => {
      const rowBounds = item.getBoundingClientRect();
      const title = item.querySelector("strong").getBoundingClientRect();
      const summary = item.querySelector(".player-terminal-news-row-summary").getBoundingClientRect();
      return title.width >= 100 && summary.bottom <= rowBounds.bottom;
    }));
  expect(rowFits).toBe(true);
  await capture(page, heading, testInfo, "news-feed-selected.png");
  const scrollRegion = feed.locator("[data-player-news-feed-scroll]");
  await row(firstPage[25]).scrollIntoViewIfNeeded();
  const savedPosition = await scrollRegion.evaluate((element) => element.scrollTop);
  expect(savedPosition).toBeGreaterThan(250);
  const home = page.getByRole("button", { name: "Home", exact: true }).first();
  await home.focus();
  expect(await scrollRegion.evaluate((element) => element.scrollTop)).toBeCloseTo(savedPosition, 0);
  await home.press("Enter");
  await expect(page).toHaveURL(/#dashboard$/);
  await page.goBack();
  await expect(heading).toHaveText(policy.headline);
  await expect.poll(() => scrollRegion.evaluate((element) => element.scrollTop)).toBeCloseTo(savedPosition, 0);

  try {
    await olderButton.press("Enter");
    await pagination.started.promise;
    await expect(feed.getByRole("status")).toHaveText("Loading older stories…");
    await expect(olderButton).toHaveAttribute("aria-disabled", "true");
    await expect(heading).toHaveText(policy.headline);
    pagination.released.resolve();
    await expect(feed.getByRole("status")).toHaveText("Older stories couldn’t load.");
    await expect(olderButton).toHaveAccessibleName("Retry loading older stories");
    await expect(olderButton).toBeFocused();
    await expect(row(older)).toHaveCount(0);
    await capture(page, olderButton, testInfo, "news-older-retry.png");

    failPage = false;
    await olderButton.press("Enter");
    await expect(row(older)).toBeAttached();
    await expect(row(policy)).toHaveAttribute("aria-current", "true");
    await expect(heading).toHaveText(policy.headline);
    await expect(feed.getByText("You’ve reached the oldest available stories.")).toBeVisible();
    await expect(olderButton).toHaveCount(0);
    expect(requests.filter(({ query }) => query.cursor).every(({ query }) => query.cursor === olderCursor)).toBe(true);
    await capture(page, feed.getByText("You’ve reached the oldest available stories."), testInfo, "news-older-exhausted.png");
  } finally {
    pagination.released.resolve();
  }
});

test("Dashboard opens an out-of-feed bulletin and recovers its own failed lookup", async ({ page, baseURL }, testInfo) => {
  const target = hold();
  let failTarget = true;
  const { requests } = await mountNews(page, baseURL, testInfo.project.name, {
    route: "dashboard", dashboardNews: [linked, missing],
    read: ({ bulletinRef }) => {
      if (!bulletinRef) return response([latest, policy]);
      if (bulletinRef === missing.id) return response([], null, 1);
      expect(bulletinRef).toBe(linked.id);
      return failTarget ? target.reply(unavailable) : response([linked], null, 1);
    },
  });
  const dashboard = page.locator('[data-page="dashboard"]');
  const open = (item) => dashboard.locator(`[data-player-news-link="${item.id}"]`).first();
  const { feed, detail, heading, row } = newsView(page);
  try {
    await expect(open(linked)).toBeEnabled();
    await open(linked).press("Enter");
    await target.started.promise;
    await expect(heading).toHaveText("Loading linked story");
    await expect(detail).not.toContainText(latest.headline);
    target.released.resolve();
    await expect(heading).toHaveText("Linked story couldn’t load");
    const retry = detail.getByRole("button", { name: "Retry this story" });
    await expect(retry).toBeVisible();
    await capture(page, retry, testInfo, "news-linked-retry.png");

    failTarget = false;
    await retry.press("Enter");
    await expect(heading).toHaveText(linked.headline);
    await expect(heading).toBeFocused();
    await expect(heading).toBeInViewport();
    await expect(detail.locator(".player-terminal-news-lead")).toHaveJSProperty("textContent", linked.explanation);
    await expect(row(linked)).toHaveCount(0);
    await expect(feed.getByRole("button", { name: "Sector", exact: true })).toHaveCount(0);
    await expect(row(latest)).toBeVisible();
    await capture(page, heading, testInfo, "news-linked-detail.png");

    await page.goBack();
    await expect(dashboard).toBeVisible();
    await expect(open(missing)).toBeEnabled();
    await open(missing).press("Enter");
    await expect(heading).toHaveText("Linked story unavailable");
    await expect(detail).not.toContainText(latest.headline);
    await expect(detail).not.toContainText(linked.headline);
    await expect(row(latest)).toBeVisible();
    expect(requests.some(({ query }) => query.bulletinRef === linked.id)).toBe(true);
    expect(requests.some(({ query }) => query.bulletinRef === missing.id)).toBe(true);
  } finally {
    target.released.resolve();
  }
});

test("News recovers the feed independently of a readable linked story", async ({ page, baseURL }, testInfo) => {
  let feedStage = "dashboard";
  await mountNews(page, baseURL, testInfo.project.name, {
    route: "dashboard", dashboardNews: [linked],
    read: ({ bulletinRef }) => {
      if (!bulletinRef) {
        if (feedStage === "dashboard") return response([latest]);
        return feedStage === "unavailable" ? unavailable : response([]);
      }
      expect(bulletinRef).toBe(linked.id);
      return response([linked], null, 1);
    },
  });
  const open = page.locator(`[data-page="dashboard"] [data-player-news-link="${linked.id}"]`).first();
  await expect(open).toBeEnabled();
  feedStage = "unavailable";
  await expireFeedCache(page);
  await open.press("Enter");
  const { feed, heading, detail } = newsView(page);
  await expect(heading).toHaveText(linked.headline);
  await expect(feed.getByRole("status")).toHaveText("The news feed couldn’t load.");
  const retryFeed = feed.getByRole("button", { name: "Retry news feed" });
  await expect(retryFeed).toBeEnabled();
  await expect(detail.getByRole("button", { name: "Retry this story" })).toHaveCount(0);
  await capture(page, retryFeed, testInfo, "news-feed-unavailable.png");
  feedStage = "recovered";
  await retryFeed.press("Enter");
  await expect(feed.getByText("No active intelligence", { exact: true })).toBeVisible();
  await expect(feed.getByText("You’ve reached the oldest available stories.")).toHaveCount(0);
  await expect(feed.getByRole("heading", { name: "News feed" })).toBeFocused();
  await expect(heading).toHaveText(linked.headline);
  await expect(feed.locator(`[data-player-news-select="${linked.id}"]`)).toHaveCount(0);
  await expect(retryFeed).toHaveCount(0);
});

test("News scopes held continuation reads to the current filter and session", async ({ page, baseURL }, testInfo) => {
  const filterRead = hold();
  const currentFilterRead = hold();
  const sessionRead = hold();
  let continuation = filterRead;
  const fixture = await mountNews(page, baseURL, testInfo.project.name, {
    read: ({ cursor, category, scope }) => {
      if (scope === "replacement") {
        expect(cursor).toBeNull();
        return response([replacement]);
      }
      if (!cursor) return response(firstPage, olderCursor);
      expect(cursor).toBe(olderCursor);
      expect(category).toBe(continuation === currentFilterRead ? "policy" : null);
      return continuation.reply(response([continuation === currentFilterRead ? olderPolicy : retired]));
    },
  });
  const { feed, heading, row, olderButton } = newsView(page);
  await expect(row(latest)).toBeVisible();
  try {
    await olderButton.press("Enter");
    await filterRead.started.promise;
    await feed.getByRole("button", { name: "Policy", exact: true }).press("Enter");
    await expect(heading).toHaveText(policy.headline);
    filterRead.released.resolve();
    await filterRead.finished.promise;
    await expect(row(retired)).toHaveCount(0);
    await expect(feed.getByRole("button", { name: "Policy", exact: true })).toHaveAttribute("aria-pressed", "true");

    continuation = currentFilterRead;
    await olderButton.press("Enter");
    await currentFilterRead.started.promise;
    const profileControl = page.getByRole("button", { name: "Open player profile", exact: true });
    await profileControl.focus();
    await expect(profileControl).toBeFocused();
    currentFilterRead.released.resolve();
    await expect(row(olderPolicy)).toBeAttached();
    await expect(profileControl).toBeFocused();
    await expect(heading).toHaveText(policy.headline);
    expect(fixture.requests.some(({ path, query }) => path === newsPath && query.category === "policy" && query.cursor === olderCursor)).toBe(true);

    await feed.getByRole("button", { name: "All", exact: true }).press("Enter");
    continuation = sessionRead;
    await olderButton.press("Enter");
    await sessionRead.started.promise;
    await fixture.handoff();
    await expect(row(replacement)).toBeVisible();
    sessionRead.released.resolve();
    await sessionRead.finished.promise;
    await expect(heading).toHaveText(replacement.headline);
    await expect(row(latest)).toHaveCount(0);
    await expect(row(retired)).toHaveCount(0);
    await expect(olderButton).toHaveCount(0);
    await expect(page).toHaveURL(/#news$/);
    expect(fixture.requests.filter(({ scope, path }) => scope === "replacement" && path === newsPath).every(({ query }) => !query.cursor)).toBe(true);
    await capture(page, heading, testInfo, "news-replacement-class.png");
  } finally {
    filterRead.released.resolve();
    currentFilterRead.released.resolve();
    sessionRead.released.resolve();
  }
});

test("News opens an out-of-list country and returns to the original article control", async ({ page, baseURL }, testInfo) => {
  const waiting = hold();
  let failRead = true;
  const { requests } = await mountNews(page, baseURL, testInfo.project.name, {
    read: () => response([latest, countryStory]),
    related: {
      countries: [otherCountry],
      country: (code) => {
        expect(code).toBe("NORTHREACH");
        return failRead ? unavailable : waiting.reply(countryResponse);
      },
    },
  });
  const { detail, heading, row } = newsView(page);
  await row(countryStory).press("Enter");
  const action = detail.getByRole("button", { name: "Open NORTHREACH country details" });
  await expect(action).toBeEnabled();
  expect(requests.some(({ path }) => path.startsWith(`${countriesPath}/`))).toBe(false);
  await action.press("Enter");
  const retry = detail.getByRole("button", { name: "Retry NORTHREACH country details" });
  await expect(retry).toBeEnabled();
  await expect(detail.getByRole("status")).toHaveText("Country details couldn’t load.");
  await expect(heading).toHaveText(countryStory.headline);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await capture(page, retry, testInfo, "news-related-country-retry.png");

  try {
    failRead = false;
    await retry.press("Enter");
    await waiting.started.promise;
    await expect(action).toBeDisabled();
    await expect(detail.getByRole("status")).toHaveText("Loading country details…");
    const oldTop = await page.evaluate(() => scrollY);
    waiting.released.resolve();
    const dialog = page.getByRole("dialog", { name: countryRecord.countryName });
    await expect(dialog).toBeVisible();
    await expectRelatedPane(dialog, testInfo);
    await expect(dialog).toContainText(countryRecord.capitalName);
    await expect(dialog.locator("time")).toHaveAttribute("datetime", instant);
    const exchange = dialog.getByText(/^Exchange rate index$/i).locator("..");
    await expect(exchange).toContainText("1.01");
    await expect(exchange).not.toContainText("%");
    await expect(dialog).not.toContainText(/0\.0 INDEX|No listed assets/);
    await expect(dialog).not.toContainText("Solvend");
    await expect(page).toHaveURL(/#news$/);
    await capture(page, dialog.getByRole("heading", { name: countryRecord.countryName, exact: true }), testInfo, "news-related-country-detail.png");
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(action).toBeFocused();
    await expect(action).toBeInViewport();
    await expect(heading).toHaveText(countryStory.headline);
    await expect(row(countryStory)).toHaveAttribute("aria-current", "true");
    await expect.poll(() => page.evaluate(() => scrollY)).toBeCloseTo(oldTop, 0);
    expect(requests.filter(({ path }) => path.startsWith(`${countriesPath}/`)).every(({ path, query }) =>
      path === `${countriesPath}/NORTHREACH` && !Object.keys(query).length)).toBe(true);
  } finally {
    waiting.released.resolve();
  }
});

test("News inspects the exact out-of-list ticker and reports a missing instrument inline", async ({ page, baseURL }, testInfo) => {
  const { requests } = await mountNews(page, baseURL, testInfo.project.name, {
    read: () => response([tickerStory, missingTickerStory]),
    related: {
      market: true,
      ticker: (ticker, limit) => {
        expect(limit).toBe(8);
        if (ticker === "LAST") return { status: 404, json: { error: { code: "player_stock_asset_not_found", retryable: false } } };
        expect(ticker).toBe(instrument.ticker);
        return instrumentResponse(limit);
      },
    },
  });
  const { detail, heading, row } = newsView(page);
  await expect(heading).toHaveText(tickerStory.headline);
  const action = detail.getByRole("button", { name: "Open ARC.B market details" });
  await expect(action).toBeEnabled();
  expect(requests.some(({ path }) => path.startsWith(`${marketPath}/`))).toBe(false);
  await action.evaluate((button) => button.scrollIntoView({ block: "center", behavior: "instant" }));
  if (testInfo.project.name.includes("mobile")) await action.tap();
  else await action.press("Enter");
  const dialog = page.getByRole("dialog", { name: instrument.companyName });
  await expect(dialog).toBeVisible();
  await expectRelatedPane(dialog, testInfo);
  await expect(dialog).toContainText(instrument.ticker);
  await expect(dialog).toContainText(/42\.125/);
  await expect(dialog).toContainText("NRC");
  await expect(dialog.locator("time").first()).toHaveAttribute("datetime", instrumentSnapshot);
  await expect(dialog.locator("time").last()).toHaveAttribute("datetime", observedPriceTime);
  const observation = dialog.getByRole("listitem");
  await expect(observation).toHaveCount(1);
  await expect(observation).toContainText("NRC 41.875");
  await expect(dialog).not.toContainText(otherInstrument.companyName);
  await expect(page).toHaveURL(/#news$/);
  await capture(page, dialog.getByRole("heading", { name: instrument.companyName, exact: true }), testInfo, "news-related-ticker-detail.png");
  await dialog.getByRole("button", { name: "Close", exact: true }).first().press("Enter");
  await expect(dialog).toHaveCount(0);
  await expect(action).toBeFocused();
  await expect(action).toBeInViewport();
  await expect(heading).toHaveText(tickerStory.headline);
  await expect(row(tickerStory)).toHaveAttribute("aria-current", "true");

  await row(missingTickerStory).press("Enter");
  const missingAction = detail.getByRole("button", { name: "Open LAST market details" });
  await missingAction.press("Enter");
  await expect(detail.getByRole("status")).toHaveText("Market details aren’t available here.");
  await expect(missingAction).toBeDisabled();
  await expect(heading).toHaveText(missingTickerStory.headline);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await capture(page, missingAction, testInfo, "news-related-ticker-unavailable.png");
  expect(requests.filter(({ path }) => path.startsWith(`${marketPath}/`)).map(({ path }) => path))
    .toEqual([`${marketPath}/ARC.B`, `${marketPath}/LAST`]);
});

test("News requires exact detail capabilities and distinguishes missing from undeclared references", async ({ page, baseURL }, testInfo) => {
  const { requests } = await mountNews(page, baseURL, testInfo.project.name, {
    read: () => response([countryStory, tickerStory, latest]),
    related: { market: true, countries: [otherCountry] },
  });
  const { detail, heading, row } = newsView(page);
  await expect(heading).toHaveText(countryStory.headline);
  await expect(detail.getByText("NORTHREACH · Country details aren’t available here")).toBeVisible();
  await expect(detail.locator("[data-player-news-country]")).toHaveCount(0);
  await row(tickerStory).press("Enter");
  await expect(detail.getByText("ARC.B · Not in the loaded Market page")).toBeVisible();
  await expect(detail.locator("[data-player-news-ticker]")).toHaveCount(0);
  await row(latest).press("Enter");
  await expect(detail.getByText("None listed", { exact: true })).toHaveCount(2);
  expect(requests.some(({ path }) => path.startsWith(`${countriesPath}/`) || path.startsWith(`${marketPath}/`))).toBe(false);
});

test("News retires a held entity read when the article changes", async ({ page, baseURL }, testInfo) => {
  const waiting = hold();
  const { requests } = await mountNews(page, baseURL, testInfo.project.name, {
    read: () => response([countryStory, laterCountryStory]),
    related: { countries: [otherCountry], country: (code) => {
      expect(code).toBe("NORTHREACH");
      return waiting.reply(countryResponse);
    } },
  });
  const { detail, heading, row } = newsView(page);
  await expect(heading).toHaveText(countryStory.headline);
  const action = detail.getByRole("button", { name: "Open NORTHREACH country details" });
  try {
    await action.press("Enter");
    await waiting.started.promise;
    await expect(action).toBeDisabled();
    await row(laterCountryStory).press("Enter");
    await expect(heading).toHaveText(laterCountryStory.headline);
    await expect(action).toBeEnabled();
    waiting.released.resolve();
    await waiting.finished.promise;
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(heading).toHaveText(laterCountryStory.headline);
    expect(requests.filter(({ path }) => path === `${countriesPath}/NORTHREACH`)).toHaveLength(1);
  } finally {
    waiting.released.resolve();
  }
});
