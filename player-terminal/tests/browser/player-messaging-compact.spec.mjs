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
const CREATE = `${INBOX}/threads`;
const POLICY = `${INBOX}/policy`;
const FRIENDS = `${INBOX}/friends`;
const FRIEND_ID = "PLAYER-FRIEND";

async function installMessages(page, baseURL, { create = false } = {}) {
  const writes = [];
  let reads = 0;
  let policyReads = 0;
  let policyEnabled = true;
  let policyUnavailable = false;
  let holdInbox = null;
  let holdPolicy = null;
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
    preview: messages.at(-1)?.body || "No messages", time: TIME, messages, nextMessageCursor: null,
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
      capabilities: { routes: { dashboard: true, messages: true }, actions: {
        messageSend: true, ...(create ? { messageThreadCreate: true, messageFriends: true } : {}) } },
      endpoints: [
        { key: "bootstrap", operations: [{ method: "GET", pathTemplate: "/players/me" }] },
        { key: "dashboard", operations: [{ method: "GET", pathTemplate: "/players/me/game/dashboard" }] },
        { key: "messages", operations: [{ method: "GET", pathTemplate: INBOX }] },
        { key: "messageThread", operations: [{ method: "GET", pathTemplate: `${INBOX}/threads/:threadId` }] },
        { key: "messageSend", operations: [{ method: "POST", pathTemplate: `${INBOX}/threads/:threadId/messages` }] },
        { key: "messageRead", operations: [{ method: "POST", pathTemplate: `${INBOX}/threads/:threadId/read` }] },
        ...(create ? [
          { key: "messagePolicy", operations: [{ method: "GET", pathTemplate: POLICY }] },
          { key: "messageFriends", operations: [{ method: "POST", pathTemplate: FRIENDS }] },
          { key: "messageThreadCreate", operations: [{ method: "POST", pathTemplate: CREATE }] },
        ] : []),
      ],
    } });
    if (path === "/players/me/game/dashboard") return route.fulfill({ json: { gameSession: GAME, me: PLAYER, public: {} } });
    if (path === INBOX && request.method() === "GET") {
      reads++;
      if (holdInbox) await holdInbox.promise;
      return route.fulfill({ json: { ok: true, data: { unread: unread + blockedUnread, threads: [
        buildThread(BLOCKED, "Historical thread · 이전 대화", false, [{ ...history[0], body: HISTORY }], blockedUnread),
        buildThread(ACTIVE, TITLE, allowReply, [...history, ...replies], unread),
      ] } } });
    }
    if (path === POLICY && request.method() === "GET") {
      policyReads++;
      const enabled = policyEnabled;
      const unavailable = policyUnavailable;
      const deferred = holdPolicy;
      holdPolicy = null;
      if (deferred) await deferred.promise;
      if (unavailable) return route.fulfill({ status: 503, json: { error: { code: "player_messaging_failed" } } });
      return route.fulfill({ json: { ok: true, data: { policy: {
        playerThreadsEnabled: enabled, maxParticipants: 4, defaultRetentionDays: 180, attachmentsEnabled: false,
      } } } });
    }
    if (request.method() === "POST") {
      const headers = await request.allHeaders();
      const payload = request.postDataJSON();
      writes.push({ path, payload, headers });
      if (path === FRIENDS) return route.fulfill({ json: { ok: true, data: {
        canRequest: policyEnabled,
        people: [{ name: "Classroom friend", playerId: FRIEND_ID, relationship: "friend", revision: 2 }],
      } } });
      if (path === CREATE) {
        if (!policyEnabled) return route.fulfill({ status: 423, json: { error: { code: "player_message_threads_disabled" } } });
        return route.fulfill({ status: 201, json: {
          ok: true, data: { outcome: "applied", threadId: ACTIVE, messageId: `msg_${"f".repeat(32)}`,
            title: payload.title, recipientPlayerId: payload.recipientPlayerId, createdAt: TIME,
          },
        } });
      }
      if (path === READ || path === READ_BLOCKED) {
        if (path === READ) unread = 0;
        else blockedUnread = 0;
        return route.fulfill({ json: { ok: true, data: { threadId: path === READ ? ACTIVE : BLOCKED, unread: 0 } } });
      }
      if (path === SEND) {
        if (!allowReply) return route.fulfill({ status: 403, json: { error: { code: "player_message_friendship_required" } } });
        const message = { id: `msg_${"e".repeat(32)}`, sender: PLAYER.displayName, self: true, initials: "FS", body: payload.body, time: TIME };
        replies = [...replies, message];
        return route.fulfill({ status: 201, json: { ok: true, data: { threadId: ACTIVE, message } } });
      }
    }
    return route.fulfill({ status: 404, json: {} });
  });
  await page.goto("/?api=1#messages");
  return {
    writes, reads: () => reads, policyReads: () => policyReads, blockReply: () => { allowReply = false; },
    setUnread: (count) => { unread = count; },
    policy: (enabled, unavailable = false) => { policyEnabled = enabled; policyUnavailable = unavailable; },
    holdInbox: () => {
      const deferred = {};
      deferred.promise = new Promise((resolve) => { deferred.resolve = resolve; });
      holdInbox = deferred;
      return () => { holdInbox = null; deferred.resolve(); };
    },
    holdNextPolicy: () => {
      const deferred = {};
      deferred.promise = new Promise((resolve) => { deferred.resolve = resolve; });
      holdPolicy = deferred;
      return () => { if (holdPolicy === deferred) holdPolicy = null; deferred.resolve(); };
    },
  };
}

