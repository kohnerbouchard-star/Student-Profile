import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";

const INBOX = "/players/me/messages";
const INBOX_ID = `thr_${"1".repeat(32)}`;
const FIRST_ID = `thr_${"2".repeat(32)}`;
const OLDER_ID = `thr_${"3".repeat(32)}`;
const STALE_ID = `thr_${"4".repeat(32)}`;
const TIME = "2026-12-10T04:45:12.123Z";
const CURSOR = `2026-12-10T04:45:12.123456Z|${FIRST_ID}`;
const QUERY = "Cargo repair";
const INBOX_TITLE = "Current classmates";
const OLDER_TITLE = "Northreach exchange and classroom supply order · 노스리치 학교 보급 주문 대화";
const INBOX_BODY = "Original inbox message.";
const DRAFT = "Preserve this draft in the original conversation.";
const REPLY = "Reply from the recorded conversation · 답변입니다.";

function thread(id, title, body, allowPlayerReplies = true, extra = {}) {
  return { id, title, allowPlayerReplies, rawStatus: "active", threadType: "player", type: "Player thread",
    unread: 0, time: TIME, updatedAt: TIME, initials: "CC", tone: "cyan", members: "2 participants",
    preview: body, messages: [{
      id: `msg_${"5".repeat(32)}`, initials: "CC", sender: "Classmate", time: TIME, body, ...extra,
    }] };
}

function deferred() {
  let release;
  const promise = new Promise((done) => { release = done; });
  return { promise, release };
}

async function installMessages(page, baseURL, { search, detail, send, inbox } = {}) {
  const gameSession = { name: "Synthetic conversation-search class", status: "active" };
  const player = { playerIdentifier: "CARD-42", displayName: "Fixture student", currencyCode: "ECO", status: "active" };
  const expiresAt = "2099-08-28T03:00:00.000Z";
  const csrf = "M".repeat(43);
  const manifest = [
    ["bootstrap", "GET", "/players/me"], ["dashboard", "GET", "/players/me/game/dashboard"],
    ["messages", "GET", INBOX], ["messageSearch", "GET", `${INBOX}/search`],
    ["messageThread", "GET", `${INBOX}/threads/:threadId`],
    ["messageSend", "POST", `${INBOX}/threads/:threadId/messages`],
    ["messageRead", "POST", `${INBOX}/threads/:threadId/read`],
  ];
  const observed = { searches: [], details: [], pages: [], writes: [], inbox: 0 };
  await page.route("**/*", (route) => new URL(route.request().url()).origin === baseURL ? route.continue() : route.abort());
  await page.context().addCookies([{
    name: "econovaria_player_session", value: "v1.search-fixture.http-only-envelope",
    url: baseURL, httpOnly: true, sameSite: "Strict",
  }]);
  await page.addInitScript((session) => {
    sessionStorage.setItem("econovaria.player.auth.v1", JSON.stringify(session));
  }, { authenticated: true, sessionExpiresAt: expiresAt, absoluteExpiresAt: expiresAt,
    csrfToken: csrf, gameSession, player, storedAt: expiresAt });
  const runtimeConfig = await readFile(new URL("../../../frontend/src/core/runtime-config.js", import.meta.url), "utf8");
  await page.route("**/frontend/src/core/runtime-config.js", (route) => route.fulfill({
    contentType: "application/javascript", body: runtimeConfig,
  }));
  await page.route("**/runtime-config.env.js", (route) => route.fulfill({
    contentType: "application/javascript",
    body: `window.__ECONOVARIA_RUNTIME_CONFIG__ = ${JSON.stringify({
      environment: "development", projectRef: "localdevelopment0000", supabaseUrl: baseURL,
      supabasePublishableKey: "sb_publishable_player_search_fixture",
    })};`,
  }));
  await page.route("**/functions/v1/player-web-session-api/proxy/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.split("/proxy")[1];
    if (path === "/players/me") return route.fulfill({ json: {
      ok: true, player, gameSession, session: { status: "active", expiresAt }, balances: [],
    } });
    if (path === "/players/me/capabilities") return route.fulfill({ json: {
      ok: true, schemaVersion: 1, manifestVersion: "search-fixture", service: "classroom-api", servingService: "player-api",
      capabilities: { routes: { dashboard: true, messages: true }, actions: { messageSearch: true, messageSend: true, messageRead: true } },
      endpoints: manifest.map(([key, method, pathTemplate]) => ({ key, operations: [{ method, pathTemplate }] })),
    } });
    if (path === "/players/me/game/dashboard") return route.fulfill({ json: { gameSession, me: player, public: {} } });
    if (path === INBOX) {
      expect(request.method()).toBe("GET");
      expect([...url.searchParams]).toEqual([]);
      observed.inbox++;
      return response(route, inbox || { unread: 7, threads: [thread(INBOX_ID, INBOX_TITLE, INBOX_BODY)] });
    }
    if (path === `${INBOX}/search`) {
      expect(request.method()).toBe("GET");
      expect(url.searchParams.get("messageLimit")).toBe("1");
      expect(url.searchParams.get("threadLimit")).toBe("20");
      const query = url.searchParams.get("q");
      const cursor = url.searchParams.get("cursor");
      observed.searches.push({ query, cursor });
      const result = await search(query, cursor);
      return result.status ? route.fulfill({ status: result.status, json: { error: { code: "fixture_read_failed" } } })
        : response(route, { query, unread: 99, pageUnread: 0, ...result });
    }
    const match = /^\/players\/me\/messages\/threads\/(thr_[0-9a-f]{32})(\/messages|\/read)?$/.exec(path);
    if (match && !match[2]) {
      expect(request.method()).toBe("GET");
      const cursor = url.searchParams.get("cursor");
      if (cursor) {
        expect(url.searchParams.get("messageLimit")).toBe("50");
        observed.pages.push({ threadId: match[1], cursor });
        const next = await detail(match[1], cursor);
        if (next.status) return route.fulfill({ status: next.status, json: { ok: false } });
        return response(route, { thread: next });
      }
      expect([...url.searchParams]).toEqual([]);
      observed.details.push(match[1]);
      return response(route, { thread: await detail(match[1]) });
    }
    if (match && match[2]) {
      expect(request.method()).toBe("POST");
      const payload = request.postDataJSON();
      const headers = await request.allHeaders();
      observed.writes.push({ threadId: match[1], payload, headers });
      if (match[2] === "/read") return response(route, { outcome: "applied", threadId: match[1], unread: 0 });
      const result = await send(match[1], payload);
      return result.error ? route.fulfill({ status: 423, json: { ok: false, error: result.error } })
        : response(route, result, 201);
    }
    return route.fulfill({ status: 404, json: {} });
  });
  await page.goto("/?api=1#messages");
  return observed;
}

