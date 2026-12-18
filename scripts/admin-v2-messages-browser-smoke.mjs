import assert from "node:assert/strict";
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { chromium } from "playwright";
import {
  ADMIN_V2_FIXTURE_CSRF,
  ADMIN_V2_FIXTURE_GAME_ID,
  ADMIN_V2_FIXTURE_LONG_GAME_NAME,
  createAdminV2FixtureSession,
  startAdminV2FixtureServer,
} from "./admin-v2-browser-fixture-server.mjs";

const SCRIPT_DIRECTORY = path.dirname(fileURLToPath(import.meta.url));
const REPOSITORY_ROOT = path.resolve(SCRIPT_DIRECTORY, "..");
const EVIDENCE_DIRECTORY = path.resolve(
  process.env.ADMIN_V2_MESSAGES_EVIDENCE_DIR
    || path.join(REPOSITORY_ROOT, "docs", "operations", "evidence", "admin-ui-v2-messages"),
);
const PRIVATE_UUID = "40000000-0000-4000-8000-000000000004";
const PUBLIC_THREAD_ID = `thr_${"a".repeat(32)}`;
const PUBLIC_MESSAGE_ID = `msg_${"b".repeat(32)}`;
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
  const retentionScope = /default expiry for new player-created conversations in this class/;
  await policyPanel.locator("summary").click();
  assert.match(await policyPanel.textContent(), retentionScope);
  await page.getByRole("button", { name: "Load policy", exact: true }).click();
  await policyPanel.getByText("Class policy loaded.", { exact: true }).waitFor();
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

const MOUNTED_WIDTHS = [360, 390, 768, 1440];
const LONG_TITLE = `Class economics discussion ${"에너지시장재생가능장기공급".repeat(8)}`;

