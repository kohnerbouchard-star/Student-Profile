import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { chromium } from "playwright";
import {
  ADMIN_V2_FIXTURE_CSRF,
  ADMIN_V2_FIXTURE_GAME_ID,
  ADMIN_V2_FIXTURE_LONG_GAME_NAME,
  createAdminV2FixtureSession,
  startAdminV2FixtureServer,
} from "./admin-v2-browser-fixture-server.mjs";

const evidence = process.env.ADMIN_V2_PROGRESSION_EVIDENCE_DIR;
if (evidence) mkdirSync(evidence, { recursive: true });
const playerId = "PLAYER-101";
const playerName = "김하늘 — International Economics Research";
const longReason = `Correct imported records ${"국제경제학과무역기록".repeat(9)}`;
const timestamp = "2026-12-11T07:00:00Z";

async function mount(browser, fixture, width, textScale, scenario = "ready") {
  const height = width < 768 ? 844 : 960;
  const context = await browser.newContext({ viewport: { width, height }, reducedMotion: "reduce" });
  try {
    await context.addCookies([
      { name: "admin-v2-scenario", value: "ready", url: fixture.origin },
      { name: "admin-v2-run", value: randomUUID(), url: fixture.origin },
    ]);
    const session = createAdminV2FixtureSession("ready");
    if (scenario === "denied") session.permissions = session.permissions.filter((permission) => permission !== "progression.review");
    await context.addInitScript((value) => {
      sessionStorage.setItem("econovaria.admin.auth.v1", JSON.stringify(value));
      localStorage.setItem("econovaria.device.v1", "a0000000-0000-4000-8000-00000000000a");
    }, session);
    const page = await context.newPage();
    page.setDefaultTimeout(8_000);
    const errors = [];
    page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
    page.on("pageerror", (error) => errors.push(error.message));
    if (textScale === 200) {
      await page.route("**/admin/v2/styles/routes/progression.css", async (route) => {
        const response = await route.fetch();
        await route.fulfill({ response, body: `${await response.text()}\nhtml { font-size: 200%; }` });
      });
    }

    let deniedBootstraps = 0;
    if (scenario === "denied") {
      await page.route(/\/(?:api\/admin|functions\/v1\/web-session-api\/proxy)\/session\/bootstrap(?:\?|$)/u, async (route) => {
        assert.equal(route.request().method(), "GET");
        deniedBootstraps += 1;
        await route.fulfill({ json: { data: {
          admin: session.user, activeGame: session.activeGameSessions[0], games: session.activeGameSessions,
          permissions: session.permissions, roles: session.roles, adminRole: session.adminRole,
        }, error: null, meta: { requestId: "progression-denied-bootstrap" } } });
      });
    }

    let xp = 2;
    let readCount = 0;
    const writes = [];
    const history = [{
      id: `pcr_${"a".repeat(32)}`,
      playerId, displayName: playerName, correctionType: "reputation", reputationType: "country",
      reputationScope: "classroom.general", amount: -5, beforeValue: 0, afterValue: -5,
      reason: longReason, createdAt: timestamp,
    }];
    const base = `/functions/v1/web-session-api/proxy/games/${ADMIN_V2_FIXTURE_GAME_ID}/progression`;
    await page.route(`**${base}**`, async (route) => {
      const request = route.request();
      const pathname = new URL(request.url()).pathname;
      let data;
      if (request.method() === "POST") {
        assert.equal(pathname, `${base}/players/${playerId}/corrections`);
        const body = request.postDataJSON();
        const headers = await request.allHeaders();
        assert.equal(headers["x-econovaria-csrf-token"], ADMIN_V2_FIXTURE_CSRF);
        assert.equal(body.idempotencyKey, headers["idempotency-key"]);
        writes.push(body);
        const receipt = {
          id: `pcr_${"b".repeat(32)}`, playerId, displayName: playerName,
          correctionType: body.correctionType, amount: body.amount, beforeValue: xp,
          afterValue: Math.max(0, xp + body.amount), reason: body.reason, createdAt: timestamp,
        };
        xp = receipt.afterValue;
        history.unshift(receipt);
        data = { outcome: "applied", correction: receipt };
      } else {
        assert.equal(request.method(), "GET");
        readCount += 1;
        if (scenario === "partial" && pathname === `${base}/corrections`) {
          return route.fulfill({ status: 200, contentType: "text/plain", body: "invalid fixture feed" });
        }
        data = pathname === `${base}/corrections` ? { corrections: history } : {
          players: [{
            playerId, displayName: playerName, rosterLabel: "Economics A-011",
            level: 1, experience: xp, achievementCount: 8, skillCount: 4, availableSkillPoints: 17,
            reputation: { country: -5, career: 120, story: 30, relationship: -12 },
          }],
        };
      }
      await route.fulfill({ json: { data, error: null, meta: { requestId: "progression-layout-fixture" } } });
    });
    await page.goto(`${fixture.origin}/admin/v2.html?game=${ADMIN_V2_FIXTURE_GAME_ID}#progression`, { waitUntil: "domcontentloaded" });
    return { context, page, errors, writes, readCount: () => readCount, deniedBootstraps: () => deniedBootstraps };
  } catch (error) {
    await context.close();
    throw error;
  }
}