function response(route, data, status = 200) {
  return route.fulfill({ status, json: { ok: true, data } });
}

function compact(page, testInfo) {
  const mobile = testInfo.project.name.includes("mobile");
  return page.setViewportSize(mobile ? { width: 320, height: 568 } : { width: 1024, height: 540 });
}

function searchPage(page) {
  const form = page.getByRole("region", { name: "Conversation search" });
  const input = form.getByRole("searchbox", { name: "Search conversations" });
  return { form, input, async search(query) {
    await input.fill(query);
    await form.getByRole("button", { name: /^(Search|Retry search)$/ }).click();
  } };
}

test("conversation search retains the inbox while paging and opens only the exact fresh history", async ({ page, baseURL }, testInfo) => {
  await compact(page, testInfo);
  let failedSearch = true;
  let failedPage = true;
  const firstResult = thread(FIRST_ID, "First cargo conversation", "First result preview");
  const olderResult = { ...thread(OLDER_ID, OLDER_TITLE, "Search preview does not open a reply form."), unread: 2 };
  const reading = deferred();
  let detailCount = 0;
  const observed = await installMessages(page, baseURL, {
    search(query, cursor) {
      if (query === "Empty") {
        if (failedSearch) { failedSearch = false; return { status: 400 }; }
        return { threads: [], nextCursor: "" };
      }
      expect(query).toBe(QUERY);
      if (!cursor) return { threads: [firstResult], nextCursor: CURSOR };
      expect(cursor).toBe(CURSOR);
      if (failedPage) { failedPage = false; return { status: 400 }; }
      return { threads: [olderResult], nextCursor: "" };
    },
    async detail(id) {
      expect(id).toBe(OLDER_ID);
      if (++detailCount === 1) {
        await reading.promise;
        return thread(STALE_ID, "Mismatched detail", "Never show this unadmitted history.");
      }
      return thread(OLDER_ID, OLDER_TITLE, "Message removed by an administrator.", false, { moderated: true });
    },
  });
  const search = searchPage(page);
  const inbox = page.getByRole("region", { name: "Inbox", exact: true });
  const composer = page.locator('form[data-endpoint="messageSend"]');
  await expect(inbox.getByText(INBOX_TITLE, { exact: true })).toBeVisible();
  await composer.locator("textarea").fill(DRAFT);
  const readsBeforeSearch = observed.inbox;
  await search.search("Empty");
  await expect(search.form.getByRole("status")).toContainText("Couldn’t search conversations.");
  await expect(composer.locator("textarea")).toHaveValue(DRAFT);
  await search.form.getByRole("button", { name: "Retry search", exact: true }).click();
  await expect(search.form.getByRole("status")).toHaveText("No conversations match this search.");

  await search.search(QUERY);
  await expect(search.form.getByRole("button", { name: "Open First cargo conversation", exact: true })).toBeVisible();
  await search.form.getByRole("button", { name: "Load more conversations", exact: true }).press("Enter");
  await expect(search.form.getByRole("status")).toContainText("Couldn’t load more conversations.");
  await expect(search.form.getByRole("button", { name: "Open First cargo conversation", exact: true })).toBeVisible();
  await search.form.getByRole("button", { name: "Retry loading more", exact: true }).press("Enter");
  const result = search.form.getByRole("button", { name: `Open ${OLDER_TITLE}`, exact: true });
  await expect(result).toBeVisible();
  await expect(result).toBeFocused();
  await expect(inbox.getByText(OLDER_TITLE, { exact: true })).toHaveCount(0);
  await expect(page.getByText("7 UNREAD", { exact: true })).toBeVisible();
  await expect(page.getByText("99 UNREAD", { exact: true })).toHaveCount(0);
  expect(observed.inbox).toBe(readsBeforeSearch);
  await search.form.screenshot({ path: testInfo.outputPath("messages-search-results.png"), animations: "disabled" });

  const detailView = page.locator("[data-player-message-search-detail]");
  try {
    if (testInfo.project.name.includes("mobile")) await result.tap();
    else await result.press("Enter");
    await expect(detailView.getByRole("status")).toHaveText("Loading conversation…");
    await expect(composer).toHaveCount(0);
  } finally { reading.release(); }
  await expect(detailView.getByRole("status")).toContainText("Couldn’t load this conversation.");
  await expect(page.getByText("Never show this unadmitted history.")).toHaveCount(0);
  await detailView.getByRole("button", { name: "Retry conversation", exact: true }).press("Enter");
  const exactHeading = detailView.getByRole("heading", { name: OLDER_TITLE, exact: true });
  await expect(exactHeading).toBeVisible();
  await expect(exactHeading).toBeFocused();
  await expect(exactHeading).toBeInViewport();
  await expect(detailView.getByText("Message removed by an administrator.", { exact: true })).toBeVisible();
  await expect(detailView.getByText("Moderated", { exact: true })).toBeVisible();
  await expect(composer).toHaveCount(0);
  await detailView.getByRole("heading", { name: OLDER_TITLE, exact: true }).scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath("messages-search-retained-detail.png"), animations: "disabled", scale: "css" });

  await detailView.getByRole("button", { name: "Back to search results", exact: true }).press("Enter");
  await expect(result).toBeFocused();
  await expect(composer.locator("textarea")).toHaveValue(DRAFT);
  await expect(inbox.getByText(INBOX_TITLE, { exact: true })).toBeVisible();
  expect(observed.details).toEqual([OLDER_ID, OLDER_ID]);
  expect(observed.searches.map(({ cursor }) => cursor)).toEqual([null, null, null, CURSOR, CURSOR]);
  expect(observed.writes).toEqual([]);
  const width = testInfo.project.name.includes("mobile") ? 320 : 1024;
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
});