async function verifyMountedReview(browser, fixture, width, textScale) {
  const context = await browser.newContext({
    viewport: { width, height: width >= 768 ? 960 : 844 },
    colorScheme: "dark",
    reducedMotion: "reduce",
  });
  try {
    await context.addCookies([
      { name: "admin-v2-scenario", value: "ready", url: fixture.origin },
      { name: "admin-v2-run", value: randomUUID(), url: fixture.origin },
    ]);
    await context.addInitScript((session) => {
      sessionStorage.setItem("econovaria.admin.auth.v1", JSON.stringify(session));
      localStorage.setItem("econovaria.device.v1", "a0000000-0000-4000-8000-00000000000a");
    }, createAdminV2FixtureSession("ready"));

    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
    if (textScale === 200) {
      await page.route("**/admin/v2/styles/routes/messages.css", async (route) => {
        const response = await route.fetch();
        await route.fulfill({ response, body: `${await response.text()}\nhtml { font-size: 200%; }` });
      });
    }
    const writes = [];
    let hidden = false;
    let reason = "";
    const base = `/functions/v1/web-session-api/proxy/games/${ADMIN_V2_FIXTURE_GAME_ID}/messages`;
    await page.route(`**${base}**`, async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      let data;
      if (url.pathname === `${base}/threads/${PUBLIC_THREAD_ID}/messages/${PUBLIC_MESSAGE_ID}/hide`) {
        assert.equal(request.method(), "POST");
        const headers = await request.allHeaders();
        assert.equal(headers["x-econovaria-csrf-token"], ADMIN_V2_FIXTURE_CSRF);
        const body = request.postDataJSON();
        assert.equal(body.idempotencyKey, headers["idempotency-key"]);
        assert.match(body.idempotencyKey, /^admin\.messages\.message\.hide\./);
        writes.push(body);
        reason = body.reason;
        hidden = true;
        data = { outcome: "applied" };
      } else if (url.pathname === `${base}/policy`) {
        assert.equal(request.method(), "GET");
        data = { policy: { playerThreadsEnabled: true, defaultRetentionDays: 365, maxParticipants: 2, attachmentsEnabled: false } };
      } else {
        assert.equal(request.method(), "GET");
        assert.equal(url.pathname, base);
        assert.equal(url.searchParams.get("status"), "all");
        const q = url.searchParams.get("q");
        const threads = q && q !== "economics" ? [] : [{
          id: PUBLIC_THREAD_ID,
          type: "player",
          title: LONG_TITLE,
          status: "active",
          participants: [{ displayName: "Jordan Lee", rosterLabel: "Economics" }],
          messages: [{
            id: PUBLIC_MESSAGE_ID, senderName: "Jordan Lee", senderType: "player",
            body: `Market notes ${"한글경제연구".repeat(30)}`,
            createdAt: "2026-08-07T07:15:00.000Z", hidden, hiddenReason: reason,
          }],
        }];
        data = { threads, pagination: { limit: 25, offset: 0, returned: threads.length, hasMore: false } };
      }
      await route.fulfill({ json: { data, error: null, meta: { requestId: "messages-layout-fixture" } } });
    });

    await page.goto(`${fixture.origin}/admin/v2.html?game=${ADMIN_V2_FIXTURE_GAME_ID}#messages`, { waitUntil: "domcontentloaded" });
    const route = page.locator(".admin-messages-route");
    await route.locator(".admin-messages-route__thread h2").waitFor();
    assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).fontSize), `${16 * textScale / 100}px`);
    assert.equal(await page.locator(".admin-page-frame__eyebrow").textContent(), ADMIN_V2_FIXTURE_LONG_GAME_NAME);
    assert.equal(await route.getByRole("button", { name: /send message|compose/i }).count(), 0);
    const policy = route.locator(".admin-messages-route__policy");
    const policyToggle = policy.locator("summary");
    await policyToggle.press("Enter");
    await policy.getByRole("button", { name: "Load policy" }).click();
    await policy.getByText("Class policy loaded.").waitFor();
    assert.equal(await policy.locator("form").evaluate((node) => node.scrollWidth <= node.clientWidth + 1), true);
    await assertNoHorizontalOverflow(page, `policy ${width}px at ${textScale}%`);
    if (width === 390 && textScale === 100) {
      await policy.screenshot({ path: path.join(EVIDENCE_DIRECTORY, "mounted-policy-390.png"), animations: "disabled" });
    }
    await policyToggle.press("Enter");

    const search = route.getByRole("searchbox", { name: "Search messages" });
    await search.fill("economics");
    await Promise.all([
      page.waitForResponse((response) => new URL(response.url()).searchParams.get("q") === "economics"),
      search.press("Enter"),
    ]);
    await route.locator(".admin-messages-route__thread h2").waitFor();
    await route.getByText("Refreshing conversations…").waitFor({ state: "detached" });
    assert.equal(await search.evaluate((node) => node === document.activeElement), true);

    const review = route.locator(".admin-messages-route__messages > summary");
    await review.focus();
    await review.press("Enter");
    const hide = route.getByRole("button", { name: "Hide message", exact: true });
    await hide.waitFor();
    await hide.focus();
    await assertNoHorizontalOverflow(page, `${width}px at ${textScale}%`);
    const overflowing = await route.locator("form, .admin-messages-route__controls, article, nav").evaluateAll((nodes) =>
      nodes.filter((node) => node.scrollWidth > node.clientWidth + 1).map((node) => node.className));
    assert.deepEqual(overflowing, []);
    if (textScale === 100 && [390, 1440].includes(width)) {
      await page.screenshot({ path: path.join(EVIDENCE_DIRECTORY, `mounted-conversation-${width}.png`) });
    }

    await page.keyboard.press("Enter");
    const dialog = page.getByRole("alertdialog", { name: "Confirm moderation action" });
    await dialog.waitFor();
    assert.match(await dialog.innerText(), /Jordan Lee in “Class economics discussion/);
    const modalFits = await dialog.locator(".admin-dialog__body").evaluate((node) => node.scrollWidth <= node.clientWidth + 1);
    assert.equal(modalFits, true);
    await dialog.getByRole("button", { name: "Cancel", exact: true }).focus();
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden" });
    assert.equal(await hide.evaluate((node) => node === document.activeElement), true);
    assert.deepEqual(writes, []);

    if (width === 390 && textScale === 100) {
      await page.keyboard.press("Enter");
      const reasonField = dialog.getByRole("textbox", { name: "Message moderation reason" });
      await reasonField.fill("Reviewed against classroom rules.");
      const confirm = dialog.getByRole("button", { name: "Hide message", exact: true });
      await confirm.focus();
      await page.screenshot({ path: path.join(EVIDENCE_DIRECTORY, "mounted-hide-review-390.png"), animations: "disabled" });
      await page.keyboard.press("Enter");
      await route.getByRole("button", { name: "Restore message", exact: true }).waitFor();
      assert.equal(writes.length, 1);
      assert.equal(writes[0].reason, "Reviewed against classroom rules.");
      assert.equal(await route.locator(".admin-messages-route__messages").evaluate((node) => node.open), true);
      assert.equal(await route.getByRole("button", { name: "Restore message", exact: true }).evaluate((node) => node === document.activeElement), true);
    }
    assert.deepEqual(errors, []);
    console.log(`Mounted Admin Messages passed at ${width}px and ${textScale}% text.`);
  } finally {
    await context.close();
  }
}

const server = await startServer();
const browser = await chromium.launch({ headless: true });
const mounted = await startAdminV2FixtureServer();
try {
  for (const viewport of VIEWPORTS) {
    await verifyReadyViewport(browser, server, viewport);
  }
  await verifyState(browser, server, "empty", /No messages yet/);
  await verifyState(browser, server, "stale", /Showing the last conversations loaded|temporarily unavailable/i);
  await verifyState(browser, server, "denied", /Permission denied before protected Messages read/);
  for (const width of MOUNTED_WIDTHS) {
    for (const textScale of [100, 200]) await verifyMountedReview(browser, mounted, width, textScale);
  }
  console.log("Admin UI V2 Messages browser smoke passed.");
} finally {
  await browser.close();
  await server.close();
  await mounted.close();
}
