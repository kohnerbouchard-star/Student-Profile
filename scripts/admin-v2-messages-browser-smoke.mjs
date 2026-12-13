import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { chromium } from "playwright";
import { ADMIN_V2_FIXTURE_CSRF, ADMIN_V2_FIXTURE_GAME_ID, createAdminV2FixtureSession, startAdminV2FixtureServer } from "./admin-v2-browser-fixture-server.mjs";

const SCRIPT_DIRECTORY = path.dirname(fileURLToPath(import.meta.url));
const REPOSITORY_ROOT = path.resolve(SCRIPT_DIRECTORY, "..");
const EVIDENCE_DIRECTORY = path.resolve(
  process.env.ADMIN_V2_MESSAGES_EVIDENCE_DIR
    || path.join(REPOSITORY_ROOT, "docs", "operations", "evidence", "admin-ui-v2-messages"),
);
const PRIVATE_UUID = "40000000-0000-4000-8000-000000000004";
const PUBLIC_THREAD_ID = `thr_${"a".repeat(32)}`;
const PUBLIC_MESSAGE_ID = `msg_${"b".repeat(32)}`;
const RECOVERY_OTHER_GAME = "10000000-0000-4000-8000-000000000002";
const VIEWPORTS = Object.freeze([
  Object.freeze({ width: 1440, height: 900 }),
  Object.freeze({ width: 768, height: 1024 }),
  Object.freeze({ width: 390, height: 844 }),
  Object.freeze({ width: 320, height: 568 }),
]);

mkdirSync(EVIDENCE_DIRECTORY, { recursive: true });

const MIME_BY_EXTENSION = Object.freeze({
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
});