async function refreshInbox(page, messages, update) {
  const before = messages.reads();
  const release = messages.holdInbox();
  const publication = page.evaluate(() => globalThis.Econovaria.playerTerminal.refreshResources(["messages"]));
  try {
    await expect.poll(messages.reads).toBeGreaterThan(before);
    await update();
  } finally { release(); }
  await publication;
}

async function pressPointer(page, control) {
  await control.scrollIntoViewIfNeeded();
  const box = await control.boundingBox();
  if (!box) throw new Error("The pointer control is missing.");
  const owner = await control.elementHandle();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  return owner;
}

async function inboxCount(page, count) {
  await expect.poll(() => page.evaluate(() => globalThis.Econovaria.playerTerminal.getState().data.messages.unread)).toBe(count);
}

test("an ordinary Inbox publication preserves a pressed disclosure and one Friends lookup", async ({ page, baseURL }, testInfo) => {
  const mobile = testInfo.project.name.includes("mobile");
  await page.setViewportSize(mobile ? { width: 320, height: 568 } : { width: 1024, height: 540 });
  const messages = await installMessages(page, baseURL, { create: true });
  const panel = page.locator("[data-player-message-create-panel]");
  const summary = panel.locator("summary");
  const load = panel.getByRole("button", { name: "Load friends", exact: true });
  await expect(panel.locator('[name="title"]')).toBeEditable();
  const pressedSummary = await pressPointer(page, summary);
  try {
    await refreshInbox(page, messages, () => messages.setUnread(4));
    await inboxCount(page, 5);
    await expect(page.getByText("2 UNREAD", { exact: true })).toBeVisible();
    expect(await pressedSummary.evaluate((node) => node.isConnected)).toBe(true);
    await expect(panel).not.toHaveAttribute("open", "");
  } finally { await page.mouse.up(); }
  await expect(panel).toHaveAttribute("open", "");
  await expect(page.getByText("5 UNREAD", { exact: true })).toBeVisible();
  const pressedLoad = await pressPointer(page, load);
  try {
    await refreshInbox(page, messages, () => messages.setUnread(7));
    await inboxCount(page, 8);
    await expect(page.getByText("5 UNREAD", { exact: true })).toBeVisible();
    expect(await pressedLoad.evaluate((node) => node.isConnected)).toBe(true);
    expect(messages.writes).toEqual([]);
  } finally { await page.mouse.up(); }
  await expect(page.getByText("8 UNREAD", { exact: true })).toBeVisible();
  await expect(panel.locator("select")).toBeEnabled();
  expect(messages.writes.map(({ path }) => path)).toEqual([FRIENDS]);
});

