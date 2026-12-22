import { readFile, writeFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";

const GAME = { name: "Dashboard action fixture class", status: "active" };
const PLAYER = { playerIdentifier: "CARD-42", displayName: "Dashboard fixture student", currencyCode: "ECO", status: "active" };
const EXPIRES = "2099-08-28T03:00:00.000Z";
const DATE = "2026-12-10T04:45:12.000Z";
const NEWS_ID = `mnb_${"a".repeat(64)}`;
const OTHER_NEWS = `mnb_${"b".repeat(64)}`;
const HEADLINE = "International classroom supply planning and production exchange · 교실 국제 보급 계획과 생산 소식";
const CONTRACT = "Classroom production report and market review · 교실 생산 보고서와 시장 검토";
const END = "최종 점검 · Closing review complete.";
const LONG = `Review the material supply schedule and compare the classroom planning records. 한국어 안내와 시장 전망을 함께 확인하세요. WorkshopMaterialPlanningReferenceWorkshopMaterialPlanningReference ${END}`;

async function mountDashboard(page, baseURL, { newsAvailable = true, route = "dashboard", contractMode = "active" } = {}) {
  const requests = [];
  await page.route("**/*", (route) => new URL(route.request().url()).origin === baseURL ? route.continue() : route.abort());
  await page.context().addCookies([{
    name: "econovaria_player_session", value: "v1.dashboard-actions-fixture.http-only-envelope",
    url: baseURL, httpOnly: true, sameSite: "Strict",
  }]);
  await page.addInitScript((session) => {
    sessionStorage.setItem("econovaria.player.auth.v1", JSON.stringify(session));
  }, { authenticated: true, sessionExpiresAt: EXPIRES, absoluteExpiresAt: EXPIRES,
    csrfToken: "D".repeat(43), gameSession: GAME, player: PLAYER, storedAt: new Date().toISOString() });
  const runtimeConfig = await readFile(new URL("../../../frontend/src/core/runtime-config.js", import.meta.url), "utf8");
  await page.route("**/frontend/src/core/runtime-config.js", (route) => route.fulfill({ contentType: "application/javascript", body: runtimeConfig }));
  await page.route("**/runtime-config.env.js", (route) => route.fulfill({
    contentType: "application/javascript",
    body: `window.__ECONOVARIA_RUNTIME_CONFIG__ = ${JSON.stringify({
      environment: "development", projectRef: "localdevelopment0000", supabaseUrl: baseURL,
      supabasePublishableKey: "sb_publishable_player_dashboard_actions_fixture",
    })};`,
  }));

  await page.route("**/functions/v1/player-web-session-api/proxy/**", (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.split("/proxy")[1];
    requests.push({ path, method: request.method() });
    const json = (body) => route.fulfill({ json: body });
    if (path === "/players/me") return json({
      ok: true, player: PLAYER, gameSession: GAME, session: { status: "active", expiresAt: EXPIRES }, balances: [],
    });
    if (path === "/players/me/capabilities") return json({
      ok: true, schemaVersion: 1, manifestVersion: "dashboard-actions-fixture", service: "classroom-api", servingService: "player-api",
      capabilities: { routes: { dashboard: true, news: newsAvailable, contracts: contractMode !== "disabled", messages: true }, actions: {} },
      endpoints: [
        { key: "bootstrap", operations: [{ method: "GET", pathTemplate: "/players/me" }] },
        { key: "dashboard", operations: [{ method: "GET", pathTemplate: "/players/me/game/dashboard" }] },
        { key: "countries", operations: [{ method: "GET", pathTemplate: "/players/me/world/countries" }] },
        { key: "contracts", operations: [{ method: "GET", pathTemplate: "/players/me/contracts" }] },
        { key: "messages", operations: [{ method: "GET", pathTemplate: "/players/me/messages" }] },
        ...(newsAvailable ? [{ key: "news", operations: [{ method: "GET", pathTemplate: "/players/me/world/news" }] }] : []),
      ],
    });
    if (path === "/players/me/game/dashboard") return json({
      gameSession: GAME, me: { ...PLAYER, countryCode: "ECO" }, public: { market: { stocks: [], news: [
        { id: NEWS_ID, category: "World", createdAt: DATE, headline: HEADLINE, explanation: LONG, scope: "global" },
      ] } },
    });
    if (path === "/players/me/world/countries") return json({ items: [] });
    if (path === "/players/me/contracts" && contractMode === "failed") return route.fulfill({ status: 503, json: {} });
    if (path === "/players/me/contracts" && contractMode === "empty") return json({ contracts: [], progress: [] });
    if (path === "/players/me/contracts") return json({
      contracts: [{ contractKey: "fixture-classroom-production-report", title: CONTRACT, description: LONG }],
      progress: [{ contractKey: "fixture-classroom-production-report", status: "active" }],
    });
    if (path === "/players/me/messages") return json({ ok: true, data: { unread: 1, threads: [{
      id: `thr_${"a".repeat(32)}`, type: "Player thread", title: "Fixture unread thread", unread: 1, preview: LONG,
      time: DATE, initials: "FT", tone: "cyan", members: "2 participants", messages: [], rawStatus: "active", allowPlayerReplies: false,
    }] } });
    if (path === "/players/me/world/news" && newsAvailable) return json({ items: [
      { id: NEWS_ID, category: "world", createdAt: DATE, headline: HEADLINE, explanation: LONG, scope: "global", impact: { magnitude: 0.2, confidence: 1 } },
      { id: OTHER_NEWS, category: "world", createdAt: DATE, headline: "Previously opened story · 이전 뉴스", explanation: "Another story in the same game.", scope: "global", impact: {} },
    ] });
    return route.fulfill({ status: 404, json: {} });
  });
  await page.goto(`/?api=1#${route}`);
  await expect(page.locator('[data-page="dashboard"]')).toBeVisible();
  return requests;
}

test("compact Dashboard next actions keep their text and open the referenced World signal", async ({ page, baseURL, browserName }, testInfo) => {
  const mobile = testInfo.project.name.includes("mobile");
  const viewport = mobile ? { width: 320, height: 568 } : { width: 1024, height: 540 };
  await page.setViewportSize(viewport);
  const requests = await mountDashboard(page, baseURL);
  const actions = page.locator(".player-terminal-next-actions");
  const contract = actions.getByRole("button").filter({ hasText: CONTRACT });
  const news = actions.getByRole("button").filter({ hasText: HEADLINE });
  const messages = actions.getByRole("button").filter({ hasText: "Check communications" });
  await expect(contract).toBeEnabled();
  await expect(news).toBeEnabled();
  await expect(messages).toBeEnabled();
  await expect(contract).toHaveAttribute("data-route", "contracts");
  await expect(news).toHaveAttribute("data-player-news-link", NEWS_ID);
  await expect(messages).toHaveAttribute("data-route", "messages");
  for (const card of [contract, news, messages]) {
    await expect(card.locator(".player-terminal-action-detail")).toContainText(END);
  }
  const dimensions = await actions.evaluate((group) => {
    const measure = (node) => [node.clientWidth, node.scrollWidth, node.clientHeight, node.scrollHeight];
    return {
      viewport: document.documentElement.clientWidth, page: document.documentElement.scrollWidth,
      cards: Array.from(group.querySelectorAll("button"), (button) => {
        const title = button.querySelector("strong");
        const detail = button.querySelector(".player-terminal-action-detail");
        const bounds = button.getBoundingClientRect();
        const range = document.createRange();
        const textContained = [title, detail].every((node) => {
          range.selectNodeContents(node);
          const lines = [...range.getClientRects()];
          return lines.length > 0 && lines.every((rect) =>
            rect.left >= bounds.left - 1 && rect.right <= bounds.right + 1
            && rect.top >= bounds.top - 1 && rect.bottom <= bounds.bottom + 1);
        });
        return {
          box: measure(button),
          title: measure(title),
          detail: measure(detail),
          textContained,
        };
      }),
    };
  });
  expect(dimensions.viewport).toBe(viewport.width);
  expect(dimensions.page).toBe(viewport.width);
  expect(dimensions.cards).toHaveLength(3);
  for (const { box, title, detail, textContained } of dimensions.cards) {
    expect(box[2]).toBeGreaterThanOrEqual(44);
    for (const [width, scrollWidth, height, scrollHeight] of [box, title, detail]) {
      expect(scrollWidth).toBeLessThanOrEqual(width + 1);
      expect(scrollHeight).toBeLessThanOrEqual(height + 1);
    }
    expect(textContained).toBe(true);
  }
  for (const width of [360, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
    expect(await actions.evaluate((group) =>
      [group, ...group.querySelectorAll("button, .player-terminal-action-copy")].every((node) =>
        node.scrollWidth <= node.clientWidth + 1 && node.scrollHeight <= node.clientHeight + 1
      )
    ), `next actions at ${width}px and 200% text`).toBe(true);
  }
  await page.evaluate(() => { document.documentElement.style.fontSize = ""; });
  await page.setViewportSize(viewport);
  await news.evaluate((element) => element.scrollIntoView({ block: "center", behavior: "instant" }));
  expect(await news.evaluate((element) => {
    const { x, y, width, height } = element.getBoundingClientRect();
    return element.contains(document.elementFromPoint(x + width / 2, y + height / 2));
  })).toBe(true);
  await page.screenshot({ path: testInfo.outputPath("dashboard-action.png"), scale: "css", animations: "disabled" });
  await writeFile(testInfo.outputPath("dashboard-actions-layout.json"), JSON.stringify(dimensions));

  await page.getByRole("button", { name: "World brief", exact: true }).click();
  const otherStory = page.locator(`[data-player-news-select="${OTHER_NEWS}"]`);
  await otherStory.focus();
  await otherStory.press("Enter");
  const otherHeading = page.locator(".player-terminal-news-detail").getByRole("heading", { name: "Previously opened story · 이전 뉴스" });
  await expect(otherHeading).toBeFocused();
  await expect(page.getByText("Reported estimates")).toHaveCount(0);
  await page.getByRole("button", { name: "Back to stories" }).press("Enter");
  await expect(otherStory).toBeFocused();
  await page.goBack();
  await expect(news).toBeEnabled();
  if (mobile) await news.tap();
  else {
    await contract.focus();
    await page.keyboard.press(browserName === "webkit" && process.platform === "darwin" ? "Alt+Tab" : "Tab");
    await expect(news).toBeFocused();
    await page.keyboard.press("Enter");
  }
  await expect(page).toHaveURL(/#news$/);
  const detail = page.locator(".player-terminal-news-detail");
  const selected = detail.getByRole("heading", { name: HEADLINE, exact: true });
  await expect(selected).toBeVisible();
  await expect(detail.locator(".player-terminal-news-lead")).toHaveText(LONG);
  await expect(detail.getByRole("heading", { name: "Previously opened story · 이전 뉴스" })).toHaveCount(0);
  await selected.evaluate((element) => element.scrollIntoView({ block: "center", behavior: "instant" }));
  await page.screenshot({ path: testInfo.outputPath("dashboard-signal-destination.png"), scale: "css", animations: "disabled" });
  expect(requests.every(({ method }) => method === "GET")).toBe(true);
});

test("compact Dashboard distinguishes unavailable News without blocking other next actions", async ({ page, baseURL, browserName }, testInfo) => {
  const mobile = testInfo.project.name.includes("mobile");
  await page.setViewportSize(mobile ? { width: 320, height: 568 } : { width: 1024, height: 540 });
  const requests = await mountDashboard(page, baseURL, { newsAvailable: false });
  const actions = page.locator(".player-terminal-next-actions");
  const unavailable = actions.getByRole("button").filter({ hasText: "Review world intelligence" });
  const contract = actions.getByRole("button").filter({ hasText: CONTRACT });
  const messages = actions.getByRole("button").filter({ hasText: "Check communications" });
  await expect(unavailable).toBeDisabled();
  await expect(unavailable.locator(".player-terminal-action-detail")).toHaveText("News is not available in this game.");
  await expect(actions).not.toContainText(HEADLINE);
  await expect(actions.locator("[data-player-news-link]")).toHaveCount(0);
  await expect(contract).toBeEnabled();
  await expect(messages).toBeEnabled();
  if (mobile) {
    await unavailable.evaluate((element) => element.scrollIntoView({ block: "center", behavior: "instant" }));
    const { x, y, width, height } = await unavailable.boundingBox();
    await page.touchscreen.tap(x + width / 2, y + height / 2);
  } else {
    await contract.focus();
    await page.keyboard.press(browserName === "webkit" && process.platform === "darwin" ? "Alt+Tab" : "Tab");
    await expect(messages).toBeFocused();
  }
  await expect(page).toHaveURL(/#dashboard$/);
  expect(requests.every(({ path, method }) => path !== "/players/me/world/news" && method === "GET")).toBe(true);
  await unavailable.evaluate((element) => element.scrollIntoView({ block: "center", behavior: "instant" }));
  await page.screenshot({ path: testInfo.outputPath("dashboard-news-unavailable.png"), scale: "css", animations: "disabled" });
});


test("a restricted Player link keeps the class home usable and does not read that section", async ({ page, baseURL }) => {
  const requests = await mountDashboard(page, baseURL, { newsAvailable: false, route: "news" });
  const notice = page.getByRole("status").filter({ hasText: "That section isn’t available in this class" });
  await expect(notice).toBeVisible();
  await expect(page).toHaveURL(/#news$/);
  await page.reload();
  await expect(notice).toBeVisible();
  await expect(page.locator('[data-page="dashboard"]')).toBeVisible();
  await expect(page.locator('[data-page="news"]')).toHaveCount(0);
  await page.evaluate(() => { location.hash = "no-such-section"; });
  await expect(page.getByRole("status").filter({ hasText: "That link doesn’t match a section" })).toBeVisible();
  await expect(page.getByRole("main")).toBeFocused();
  await page.evaluate(() => { location.hash = "contracts"; });
  await expect(page.locator('[data-page="contracts"]')).toBeVisible();
  await expect(page.locator(".player-terminal-route-notice")).toHaveCount(0);
  expect(requests.some(({ path }) => path === "/players/me/contracts")).toBe(true);
  expect(requests.every(({ path, method }) => path !== "/players/me/world/news" && method === "GET")).toBe(true);
});

for (const [contractMode, title] of [
  ["empty", "No contracts to start right now"],
  ["failed", "Contract details unavailable"],
  ["disabled", "Contracts aren’t available here"],
]) {
  test(`Dashboard Contracts card reflects the ${contractMode} state`, async ({ page, baseURL }) => {
    await mountDashboard(page, baseURL, { contractMode });
    const cards = page.locator(".player-terminal-next-actions");
    const card = cards.getByRole("button", { name: new RegExp(title) });
    await expect(card).toBeVisible();
    await expect(cards.getByText("Review available contracts")).toHaveCount(0);
    if (contractMode === "disabled") {
      await expect(card).toBeDisabled();
      await expect(card).not.toHaveAttribute("data-route", "contracts");
    } else {
      await expect(card).toBeEnabled();
      await expect(card).toHaveAttribute("data-route", "contracts");
    }
  });
}
