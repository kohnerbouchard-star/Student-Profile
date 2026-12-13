import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";

const contractPath = "/players/me/contracts";
const expiredKey = "workshop-completed-receipt";
const expiredTitle = "Completed workshop observations";
const expiresAt = "2026-12-15T03:20:00.000Z";
const submittedAt = "2026-12-15T03:01:01.123456Z";
const completedAt = "2026-12-15T03:11:02.654321Z";
const note = "첫 번째 시료의 기록입니다.\nWe compared the two classroom readings.";
const submissionUrl = "https://example.test/InternationalWorkshopFieldObservationEvidenceReferenceForClassroomReview";
const feedback = "관찰을 검토했습니다.\nThe <classroom> comparison includes the requested sample.";
const evidencePayload = { note, submissionUrl };
const resultPayload = { feedback };
const active = { contractKey: "observations-in-progress", title: "Ongoing field worksheet", status: "active", completionMode: "manual_review" };
const available = { contractKey: "observations-available", title: "New field worksheet", status: "active", completionMode: "manual_review" };
const beforeExpiry = { ...active, contractKey: expiredKey, title: expiredTitle, expiresAt };
const expiredReceipt = { contractKey: expiredKey, title: expiredTitle, status: "completed", expiresAt, submittedAt, completedAt,
  rewardIssuedAt: null, updatedAt: completedAt, evidencePayload, resultPayload };

async function mountContracts(page, baseURL) {
  const state = { phase: "before", requests: [] };
  const sessionExpiresAt = "2099-08-28T03:00:00.000Z";
  const player = { playerIdentifier: "FIXTURE-PLAYER", displayName: "Workshop fixture student", currencyCode: "ECO", status: "active" };
  const gameSession = { name: "Fieldwork fixture class", status: "active" };
  await page.route("**/*", route => new URL(route.request().url()).origin === baseURL ? route.continue() : route.abort());
  await page.context().addCookies([{ name: "econovaria_player_session", value: "v1.completed-expiry-fixture.http-only",
    url: baseURL, httpOnly: true, sameSite: "Strict" }]);
  await page.addInitScript(session => sessionStorage.setItem("econovaria.player.auth.v1", JSON.stringify(session)), {
    authenticated: true, csrfToken: "C".repeat(43), player, gameSession, sessionExpiresAt, absoluteExpiresAt: sessionExpiresAt,
  });
  const runtimeConfig = await readFile(new URL("../../../frontend/src/core/runtime-config.js", import.meta.url), "utf8");
  await page.route("**/frontend/src/core/runtime-config.js", route => route.fulfill({ contentType: "application/javascript", body: runtimeConfig }));
  await page.route("**/runtime-config.env.js", route => route.fulfill({
    contentType: "application/javascript",
    body: `window.__ECONOVARIA_RUNTIME_CONFIG__ = ${JSON.stringify({
      environment: "development", projectRef: "localdevelopment0000", supabaseUrl: baseURL,
      supabasePublishableKey: "sb_publishable_completed_expiry_fixture",
    })};`,
  }));
  await page.route("**/functions/v1/player-web-session-api/proxy/**", async route => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.split("/proxy")[1];
    const respond = json => route.fulfill({ json });
    if (path === "/players/me") return respond({ ok: true, player, gameSession, balances: [], session: { status: "active", expiresAt: sessionExpiresAt } });
    if (path === "/players/me/game/dashboard") return respond({ gameSession, me: player, public: {} });
    if (path === "/players/me/capabilities") return respond({
      ok: true, schemaVersion: 1, manifestVersion: "completed-expiry-fixture", service: "classroom-api",
      capabilities: { routes: { dashboard: true, contracts: true }, actions: { contractAccept: true, contractSubmit: true } },
      endpoints: [
        { key: "bootstrap", operations: [{ method: "GET", pathTemplate: "/players/me" }] },
        { key: "dashboard", operations: [{ method: "GET", pathTemplate: "/players/me/game/dashboard" }] },
        { key: "contracts", operations: [{ method: "GET", pathTemplate: contractPath }] },
        { key: "contractAccept", operations: [{ method: "POST", pathTemplate: `${contractPath}/:contractKey/accept` }] },
        { key: "contractSubmit", operations: [{ method: "POST", pathTemplate: `${contractPath}/:contractKey/submit` }] },
      ],
    });
    state.requests.push({ method: request.method(), path, query: url.search, phase: state.phase });
    if (request.method() !== "GET" || path !== contractPath) return route.fulfill({ status: 404, json: {} });
    const headers = await request.allHeaders();
    for (const key of ["authorization", "x-player-session-token", "x-player-id", "x-game-session-id"]) {
      expect(headers[key]).toBeUndefined();
    }
    const contractList = [available, active];
    const progress = [{ contractKey: active.contractKey, status: "in_progress" }];
    if (state.phase === "before") {
      contractList.push(beforeExpiry);
      progress.push({ contractKey: expiredKey, status: "completed", submittedAt, completedAt, updatedAt: completedAt, evidencePayload, resultPayload });
    }
    return respond({ ok: true, contracts: contractList, progress, expiredWrittenReceipts: {
      availability: state.phase === "unavailable" ? "unavailable" : "available",
      receipts: state.phase === "after" ? [expiredReceipt] : [],
    } });
  });
  await page.goto("/?api=1#contracts");
  return state;
}

