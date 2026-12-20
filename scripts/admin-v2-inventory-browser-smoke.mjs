import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { chromium } from "playwright";
import {
  ADMIN_V2_FIXTURE_CSRF,
  ADMIN_V2_FIXTURE_GAME_ID,
  createAdminV2FixtureSession,
  startAdminV2FixtureServer,
} from "./admin-v2-browser-fixture-server.mjs";

const output = resolve(process.env.ADMIN_V2_EVIDENCE_DIR || mkdtempSync(join(tmpdir(), "admin-inventory-")));
const base = `/functions/v1/web-session-api/proxy/games/${ADMIN_V2_FIXTURE_GAME_ID}/inventory/redemptions`;
const requestId = `red_${"a".repeat(32)}`;
const playerName = "김민준 ".padEnd(110, "InternationalClassroomParticipant");
const itemName = "보상 ".padEnd(110, "ClassroomProjectVoucher");
const cases = [360, 390, 768, 1440].flatMap((width) => [100, 200].map((text) => ({ width, text })));
const now = "2026-08-07T02:30:00.000Z";
const rows = [
  {
    id: requestId, itemId: "project-voucher", quantity: 3, status: "pending", requestedAt: now, updatedAt: now,
    requestNote: "Reward for completing the classroom project.",
    player: { displayName: playerName, reference: "P-100", rosterLabel: "Class A" },
    item: { name: itemName, category: "Rewards", provenance: "custom", type: "voucher" },
  },
  {
    id: `red_${"b".repeat(32)}`, itemId: "meal-pass", quantity: 1, status: "pending", requestedAt: now, updatedAt: now,
    player: { displayName: "Another player" }, item: { name: "Classroom meal pass" },
  },
];

async function createRuntime(browser, fixture, viewport) {
  const context = await browser.newContext({ viewport, colorScheme: "dark", reducedMotion: "reduce" });
  const records = structuredClone(rows);
  const requests = [];
  const errors = [];
  await context.addCookies([{ name: "admin-v2-scenario", value: "ready", url: fixture.origin }]);
  await context.addInitScript((session) => {
    sessionStorage.setItem("econovaria.admin.auth.v1", JSON.stringify(session));
    localStorage.setItem("econovaria.device.v1", "a0000000-0000-4000-8000-00000000000a");
  }, createAdminV2FixtureSession("ready"));
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  page.on("pageerror", error => errors.push(error.message));
  await page.route(`${fixture.origin}${base}**`, async (route) => {
    const request = route.request();
    const { pathname, searchParams } = new URL(request.url());
    assert.equal(request.headers().authorization, undefined);
    if (pathname === base && request.method() === "GET") {
      const status = searchParams.get("status");
      const offset = Number(searchParams.get("offset"));
      const limit = Number(searchParams.get("limit"));
      assert.equal(limit, 25);
      const matched = records.filter((row) => status === "all" || status === row.status);
      const visible = offset === 0 ? matched : [{
        ...records[1], id: `red_${"c".repeat(32)}`, player: { displayName: "Second page player" },
      }];
      return route.fulfill({ json: { data: {
        redemptions: visible, filters: { status },
        pagination: { offset, limit, returned: visible.length, hasMore: offset === 0 && status === "pending" },
      } } });
    }
    assert.equal(request.method(), "POST");
    const action = pathname.split("/").at(-1);
    assert.equal(pathname, `${base}/${requestId}/${action}`);
    assert.ok(["approve", "fulfill"].includes(action));
    assert.equal(request.headers()["x-econovaria-csrf-token"], ADMIN_V2_FIXTURE_CSRF);
    const { note, idempotencyKey } = request.postDataJSON();
    assert.match(idempotencyKey, new RegExp(`^admin-inventory:${action}:${requestId}:`));
    const row = records[0];
    assert.equal(row.status, action === "approve" ? "pending" : "approved");
    Object.assign(row, {
      status: action === "approve" ? "approved" : "fulfilled", resolutionNote: note, reviewedAt: now,
      ...(action === "fulfill" ? { fulfilledAt: now } : {}),
    });
    requests.push({ action, note, idempotencyKey });
    return route.fulfill({ json: { data: { outcome: "applied", action, redemption: row, effectApplication: "not_automated" } } });
  });
  await page.goto(`${fixture.origin}/admin/v2.html?game=${ADMIN_V2_FIXTURE_GAME_ID}#inventory`);
  return { context, page, requests, errors };
}

async function assertFits(locator, label) {
  const dimensions = await locator.evaluateAll(nodes => nodes.map(node => [node.clientWidth, node.scrollWidth]));
  assert.ok(dimensions.length && dimensions.every(([client, scroll]) => scroll <= client + 1), JSON.stringify({ label, dimensions }));
}

async function assertDialog(page, dialog, label) {
  await dialog.waitFor();
  await dialog.evaluate(async panel => {
    await Promise.allSettled(panel.getAnimations().map(animation => animation.finished));
  });
  await assertFits(dialog.locator(".admin-dialog__body, .admin-dialog__footer, .admin-inventory-route__review-summary"), label);
  const actions = dialog.locator(".admin-dialog__footer button");
  assert.equal(await actions.count(), 2);
  const bounds = await actions.evaluateAll(buttons => buttons.map(button => {
    const box = button.getBoundingClientRect();
    const hit = button.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
    return { label: button.textContent.trim(), hit, left: box.left, right: box.right, top: box.top, bottom: box.bottom,
      viewport: [innerWidth, innerHeight] };
  }));
  assert.ok(bounds.every(box => box.hit && box.left >= 0 && box.right <= box.viewport[0] && box.top >= 0 && box.bottom <= box.viewport[1]),
    JSON.stringify({ label, bounds }));
  await page.screenshot({ path: join(output, `${label}.png`), animations: "disabled" });
}