test("late search and detail reads retire, and a confirmed reply refreshes only the selected history", async ({ page, baseURL }, testInfo) => {
  await compact(page, testInfo);
  const staleSearch = deferred();
  const staleDetail = deferred();
  let resolveDetail = false;
  let sentBody = "";
  const result = thread(FIRST_ID, "Writable older conversation", "Scoped matching conversation.");
  const observed = await installMessages(page, baseURL, {
    async search(query) {
      if (query === "Retired term") {
        await staleSearch.promise;
        return { threads: [thread(STALE_ID, "Retired result", "Old result")], nextCursor: "" };
      }
      expect(query).toBe(QUERY);
      return { threads: [result], nextCursor: "" };
    },
    async detail(id) {
      expect(id).toBe(FIRST_ID);
      if (!resolveDetail) {
        await staleDetail.promise;
        return thread(FIRST_ID, "Retired exact view", "Retired message");
      }
      const exact = thread(FIRST_ID, result.title, "Original older history.");
      if (sentBody) exact.messages.push({ ...exact.messages[0], id: `msg_${"6".repeat(32)}`, body: sentBody, self: true });
      return exact;
    },
    send(id, payload) {
      expect(id).toBe(FIRST_ID);
      sentBody = payload.body;
      return { outcome: "applied", threadId: id, message: { id: `msg_${"6".repeat(32)}`, body: sentBody } };
    },
  });
  const search = searchPage(page);
  const resultButton = search.form.getByRole("button", { name: "Open Writable older conversation", exact: true });
  try {
    await search.search("Retired term");
    await expect.poll(() => observed.searches.length).toBe(1);
    await search.search(QUERY);
    await expect(resultButton).toBeVisible();
  } finally { staleSearch.release(); }
  await expect(page.getByText("Retired result", { exact: true })).toHaveCount(0);
  try {
    if (testInfo.project.name.includes("mobile")) await resultButton.tap();
    else await resultButton.press("Enter");
    await expect(page.getByRole("heading", { name: "Conversation from search", exact: true })).toBeFocused();
    await expect(page.getByRole("heading", { name: "Conversation from search", exact: true })).toBeInViewport();
    await expect.poll(() => observed.details.length).toBe(1);
    await page.evaluate(() => { location.hash = "#dashboard"; });
    await expect(page.getByRole("heading", { name: "Messages", exact: true })).toHaveCount(0);
    resolveDetail = true;
    await page.evaluate(() => { location.hash = "#messages"; });
    await expect(search.input).toHaveValue("");
    await search.search(QUERY);
    await resultButton.press("Enter");
    await expect(page.getByText("Original older history.")).toBeVisible();
  } finally { staleDetail.release(); }
  await expect(page.getByText("Retired message", { exact: true })).toHaveCount(0);
  expect(observed.writes).toEqual([]);
  const composer = page.locator(`form[data-endpoint="messageSend"][data-thread-id="${FIRST_ID}"]`);
  await composer.locator("textarea").fill(REPLY);
  await composer.getByRole("button", { name: "Send message", exact: true }).click();
  await expect(page.getByRole("region", { name: "Conversation history" }).getByText(REPLY, { exact: true })).toHaveCount(1);
  await expect(search.input).toHaveValue(QUERY);
  await expect(page.getByRole("region", { name: "Inbox", exact: true }).getByText(INBOX_TITLE, { exact: true })).toBeVisible();
  expect(observed.details).toEqual([FIRST_ID, FIRST_ID, FIRST_ID]);
  expect(observed.writes.length).toBe(1);
  const [written] = observed.writes;
  expect(written.threadId).toBe(FIRST_ID);
  expect(written.payload).toEqual({ body: REPLY, idempotencyKey: expect.any(String) });
  expect(written.headers["idempotency-key"]).toBe(written.payload.idempotencyKey);
  expect(written.headers["x-econovaria-csrf-token"]).toBe("M".repeat(43));
  expect(written.headers.authorization).toBeUndefined();
  expect(written.headers["x-player-session-token"]).toBeUndefined();
});

