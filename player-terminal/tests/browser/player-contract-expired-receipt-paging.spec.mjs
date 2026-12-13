import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";

const contractsPath = "/players/me/contracts";
const cursor = `pcr_${"a".repeat(174)}`;
const refreshedCursor = `pcr_${"b".repeat(174)}`;
const loadLabel = "Show older completed receipts";
const retryLabel = "Retry older receipts";
const latestKey = "latest-completed-worksheet";
const olderKey = "older-completed-worksheet";
const active = { contractKey: "current-worksheet", title: "Current worksheet", status: "active", completionMode: "manual_review" };
const available = { ...active, contractKey: "new-worksheet", title: "New worksheet" };
const latest = {
  contractKey: latestKey, title: "Latest workshop receipt", status: "completed",
  expiresAt: "2026-12-15T03:20:00.000Z",
  submittedAt: "2026-12-15T03:01:01.123456Z",
  completedAt: "2026-12-15T03:11:02.654321Z",
  updatedAt: "2026-12-15T03:11:02.654321Z",
  rewardIssuedAt: null,
  evidencePayload: { note: "The current receipt remains selected." },
  resultPayload: { feedback: "First review is complete." },
};
const answers = [
  { questionKey: "sample", optionKey: "sunlight", prompt: "저장된 질문 · Which sample warmed first?", answer: "저장된 선택 · Water from the sunny bench" },
  { questionKey: "reading", optionKey: "first", prompt: "저장된 질문 · Which reading should be repeated?", answer: "저장된 선택 · Repeat the first reading" },
];
const note = "두 번째 측정을 확인했습니다.\nThe results matched the hypothesis.";
const feedback = "교사 검토를 마쳤습니다.\nThe <classroom> record supports this conclusion.";
const older = {
  ...latest, contractKey: olderKey, title: "Older workshop choice receipt",
  evidencePayload: { answers, note },
  resultPayload: { feedback },
};

const contractTab = (page, name) => page.locator(`[data-player-contract-tab="${name}"]`);
const contractRow = (page, key) => page.locator(`[data-player-contract-select="${key}"]`);
const contractDetail = (page, key) => page.locator(`[data-player-contract-detail-key="${key}"]`);
const pager = (page, name) => page.getByRole("button", { name, exact: true });
const rowKeys = page => page.locator("[data-player-contract-select]")
  .evaluateAll(rows => rows.map(row => row.dataset.playerContractSelect));
const completedTab = page => contractTab(page, "Completed");
const navigate = (page, route) => page.evaluate(name => window.Econovaria.playerTerminal.navigate(name), route);

function responseGate() {
  const started = Promise.withResolvers();
  const released = Promise.withResolvers();
  const finished = Promise.withResolvers();
  return { started: started.promise, start: started.resolve, released: released.promise, release: released.resolve,
    finished: finished.promise, finish: finished.resolve };
}