async function tableWidths(page) {
  return page.locator(".progression-v2-panel .admin-data-table__scroll").evaluateAll((nodes) =>
    nodes.map((node) => ({ visible: node.clientWidth, content: node.scrollWidth })));
}

async function verifyLayout(browser, fixture, width, textScale) {
  const { context, page, errors, writes } = await mount(browser, fixture, width, textScale);
  try {
    const players = page.getByRole("region", { name: "Player progression records", exact: true }).first();
    const history = page.getByRole("region", { name: "Progression correction history", exact: true });
    await players.getByText(playerName, { exact: true }).waitFor();
    assert.equal(await page.locator(".admin-page-frame__eyebrow").textContent(), ADMIN_V2_FIXTURE_LONG_GAME_NAME);
    assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).fontSize), `${16 * textScale / 100}px`);
    assert.match(await players.innerText(), /country: -5.*career: \+120.*story: \+30.*relationship: -12/);
    assert.match(await history.innerText(), /0 → -5/);
    assert.match(await history.innerText(), /Correct imported records/);
    assert.ok((await tableWidths(page)).every(({ visible, content }) => content <= visible + 1));
    const documentFits = () => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1);
    assert.equal(await documentFits(), true);

    const correct = players.getByRole("button", { name: `Correct progress for ${playerName}` });
    if (evidence && textScale === 100 && (width === 390 || width === 1440)) {
      await page.screenshot({ path: path.join(evidence, `after-${width}.png`), fullPage: true, animations: "disabled" });
    }
    await correct.press("Enter");
    const formRegion = page.getByRole("region", { name: "Audited progression correction" });
    const editorHeading = formRegion.getByRole("heading", { name: playerName });
    assert.equal(await editorHeading.evaluate((node) => document.activeElement === node), true);
    const type = formRegion.getByRole("combobox", { name: /^Correction/ });
    await type.selectOption("reputation");
    await formRegion.getByLabel("Reputation type").selectOption("career");
    await formRegion.getByLabel("Reputation scope").fill("general");
    const amount = formRegion.getByLabel("Amount", { exact: true });
    const reason = formRegion.getByLabel("Reason", { exact: true });
    await amount.fill("0");
    await reason.fill(longReason);
    const review = formRegion.getByRole("button", { name: "Review correction" });
    await review.click();
    await formRegion.getByText(/whole, non-zero value/).waitFor();
    assert.equal(await amount.evaluate((node) => document.activeElement === node), true);
    await amount.fill("3");
    const filter = page.getByRole("searchbox", { name: "Search Progression records" });
    await filter.fill("economics");
    assert.equal(await amount.inputValue(), "3");
    assert.equal(await reason.inputValue(), longReason);
    assert.equal(await documentFits(), true);
    await review.press("Enter");
    const dialog = page.getByRole("alertdialog", { name: "Apply progression correction?" });
    await dialog.waitFor();
    assert.match(await dialog.innerText(), /career reputation \(general\)/);
    assert.match(await dialog.innerText(), /Displayed total\s+\+120/);
    assert.match(await dialog.innerText(), /Scoped adjustment\s+\+3/);
    assert.equal(await dialog.locator(".progression-v2-confirm__reason dt").innerText(), "Reason");
    assert.equal(await dialog.locator(".progression-v2-confirm__reason dd").innerText(), longReason);
    assert.equal(await dialog.locator(".admin-dialog__body").evaluate((node) => node.scrollWidth <= node.clientWidth + 1), true);
    const cancel = dialog.getByRole("button", { name: "Cancel" });
    const confirm = dialog.getByRole("button", { name: "Apply correction" });
    for (const control of [cancel, confirm]) {
      const box = await control.boundingBox();
      assert.ok(box && box.x >= 0 && box.x + box.width <= width + 1);
    }
    await cancel.press("Escape");
    await dialog.waitFor({ state: "hidden" });
    assert.equal(await review.evaluate((node) => document.activeElement === node), true);
    assert.deepEqual(writes, []);

    await type.selectOption("experience");
    await amount.fill("-5");
    await review.press("Enter");
    await dialog.waitFor();
    const estimate = dialog.locator(".admin-confirm-dialog__change");
    assert.equal(await estimate.locator(".admin-confirm-dialog__before").innerText(), "2");
    assert.equal(await estimate.locator(".admin-confirm-dialog__after").innerText(), "0");
    if (width === 390 && textScale === 100) {
      const apply = dialog.getByRole("button", { name: "Apply correction" });
      await apply.focus();
      if (evidence) await page.screenshot({ path: path.join(evidence, "xp-review-390.png"), animations: "disabled" });
      await apply.press("Enter");
      await history.getByText("2 → 0", { exact: true }).waitFor();
      assert.equal(writes.length, 1);
      assert.equal(writes[0].amount, -5);
      assert.equal(writes[0].reason, longReason);
      assert.equal(await players.locator('[data-column="experience"]').last().innerText(), "0");
    } else {
      await dialog.getByRole("button", { name: "Cancel" }).click();
      assert.deepEqual(writes, []);
    }
    assert.deepEqual(errors, []);
    console.log(`Mounted Progression passed at ${width}px and ${textScale}% text.`);
  } finally {
    await context.close();
  }
}

