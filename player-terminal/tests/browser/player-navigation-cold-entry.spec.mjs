import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";

for (const route of ["news", "loans"]) test(`${route} opens cold with its related data`, async ({ page }) => {
  await page.goto("/src/api/resource-plan.js");
  const calls = await page.evaluate(async (route) => {
    const { PlayerApi } = await import("/src/api/player-api.js");
    const { previewData } = await import("/src/data/preview-data.js");
    const { renderNewsPage } = await import("/src/pages/news-page.js");
    const { renderLoansPage } = await import("/src/pages/loans-page.js");
    const calls = [];
    const api = new PlayerApi({ usePreviewData: false, authenticated: true, apiCall: async ({ endpointKey }) => {
      calls.push(endpointKey);
      const model = structuredClone(previewData[endpointKey]);
      if (endpointKey === "business") { model.configured = true; model.company.id = "biz_fixture"; }
      if (endpointKey === "loans") model.offers[0].borrowerType = "business";
      return model;
    }});
    const result = await api.loadRoute(route);
    const data = { ...previewData, ...result.data };
    document.body.innerHTML = route === "news" ? renderNewsPage(data, {}) : renderLoansPage(data, {});
    if (route === "news") {
      data.news.categories.push("Empty");
      document.body.innerHTML = renderNewsPage(data, {});
      document.body.addEventListener("click", (event) => {
        const category = event.target.closest("[data-player-news-category]")?.dataset.playerNewsCategory;
        if (category) document.body.innerHTML = renderNewsPage(data, { newsCategory: category });
      });
    }
    return calls;
  }, route);
  if (route === "news") {
    expect(calls).toEqual(expect.arrayContaining(["news", "countries", "market"]));
    await page.locator('[data-player-news-category="Empty"]').click();
    await expect(page.getByText("No stories in this category", { exact: true })).toBeVisible();
    await expect(page.locator(".player-terminal-news-detail h3")).toHaveCount(0);
    await page.locator('[data-player-news-category="All"]').click();
    await expect(page.locator(".player-terminal-news-detail h3")).toHaveCount(1);
    await page.locator('[data-player-news-category="Empty"]').click();
    await expect(page.locator(".player-terminal-news-analysis")).toHaveCount(0);
  } else {
    expect(calls).toEqual(expect.arrayContaining(["loans", "banking", "business"]));
    await page.getByText("Apply for this offer", { exact: true }).click();
    await expect(page.locator('input[name="businessKey"]')).toHaveValue("biz_fixture");
    await expect(page.getByRole("button", { name: "Submit application" })).toBeEnabled();
  }
});