test("Completed written receipt stays readable at exact expiry and after reopening", async ({ page, baseURL, isMobile }, testInfo) => {
  const viewport = isMobile ? { width: 320, height: 568 } : { width: 1024, height: 540 };
  await page.setViewportSize(viewport);
  await page.clock.setFixedTime(new Date(Date.parse(expiresAt) - 1));
  const state = await mountContracts(page, baseURL);
  const completed = page.locator('[data-player-contract-tab="Completed"]');
  const row = page.locator(`[data-player-contract-select="${expiredKey}"]`);
  const detail = page.locator(`[data-player-contract-detail-key="${expiredKey}"]`);
  const submission = detail.getByRole("region", { name: "Recorded submission" });
  const showCompleted = async () => {
    await completed.press("Enter");
    await row.press("Enter");
    await expect(detail.getByRole("heading", { name: expiredTitle })).toBeVisible();
  };
  await showCompleted();
  await expect(submission).toContainText("We compared the two classroom readings.");
  await expect(submission).toContainText(submissionUrl);

  state.phase = "after";
  await page.clock.setFixedTime(new Date(expiresAt));
  await detail.getByRole("button", { name: "Refresh review status", exact: true }).press("Enter");
  await expect.poll(() => state.requests.some(({ phase }) => phase === "after")).toBe(true);
  await expect(detail.locator(`time[datetime="${submittedAt}"]`)).toBeVisible();
  await expect(completed).toHaveAttribute("aria-pressed", "true");
  const heading = detail.getByRole("heading", { name: expiredTitle });
  await expect(heading).toBeFocused();
  await expect.poll(() => heading.evaluate(element => {
    const rect = element.getBoundingClientRect();
    return element.contains(document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2));
  })).toBe(true);
  await page.reload();
  await showCompleted();

  await expect(submission.getByText("We compared the two classroom readings.")).toBeVisible();
  await expect(submission.getByText(/The <classroom> comparison/)).toBeVisible();
  await expect(submission.getByText(submissionUrl, { exact: false })).toBeVisible();
  await expect(detail.locator(`time[datetime="${expiresAt}"]`)).toBeVisible();
  await expect(detail.locator(`time[datetime="${submittedAt}"]`)).toBeVisible();
  await expect(detail.locator(`time[datetime="${completedAt}"]`)).toBeVisible();
  await expect(detail.locator('[data-player-form="contract-submit"], [data-player-contract-accept]')).toHaveCount(0);
  await submission.scrollIntoViewIfNeeded();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(viewport.width);
  expect(await submission.evaluate(node => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1);
  await page.screenshot({ path: testInfo.outputPath("completed-contract-at-expiry.png"), animations: "disabled", scale: "css" });

  const refresh = () => page.evaluate(() => window.Econovaria.playerTerminal.refreshResources(["contracts"]));
  state.phase = "unavailable";
  await refresh();
  await expect(page.getByText("Couldn’t load completed receipts from expired Contracts.", { exact: true })).toBeVisible();
  await expect(page.getByText("No completed contracts yet.", { exact: true })).toHaveCount(0);
  await expect(completed.locator("small")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Refresh Contracts", exact: true })).toBeVisible();
  await page.locator('[data-player-contract-tab="Available"]').press("Enter");
  await expect(page.locator(`[data-player-contract-select="${available.contractKey}"]`)).toBeVisible();
  await page.locator('[data-player-contract-tab="Active"]').press("Enter");
  await expect(page.locator(`[data-player-contract-select="${active.contractKey}"]`)).toBeVisible();

  await completed.press("Enter");
  state.phase = "empty";
  await page.getByRole("button", { name: "Refresh Contracts", exact: true }).press("Enter");
  await expect(page.getByText("No completed contracts yet.", { exact: true })).toBeVisible();
  await expect(row).toHaveCount(0);
  await expect(page.getByText("Couldn’t load completed receipts from expired Contracts.", { exact: true })).toHaveCount(0);
  expect(state.requests.every(({ method, path, query }) => method === "GET" && path === contractPath && query === "")).toBe(true);
});
