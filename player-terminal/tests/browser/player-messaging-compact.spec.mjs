import { expect, test } from "@playwright/test";
import { readFile, writeFile } from "node:fs/promises";

const ACTIVE = `thr_${"a".repeat(32)}`;
const BLOCKED = `thr_${"b".repeat(32)}`;
const TITLE = "International classroom supply planning and production exchange · 국제 교실 보급 계획과 생산 준비 대화";
const PEER = "Sustainable manufacturing operations classmate · 제조 운영 계획을 담당하는 같은 반 학생";
const HISTORY = "Stored conversation history · 기존 대화 기록입니다.";
const REPLY = "목요일 재료 준비 · Thursday supply plan confirmed.";
const TIME = "2026-12-10T04:45:12.000Z";
const GAME = { name: "Compact conversation class", status: "active" };
const PLAYER = { playerIdentifier: "CARD-42", displayName: "Fixture student", currencyCode: "ECO", status: "active" };
const EXPIRES = "2099-08-28T03:00:00.000Z";
const CSRF = "M".repeat(43);
const INBOX = "/players/me/messages";
const READ = `${INBOX}/threads/${ACTIVE}/read`;
const READ_BLOCKED = `${INBOX}/threads/${BLOCKED}/read`;
const SEND = `${INBOX}/threads/${ACTIVE}/messages`;

async function installMessages(page, baseURL) {
  const writes = [];
  let reads = 0;
  let unread = 1;
  let blockedUnread = 1;
  let allowReply = true;
  const history = Array.from({ length: 8 }, (_, index) => ({
    id: `msg_${index.toString(16).padStart(32, "0")}`, sender: PEER, initials: "CC", time: TIME, self: index % 2 === 0,
    body: `${index + 1}. ${HISTORY} https://example.test/${"SupplyPlanning".repeat(9)}`,
  }));
  let replies = [];
  const buildThread = (id, title, writable, messages, count) => ({
    id, title, type: "Player thread", threadType: "player", rawStatus: "active", status: "Online",
    allowPlayerReplies: writable, unread: count, participants: 2, members: "2 participants", tone: "green", initials: "CP",
    preview: messages.at(-1)?.body || "No messages", time: TIME, messages,
  });
  await page.route("**/*", (route) => new URL(route.request().url()).origin === baseURL ? route.continue() : route.abort());
  await page.context().addCookies([{
    name: "econovaria_player_session", value: "v1.messages-fixture.http-only-envelope",
    url: baseURL, httpOnly: true, sameSite: "Strict",
  }]);
  await page.addInitScript((session) => {
    sessionStorage.setItem("econovaria.player.auth.v1", JSON.stringify(session));
  }, { authenticated: true, sessionExpiresAt: EXPIRES, absoluteExpiresAt: EXPIRES,
    csrfToken: CSRF, gameSession: GAME, player: PLAYER, storedAt: new Date().toISOString() });
  const runtimeConfig = await readFile(new URL("../../../frontend/src/core/runtime-config.js", import.meta.url), "utf8");
  await page.route("**/frontend/src/core/runtime-config.js", (route) => route.fulfill({ contentType: "application/javascript", body: runtimeConfig }));
  await page.route("**/runtime-config.env.js", (route) => route.fulfill({
    contentType: "application/javascript",
    body: `window.__ECONOVARIA_RUNTIME_CONFIG__ = ${JSON.stringify({
      environment: "development", projectRef: "localdevelopment0000", supabaseUrl: baseURL,
      supabasePublishableKey: "sb_publishable_player_messages_fixture",
    })};`,
  }));

  await page.route("**/functions/v1/player-web-session-api/proxy/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.split("/proxy")[1];
    if (path === "/players/me") return route.fulfill({ json: {
      ok: true, player: PLAYER, gameSession: GAME, session: { status: "active", expiresAt: EXPIRES }, balances: [],
    } });
    if (path === "/players/me/capabilities") return route.fulfill({ json: {
      ok: true, schemaVersion: 1, manifestVersion: "compact-messages-fixture", service: "classroom-api", servingService: "player-api",
      capabilities: { routes: { dashboard: true, messages: true }, actions: { messageSend: true } },
      endpoints: [
        { key: "bootstrap", operations: [{ method: "GET", pathTemplate: "/players/me" }] },
        { key: "dashboard", operations: [{ method: "GET", pathTemplate: "/players/me/game/dashboard" }] },
        { key: "messages", operations: [{ method: "GET", pathTemplate: INBOX }] },
        { key: "messageSend", operations: [{ method: "POST", pathTemplate: `${INBOX}/threads/:threadId/messages` }] },
        { key: "messageRead", operations: [{ method: "POST", pathTemplate: `${INBOX}/threads/:threadId/read` }] },
      ],
    } });
    if (path === "/players/me/game/dashboard") return route.fulfill({ json: { gameSession: GAME, me: PLAYER, public: {} } });
    if (path === INBOX && request.method() === "GET") {
      reads++;
      return route.fulfill({ json: { ok: true, data: { unread: unread + blockedUnread, threads: [
        buildThread(BLOCKED, "Historical thread · 이전 대화", false, [{ ...history[0], body: HISTORY }], blockedUnread),
        buildThread(ACTIVE, TITLE, allowReply, [...history, ...replies], unread),
      ] } } });
    }
    if (request.method() === "POST") {
      const headers = await request.allHeaders();
      const payload = request.postDataJSON();
      writes.push({ path, payload, headers });
      if (path === READ || path === READ_BLOCKED) {
        if (path === READ) unread = 0;
        else blockedUnread = 0;
        return route.fulfill({ json: { ok: true, data: { threadId: path === READ ? ACTIVE : BLOCKED, unread: 0 } } });
      }
      if (path === SEND) {
        if (!allowReply) return route.fulfill({ status: 403, json: { error: { code: "FORBIDDEN", message: "This thread no longer accepts replies." } } });
        const message = { id: `msg_${"e".repeat(32)}`, sender: PLAYER.displayName, self: true, initials: "FS", body: payload.body, time: TIME };
        replies = [...replies, message];
        return route.fulfill({ status: 201, json: { ok: true, data: { threadId: ACTIVE, message } } });
      }
    }
    return route.fulfill({ status: 404, json: {} });
  });
  await page.goto("/?api=1#messages");
  return { writes, reads: () => reads, blockReply: () => { allowReply = false; } };
}