function fixtureHtml() {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <link rel="stylesheet" href="/admin/v2/styles/reset.css" />
  <link rel="stylesheet" href="/admin/v2/styles/tokens.css" />
  <link rel="stylesheet" href="/admin/v2/styles/base.css" />
  <link rel="stylesheet" href="/admin/v2/styles/components.css" />
  <link rel="stylesheet" href="/admin/v2/styles/utilities.css" />
  <link rel="stylesheet" href="/admin/v2/styles/routes/messages.css" />
  <title>Messages V2 browser fixture</title>
</head>
<body>
  <main id="fixtureRoot"></main>
  <script type="module">
    import { createMessagesController } from "/admin/v2/src/routes/messages/MessagesController.js";

    const PRIVATE_UUID = ${JSON.stringify(PRIVATE_UUID)};
    const PUBLIC_THREAD_ID = ${JSON.stringify(PUBLIC_THREAD_ID)};
    const PUBLIC_MESSAGE_ID = ${JSON.stringify(PUBLIC_MESSAGE_ID)};
    const scenario = new URL(location.href).searchParams.get("scenario") || "ready";
    let failReads = false;

    function message(index, overrides = {}) {
      return {
        id: index === 0 ? PUBLIC_MESSAGE_ID : \
          \`msg_\${index.toString(16).padStart(32, "0")}\`,
        senderType: index % 2 ? "player" : "admin",
        senderName: index % 2 ? "김민준" : "Administrator",
        body: index === 0
          ? \
            \`긴 한국어 메시지 — 시장 상황과 계약 조건을 검토합니다. \${"경제 토론 ".repeat(25)} \${PRIVATE_UUID}\`
          : \
            \`메시지 \${index} — high-volume thread review content.\`,
        hidden: index === 1,
        hiddenReason: index === 1 ? "교실 안전 검토" : "",
        createdAt: "2026-08-07T07:15:00.000Z",
        ...overrides,
      };
    }

    function payload() {
      const threads = scenario === "empty" ? [] : [{
        id: PUBLIC_THREAD_ID,
        type: "player",
        title: \
          \`국제 시장 토론 — 긴 한국어 제목과 비공개 식별자 \${PRIVATE_UUID}\`,
        contractKey: "contract-public-context",
        allowPlayerReplies: true,
        status: "disabled",
        moderationReason: "교실 운영 검토",
        retentionUntil: "2026-08-31T23:59:59.999Z",
        expired: false,
        createdAt: "2026-08-07T07:00:00.000Z",
        updatedAt: "2026-08-07T08:00:00.000Z",
        participants: [
          { reference: "PLAYER-001", displayName: \
            \`박서연 \${PRIVATE_UUID}\`, rosterLabel: "Y10 경제학", lastReadAt: "2026-08-07T08:05:00.000Z" },
          { reference: "PLAYER-002", displayName: "Jordan Lee", rosterLabel: "Y10 경제학", lastReadAt: null },
        ],
        messages: Array.from({ length: 100 }, (_, index) => message(index)),
        ownerUuid: PRIVATE_UUID,
        rawToken: "never-render-this-token",
      }];
      return {
        data: {
          threads,
          pagination: { limit: 25, offset: 0, returned: threads.length, hasMore: false },
        },
      };
    }

    let policy = { playerThreadsEnabled: true, defaultRetentionDays: 365, maxParticipants: 2, attachmentsEnabled: false };
    window.__policyWrites = [];
    const api = {
      async readPolicy() { return { data: { policy } }; },
      async updatePolicy(input) { window.__policyWrites.push(input.policy); policy = { ...policy, ...input.policy }; return { data: { policy } }; },
      async readMessages() {
        if (failReads) throw Object.assign(new Error("private backend trace service_role"), { status: 503 });
        return payload();
      },
      cancelMessagesRequest() { return false; },
      async moderateThread() { return { data: { outcome: "applied" } }; },
      async moderateMessage() { return { data: { outcome: "applied" } }; },
      async deleteExpiredThread() { return { data: { outcome: "applied" } }; },
    };
    const controller = createMessagesController({
      api,
      selectedGameId: "10000000-0000-4000-8000-000000000001",
      hasPermission: () => scenario !== "denied",
      cryptoObject: { randomUUID: () => "20000000-0000-4000-8000-000000000002" },
    });

    if (scenario === "stale") {
      await controller.load();
      failReads = true;
      await controller.load();
    } else {
      await controller.load();
    }

    const root = document.querySelector("#fixtureRoot");
    if (scenario === "denied") {
      const state = controller.getState();
      root.textContent = state.requestVersion === 0 && state.hasResolved === false
        ? "Permission denied before protected Messages read."
        : "Permission boundary failed.";
      root.dataset.permissionDenied = "true";
    } else {
      const view = controller.render();
      root.append(view.element);
    }
    window.__messagesController = controller;
    window.__messagesFixtureReady = true;
  </script>
</body>
</html>`;
}

function safeFilePath(urlPath) {
  let decoded;
  try {
    decoded = decodeURIComponent(urlPath);
  } catch {
    return null;
  }
  const candidate = path.resolve(REPOSITORY_ROOT, `.${decoded}`);
  return candidate === REPOSITORY_ROOT || candidate.startsWith(`${REPOSITORY_ROOT}${path.sep}`)
    ? candidate
    : null;
}

async function startServer() {
  const server = createServer((request, response) => {
    const url = new URL(request.url || "/", "http://127.0.0.1");
    if (url.pathname === "/fixture.html") {
      response.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
      response.end(fixtureHtml());
      return;
    }
    const filePath = safeFilePath(url.pathname);
    if (!filePath) {
      response.writeHead(403).end();
      return;
    }
    try {
      const bytes = readFileSync(filePath);
      response.writeHead(200, {
        "content-type": MIME_BY_EXTENSION[path.extname(filePath).toLowerCase()] || "application/octet-stream",
        "cache-control": "no-store",
      });
      response.end(bytes);
    } catch {
      response.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
      response.end("Not found");
    }
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  return {
    origin: `http://127.0.0.1:${address.port}`,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

async function waitForFixture(page) {
  await page.waitForFunction(() => window.__messagesFixtureReady === true);
}

async function assertNoHorizontalOverflow(page, label) {
  const width = await page.evaluate(() => ({
    client: document.documentElement.clientWidth,
    document: document.documentElement.scrollWidth,
    body: document.body.scrollWidth,
  }));
  assert.ok(width.document <= width.client + 1, `${label}: document overflow ${width.document}/${width.client}`);
  assert.ok(width.body <= width.client + 1, `${label}: body overflow ${width.body}/${width.client}`);
}

async function verifyReadyViewport(browser, server, viewport) {
  const context = await browser.newContext({ viewport, colorScheme: "dark", reducedMotion: "reduce" });
  const page = await context.newPage();
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.goto(`${server.origin}/fixture.html?scenario=ready`, { waitUntil: "networkidle" });
  await waitForFixture(page);

  await page.getByRole("heading", { level: 1, name: "Messages Moderation" }).waitFor();
  const renderedText = await page.locator("#fixtureRoot").textContent() || "";
  assert.match(renderedText, /국제 시장 토론/);
  assert.match(renderedText, /박서연/);
  assert.match(renderedText, /Disabled/);
  assert.match(renderedText, /100 messages/);
  assert.equal(renderedText.includes(PRIVATE_UUID), false, `${viewport.width}px rendered private UUID`);
  assert.equal(renderedText.includes(PUBLIC_THREAD_ID), false, `${viewport.width}px rendered public thread action key`);
  assert.equal(renderedText.includes(PUBLIC_MESSAGE_ID), false, `${viewport.width}px rendered public message action key`);
  assert.equal(renderedText.includes("never-render-this-token"), false, `${viewport.width}px rendered raw token`);
  assert.doesNotMatch(renderedText, /private backend trace|service_role/i);
  await assertNoHorizontalOverflow(page, `${viewport.width}x${viewport.height}`);

  const policyPanel = page.locator(".admin-messages-route__policy");
  const retentionScope = /default expiry for new Player-created conversations in this game/;
  await policyPanel.locator("summary").click();
  assert.match(await policyPanel.textContent(), retentionScope);
  await page.getByRole("button", { name: "Load policy", exact: true }).click();
  await policyPanel.getByText("Current game policy loaded.", { exact: true }).waitFor();
  // AdminField includes its required indicator in the accessible label.
  const retention = page.getByRole("spinbutton", { name: /^Default retention for new Player conversations \(days\)\s*Required$/i });
  assert.equal(await retention.getAttribute("required"), "");
  assert.match(await policyPanel.textContent(), retentionScope);
  await retention.fill("30");
  await page.getByLabel("Player-created conversations", { exact: true }).selectOption("false");
  await page.getByRole("button", { name: "Review policy changes" }).click();
  await page.getByText(/Default retention for new Player-created conversations: 30 days/).waitFor();
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  assert.equal(await page.evaluate(() => window.__policyWrites.length), 0);
  assert.equal(await retention.inputValue(), "30");
  await page.getByRole("button", { name: "Review policy changes" }).click();
  await page.getByRole("button", { name: "Save policy", exact: true }).click();
  await page.getByText("Messaging policy saved.", { exact: true }).waitFor();
  assert.match(await policyPanel.textContent(), retentionScope);
  assert.deepEqual(await page.evaluate(() => window.__policyWrites), [{ playerThreadsEnabled: false, defaultRetentionDays: 30 }]);
  await assertNoHorizontalOverflow(page, `${viewport.width}px policy`);

  const conversation = page.locator(".admin-messages-route__messages");
  await conversation.locator("summary").click();
  assert.equal(await page.locator(".admin-messages-route__message").count(), 100);
  await assertNoHorizontalOverflow(page, `${viewport.width}x${viewport.height} expanded`);

  await page.screenshot({
    path: path.join(EVIDENCE_DIRECTORY, `messages-ready-${viewport.width}x${viewport.height}.png`),
    fullPage: true,
  });
  assert.deepEqual(pageErrors, [], `${viewport.width}px emitted page errors`);
  await context.close();
}

async function verifyState(browser, server, scenario, expectedText) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: "dark" });
  const page = await context.newPage();
  await page.goto(`${server.origin}/fixture.html?scenario=${scenario}`, { waitUntil: "networkidle" });
  await waitForFixture(page);
  const renderedText = await page.locator("#fixtureRoot").textContent() || "";
  assert.match(renderedText, expectedText);
  assert.equal(renderedText.includes(PRIVATE_UUID), false);
  assert.doesNotMatch(renderedText, /private backend trace|service_role/i);
  await assertNoHorizontalOverflow(page, scenario);
  await context.close();
}

async function verifyMountedModeration(browser, fixture, viewport, { checkReplies = false, missingTarget = false } = {}) {
  const gameId = ADMIN_V2_FIXTURE_GAME_ID;
  const prefix = `/functions/v1/web-session-api/proxy/games/${gameId}/messages`;
  const title = `국제 경제 수업 대화 ${"InternationalMarketDiscussion".repeat(4)}`;
  const reason = "교실 정책 검토 · Classroom safety review";
  const context = await browser.newContext({ viewport, colorScheme: "dark", reducedMotion: "reduce" });
  const reads = [], writes = [], pageErrors = [];
  let hidden = false;
  const examples = [
    { title: "열린 수업 대화 · Active conversation", status: "active", expected: "Allowed by this conversation" },
    { title: "읽기 전용 수업 안내 · Read-only conversation", status: "active", allowPlayerReplies: false, expected: "Read-only for players" },
    { title: "일시 중지된 수업 대화 · Disabled conversation", status: "disabled", expected: "Unavailable while this conversation is disabled" },
    { title: "닫힌 수업 대화 · Closed conversation", status: "closed", expected: "Unavailable in a closed conversation" },
    { title: "보존 기한이 지난 수업 대화 · Expired conversation", status: "active", expired: true, expected: "Unavailable after expiry" },
  ];
  try {
    await context.addCookies([{ name: "admin-v2-scenario", value: "ready", url: fixture.origin }]);
    await context.addInitScript((session) => {
      sessionStorage.setItem("econovaria.admin.auth.v1", JSON.stringify(session));
      localStorage.setItem("econovaria.device.v1", "a0000000-0000-4000-8000-00000000000a");
    }, createAdminV2FixtureSession("ready"));
    await context.route((url) => url.origin === fixture.origin
      && (url.pathname === prefix || url.pathname.startsWith(prefix + "/")), async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      assert.equal(request.headers()["x-econovaria-game-id"], gameId);
      assert.equal(request.headers().authorization, undefined);
      if (url.pathname === prefix && request.method() === "GET") {
        reads.push(url.search);
        if (missingTarget && reads.length > 1) {
          if (reads.length === 2) return route.fulfill({ status: 503, json: { code: "UPSTREAM_UNAVAILABLE" } });
          return route.fulfill({ json: { data: { threads: [], pagination: { returned: 0, limit: 25, offset: 0 } } } });
        }
        const threads = checkReplies ? examples.map(({ title, status, expired = false, allowPlayerReplies = true }, index) => ({
          id: `thr_${String(index + 1).padStart(32, "e")}`, type: "player", title, status, expired, allowPlayerReplies,
          retentionUntil: expired ? "2026-08-01T00:00:00Z" : "2027-08-01T00:00:00Z",
          participants: [{ displayName: "김하늘 International economics participant", reference: "STUDENT-PUBLIC-01" }],
          messages: [{ id: `msg_${String(index + 1).padStart(32, "e")}`, senderType: "player", senderName: "김하늘",
            body: "기록된 수업 대화 · Retained classroom message." }],
        })) : [{
          id: PUBLIC_THREAD_ID, type: "player", title, status: "active", allowPlayerReplies: true,
          participants: [{ displayName: "김하늘 International economics participant", reference: "STUDENT-PUBLIC-01" }],
          messages: [{ id: PUBLIC_MESSAGE_ID, senderType: "player", senderName: "김하늘",
            body: "시장 토론 · " + "InternationalClassroomMarket ".repeat(12), hidden, hiddenReason: hidden ? reason : "" }],
        }];
        return route.fulfill({ json: { data: { threads, pagination: { returned: threads.length, limit: 25, offset: 0 } } } });
      }
      assert.equal(request.method(), "POST");
      assert.equal(url.pathname, `${prefix}/threads/${PUBLIC_THREAD_ID}/messages/${PUBLIC_MESSAGE_ID}/hide`);
      assert.equal(request.headers()["x-econovaria-csrf-token"], ADMIN_V2_FIXTURE_CSRF);
      const body = request.postDataJSON();
      assert.equal(body.reason, reason);
      assert.match(body.idempotencyKey, /^admin\.messages\.message\.hide\./u);
      assert.equal(request.headers()["idempotency-key"], body.idempotencyKey);
      writes.push(body.reason);
      if (missingTarget) {
        return route.fulfill({ status: 404, json: { code: "message_thread_not_found", retryable: false } });
      }
      hidden = true;
      return route.fulfill({ json: { data: { outcome: "applied" } } });
    });

    const page = await context.newPage();
    page.on("pageerror", (error) => pageErrors.push(error.message));
    await page.goto(`${fixture.origin}/admin/v2.html?game=${gameId}#messages`, { waitUntil: "domcontentloaded" });
    await page.locator('.admin-messages-route[data-admin-v2-state="ready"]').waitFor();
    await page.getByText("Review conversations and moderate messages in this class.", { exact: true }).waitFor();
    if (checkReplies) {
      const conversation = (title) => page.locator(".admin-messages-route__thread").filter({ has: page.getByRole("heading", { name: title, exact: true }) });
      for (const { title, expected } of examples) await conversation(title).getByText(expected, { exact: true }).waitFor();
      const disabled = conversation(examples[2].title);
      const expired = conversation(examples[4].title);
      await disabled.getByRole("button", { name: "Enable conversation", exact: true }).waitFor();
      await expired.getByRole("button", { name: "Delete expired content", exact: true }).waitFor();
      await disabled.locator(".admin-messages-route__messages summary").press("Enter");
      await disabled.getByText(/Retained classroom message/).waitFor();
      await assertNoHorizontalOverflow(page, `installed reply states ${viewport.width}px`);
      await disabled.evaluate((card) => card.scrollIntoView({ block: "center" }));
      const capture = `messages-replies-disabled-${viewport.width}x${viewport.height}.png`;
      await page.screenshot({ path: path.join(EVIDENCE_DIRECTORY, capture), animations: "disabled" });
      await expired.evaluate((card) => card.scrollIntoView({ block: "center" }));
      const expiredCapture = `messages-replies-expired-${viewport.width}x${viewport.height}.png`;
      await page.screenshot({ path: path.join(EVIDENCE_DIRECTORY, expiredCapture), animations: "disabled" });
      assert.deepEqual(reads, ["?status=all&limit=25&offset=0"]);
      assert.deepEqual(writes, []);
      assert.deepEqual(pageErrors, []);
      return { viewport, labels: examples.map(({ expected }) => expected), reads: reads.length, writes: writes.length, captures: [capture, expiredCapture] };
    }
    const closeConversation = page.getByRole("button", { name: "Close conversation", exact: true });
    await closeConversation.focus();
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("alertdialog", { name: "Confirm moderation action" });
    const cancel = dialog.getByRole("button", { name: "Cancel", exact: true });
    assert.equal(await cancel.evaluate((node) => node === document.activeElement), true);
    const message = dialog.locator(".admin-confirm-dialog__message");
    assert.equal(await message.textContent(), `Close ${title}?`);
    assert.equal(await message.evaluate((node) => {
      const { left, right } = node.getBoundingClientRect();
      const body = node.closest(".admin-dialog__body");
      const range = document.createRange();
      range.selectNodeContents(node);
      return body.scrollWidth === body.clientWidth
        && [...range.getClientRects()].every((fragment) => fragment.left >= left - 1 && fragment.right <= right + 1);
    }), true, "The full wrapped conversation title fits in the review");
    await assertNoHorizontalOverflow(page, `installed moderation ${viewport.width}px`);
    await page.screenshot({ path: path.join(EVIDENCE_DIRECTORY, `messages-review-${viewport.width}x${viewport.height}.png`) });
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden" });
    assert.equal(await closeConversation.evaluate((node) => node === document.activeElement), true);
    assert.deepEqual(writes, []);

    const disclosure = page.locator(".admin-messages-route__messages");
    await disclosure.locator("summary").press("Enter");
    await disclosure.getByRole("button", { name: "Hide message", exact: true }).press("Enter");
    const reasonField = dialog.getByRole("textbox", { name: "Message moderation reason" });
    await dialog.getByRole("button", { name: "Apply action", exact: true }).press("Enter");
    await dialog.getByText("Enter a specific reason for this moderation action.", { exact: true }).waitFor();
    assert.deepEqual(writes, []);
    assert.equal(await reasonField.evaluate((node) => node === document.activeElement), true);
    await reasonField.fill(reason);
    await page.keyboard.press("Tab");
    await page.keyboard.press("Tab");
    const apply = dialog.getByRole("button", { name: "Apply action", exact: true });
    assert.equal(await apply.evaluate((node) => node === document.activeElement), true);
    if (missingTarget) {
      await page.keyboard.press("Enter");
      await dialog.waitFor({ state: "hidden" });
      await page.getByText("Moderation target changed", { exact: true }).waitFor();
      const refresh = page.locator(".admin-page-frame__actions").getByRole("button", { name: "Refresh", exact: true });
      assert.equal(await refresh.evaluate((node) => node === document.activeElement), true);
      assert.equal(await disclosure.getByRole("button", { name: "Hide message", exact: true }).isDisabled(), true);
      assert.equal(await disclosure.evaluate((node) => node.open), true);
      assert.equal(reads.length, 1, "The stale response does not automatically read or replay");
      const capture = `messages-moderation-target-changed-${viewport.width}x${viewport.height}.png`;
      await assertNoHorizontalOverflow(page, `missing moderation target ${viewport.width}px`);
      await page.screenshot({ path: path.join(EVIDENCE_DIRECTORY, capture), animations: "disabled" });
      await page.keyboard.press("Enter");
      await page.locator('.admin-messages-route[data-admin-v2-state="stale"]').waitFor();
      assert.equal(await disclosure.getByRole("button", { name: "Hide message", exact: true }).isDisabled(), true);
      assert.equal(await disclosure.evaluate((node) => node.open), true);
      await refresh.press("Enter");
      await page.getByText("No messages yet", { exact: true }).waitFor();
      assert.equal(await disclosure.count(), 0);
      assert.deepEqual(reads, Array(3).fill("?status=all&limit=25&offset=0"));
      assert.deepEqual(writes, [reason]);
      assert.deepEqual(pageErrors, []);
      return { viewport, reads: reads.length, refusedWrites: writes.length, capture };
    }
    const reread = page.waitForResponse((response) => new URL(response.url()).pathname === prefix && response.request().method() === "GET");
    await page.keyboard.press("Enter");
    await reread;
    await page.locator('.admin-messages-route[data-admin-v2-state="ready"] .admin-messages-route__message[data-hidden="true"]').waitFor();
    assert.equal(await disclosure.evaluate((node) => node.open), true);
    const restore = disclosure.getByRole("button", { name: "Restore message", exact: true });
    assert.equal(await restore.evaluate((node) => node === document.activeElement), true);
    await disclosure.getByText(reason, { exact: true }).waitFor();
    assert.deepEqual(reads, Array(2).fill("?status=all&limit=25&offset=0"));
    assert.deepEqual(writes, [reason]);
    assert.deepEqual(pageErrors, []);
    await page.screenshot({ path: path.join(EVIDENCE_DIRECTORY, `messages-review-restored-${viewport.width}x${viewport.height}.png`) });
  } finally {
    await context.close();
  }
}

async function verifyMountedPolicyRecovery(browser, fixture, viewport) {
  const gameId = ADMIN_V2_FIXTURE_GAME_ID;
  const sameTerms = viewport.width === 320;
  const label = `${viewport.width}x${viewport.height}`;
  const prefix = (id) => `/functions/v1/web-session-api/proxy/games/${id}/messages`;
  const initial = { playerThreadsEnabled: true, defaultRetentionDays: 365, maxParticipants: 2, attachmentsEnabled: false };
  let active = { ...initial };
  const foreign = { ...initial, defaultRetentionDays: 90 };
  const reads = [], writes = [], requestKeys = [], pageErrors = [], captures = [];
  const context = await browser.newContext({ viewport, colorScheme: "dark", reducedMotion: "reduce", hasTouch: sameTerms });
  try {
    await context.addCookies([{ name: "admin-v2-scenario", value: "ready", url: fixture.origin }]);
    const session = createAdminV2FixtureSession("ready");
    const second = { ...session.activeGameSessions[0], id: RECOVERY_OTHER_GAME, gameSessionId: RECOVERY_OTHER_GAME, name: "Other policy class" };
    await context.addInitScript((data) => {
      sessionStorage.setItem("econovaria.admin.auth.v1", JSON.stringify(data));
      localStorage.setItem("econovaria.device.v1", "a0000000-0000-4000-8000-00000000000a");
    }, session);
    await context.route("**/functions/v1/web-session-api/status", async (route) => {
      const response = await route.fetch();
      const status = await response.json();
      return route.fulfill({ response, json: { ...status, activeGameSessions: [...status.activeGameSessions, second] } });
    });
    await context.route((url) => url.origin === fixture.origin
      && [gameId, RECOVERY_OTHER_GAME].some((id) => url.pathname === prefix(id) || url.pathname === `${prefix(id)}/policy`), async (route) => {
      const request = route.request();
      const path = new URL(request.url()).pathname;
      const selected = path.startsWith(prefix(gameId)) ? gameId : RECOVERY_OTHER_GAME;
      assert.equal(request.headers()["x-econovaria-game-id"], selected);
      assert.equal(request.headers().authorization, undefined);
      if (path === prefix(selected)) {
        assert.equal(request.method(), "GET");
        return route.fulfill({ json: { data: { threads: [{
          id: PUBLIC_THREAD_ID, type: "player", title: "Class conversation", status: "active", participants: [], messages: [],
        }], pagination: { returned: 1, limit: 25, offset: 0 } } } });
      }
      if (request.method() === "GET") {
        reads.push(selected);
        if (reads.length === 2) return route.fulfill({ status: 503, json: { code: "UPSTREAM_UNAVAILABLE" } });
        return route.fulfill({ json: { data: { policy: selected === gameId ? active : foreign } } });
      }
      assert.equal(request.method(), "POST");
      assert.equal(selected, gameId);
      assert.equal(request.headers()["x-econovaria-csrf-token"], ADMIN_V2_FIXTURE_CSRF);
      const key = request.headers()["idempotency-key"];
      assert.match(key, /^admin\.messages\.policy\.update\./u);
      assert.equal(request.headers()["x-request-id"], key);
      requestKeys.push(key);
      const policy = request.postDataJSON();
      writes.push(policy);
      active = { ...active, ...policy };
      if (writes.length === 1 || writes.length === 3) {
        if (!sameTerms && writes.length === 1) active = { ...active, playerThreadsEnabled: true, defaultRetentionDays: 60 };
        return route.abort("failed");
      }
      return route.fulfill({ json: { data: { policy: active } } });
    });

    const page = await context.newPage();
    page.on("pageerror", (error) => pageErrors.push(error.message));
    const route = page.locator('.admin-messages-route[data-admin-v2-state="ready"]');
    const panel = page.locator(".admin-messages-route__policy");
    const retention = panel.getByRole("spinbutton", { name: /^Default retention for new Player conversations/ });
    const enabled = panel.getByLabel("Player-created conversations", { exact: true });
    const review = panel.getByRole("button", { name: "Review policy changes", exact: true });
    const dialog = page.getByRole("alertdialog", { name: "Update messaging policy?" });
    const save = dialog.getByRole("button", { name: "Save policy", exact: true });
    const check = panel.getByRole("button", { name: "Check current policy", exact: true });
    const capture = async (state) => {
      const name = `messages-policy-${state}-${label}.png`;
      await page.screenshot({ path: path.join(EVIDENCE_DIRECTORY, name), animations: "disabled" });
      captures.push(name);
    };
    const setDraft = async (days) => {
      await retention.fill(String(days));
      await enabled.selectOption("false");
      await review.press("Enter");
      const cancel = dialog.getByRole("button", { name: "Cancel", exact: true });
      assert.equal(await cancel.evaluate((node) => node === document.activeElement), true);
    };
    await page.goto(`${fixture.origin}/admin/v2.html?game=${gameId}#messages`, { waitUntil: "domcontentloaded" });
    await route.waitFor();
    await panel.locator("summary").press("Enter");
    await panel.getByRole("button", { name: "Load policy", exact: true }).press("Enter");
    await panel.getByText("Current game policy loaded.", { exact: true }).waitFor();
    await setDraft(30);
    if (sameTerms) await save.tap();
    else await save.press("Enter");
    await dialog.waitFor({ state: "hidden" });
    await panel.getByText(/couldn’t confirm the save/).waitFor();
    assert.equal(await check.evaluate((node) => node === document.activeElement), true);
    assert.equal(await retention.inputValue(), "30");
    assert.equal(await retention.isDisabled(), true);
    assert.equal(await review.isDisabled(), true);
    await panel.locator("form").evaluate((form) => form.requestSubmit());
    assert.equal(await dialog.isVisible(), false);
    assert.deepEqual(reads, [gameId]);
    assert.deepEqual(writes, [{ playerThreadsEnabled: false, defaultRetentionDays: 30 }]);
    await assertNoHorizontalOverflow(page, `policy recovery ${label}`);
    await capture("unconfirmed");

    if (sameTerms) {
      const refreshed = page.waitForResponse((response) => new URL(response.url()).pathname === prefix(gameId) && response.request().method() === "GET");
      await page.locator(".admin-page-frame__actions").getByRole("button", { name: "Refresh", exact: true }).press("Enter");
      await refreshed;
      await route.waitFor();
    } else {
      await page.evaluate(() => { location.hash = "#overview"; });
      await page.getByRole("heading", { level: 1, name: "Overview", exact: true }).waitFor();
      await page.evaluate(() => { location.hash = "#messages"; });
      await route.waitFor();
    }
    await check.waitFor();
    assert.equal(await retention.inputValue(), "30");
    assert.equal(await review.isDisabled(), true);
    assert.deepEqual(reads, [gameId]);
    await check.press("Enter");
    await panel.getByText(/couldn’t check the current policy/).waitFor();
    assert.equal(await check.evaluate((node) => node === document.activeElement), true);
    assert.equal(await review.isDisabled(), true);
    assert.equal(await retention.inputValue(), "30");
    assert.equal(writes.length, 1);
    await check.press("Enter");
    await panel.getByText(sameTerms ? "The current policy matches your draft." : /current policy differs from the last attempt/).waitFor();
    assert.deepEqual(reads, [gameId, gameId, gameId]);
    if (sameTerms) {
      assert.equal(await review.isDisabled(), true);
      assert.equal(await panel.getByText("Messaging policy saved.", { exact: true }).count(), 0);
      await capture("matched");
    } else {
      const comparison = panel.locator('[aria-label="Policy check result"]');
      assert.match(await comparison.innerText(), /Current policy.*allowed.*60 days.*Last attempted change.*disabled.*30 days/s);
      assert.equal(await review.isDisabled(), false);
      await capture("different");
      await review.press("Enter");
      assert.match(await dialog.locator(".admin-confirm-dialog__changes").innerText(), /60 days.*30 days/s);
      assert.equal(writes.length, 1);
      await save.press("Enter");
      await panel.getByText("Messaging policy saved.", { exact: true }).waitFor();
      assert.equal(writes.length, 2);
      await setDraft(45);
      await save.press("Enter");
      await panel.getByText(/couldn’t confirm the save/).waitFor();
      const navigation = page.getByRole("button", { name: "Open navigation", exact: true });
      if (await navigation.isVisible()) await navigation.press("Enter");
      await page.getByRole("button", { name: /Select game,/ }).press("Enter");
      await page.getByRole("dialog", { name: "Select game" }).getByRole("button", { name: /Other policy class/ }).press("Enter");
      await page.waitForURL((url) => url.searchParams.get("game") === RECOVERY_OTHER_GAME && url.hash === "#messages");
      await route.waitFor();
      await panel.locator("summary").press("Enter");
      assert.equal(await check.count(), 0);
      assert.equal(await retention.inputValue(), "");
      assert.equal(await review.isDisabled(), true);
      await panel.getByRole("button", { name: "Load policy", exact: true }).press("Enter");
      await panel.getByText("Current game policy loaded.", { exact: true }).waitFor();
      assert.equal(await retention.inputValue(), "90");
      assert.deepEqual(reads, [gameId, gameId, gameId, RECOVERY_OTHER_GAME]);
      assert.equal(writes.length, 3);
    }
    await assertNoHorizontalOverflow(page, `policy recovery ${label}`);
    assert.deepEqual(pageErrors, []);
    assert.equal(new Set(requestKeys).size, writes.length);
    return { label, readOutcome: sameTerms ? "matched" : "different", scopedReads: reads.length, writes: writes.length, captures };
  } finally {
    await context.close();
  }
}

async function verifyMountedSearchRecovery(browser, fixture, viewport) {
  const firstClass = ADMIN_V2_FIXTURE_GAME_ID;
  const secondClass = RECOVERY_OTHER_GAME;
  const firstPrefix = `/functions/v1/web-session-api/proxy/games/${firstClass}/messages`;
  const secondPrefix = `/functions/v1/web-session-api/proxy/games/${secondClass}/messages`;
  const previousQuery = "한강 시장 " + "교실대화".repeat(15);
  const requestedQuery = "새로운 항구";
  const priorTitle = "Previous active conversation";
  const newTitle = "Requested closed conversation";
  const otherTitle = "Other class conversation";
  const context = await browser.newContext({ viewport, reducedMotion: "reduce" });
  const reads = [], pageErrors = [];
  const rejected = Promise.withResolvers();
  const retryReady = Promise.withResolvers();
  let firstPageAttempts = 0;
  try {
    await context.addCookies([{ name: "admin-v2-scenario", value: "ready", url: fixture.origin }]);
    const session = createAdminV2FixtureSession("ready");
    const other = { ...session.activeGameSessions[0], id: secondClass, gameSessionId: secondClass, name: "Other messaging class" };
    await context.addInitScript((session) => {
      sessionStorage.setItem("econovaria.admin.auth.v1", JSON.stringify(session));
      localStorage.setItem("econovaria.device.v1", "a0000000-0000-4000-8000-00000000000a");
    }, session);
    await context.route("**/functions/v1/web-session-api/status", async (route) => {
      const response = await route.fetch();
      const status = await response.json();
      await route.fulfill({ response, json: { ...status, activeGameSessions: [...status.activeGameSessions, other] } });
    });
    await context.route((url) => url.origin === fixture.origin && [firstPrefix, secondPrefix].includes(url.pathname), async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      const gameId = url.pathname === firstPrefix ? firstClass : secondClass;
      const query = url.searchParams.get("q") || "";
      const status = url.searchParams.get("status");
      const offset = Number(url.searchParams.get("offset"));
      assert.equal(request.method(), "GET");
      assert.equal(request.headers()["x-econovaria-game-id"], gameId);
      reads.push({ gameId, query, status, offset });
      if (query === requestedQuery && offset === 0) {
        firstPageAttempts += 1;
        if (firstPageAttempts === 1) {
          await rejected.promise;
          return route.fulfill({ status: 503, json: { code: "UPSTREAM_UNAVAILABLE" } });
        }
        await retryReady.promise;
      }
      const isOther = gameId === secondClass;
      const isRequested = query === requestedQuery;
      const title = isOther ? otherTitle : isRequested ? newTitle : priorTitle;
      const id = `thr_${(isOther ? "c" : isRequested ? "b" : "a").repeat(32)}`;
      return route.fulfill({ json: { data: { threads: [{
        id, type: "player", title, status: isRequested ? "closed" : "active", participants: [],
        messages: [{ id: PUBLIC_MESSAGE_ID, senderName: "Synthetic Player", senderType: "player", body: "Retained conversation message." }],
      }], pagination: { returned: 1, limit: 25, offset, hasMore: !isOther && (!isRequested || offset === 0) } } } });
    });

    const page = await context.newPage();
    page.on("pageerror", (error) => pageErrors.push(error.message));
    const route = page.locator(".admin-messages-route");
    const state = (value) => page.locator(`.admin-messages-route[data-admin-v2-state="${value}"]`);
    const search = page.getByRole("searchbox", { name: "Search messages", exact: true });
    const status = page.getByLabel("Conversation state", { exact: true });
    const apply = page.getByRole("button", { name: "Apply filters", exact: true });
    const pager = page.getByRole("navigation", { name: "Messages pages", exact: true });
    const next = pager.getByRole("button", { name: "Next", exact: true });
    const previous = pager.getByRole("button", { name: "Previous", exact: true });
    const prior = page.getByRole("heading", { name: priorTitle, exact: true });
    const fresh = page.getByRole("heading", { name: newTitle, exact: true });
    const disclosure = page.locator(".admin-messages-route__messages");
    const snapshot = page.getByText(`Showing last loaded results for “${previousQuery}” · active conversations.`, { exact: true });
    const isFocused = (locator) => locator.evaluate((node) => node === document.activeElement);
    async function keyboardRead(query, offset, activate) {
      const pending = page.waitForResponse((response) => {
        const url = new URL(response.url());
        return response.request().method() === "GET" && url.pathname === firstPrefix
          && url.searchParams.get("q") === query && Number(url.searchParams.get("offset")) === offset;
      });
      await activate();
      const response = await pending;
      assert.equal(response.status(), 200);
      await state("ready").waitFor();
    }

    await page.goto(`${fixture.origin}/admin/v2.html?game=${firstClass}#messages`, { waitUntil: "domcontentloaded" });
    await state("ready").waitFor();
    await search.fill(previousQuery);
    await status.selectOption("active");
    await keyboardRead(previousQuery, 0, () => search.press("Enter"));
    assert.equal(await isFocused(search), true);
    await keyboardRead(previousQuery, 25, () => next.press("Enter"));
    assert.equal(await isFocused(next), true);
    await disclosure.locator("summary").press("Enter");
    await disclosure.getByText("Retained conversation message.", { exact: true }).waitFor();

    await search.fill(requestedQuery);
    await status.selectOption("closed");
    await apply.press("Enter");
    await state("refreshing").waitFor();
    assert.equal(await route.getAttribute("aria-busy"), "true");
    await route.getByText("Loading the requested results…", { exact: true }).waitFor();
    await snapshot.waitFor();
    assert.equal(await isFocused(apply), true);
    assert.equal(await next.isDisabled(), true);
    assert.equal(await previous.isDisabled(), true);
    rejected.resolve();

    await state("stale").waitFor();
    const stale = route.getByRole("region", { name: "Data may be out of date", exact: true });
    const retry = stale.getByRole("button", { name: "Retry requested results", exact: true });
    await stale.getByText("The requested results didn’t load. You can retry or review the last loaded results.", { exact: true }).waitFor();
    assert.equal(await stale.getAttribute("aria-live"), "polite");
    assert.equal(await isFocused(retry), true);
    assert.equal(await search.inputValue(), requestedQuery);
    assert.equal(await status.inputValue(), "closed");
    assert.equal(await next.isDisabled(), true);
    assert.equal(await previous.isDisabled(), true);
    assert.equal(await prior.isVisible(), true);
    assert.equal(await disclosure.evaluate((node) => node.open), true);
    await pager.getByText("26–26", { exact: true }).waitFor();
    await next.evaluate((node) => node.click());
    assert.equal(reads.length, 4);
    await assertNoHorizontalOverflow(page, `retained Messages search ${viewport.width}px`);
    const capture = `messages-search-recovery-${viewport.width}x${viewport.height}.png`;
    await snapshot.scrollIntoViewIfNeeded();
    await page.screenshot({ path: path.join(EVIDENCE_DIRECTORY, capture), animations: "disabled" });

    await retry.press("Enter");
    await state("refreshing").waitFor();
    const progress = route.getByText("Loading the requested results…", { exact: true });
    assert.equal(await isFocused(progress), true);
    retryReady.resolve();
    await fresh.waitFor();
    await state("ready").waitFor();
    assert.equal(await isFocused(search), true);
    assert.equal(await prior.count(), 0);
    assert.equal(await snapshot.count(), 0);
    assert.equal(await next.isEnabled(), true);
    await keyboardRead(requestedQuery, 25, () => next.press("Enter"));
    assert.equal(await next.isDisabled(), true);
    assert.equal(await isFocused(pager.getByText("26–26", { exact: true })), true);
    const navigation = page.getByRole("button", { name: "Open navigation", exact: true });
    if (await navigation.isVisible()) await navigation.press("Enter");
    await page.getByRole("button", { name: /Select game,/ }).press("Enter");
    await page.getByRole("dialog", { name: "Select game" }).getByRole("button", { name: /Other messaging class/ }).press("Enter");
    await page.waitForURL((url) => url.searchParams.get("game") === secondClass && url.hash === "#messages");
    await page.getByRole("heading", { name: otherTitle, exact: true }).waitFor();
    assert.equal(await search.inputValue(), "");
    assert.equal(await status.inputValue(), "all");
    assert.equal(await fresh.count(), 0);
    assert.deepEqual(reads, [
      { gameId: firstClass, query: "", status: "all", offset: 0 },
      { gameId: firstClass, query: previousQuery, status: "active", offset: 0 },
      { gameId: firstClass, query: previousQuery, status: "active", offset: 25 },
      { gameId: firstClass, query: requestedQuery, status: "closed", offset: 0 },
      { gameId: firstClass, query: requestedQuery, status: "closed", offset: 0 },
      { gameId: firstClass, query: requestedQuery, status: "closed", offset: 25 },
      { gameId: secondClass, query: "", status: "all", offset: 0 },
    ]);
    assert.deepEqual(pageErrors, []);
    return { viewport, readCount: reads.length, capture, reads };
  } finally {
    rejected.resolve();
    retryReady.resolve();
    await context.close();
  }
}

async function verifyMountedOlderHistory(browser, fixture, viewport) {
  const gameId = ADMIN_V2_FIXTURE_GAME_ID;
  const prefix = `/functions/v1/web-session-api/proxy/games/${gameId}/messages`;
  const historyPath = `${prefix}/threads/${PUBLIC_THREAD_ID}/messages`;
  const id = (n) => `msg_${n.toString(16).padStart(32, "0")}`;
  const target = id(75);
  const reason = "Earlier classroom moderation review";
  const message = (n) => ({
    id: id(n), senderName: "김하늘 Workshop participant", senderType: "player", body: `Stored message ${n}`,
    hidden: n === 75 && hidden, hiddenReason: n === 75 && hidden ? reason : "",
  });
  let hidden = false;
  const pending = Promise.withResolvers();
  const historyReads = [], writes = [], errors = [];
  const context = await browser.newContext({ viewport, reducedMotion: "reduce" });
  try {
    await context.addCookies([{ name: "admin-v2-scenario", value: "ready", url: fixture.origin }]);
    await context.addInitScript((session) => {
      sessionStorage.setItem("econovaria.admin.auth.v1", JSON.stringify(session));
      localStorage.setItem("econovaria.device.v1", "a0000000-0000-4000-8000-00000000000a");
    }, createAdminV2FixtureSession("ready"));
    await context.route((url) => url.origin === fixture.origin && (
      url.pathname === prefix || url.pathname === historyPath || url.pathname.startsWith(historyPath + "/")
    ), async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      assert.equal(request.headers()["x-econovaria-game-id"], gameId);
      if (url.pathname === prefix) {
        assert.equal(request.method(), "GET");
        return route.fulfill({ json: { data: {
          threads: [{ id: PUBLIC_THREAD_ID, title: "Long retained conversation", type: "player", status: "closed",
            messages: Array.from({ length: 100 }, (_, index) => message(index + 100)) }],
          pagination: { limit: 25, offset: 0, returned: 1, hasMore: false },
        } } });
      }
      if (url.pathname === historyPath) {
        assert.equal(request.method(), "GET");
        assert.equal(url.searchParams.get("limit"), "25");
        const before = url.searchParams.get("before");
        assert.ok([id(100), id(75)].includes(before));
        historyReads.push(before);
        if (historyReads.length === 1) {
          await pending.promise;
          return route.fulfill({ status: 503, json: { code: "UPSTREAM_UNAVAILABLE" } });
        }
        const messages = before === id(100)
          ? Array.from({ length: 25 }, (_, index) => message(index + 75))
          : [message(74)];
        return route.fulfill({ json: {
          data: { threadId: PUBLIC_THREAD_ID, messages, nextBefore: before === id(100) ? id(75) : null },
        } });
      }
      assert.equal(request.method(), "POST");
      assert.equal(request.headers()["x-econovaria-csrf-token"], ADMIN_V2_FIXTURE_CSRF);
      const hiddenNow = !hidden;
      assert.equal(url.pathname, `${historyPath}/${target}/${hiddenNow ? "hide" : "unhide"}`);
      const body = request.postDataJSON();
      assert.equal(body.reason, hiddenNow ? reason : "");
      assert.equal(request.headers()["idempotency-key"], body.idempotencyKey);
      writes.push({ hidden: hiddenNow, target });
      hidden = hiddenNow;
      return route.fulfill({ json: { data: {
        outcome: "applied", threadId: PUBLIC_THREAD_ID, messageId: target, messageHidden: hidden,
      } } });
    });
    const page = await context.newPage();
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(`${fixture.origin}/admin/v2.html?game=${gameId}#messages`, { waitUntil: "domcontentloaded" });
    await page.locator('.admin-messages-route[data-admin-v2-state="ready"]').waitFor();
    const disclosure = page.locator(".admin-messages-route__messages");
    const earlier = disclosure.getByRole("region", { name: "Older messages", exact: true });
    const heading = earlier.getByRole("heading", { name: "Older messages", exact: true });
    const focused = (control) => control.evaluate((node) => node === document.activeElement);
    await disclosure.getByText("100 recent messages", { exact: true }).waitFor();
    await disclosure.locator("summary").press("Enter");
    await disclosure.getByRole("button", { name: "Review older messages", exact: true }).press("Enter");
    const loading = earlier.getByText("Loading older messages…", { exact: true });
    await loading.waitFor();
    assert.equal(await focused(loading), true);
    pending.resolve();
    const retry = earlier.getByRole("button", { name: "Retry older messages", exact: true });
    await retry.waitFor();
    assert.equal(await focused(retry), true);
    await retry.press("Enter");
    await earlier.getByText("Stored message 75", { exact: true }).waitFor();
    assert.equal(await focused(heading), true);
    assert.equal(await disclosure.evaluate((node) => node.open), true);
    await assertNoHorizontalOverflow(page, `older Messages navigation ${viewport.width}px`);
    const navigationCapture = `messages-older-history-navigation-${viewport.width}x${viewport.height}.png`;
    await page.screenshot({ path: path.join(EVIDENCE_DIRECTORY, navigationCapture), animations: "disabled" });
    await earlier.getByRole("button", { name: "Load earlier messages", exact: true }).press("Enter");
    await earlier.getByText("Stored message 74", { exact: true }).waitFor();
    await earlier.getByText("These are the earliest retained messages.", { exact: true }).waitFor();
    await earlier.getByRole("button", { name: "Back to newer messages", exact: true }).press("Enter");

    const card = earlier.locator(".admin-messages-route__message").filter({
      has: page.getByText("Stored message 75", { exact: true }),
    });
    const dialog = page.getByRole("alertdialog", { name: "Confirm moderation action", exact: true });
    await card.getByRole("button", { name: "Hide message", exact: true }).press("Enter");
    const cancel = dialog.getByRole("button", { name: "Cancel", exact: true });
    assert.equal(await focused(cancel), true);
    await dialog.getByRole("textbox", { name: "Message moderation reason", exact: true }).fill(reason);
    await dialog.getByRole("button", { name: "Apply action", exact: true }).press("Enter");
    const restore = card.getByRole("button", { name: "Restore message", exact: true });
    await restore.waitFor();
    assert.equal(await focused(restore), true);
    await card.getByText(reason, { exact: true }).waitFor();

    const refresh = earlier.getByRole("button", { name: "Refresh older messages", exact: true });
    const refreshing = page.waitForResponse((response) => new URL(response.url()).pathname === historyPath);
    await refresh.press("Enter");
    assert.equal((await refreshing).status(), 200);
    await restore.press("Enter");
    await dialog.getByRole("button", { name: "Apply action", exact: true }).press("Enter");
    const hide = card.getByRole("button", { name: "Hide message", exact: true });
    await hide.waitFor();
    assert.equal(await focused(hide), true);
    assert.equal(await card.getByText(reason, { exact: true }).count(), 0);
    const capture = `messages-older-history-${viewport.width}x${viewport.height}.png`;
    await assertNoHorizontalOverflow(page, `older Messages history ${viewport.width}px`);
    await page.screenshot({ path: path.join(EVIDENCE_DIRECTORY, capture), animations: "disabled" });
    assert.deepEqual(historyReads, [id(100), id(100), id(75), id(100), id(100)]);
    assert.deepEqual(writes, [{ hidden: true, target }, { hidden: false, target }]);
    assert.deepEqual(errors, []);
    return { viewport, capture, navigationCapture, historyReads, writes };
  } finally {
    pending.resolve();
    await context.close();
  }
}