test("News shows the actual publication time in the list and selected bulletin", async ({ page, baseURL }, testInfo) => {
  const viewport = testInfo.project.name.includes("mobile") ? { width: 320, height: 568 } : { width: 1024, height: 540 };
  await page.setViewportSize(viewport);
  await page.route("**/*", (route) => new URL(route.request().url()).origin === baseURL ? route.continue() : route.abort());
  const gameSession = { name: "Publication timing fixture", status: "active" };
  const player = { playerIdentifier: "NEWS-42", displayName: "News fixture Player", currencyCode: "ECO", status: "active" };
  const expiresAt = "2099-08-28T03:00:00.000Z";
  const runtimeConfig = await readFile(new URL("../../../frontend/src/core/runtime-config.js", import.meta.url), "utf8");
  await page.route("**/frontend/src/core/runtime-config.js", (route) => route.fulfill({ contentType: "application/javascript", body: runtimeConfig }));
  await page.route("**/runtime-config.env.js", (route) => route.fulfill({
    contentType: "application/javascript",
    body: `window.__ECONOVARIA_RUNTIME_CONFIG__ = ${JSON.stringify({
      environment: "development", projectRef: "localdevelopment0000", supabaseUrl: baseURL,
      supabasePublishableKey: "sb_publishable_player_news_publication_fixture",
    })};`,
  }));
  await page.context().addCookies([{
    name: "econovaria_player_session", value: "v1.news-publication-fixture.http-only-envelope", url: baseURL, httpOnly: true, sameSite: "Strict",
  }]);
  await page.addInitScript((session) => sessionStorage.setItem("econovaria.player.auth.v1", JSON.stringify(session)), {
    authenticated: true, sessionExpiresAt: expiresAt, absoluteExpiresAt: expiresAt,
    csrfToken: "N".repeat(43), gameSession, player, storedAt: new Date().toISOString(),
  });

  const headline = "Classroom trade bulletin · 교실 무역 소식";
  const publishedAt = "2026-12-10T11:03:05.123456Z";
  const legacyAt = "2026-11-09T04:18:03+09:00";
  const ids = ["a", "b", "c"].map((digit) => `mnb_${digit.repeat(64)}`);
  const privateId = "00000000-0000-4000-8000-000000000091";
  const endpoints = [
    ["bootstrap", "/players/me"], ["dashboard", "/players/me/game/dashboard"], ["news", "/players/me/world/news"],
    ["countries", "/players/me/world/countries"],
  ].map(([key, pathTemplate]) => ({ key, operations: [{ method: "GET", pathTemplate }] }));
  const bulletin = { category: "macro", explanation: "Classroom event notice", impact: {}, scope: "global" };
  await page.route("**/functions/v1/player-web-session-api/proxy/**", (route) => {
    const path = new URL(route.request().url()).pathname.split("/proxy")[1];
    const json = (body) => route.fulfill({ json: body });
    if (path === "/players/me") return json({ ok: true, player, gameSession, session: { status: "active", expiresAt }, balances: [] });
    if (path === "/players/me/capabilities") return json({
      ok: true, schemaVersion: 1, manifestVersion: "news-publication-fixture", servingService: "player-api", service: "classroom-api",
      capabilities: { routes: { dashboard: true, news: true }, actions: {} }, endpoints,
    });
    if (path === "/players/me/game/dashboard") return json({ gameSession, me: player });
    if (path === "/players/me/world/countries") return json({ items: [] });
    if (path === "/players/me/world/news") return json({ items: [
      { ...bulletin, id: ids[0], headline, publishedAt, createdAt: legacyAt, shockId: `story_market_news:${privateId}` },
      { ...bulletin, id: ids[1], headline: "Earlier classroom bulletin", createdAt: legacyAt },
      { ...bulletin, id: ids[2], headline: "Undated classroom bulletin", publishedAt: "not-a-date", updatedAt: publishedAt },
    ] });
    return route.fulfill({ status: 404, json: {} });
  });

  await page.goto("/?api=1#news");
  const [recorded, legacy] = await page.evaluate((times) => {
    const formatter = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
    return times.map((time) => formatter.format(new Date(time)));
  }, [publishedAt, legacyAt]);
  const news = page.locator('[data-page="news"]');
  const detail = news.locator(".player-terminal-news-detail");
  const rows = news.locator("[data-player-news-select]");
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(0)).toHaveAttribute("data-player-news-select", ids[0]);
  await expect(rows.nth(0).locator("small")).toHaveText(`Macro · ${recorded}`);
  await expect(rows.nth(1).locator("small")).toHaveText(`Macro · ${legacy}`);
  await expect(rows.nth(2).locator("small")).toHaveText("Macro · Publication time unavailable");
  await expect(detail.getByRole("heading", { name: headline })).toBeVisible();
  const publicationTime = detail.locator("header small");
  await expect(publicationTime).toHaveText(`Macro · ${recorded}`);
  await publicationTime.scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath("news-publication-time.png"), animations: "disabled" });
  await rows.nth(1).press("Enter");
  await expect(publicationTime).toHaveText(`Macro · ${legacy}`);
  await rows.nth(2).press("Enter");
  await expect(publicationTime).toHaveText("Macro · Publication time unavailable");
  await publicationTime.scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath("news-publication-time-unavailable.png"), animations: "disabled" });
  expect(await news.innerHTML()).not.toMatch(/00000000-0000-4000-8000-000000000091|story_market_news/u);
});