test("installed compact Messages keeps history and one scoped reply", async ({ page, baseURL }, testInfo) => {
  const mobile = testInfo.project.name.includes("mobile");
  const width = mobile ? 320 : 1024;
  await page.setViewportSize({ width, height: mobile ? 568 : 540 });
  const messages = await installMessages(page, baseURL);
  const history = page.getByRole("region", { name: "Conversation history" });
  const readOnly = page.locator(`[data-player-message-thread="${BLOCKED}"]`);
  const current = page.locator(`[data-player-message-thread="${ACTIVE}"]`);
  const composer = page.locator('[data-player-form="message-send"]');
  await expect(history.getByText(HISTORY)).toBeVisible();
  await expect(composer).toHaveCount(0);
  if (mobile) await current.tap();
  else await current.press("Enter");
  await expect(composer).toBeVisible();
  await expect(current).toHaveAttribute("aria-current", "true");
  await expect(current).not.toHaveAttribute("data-player-message-unread", "true");
  const title = page.getByRole("heading", { name: TITLE });
  await expect(title).toBeFocused();
  await expect(title).toBeInViewport();
  await page.keyboard.press("Tab");
  await expect(history).toBeFocused();
  await page.keyboard.press("End");
  await expect.poll(() => history.evaluate((element) =>
    element.scrollHeight - element.clientHeight - element.scrollTop)).toBeLessThanOrEqual(1);
  const input = composer.getByRole("textbox", { name: "Message", exact: true });
  const submit = composer.getByRole("button", { name: "Send", exact: true });
  await input.fill(REPLY);
  await input.evaluate((element) => element.setSelectionRange(2, 8));
  const scrollTop = await history.evaluate((element) => {
    element.scrollTo({ top: 120, behavior: "instant" });
    return element.scrollTop;
  });
  const beforeRefresh = messages.reads();
  await page.evaluate(() => globalThis.Econovaria.playerTerminal.refreshResources(["messages"]));
  expect(messages.reads()).toBeGreaterThan(beforeRefresh);
  await expect(input).toBeFocused();
  await expect(input).toHaveValue(REPLY);
  expect(await input.evaluate((element) => [element.selectionStart, element.selectionEnd])).toEqual([2, 8]);
  expect(Math.abs(await history.evaluate((element) => element.scrollTop) - scrollTop)).toBeLessThanOrEqual(4);
  await expect(composer.getByRole("button", { name: "Attachments are unavailable" })).toBeDisabled();
  const dimensions = await history.evaluate((log) => {
    const header = log.previousElementSibling;
    const form = log.nextElementSibling;
    const measure = (node) => [node.clientWidth, node.scrollWidth, Math.round(node.getBoundingClientRect().height)];
    return {
      document: [document.documentElement.clientWidth, document.documentElement.scrollWidth],
      header: measure(header), log: measure(log), bubble: measure(log.querySelector("article > div")),
      composer: measure(form), submit: measure(form.querySelector('button[type="submit"]')),
      logTabIndex: log.tabIndex, verticalScroll: log.scrollHeight > log.clientHeight,
    };
  });
  expect(dimensions.document).toEqual([width, width]);
  for (const [client, scroll] of [dimensions.header, dimensions.log, dimensions.bubble, dimensions.composer, dimensions.submit]) {
    expect(scroll).toBeLessThanOrEqual(client + 1);
  }
  expect(dimensions.logTabIndex).toBe(0);
  expect(dimensions.verticalScroll).toBe(true);
  expect(dimensions.submit[2]).toBeGreaterThanOrEqual(44);
  await submit.evaluate((element) => element.scrollIntoView({ block: "center", behavior: "instant" }));
  expect(await submit.evaluate((element) => {
    const { x, y, width, height } = element.getBoundingClientRect();
    return element.contains(document.elementFromPoint(x + width / 2, y + height / 2));
  })).toBe(true);
  await page.screenshot({ path: testInfo.outputPath("messages-composer.png"), animations: "disabled", scale: "css" });
  await writeFile(testInfo.outputPath("conversation-layout.json"), JSON.stringify(dimensions));
  if (mobile) await submit.tap();
  else await submit.press("Enter");
  await expect(history.getByText(REPLY, { exact: true })).toHaveCount(1);
  await expect(current).toHaveAttribute("aria-current", "true");
  await expect(input).toHaveValue("");
  const reply = history.getByText(REPLY, { exact: true });
  await reply.evaluate((element) => element.scrollIntoView({ block: "nearest", behavior: "instant" }));
  await page.screenshot({ path: testInfo.outputPath("messages-reply.png"), animations: "disabled", scale: "css" });
  if (mobile) await readOnly.tap();
  else await readOnly.press("Enter");
  await expect(readOnly).toHaveAttribute("aria-current", "true");
  await expect(readOnly).not.toHaveAttribute("data-player-message-unread", "true");
  await expect(history.getByText(HISTORY)).toBeVisible();
  const readOnlyNote = page.getByRole("status").filter({ hasText: "This thread is read-only" });
  await expect(readOnlyNote).toBeVisible();
  await expect(composer).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Historical thread · 이전 대화" })).toBeFocused();
  await readOnlyNote.evaluate((element) => element.scrollIntoView({ block: "nearest", behavior: "instant" }));
  await expect(readOnlyNote).toBeInViewport();
  await page.locator(".player-terminal-toast").waitFor({ state: "hidden" });
  await page.screenshot({ path: testInfo.outputPath("messages-read-only.png"), animations: "disabled", scale: "css" });

  expect(messages.writes.map(({ path }) => path)).toEqual([READ, SEND, READ_BLOCKED]);
  const [{ payload: opened }, { payload, headers }, { payload: historical }] = messages.writes;
  expect(opened).toBeNull();
  expect(historical).toBeNull();
  expect(payload).toEqual({ body: REPLY, idempotencyKey: expect.any(String) });
  expect(headers["idempotency-key"]).toBe(payload.idempotencyKey);
  expect(headers["x-econovaria-csrf-token"]).toBe(CSRF);
  expect(headers.authorization).toBeUndefined();
  expect(headers["x-player-session-token"]).toBeUndefined();
});