test("a pointer released away publishes the Inbox and authority and route changes render immediately", async ({ page, baseURL }, testInfo) => {
  const mobile = testInfo.project.name.includes("mobile");
  await page.setViewportSize(mobile ? { width: 320, height: 568 } : { width: 1024, height: 540 });
  const messages = await installMessages(page, baseURL, { create: true });
  const panel = page.locator("[data-player-message-create-panel]");
  const summary = panel.locator("summary");
  await expect(panel.locator('[name="title"]')).toBeEditable();

  await pressPointer(page, summary);
  try {
    await refreshInbox(page, messages, () => messages.setUnread(5));
    await inboxCount(page, 6);
    await expect(page.getByText("2 UNREAD", { exact: true })).toBeVisible();
    await page.mouse.move(2, 2);
  } finally { await page.mouse.up(); }
  await expect(page.getByText("6 UNREAD", { exact: true })).toBeVisible();
  await expect(panel).not.toHaveAttribute("open", "");
  expect(messages.writes).toEqual([]);

  const selected = page.locator(`[data-player-message-thread="${ACTIVE}"]`);
  await selected.press("Enter");
  const reply = page.locator('[data-endpoint="messageSend"]');
  await expect(reply).toBeVisible();
  await expect.poll(() => messages.writes.map(({ path }) => path)).toEqual([READ]);
  await expect(selected).not.toHaveAttribute("data-player-message-unread", "true");
  await expect(page.getByText("1 UNREAD", { exact: true })).toBeVisible();
  const pressedSummary = await pressPointer(page, summary);
  try {
    await refreshInbox(page, messages, () => messages.blockReply());
    expect(await pressedSummary.evaluate((node) => node.isConnected)).toBe(false);
    await expect(reply).toHaveCount(0);
    await expect(page.getByText("You can read this conversation, but you can’t reply.", { exact: true })).toBeVisible();
  } finally { await page.mouse.up(); }
  const retiredSummary = await pressPointer(page, summary);
  try {
    await refreshInbox(page, messages, () => messages.setUnread(9));
    await inboxCount(page, 10);
    await page.evaluate(() => { location.hash = "#dashboard"; });
    await expect(page.getByRole("heading", { name: "Messages", exact: true })).toHaveCount(0);
    expect(await retiredSummary.evaluate((node) => node.isConnected)).toBe(false);
  } finally { await page.mouse.up(); }
  expect(messages.writes.map(({ path }) => path)).toEqual([READ]);
});

test("a native touch cancellation releases the deferred Inbox view", async ({ page, baseURL, browserName }, testInfo) => {
  test.skip(browserName !== "chromium" || !testInfo.project.name.includes("mobile"), "Native touch injection requires the Chromium phone profile.");
  await page.setViewportSize({ width: 320, height: 568 });
  const messages = await installMessages(page, baseURL, { create: true });
  const panel = page.locator("[data-player-message-create-panel]");
  await expect(panel.locator('[name="title"]')).toBeEditable();
  const summary = panel.locator("summary");
  await summary.scrollIntoViewIfNeeded();
  const box = await summary.boundingBox();
  if (!box) throw new Error("The disclosure is missing.");
  const touch = await page.context().newCDPSession(page);
  await touch.send("Input.dispatchTouchEvent", {
    type: "touchStart", touchPoints: [{ x: box.x + box.width / 2, y: box.y + box.height / 2 }],
  });
  try {
    await refreshInbox(page, messages, () => messages.setUnread(3));
    await inboxCount(page, 4);
    await expect(page.getByText("2 UNREAD", { exact: true })).toBeVisible();
  } finally { await touch.send("Input.dispatchTouchEvent", { type: "touchCancel", touchPoints: [] }); }
  await expect(page.getByText("4 UNREAD", { exact: true })).toBeVisible();
  await expect(panel).not.toHaveAttribute("open", "");
  expect(messages.writes).toEqual([]);
});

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
  const submit = composer.getByRole("button", { name: "Send message", exact: true });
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
  const readOnlyNote = page.getByRole("status").filter({ hasText: "You can read this conversation, but you can’t reply." });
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