async function runCase(browser, fixture, { width, text }) {
  const { context, page, requests, errors } = await createRuntime(browser, fixture, { width, height: width < 768 ? 844 : 900 });
  const label = `${width}-${text}`;
  try {
    const table = page.getByRole("table", { name: "Redemption requests" });
    await table.waitFor();
    if (text === 200) {
      await page.evaluate(() => document.documentElement.style.setProperty("font-size", "200%", "important"));
      assert.equal(await page.locator("html").evaluate(node => getComputedStyle(node).fontSize), "32px");
    }
    await page.getByText("Search and counts cover only the requests shown on this page.", { exact: true }).waitFor();
    const sort = table.getByRole("button", { name: /Sort by Player/ });
    await sort.press("Enter");
    assert.equal(await sort.evaluate(node => document.activeElement === node), true, label);
    const pagination = page.getByRole("navigation", { name: "Inventory redemption pages" });
    await pagination.getByRole("button", { name: /Next/ }).press("Enter");
    await table.getByText("Second page player", { exact: true }).waitFor();
    await pagination.getByRole("button", { name: /Previous/ }).press("Enter");
    const otherPlayer = table.getByText("Another player", { exact: true });
    await otherPlayer.waitFor();
    const search = page.getByRole("searchbox", { name: "Search requests on this page" });
    await search.fill("P-100");
    const row = table.locator(`tr[data-row-key="${requestId}"]`);
    await row.waitFor();
    await otherPlayer.waitFor({ state: "detached" });
    assert.equal(await table.locator("tbody tr").count(), 1);
    await assertFits(page.locator(".admin-inventory-route, .admin-inventory-route .admin-data-table__scroll"), label);
    const reject = row.getByRole("button", { name: "Reject", exact: true });
    await reject.scrollIntoViewIfNeeded();
    await page.screenshot({ path: join(output, `queue-${label}.png`), animations: "disabled" });
    await reject.press("Enter");
    const rejectDialog = page.getByRole("dialog", { name: "Reject inventory redemption" });
    await assertDialog(page, rejectDialog, `reject-${label}`);
    await rejectDialog.getByLabel("Rejection reason").fill(" ");
    await rejectDialog.getByRole("button", { name: "Reject redemption", exact: true }).press("Enter");
    await rejectDialog.getByText("A rejection reason is required.").waitFor();
    assert.equal(await rejectDialog.getByLabel("Rejection reason").evaluate(node => document.activeElement === node), true, label);
    await rejectDialog.getByRole("button", { name: "Cancel", exact: true }).press("Enter");
    const discard = page.getByRole("alertdialog", { name: "Discard unsaved changes?" });
    if (await discard.count()) await discard.getByRole("button", { name: "Discard changes" }).press("Enter");
    await rejectDialog.waitFor({ state: "detached" });
    assert.equal(await reject.evaluate(node => document.activeElement === node), true, label);
    assert.equal(requests.length, 0);

    await row.getByRole("button", { name: "Approve", exact: true }).press("Enter");
    const approve = page.getByRole("dialog", { name: "Approve inventory redemption" });
    await assertDialog(page, approve, `approve-${label}`);
    await approve.getByText(playerName, { exact: true }).waitFor();
    await approve.getByText("3", { exact: true }).waitFor();
    await approve.getByLabel("Administrative note").fill("Approved for classroom pickup.");
    await approve.getByRole("button", { name: "Approve redemption", exact: true }).press("Enter");
    await approve.waitFor({ state: "detached" });
    await row.waitFor({ state: "detached" });

    const filter = page.getByLabel("Request status", { exact: true });
    await filter.selectOption("approved");
    await row.getByRole("button", { name: "Fulfill", exact: true }).press("Enter");
    const fulfill = page.getByRole("dialog", { name: "Fulfill inventory redemption" });
    await assertDialog(page, fulfill, `fulfill-${label}`);
    await fulfill.getByText("Mark the request fulfilled after you deliver the items to the player.", { exact: true }).waitFor();
    await fulfill.getByLabel("Administrative note").fill("Picked up in class.");
    await fulfill.getByRole("button", { name: "Fulfill redemption", exact: true }).press("Enter");
    await fulfill.waitFor({ state: "detached" });
    await filter.selectOption("fulfilled");
    await row.getByText("Fulfilled", { exact: true }).waitFor();
    await row.locator("summary").press("Enter");
    await row.getByText("Review note: Picked up in class.", { exact: true }).waitFor();
    assert.equal(await row.getByRole("button").count(), 0);
    assert.equal((await search.inputValue()).toLowerCase(), "p-100");
    assert.deepEqual(requests.map(({ action, note }) => [action, note]), [
      ["approve", "Approved for classroom pickup."], ["fulfill", "Picked up in class."],
    ]);
    assert.deepEqual(errors, []);
    return { width, text, requests: requests.length };
  } finally {
    await context.close();
  }
}

mkdirSync(output, { recursive: true });
const fixture = await startAdminV2FixtureServer();
const browser = await chromium.launch({ headless: true });
try {
  const results = [];
  for (const entry of cases) results.push(await runCase(browser, fixture, entry));
  writeFileSync(join(output, "results.json"), JSON.stringify(results, null, 2) + "\n");
  console.log(`Admin Inventory browser smoke passed: ${results.length} cases.`);
} finally {
  await browser.close();
  await fixture.close();
}