async function mountContracts(page, baseURL) {
  const requests = [];
  let activeCursor = cursor;
  let failNext = false;
  let heldPage, heldHead;
  const sessionExpiresAt = "2099-08-28T03:00:00.000Z";
  const player = { playerIdentifier: "FIXTURE-PLAYER", displayName: "Workshop fixture student", currencyCode: "ECO", status: "active" };
  const gameSession = { name: "Fieldwork fixture class", status: "active" };
  const endpoint = (key, pathTemplate, method = "GET") => ({ key, operations: [{ method, pathTemplate }] });
  await page.route("**/*", route => new URL(route.request().url()).origin === baseURL ? route.continue() : route.abort());
  await page.context().addCookies([{ name: "econovaria_player_session", value: "v1.completed-receipt-paging.http-only",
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
      supabasePublishableKey: "sb_publishable_completed_receipt_paging",
    })};`,
  }));
  await page.route("**/functions/v1/player-web-session-api/proxy/**", async route => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.split("/proxy")[1];
    const respond = (json, status = 200) => route.fulfill({ json, status });
    const respondAfter = async (hold, json) => {
      if (!hold) return respond(json);
      hold.start();
      await hold.released;
      try {
        await respond(json);
      } catch (error) {
        if (!/cancel|not found|interception|connection|closed/iu.test(String(error))) throw error;
      } finally {
        hold.finish();
      }
    };
    if (path === "/players/me") return respond({ ok: true, player, gameSession, balances: [], session: { status: "active", expiresAt: sessionExpiresAt } });
    if (path === "/players/me/game/dashboard") return respond({ gameSession, me: player, public: {} });
    if (path === "/players/me/capabilities") return respond({
      ok: true, schemaVersion: 1, manifestVersion: "completed-receipt-paging", service: "classroom-api",
      capabilities: { routes: { dashboard: true, contracts: true }, actions: { contractAccept: true, contractSubmit: true } },
      endpoints: [
        endpoint("bootstrap", "/players/me"), endpoint("dashboard", "/players/me/game/dashboard"),
        endpoint("contracts", contractsPath), endpoint("contractAccept", `${contractsPath}/:contractKey/accept`, "POST"),
        endpoint("contractSubmit", `${contractsPath}/:contractKey/submit`, "POST"),
      ],
    });

    const token = url.searchParams.get("receiptCursor");
    requests.push({ method: request.method(), path, cursor: token });
    if (request.method() !== "GET" || path !== contractsPath) return respond({ ok: false }, 405);
    const headers = await request.allHeaders();
    for (const header of ["authorization", "x-player-session-token", "x-player-id", "x-game-session-id"]) {
      expect(headers[header]).toBeUndefined();
    }
    if (!token) {
      expect(url.search).toBe("");
      const hold = heldHead;
      heldHead = null;
      if (hold) activeCursor = refreshedCursor;
      return respondAfter(hold, {
        ok: true, contracts: [active, available], progress: [{ contractKey: active.contractKey, status: "in_progress" }],
        expiredWrittenReceipts: { availability: "available", receipts: [latest], nextCursor: activeCursor, moreAvailable: true },
      });
    }
    expect([...url.searchParams.entries()]).toEqual([["receiptCursor", activeCursor]]);
    if (failNext) {
      failNext = false;
      return respond({ ok: true, expiredWrittenReceipts: { availability: "unavailable", receipts: [], nextCursor: null } });
    }
    const hold = heldPage;
    heldPage = null;
    return respondAfter(hold, { ok: true, expiredWrittenReceipts: { availability: "available", receipts: [older], nextCursor: null } });
  });
  await page.clock.setFixedTime(new Date("2026-12-16T06:00:00.000Z"));
  await page.goto("/?api=1#contracts");
  return {
    requests,
    failNextPage() { failNext = true; },
    holdNextPage() { return (heldPage = responseGate()); },
    holdNextHead() { return (heldHead = responseGate()); },
  };
}

async function activate(control, touch) {
  if (touch) {
    await control.tap();
    return;
  }
  await control.press("Enter");
}

test("Completed history appends recorded choice receipts through a failed page retry", async ({ page, baseURL, isMobile }) => {
  const viewport = isMobile ? { width: 320, height: 568 } : { width: 1024, height: 540 };
  await page.setViewportSize(viewport);
  const fixture = await mountContracts(page, baseURL);
  for (const [name, key] of [["Available", available.contractKey], ["Active", active.contractKey]]) {
    await activate(contractTab(page, name), isMobile);
    await expect.poll(() => rowKeys(page)).toEqual([key]);
    await expect(page.locator("[data-player-contract-receipts-older]")).toHaveCount(0);
  }

  await activate(completedTab(page), isMobile);
  await expect.poll(() => rowKeys(page)).toEqual([latestKey]);
  await activate(contractRow(page, latestKey), isMobile);
  const selection = contractDetail(page, latestKey);
  await expect(selection.getByRole("region", { name: "Recorded submission" })).toHaveText(/current receipt remains selected/u);
  fixture.failNextPage();
  await activate(pager(page, loadLabel), isMobile);
  await expect(pager(page, retryLabel)).toBeVisible();
  await expect(selection).toBeVisible();
  expect(await rowKeys(page)).toEqual([latestKey]);

  const hold = fixture.holdNextPage();
  try {
    await activate(pager(page, retryLabel), isMobile);
    await hold.started;
    await expect(selection).toBeVisible();
    expect(await rowKeys(page)).toEqual([latestKey]);
  } finally {
    hold.release();
  }
  await expect.poll(() => rowKeys(page)).toEqual([latestKey, olderKey]);
  await expect(selection).toBeVisible();
  await expect(page.locator("[data-player-contract-receipts-older]")).toHaveCount(0);
  expect(fixture.requests.filter(request => request.cursor).map(request => request.cursor)).toEqual([cursor, cursor]);

  await activate(contractRow(page, olderKey), isMobile);
  const saved = contractDetail(page, olderKey);
  const submission = saved.getByRole("region", { name: "Recorded submission" });
  for (const { prompt, answer } of answers) {
    await expect(submission.getByText(prompt, { exact: true })).toBeVisible();
    await expect(submission.getByText(answer, { exact: true })).toBeVisible();
  }
  expect(await submission.innerText()).toContain(note);
  expect(await submission.innerText()).toContain(feedback);
  await expect(submission.locator("classroom")).toHaveCount(0);
  for (const datetime of [older.submittedAt, older.completedAt, older.expiresAt]) {
    await expect(saved.locator(`time[datetime="${datetime}"]`)).toBeVisible();
  }
  await expect(saved.getByRole("button")).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(viewport.width);
  expect(await submission.evaluate(node => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1);
  expect(fixture.requests.every(request => request.method === "GET" && request.path === contractsPath)).toBe(true);
});

test("Contracts re-entry retires the pending page and waits for the fresh head", async ({ page, baseURL, isMobile }) => {
  await page.setViewportSize(isMobile ? { width: 320, height: 568 } : { width: 1024, height: 540 });
  const fixture = await mountContracts(page, baseURL);
  await activate(completedTab(page), isMobile);
  await expect.poll(() => rowKeys(page)).toEqual([latestKey]);
  const retired = fixture.holdNextPage();
  const revalidation = fixture.holdNextHead();
  try {
    await activate(pager(page, loadLabel), isMobile);
    await retired.started;
    await navigate(page, "dashboard");
    await expect(completedTab(page)).toHaveCount(0);
    await navigate(page, "contracts");
    await revalidation.started;
    await expect(pager(page, loadLabel)).toHaveCount(0);
    expect(fixture.requests.filter(request => request.cursor)).toHaveLength(1);
    revalidation.release();
    await revalidation.finished;
    await activate(completedTab(page), isMobile);
    await expect.poll(() => rowKeys(page)).toEqual([latestKey]);
    await expect(pager(page, loadLabel)).toBeVisible();
  } finally {
    revalidation.release();
    retired.release();
  }
  await retired.finished;
  await expect(contractRow(page, olderKey)).toHaveCount(0);
  await activate(pager(page, loadLabel), isMobile);
  await expect.poll(() => rowKeys(page)).toEqual([latestKey, olderKey]);
  expect(fixture.requests.filter(request => request.cursor).map(request => request.cursor)).toEqual([cursor, refreshedCursor]);
});
