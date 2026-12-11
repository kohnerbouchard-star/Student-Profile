import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";

const newsPath = "/players/me/world/news";
const dashboardPath = "/players/me/game/dashboard";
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
const firstPage = [latest, ...Array.from({ length: 48 }, (_, index) => ({
  ...bulletin("9", `Classroom shipping update ${index + 1}`),
  id: `mnb_${(index + 1).toString(16).padStart(64, "0")}`,
})), policy];
const olderCursor = `v2.42.${policy.id}`;

function response(items, nextCursor = null, limit = 50) {
  return { json: { ok: true, generatedAt: instant, availability: "available", page: { limit, returned: items.length, nextCursor }, items } };
}

const unavailable = { status: 503, json: { error: { code: "fixture_unavailable", retryable: true } } };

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

async function mountNews(page, baseURL, project, { route = "news", dashboardNews = [], read }) {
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
      capabilities: { routes: { dashboard: true, news: true }, actions: {} },
      endpoints: [["bootstrap", "/players/me"], ["dashboard", dashboardPath], ["news", newsPath], ["countries", "/players/me/world/countries"]]
        .map(([key, pathTemplate]) => ({ key, operations: [{ method: "GET", pathTemplate }] })),
    });
    if (path === dashboardPath) return json({ gameSession, me: player, public: { market: { stocks: [], news: dashboardNews } } });
    if (path === "/players/me/world/countries") return json({ items: [] });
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