async function verifyBoundaries(browser, fixture) {
  const denied = await mount(browser, fixture, 390, 100, "denied");
  try {
    await denied.page.getByText("Progression access restricted", { exact: true }).waitFor();
    assert.ok(denied.deniedBootstraps() > 0);
    assert.equal(denied.readCount(), 0);
    assert.deepEqual(denied.writes, []);
  } finally {
    await denied.context.close();
  }
  const partial = await mount(browser, fixture, 390, 100, "partial");
  try {
    await partial.page.getByText("Correction history is temporarily unavailable", { exact: true }).waitFor();
    assert.match(await partial.page.locator(".progression-v2-summary-card").last().innerText(), /Not available/);
    await partial.page.getByRole("button", { name: `Correct progress for ${playerName}` }).waitFor();
    assert.equal(await partial.page.getByText("No correction history", { exact: true }).count(), 0);
    assert.deepEqual(partial.errors, []);
  } finally {
    await partial.context.close();
  }
  console.log("Mounted Progression permission and partial-feed checks passed.");
}

const fixture = await startAdminV2FixtureServer();
const browser = await chromium.launch({ headless: true });
try {
  if (process.env.ADMIN_V2_PROGRESSION_BASELINE === "1") {
    const { context, page } = await mount(browser, fixture, 390, 100);
    try {
      await page.getByRole("heading", { name: "Player progression", exact: true }).waitFor();
      const widths = await tableWidths(page);
      assert.equal(widths.length, 2);
      assert.ok(widths.every(({ visible, content }) => content > visible));
      console.log("Current 390px progression table widths:", widths);
      if (evidence) await page.screenshot({ path: path.join(evidence, "before-390.png"), fullPage: true });
    } finally {
      await context.close();
    }
  } else {
    for (const width of [360, 390, 768, 1440]) {
      for (const textScale of [100, 200]) await verifyLayout(browser, fixture, width, textScale);
    }
    await verifyBoundaries(browser, fixture);
  }
} finally {
  await browser.close();
  await fixture.close();
}