test("installed Messages keeps a rejected reply draft until current policy makes the thread read-only", async ({ page, baseURL }, testInfo) => {
  const mobile = testInfo.project.name.includes("mobile");
  await page.setViewportSize(mobile ? { width: 320, height: 568 } : { width: 1024, height: 540 });
  const messages = await installMessages(page, baseURL);
  await page.locator(`[data-player-message-thread="${ACTIVE}"]`).click();
  const composer = page.locator('[data-player-form="message-send"]');
  const history = page.getByRole("region", { name: "Conversation history" });
  await expect(page.locator(`[data-player-message-thread="${ACTIVE}"]`)).not.toHaveAttribute("data-player-message-unread", "true");
  const input = composer.getByRole("textbox", { name: "Message", exact: true });
  await input.fill(REPLY);
  messages.blockReply();
  await composer.getByRole("button", { name: "Send", exact: true }).click();
  await expect(page.locator(".player-terminal-toast")).toBeVisible();
  await expect(input).toHaveValue(REPLY);
  await expect(history.getByText(REPLY, { exact: true })).toHaveCount(0);
  await page.evaluate(() => globalThis.Econovaria.playerTerminal.refreshResources(["messages"]));
  await expect(composer).toHaveCount(0);
  await expect(history.getByText(new RegExp(HISTORY))).toHaveCount(8);
  await expect(page.getByRole("status").filter({ hasText: "This thread is read-only" })).toBeVisible();
  expect(messages.writes.map(({ path }) => path)).toEqual([READ, SEND]);
});