test("an exact conversation check gates a refused reply and restores the unsent draft", async ({ page, baseURL }, testInfo) => {
  await compact(page, testInfo);
  const renewed = deferred();
  const archived = thread(FIRST_ID, "A conversation outside Inbox", "Saved conversation history.");
  let checkCount = 0;
  const observed = await installMessages(page, baseURL, {
    search: () => ({ threads: [archived], nextCursor: "" }),
    async detail(id) {
      expect(id).toBe(FIRST_ID);
      checkCount++;
      if (checkCount === 3) await renewed.promise;
      return { ...archived, allowPlayerReplies: checkCount !== 2 };
    },
    send: () => ({ error: { code: "player_message_friendship_required" } }),
  });
  const search = searchPage(page);
  await search.search(QUERY);
  await search.form.getByRole("button", { name: `Open ${archived.title}`, exact: true }).press("Enter");
  const detail = page.locator("[data-player-message-search-detail]");
  const composer = detail.locator('form[data-endpoint="messageSend"]');
  await composer.locator("textarea").fill(DRAFT);
  await composer.getByRole("button", { name: "Send message", exact: true }).click();
  const unsentDraft = detail.getByRole("textbox", { name: "Unsent draft" });
  await expect(unsentDraft).toHaveValue(DRAFT);
  const check = detail.getByRole("button", { name: "Check conversation", exact: true });
  await expect(check).toBeVisible();
  try {
    await check.press("Enter");
    await expect.poll(() => observed.details.length).toBe(3);
    await expect(detail.getByText("Saved conversation history.", { exact: true })).toBeVisible();
    await expect(detail.getByRole("status")).toHaveText("Loading conversation…");
    await expect(composer).toHaveCount(0);
    await expect(unsentDraft).toHaveValue(DRAFT);
  } finally { renewed.release(); }
  await expect(composer.locator("textarea")).toHaveValue(DRAFT);
  await expect(detail.getByRole("heading", { name: archived.title, exact: true })).toBeFocused();
  expect(observed.writes.map(({ threadId, payload }) => [threadId, payload.body])).toEqual([[FIRST_ID, DRAFT]]);
  await expect(page.getByText("7 UNREAD", { exact: true })).toBeVisible();
});