test("installed Messages fences a rejected reply while preserving its draft and history", async ({ page, baseURL }, testInfo) => {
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
  const release = messages.holdInbox();
  try {
    await composer.getByRole("button", { name: "Send message", exact: true }).click();
    await expect(page.getByRole("button", { name: "Check conversation", exact: true })).toBeVisible();
    await expect(page.getByRole("textbox", { name: "Unsent draft", exact: true })).toHaveValue(REPLY);
    await expect(composer).toHaveCount(0);
    await expect(page.getByRole("status").filter({ hasText: "You can only reply to accepted friends." })).toBeVisible();
  } finally {
    release();
  }
  await expect(history.getByText(REPLY, { exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Check conversation", exact: true })).toHaveCount(0);
  await expect(composer).toHaveCount(0);
  await expect(history.getByText(new RegExp(HISTORY))).toHaveCount(8);
  await expect(page.getByRole("status").filter({ hasText: "You can read this conversation, but you can’t reply." })).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Unsent draft", exact: true })).toHaveValue(REPLY);
  await expect(page.locator(".player-terminal-toast")).toHaveCount(0);
  expect(messages.writes.map(({ path }) => path)).toEqual([READ, SEND]);
});

test("installed class policy disables new conversations without closing existing replies", async ({ page, baseURL }, testInfo) => {
  const mobile = testInfo.project.name.includes("mobile");
  await page.setViewportSize(mobile ? { width: 320, height: 568 } : { width: 1024, height: 540 });
  const messages = await installMessages(page, baseURL, { create: true });
  const create = page.locator('[data-endpoint="messageThreadCreate"]');
  await page.getByText("Message a friend", { exact: true }).click();
  const title = create.locator('[name="title"]');
  const body = create.locator('[name="body"]');
  const send = create.getByRole("button", { name: "Send message", exact: true });
  const check = create.getByRole("button", { name: "Check messaging settings", exact: true });
  await expect(title).toBeEditable();
  expect(messages.policyReads()).toBe(1);
  await create.getByRole("button", { name: "Load friends", exact: true }).click();
  await create.locator("select").selectOption(FRIEND_ID);
  await title.fill("Supply order for Friday");
  await body.fill("Please hold the first order draft.");
  await expect(send).toBeEnabled();
  messages.policy(false);
  await send.focus();
  await send.press("Enter");
  const denial = create.getByRole("status");
  await expect(denial).toContainText("New conversations are turned off for this class. Your draft was not sent.");
  await expect(send).toBeDisabled();
  await expect(title).toHaveValue("Supply order for Friday");
  await expect(body).toHaveValue("Please hold the first order draft.");
  await expect(denial).toBeFocused();
  await expect(denial).toBeInViewport();
  await expect.poll(() => denial.evaluate((element) => {
    const { x, y, width, height } = element.getBoundingClientRect();
    return element.contains(document.elementFromPoint(x + width / 2, y + height / 2));
  })).toBe(true);
  await page.screenshot({ path: testInfo.outputPath("messages-class-policy-disabled.png"), animations: "disabled", scale: "css" });

  const current = page.locator(`[data-player-message-thread="${ACTIVE}"]`);
  if (mobile) await current.tap();
  else await current.press("Enter");
  await expect(current).toHaveAttribute("aria-current", "true");
  await expect.poll(() => messages.writes.filter(({ path }) => path === READ).length).toBe(1);
  const reply = page.locator('[data-endpoint="messageSend"]');
  await reply.locator("textarea").fill(REPLY);
  await reply.getByRole("button", { name: "Send message", exact: true }).click();
  const history = page.getByRole("region", { name: "Conversation history" });
  await expect(history.getByText(REPLY, { exact: true })).toHaveCount(1);
  await expect(send).toBeDisabled();
  await expect(body).toHaveValue("Please hold the first order draft.");

  messages.policy(false, true);
  const readsBeforeFailure = messages.policyReads();
  await check.focus();
  await check.press("Enter");
  await expect(create.getByRole("status")).toContainText("Class messaging settings couldn’t be checked.");
  await expect(check).toBeFocused();
  await expect(send).toBeDisabled();
  const readsAfterFailure = messages.policyReads();
  expect(readsAfterFailure).toBeGreaterThan(readsBeforeFailure);
  messages.policy(true);
  await check.press("Enter");
  await expect(send).toBeEnabled();
  await expect(check).toBeFocused();
  await expect(title).toHaveValue("Supply order for Friday");
  await expect(body).toHaveValue("Please hold the first order draft.");
  await expect(history.getByText(REPLY, { exact: true })).toHaveCount(1);
  expect(messages.policyReads()).toBe(readsAfterFailure + 1);
  expect(messages.writes.map(({ path }) => path)).toEqual([FRIENDS, CREATE, READ, SEND]);
});

test("a held messaging settings check respects intervening conversation focus and navigation", async ({ page, baseURL }, testInfo) => {
  const mobile = testInfo.project.name.includes("mobile");
  await page.setViewportSize(mobile ? { width: 320, height: 568 } : { width: 1024, height: 540 });
  const messages = await installMessages(page, baseURL, { create: true });
  const create = page.locator('[data-endpoint="messageThreadCreate"]');
  const check = create.getByRole("button", { name: "Check messaging settings", exact: true });
  const summary = page.getByText("Message a friend", { exact: true });
  const title = create.locator('[name="title"]');
  const current = page.locator(`[data-player-message-thread="${ACTIVE}"]`);
  const reply = page.locator('form[data-endpoint="messageSend"] [name="body"]');
  await summary.click();
  await expect(title).toBeEditable();
  const baselineReads = messages.policyReads();

  messages.policy(false);
  const release = messages.holdNextPolicy();
  try {
    if (mobile) await check.tap();
    else await check.press("Enter");
    await expect.poll(messages.policyReads).toBe(baselineReads + 1);
    await expect(create.getByRole("status")).toContainText("Checking class messaging settings");
    if (mobile) await current.tap();
    else await current.press("Enter");
    await expect(current).toHaveAttribute("aria-current", "true");
    await expect(page.getByRole("heading", { name: TITLE, exact: true })).toBeFocused();
    await expect.poll(() => messages.writes.filter(({ path }) => path === READ).length).toBe(1);
    await reply.focus();
    await reply.fill("Keep this reply while settings are checked.");
    await expect(reply).toBeFocused();
  } finally {
    release();
  }
  await expect(create.getByRole("status")).toContainText("New conversations are turned off for this class.");
  await expect(reply).toBeFocused();
  await expect(reply).toHaveValue("Keep this reply while settings are checked.");
  await expect(current).toHaveAttribute("aria-current", "true");
  await page.screenshot({ path: testInfo.outputPath("messages-held-check-reply-focus.png"), animations: "disabled", scale: "css" });

  const releaseRetired = messages.holdNextPolicy();
  try {
    if (mobile) await check.tap();
    else await check.press("Enter");
    await expect.poll(messages.policyReads).toBe(baselineReads + 2);
    await page.evaluate(() => { location.hash = "#dashboard"; });
    await expect(page.getByRole("heading", { name: "Messages", exact: true })).toHaveCount(0);
    messages.policy(true);
    await page.evaluate(() => { location.hash = "#messages"; });
    await summary.click();
    await expect(title).toBeEditable();
    await expect.poll(messages.policyReads).toBe(baselineReads + 3);
  } finally {
    releaseRetired();
  }
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await expect(title).toBeEditable();
  await expect(create.getByRole("status")).toHaveCount(0);
  expect(messages.writes.map(({ path }) => path)).toEqual([READ]);
});