async function verifyMountedSearchContext(browser, fixture, viewport) {
  const gameId = ADMIN_V2_FIXTURE_GAME_ID;
  const prefix = `/functions/v1/web-session-api/proxy/games/${gameId}/messages`;
  const historyPath = `${prefix}/threads/${PUBLIC_THREAD_ID}/messages`;
  const olderBody = "오래된 메시지 · Workshop note 004";
  const embeddedBody = "현재 메시지 · Embedded match";
  const missingBody = "Missing older match";
  const retiredBody = "Earlier class discussion";
  const title = "Retained discussion";
  const id = (n) => `msg_${n.toString(16).padStart(32, "0")}`;
  const older = { messageId: id(75), before: id(76) };
  const embedded = { messageId: id(188), before: null };
  const missing = { messageId: id(80), before: id(81) };
  const retired = { messageId: id(82), before: id(83) };
  const record = (n, body = `Stored message ${n}`) => ({
    id: id(n), body, senderName: "김하늘 Workshop participant", senderType: "player", hidden: false, hiddenReason: "",
  });
  const newest = Array.from({ length: 100 }, (_, index) => {
    const n = index + 100;
    return record(n, n === 188 ? embeddedBody : undefined);
  });
  const historyRequests = [], searchRequests = [], errors = [];
  const firstOlder = Promise.withResolvers();
  let retiredSearches = 0;
  const context = await browser.newContext({ viewport, reducedMotion: "reduce" });
  try {
    await context.addCookies([{ name: "admin-v2-scenario", value: "ready", url: fixture.origin }]);
    await context.addInitScript((session) => {
      sessionStorage.setItem("econovaria.admin.auth.v1", JSON.stringify(session));
      localStorage.setItem("econovaria.device.v1", "a0000000-0000-4000-8000-00000000000a");
    }, createAdminV2FixtureSession("ready"));
    await context.route((url) => url.origin === fixture.origin && [prefix, historyPath].includes(url.pathname), async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      assert.equal(request.method(), "GET");
      assert.equal(request.headers()["x-econovaria-game-id"], gameId);
      if (url.pathname === prefix) {
        const query = url.searchParams.get("q") || "";
        searchRequests.push(query);
        if (query === retiredBody && ++retiredSearches === 2) {
          return route.fulfill({ status: 503, json: { code: "UPSTREAM_UNAVAILABLE" } });
        }
        const messageMatch = new Map([
          [olderBody, older], [embeddedBody, embedded], [missingBody, missing], [retiredBody, retired],
        ]).get(query);
        return route.fulfill({ json: { data: { threads: [{
          id: PUBLIC_THREAD_ID, title, type: "player", status: "active", messages: newest,
          ...(messageMatch ? { messageMatch } : {}),
        }], pagination: { limit: 25, offset: 0, returned: 1, hasMore: false } } } });
      }
      const before = url.searchParams.get("before");
      historyRequests.push(before);
      assert.equal(url.searchParams.get("limit"), "25");
      if (historyRequests.length === 1) {
        await firstOlder.promise;
        return route.fulfill({ status: 503, json: { code: "UPSTREAM_UNAVAILABLE" } });
      }
      if (before === retired.before && retiredSearches === 1) {
        return route.fulfill({ status: 404, json: { code: "message_thread_not_found", retryable: false } });
      }
      const messages = before === older.before ? [record(74), record(75, olderBody)]
        : before === retired.before ? [record(82, retiredBody)] : [record(79, "Unrelated older message")];
      return route.fulfill({ json: { data: { threadId: PUBLIC_THREAD_ID, messages, nextBefore: null } } });
    });

    const page = await context.newPage();
    page.on("pageerror", (error) => errors.push(error.message));
    const ready = page.locator('.admin-messages-route[data-admin-v2-state="ready"]');
    const open = page.getByRole("button", { name: "Open matching message", exact: true });
    const olderPanel = page.getByRole("region", { name: "Older messages", exact: true });
    const search = page.getByRole("searchbox", { name: "Search messages", exact: true });
    const focus = (locator) => locator.evaluate((node) => document.activeElement === node);
    async function doSearch(query) {
      const request = page.waitForResponse((response) => {
        const url = new URL(response.url());
        return url.pathname === prefix && url.searchParams.get("q") === query;
      });
      await search.fill(query);
      await search.press("Enter");
      assert.equal((await request).status(), 200);
      await ready.waitFor();
    }
    await page.goto(`${fixture.origin}/admin/v2.html?game=${gameId}#messages`, { waitUntil: "domcontentloaded" });
    await ready.waitFor();
    await doSearch(olderBody);
    await open.press("Enter");
    const loading = olderPanel.getByText("Loading older messages…", { exact: true });
    assert.equal(await focus(loading), true);
    firstOlder.resolve();
    const retry = olderPanel.getByRole("button", { name: "Retry older messages", exact: true });
    await retry.waitFor();
    assert.equal(await focus(retry), true);
    await retry.press("Enter");
    const olderResult = olderPanel.getByText(olderBody, { exact: true });
    await olderResult.waitFor();
    assert.equal(await focus(olderResult), true);
    assert.equal(await olderResult.getAttribute("tabindex"), "-1");
    await assertNoHorizontalOverflow(page, `Admin matching older message ${viewport.width}px`);
    const capture = `messages-search-context-older-${viewport.width}x${viewport.height}.png`;
    await page.screenshot({ path: path.join(EVIDENCE_DIRECTORY, capture), animations: "disabled" });

    await doSearch(embeddedBody);
    await open.press("Enter");
    const embeddedResult = page.getByText(embeddedBody, { exact: true });
    await embeddedResult.waitFor();
    assert.equal(await focus(embeddedResult), true);
    assert.equal(await olderPanel.count(), 0);
    assert.deepEqual(historyRequests, [older.before, older.before]);

    await doSearch(title);
    assert.equal(await open.count(), 0);
    await page.getByRole("heading", { name: title, exact: true }).waitFor();
    await doSearch(missingBody);
    await open.press("Enter");
    await olderPanel.getByText("This search result could not be opened. Refresh the search to check again.", { exact: true }).waitFor();
    assert.equal(await olderPanel.getByText("Unrelated older message", { exact: true }).count(), 0);
    assert.equal(await olderPanel.getByRole("button", { name: "Retry older messages", exact: true }).count(), 0);
    assert.equal(await focus(olderPanel.getByRole("heading", { name: "Older messages", exact: true })), true);
    const unavailableCapture = `messages-search-context-unavailable-${viewport.width}x${viewport.height}.png`;
    await page.screenshot({ path: path.join(EVIDENCE_DIRECTORY, unavailableCapture), animations: "disabled" });
    assert.equal(await open.count(), 0);

    await doSearch(retiredBody);
    await open.press("Enter");
    const deniedHeading = olderPanel.getByRole("heading", { name: "Older messages", exact: true });
    await olderPanel.getByText("This search result could not be opened. Refresh the search to check again.", { exact: true }).waitFor();
    assert.equal(await focus(deniedHeading), true);
    assert.equal(await open.count(), 0);
    assert.equal(await retry.count(), 0);
    const tab = browser.browserType().name() === "webkit" && process.platform === "darwin" ? "Alt+Tab" : "Tab";
    await page.keyboard.press(tab);
    assert.equal(await focus(olderPanel.getByRole("button", { name: "Back to recent messages", exact: true })), true);
    await page.keyboard.press(tab);
    const refreshSearch = olderPanel.getByRole("button", { name: "Refresh search", exact: true });
    assert.equal(await focus(refreshSearch), true);
    assert.equal(await refreshSearch.evaluate((node) => {
      const rect = node.getBoundingClientRect();
      const point = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
      return rect.top >= 0 && rect.bottom <= window.innerHeight && node.contains(point);
    }), true);
    const deniedCapture = `messages-search-context-denied-${viewport.width}x${viewport.height}.png`;
    await page.screenshot({ path: path.join(EVIDENCE_DIRECTORY, deniedCapture), animations: "disabled" });
    assert.deepEqual(historyRequests, [older.before, older.before, missing.before, retired.before]);

    await refreshSearch.press("Enter");
    await page.locator('.admin-messages-route[data-admin-v2-state="stale"]').waitFor();
    assert.equal(await focus(deniedHeading), true);
    assert.equal(await open.count(), 0);
    assert.deepEqual(historyRequests, [older.before, older.before, missing.before, retired.before]);
    await refreshSearch.press("Enter");
    await open.waitFor();
    assert.equal(await focus(open), true);
    assert.equal(await olderPanel.count(), 0);
    assert.deepEqual(historyRequests, [older.before, older.before, missing.before, retired.before]);
    await open.press("Enter");
    const restored = olderPanel.getByText(retiredBody, { exact: true });
    await restored.waitFor();
    assert.equal(await focus(restored), true);
    assert.deepEqual(historyRequests, [older.before, older.before, missing.before, retired.before, retired.before]);
    assert.deepEqual(searchRequests, ["", olderBody, embeddedBody, title, missingBody, retiredBody, retiredBody, retiredBody]);
    assert.deepEqual(errors, []);
    return { viewport, capture, unavailableCapture, deniedCapture, searchRequests, historyRequests };
  } finally {
    firstOlder.resolve();
    await context.close();
  }
}