function longHistory(id, title) {
  const full = Array.from({ length: 105 }, (_, index) => ({
    id: `msg_${(index + 1).toString(16).padStart(32, "0")}`,
    sender: "Class Archivist", initials: "CA", time: TIME,
    body: index === 1 ? "Message removed by an administrator." : `Saved message ${index + 1} · 기록된 대화`,
    moderated: index === 1,
  }));
  return (lo, hi, hasOlder = true) => ({
    ...thread(id, title, ""), messages: full.slice(lo - 1, hi),
    nextMessageCursor: hasOlder ? `${id}|2026-12-10T04:45:12.123456Z|${full[lo - 1].id}` : null,
  });
}

test("earlier history keeps the inbox and draft, with retry and focused chronological recovery", async ({ page, baseURL }, testInfo) => {
  await compact(page, testInfo);
  const saved = longHistory(INBOX_ID, INBOX_TITLE);
  const partialRead = deferred();
  let counts = 0;
  const initial = saved(56, 105);
  const observed = await installMessages(page, baseURL, {
    inbox: { unread: 7, threads: [initial] },
    async detail(id, cursor) {
      expect(id).toBe(INBOX_ID);
      if (++counts === 1) {
        await partialRead.promise;
        return { status: 400 };
      }
      if (counts === 2) return saved(6, 55);
      expect(cursor).toBe(saved(6, 55).nextMessageCursor);
      return saved(1, 5, false);
    },
  });
  const log = page.getByRole("region", { name: "Conversation history" });
  await expect(log.locator("article")).toHaveCount(50);
  const composer = page.locator('form[data-endpoint="messageSend"]').locator("textarea");
  await composer.fill(DRAFT);
  const load = page.getByRole("button", { name: "Load earlier messages", exact: true });
  try {
    if (testInfo.project.name.includes("mobile")) await load.tap();
    else await load.press("Enter");
    await expect(load).toHaveAttribute("aria-disabled", "true");
    await expect(page.getByText("Loading earlier messages…", { exact: true })).toBeVisible();
    await expect(composer).toHaveValue(DRAFT);
  } finally { partialRead.release(); }
  const retry = page.getByRole("button", { name: "Retry earlier messages" });
  await expect(retry).toBeFocused();
  await retry.press("Enter");
  await expect(log.locator("article")).toHaveCount(100);
  const boundary = log.getByText("Saved message 55 · 기록된 대화", { exact: true }).locator("../..");
  await expect(boundary).toBeFocused();
  await expect(boundary).toBeInViewport();
  await load.press("Enter");
  await expect(log.locator("article")).toHaveCount(105);
  await expect(log.locator("article").first()).toContainText("Saved message 1");
  await expect(log.locator("article").last()).toContainText("Saved message 105");
  await expect(log.getByText("Moderated", { exact: true })).toBeVisible();
  await expect(page.getByText("You’ve reached the earliest available messages.", { exact: true })).toBeVisible();
  await expect(composer).toHaveValue(DRAFT);
  await expect(page.getByText("7 UNREAD", { exact: true })).toBeVisible();
  expect(observed.details).toEqual([]);
  expect(observed.pages.map(({ cursor }) => cursor)).toEqual([
    initial.nextMessageCursor, initial.nextMessageCursor, saved(6, 55).nextMessageCursor,
  ]);
  expect(observed.writes).toEqual([]);
  await page.screenshot({ path: testInfo.outputPath("messages-inbox-history.png"), animations: "disabled" });
});

test("search opens fresh exact history, and the older read retires when selection changes", async ({ page, baseURL }, testInfo) => {
  await compact(page, testInfo);
  const saved = longHistory(FIRST_ID, "Retained older conversation");
  const late = deferred();
  let hold = true;
  const observed = await installMessages(page, baseURL, {
    search: () => ({ threads: [saved(105, 105)], nextCursor: "" }),
    async detail(id, cursor) {
      expect(id).toBe(FIRST_ID);
      if (!cursor) return saved(6, 105);
      expect(cursor).toBe(saved(6, 105).nextMessageCursor);
      if (hold) await late.promise;
      return saved(1, 5, false);
    },
  });
  const search = searchPage(page);
  await search.search(QUERY);
  const result = search.form.getByRole("button", { name: "Open Retained older conversation" });
  await result.press("Enter");
  const pane = page.locator("[data-player-message-search-detail]");
  const log = pane.getByRole("region", { name: "Conversation history" });
  await expect(log.locator("article")).toHaveCount(100);
  const load = pane.getByRole("button", { name: "Load earlier messages" });
  try {
    await load.press("Enter");
    await expect.poll(() => observed.pages.length).toBe(1);
    await pane.getByRole("button", { name: "Back to search results" }).press("Enter");
    await expect(pane).toHaveCount(0);
    await expect(result).toBeFocused();
  } finally { late.release(); }
  await expect(page.getByText("Saved message 1 · 기록된 대화", { exact: true })).toHaveCount(0);
  hold = false;
  await result.press("Enter");
  await expect(log.locator("article")).toHaveCount(100);
  await load.press("Enter");
  await expect(log.locator("article")).toHaveCount(105);
  await expect(log.locator("article").first()).toContainText("Saved message 1");
  await expect(page.getByText("7 UNREAD", { exact: true })).toBeVisible();
  expect(observed.details).toEqual([FIRST_ID, FIRST_ID]);
  expect(observed.pages.length).toBe(2);
  expect(observed.writes).toEqual([]);
  await page.screenshot({ path: testInfo.outputPath("messages-search-history.png"), animations: "disabled" });
});

test("an exact history denial removes the old writable view and keeps the unsent draft", async ({ page, baseURL }, testInfo) => {
  await compact(page, testInfo);
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  const initial = longHistory(INBOX_ID, INBOX_TITLE)(56, 105);
  const observed = await installMessages(page, baseURL, {
    inbox: { unread: 7, threads: [initial] },
    detail: () => ({ status: 404 }),
  });
  const log = page.getByRole("region", { name: "Conversation history" });
  await expect(log.locator("article")).toHaveCount(50);
  await page.locator('form[data-endpoint="messageSend"] textarea').fill(DRAFT);
  await page.getByRole("button", { name: "Load earlier messages" }).press("Enter");
  const status = page.getByText("This conversation is no longer available.", { exact: true });
  await expect(status).toBeFocused();
  await expect(log).toHaveCount(0);
  await expect(page.locator('form[data-endpoint="messageSend"]')).toHaveCount(0);
  const draft = page.getByRole("textbox", { name: "Unsent draft", exact: true });
  await expect(draft).toHaveValue(DRAFT);
  await expect(draft).not.toBeEditable();
  expect(observed.pages).toEqual([{ threadId: INBOX_ID, cursor: initial.nextMessageCursor }]);
  expect(observed.writes).toEqual([]);
  expect(pageErrors).toEqual([]);
});