const server = await startServer();
const installedFixture = await startAdminV2FixtureServer();
const browser = await chromium.launch({ headless: true });
const policyRecovery = [];
const replyAvailability = [];
const missingModerationTargets = [];
const searchRecovery = [];
const olderHistory = [];
const searchContext = [];
try {
  for (const viewport of VIEWPORTS) {
    await verifyReadyViewport(browser, server, viewport);
  }
  await verifyState(browser, server, "empty", /No messages yet/);
  await verifyState(browser, server, "stale", /Showing the last successful messaging snapshot|temporarily unavailable/i);
  await verifyState(browser, server, "denied", /Permission denied before protected Messages read/);
  for (const viewport of [{ width: 320, height: 568 }, { width: 1024, height: 540 }]) {
    await verifyMountedModeration(browser, installedFixture, viewport);
    policyRecovery.push(await verifyMountedPolicyRecovery(browser, installedFixture, viewport));
    missingModerationTargets.push(await verifyMountedModeration(browser, installedFixture, viewport, { missingTarget: true }));
    searchRecovery.push(await verifyMountedSearchRecovery(browser, installedFixture, viewport));
    olderHistory.push(await verifyMountedOlderHistory(browser, installedFixture, viewport));
    searchContext.push(await verifyMountedSearchContext(browser, installedFixture, viewport));
  }
  writeFileSync(path.join(EVIDENCE_DIRECTORY, "messages-policy-recovery.json"), `${JSON.stringify(policyRecovery, null, 2)}\n`);
  writeFileSync(path.join(EVIDENCE_DIRECTORY, "messages-moderation-target-changed.json"), `${JSON.stringify(missingModerationTargets, null, 2)}\n`);
  for (const viewport of [{ width: 320, height: 568 }, { width: 1024, height: 540 }, { width: 1440, height: 900 }]) {
    replyAvailability.push(await verifyMountedModeration(browser, installedFixture, viewport, { checkReplies: true }));
  }
  writeFileSync(path.join(EVIDENCE_DIRECTORY, "messages-reply-availability.json"), `${JSON.stringify(replyAvailability, null, 2)}\n`);
  writeFileSync(path.join(EVIDENCE_DIRECTORY, "messages-search-recovery.json"), `${JSON.stringify(searchRecovery, null, 2)}\n`);
  writeFileSync(path.join(EVIDENCE_DIRECTORY, "messages-older-history.json"), `${JSON.stringify(olderHistory, null, 2)}\n`);
  writeFileSync(path.join(EVIDENCE_DIRECTORY, "messages-search-context.json"), `${JSON.stringify(searchContext, null, 2)}\n`);
  console.log("Admin UI V2 Messages browser smoke passed, including older history, search recovery and exact search context.");
} finally {
  await browser.close();
  await installedFixture.close();
  await server.close();
}
