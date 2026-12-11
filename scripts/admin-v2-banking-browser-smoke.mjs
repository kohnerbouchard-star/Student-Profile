import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { chromium } from "playwright";
import { ADMIN_V2_FIXTURE_GAME_ID, createAdminV2FixtureSession, startAdminV2FixtureServer } from "./admin-v2-browser-fixture-server.mjs";

// Real application, controller and shared components; Banking BFF responses are
// synthetic and intercepted locally. This does not certify a hosted ledger.
const GAME = ADMIN_V2_FIXTURE_GAME_ID;
const PLAYER = "b1000000-0000-4000-8000-000000000001";
const DEVICE = "a0000000-0000-4000-8000-00000000000a";
const BASE = `/functions/v1/web-session-api/proxy/games/${GAME}/banking/players`;
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/i;
const output = path.resolve(process.env.ADMIN_V2_EVIDENCE_DIR || "/tmp/admin-v2-banking-evidence");
const results = [];
mkdirSync(output, { recursive: true });
const exactPostedDecimal = "999999999999999.012345678901234568";
const exactPostedLabel = "999,999,999,999,999.012345678901234568 LUM";
const players = [
  { id: PLAYER, displayName: "가상 학생", rosterLabel: "Class A", countryName: "Northreach", status: "active", balances: [
    { accountType: "checking", currencyCode: "LOC", balance: 1250.5, postedBalanceDecimal: "1250.500000000000000000" },
    { accountType: "checking", currencyCode: "LUM", balance: Number(exactPostedDecimal), postedBalanceDecimal: exactPostedDecimal },
    { accountType: "savings", currencyCode: "LOC", balance: 0, postedBalanceDecimal: "0.000000000000000000" },
  ] },
  { id: "b2000000-0000-4000-8000-000000000002", displayName: "Sample Student", countryName: "Southreach", status: "inactive", balances: [
    { accountType: "checking", currencyCode: "ALT", balance: -12 },
    { accountType: "checking", currencyCode: "LUM", balance: 0, postedBalanceDecimal: null },
  ] },
];
const ledgerEntries = [{ account_type: "checking", amount: -25, currency_code: "LOC", entry_type: "debit", source_domain: "banking", source_action: "savings_transfer", created_at: "2026-11-10T02:00:00Z" }];
const correctionPostedAt = "2026-12-11T08:00:00.345678+09:00";
function adjustmentReceipt({ amount, accountType, currencyCode }, outcome = "applied") {
  return { data: {
    adjusted: true, outcome, amount, accountType, currencyCode,
    ledger: { outcome, accountType, currencyCode, balance: 1250.51, createdAt: correctionPostedAt },
  } };
}
function deferred() { let resolve; const promise = new Promise((yes) => { resolve = yes; }); return { promise, resolve }; }
async function until(predicate, message) {
  const end = Date.now() + 10_000;
  while (!await predicate()) { assert.ok(Date.now() < end, message); await new Promise((resolve) => setTimeout(resolve, 20)); }
}
async function state(page, status) { await page.locator(`.admin-banking-route[data-admin-v2-state="${status}"]`).waitFor(); }
async function correction(page) {
  await page.getByRole("button", { name: "Correct balance", exact: true }).first().click();
  const dialog = page.getByRole("dialog", { name: "Correct 가상 학생's balance", exact: true });
  await dialog.waitFor(); return dialog;
}
async function review(page, amount = "-10.5") {
  const dialog = page.getByRole("dialog", { name: "Correct 가상 학생's balance", exact: true });
  const amountField = dialog.locator('[name="banking-adjustment-amount"]');
  await amountField.fill(amount);
  await dialog.locator('[name="banking-adjustment-reason"]').fill("Synthetic browser correction");
  await amountField.press("Enter");
  const confirm = page.getByRole("alertdialog", { name: "Confirm balance correction", exact: true });
  await confirm.waitFor(); return confirm;
}
async function assertPresentation(page, fixture, game = GAME) {
  assert.equal(await page.locator('.admin-route-boundary[data-route="banking"][data-mode="source"]').count(), 1);
  assert.equal(await page.locator('[data-route="banking"][aria-current="page"]').count(), 1);
  await page.getByRole("heading", { level: 1, name: "Banking", exact: true }).waitFor();
  assert.equal(await page.locator('.admin-legacy-route, .admin-planned-route').count(), 0);
  const url = new URL(page.url());
  assert.equal(url.origin, fixture.origin); assert.equal(url.pathname, "/admin/v2.html");
  assert.equal(url.searchParams.get("game"), game); assert.equal(url.hash, "#banking");
  const exposure = await page.evaluate(() => ({
    text: document.body.innerText,
    attributes: [...document.body.querySelectorAll("*")].flatMap((node) => [...node.attributes].filter((a) => /^(?:aria-|data-)|^(?:title|href|src|action)$/.test(a.name)).map((a) => a.value)).join("\n"),
    viewport: document.documentElement.clientWidth, document: document.documentElement.scrollWidth, body: document.body.scrollWidth,
  }));
  assert.doesNotMatch(exposure.text, UUID); assert.doesNotMatch(exposure.attributes, UUID);
  assert.doesNotMatch(exposure.text, /service_role|SELECT \* FROM|backend\/supabase|\[object Object\]|\bNaN\b|\bInfinity\b/);
  assert.ok(exposure.document <= exposure.viewport + 1, "Document must not overflow horizontally");
  assert.ok(exposure.body <= exposure.viewport + 1, "Body must not overflow horizontally");
}

const denseName = `가상 학생 · 국제 경제 및 금융 수업 실습 참가자 ${"InternationalClassroomStudent".repeat(3)}`;
const denseRoster = [
  { ...players[0], displayName: denseName },
  ...Array.from({ length: 5 }, (_, index) => ({
    ...players[1],
    id: `bf000000-0000-4000-8000-${String(index + 2).padStart(12, "0")}`,
    displayName: `Classroom Participant ${index + 2}`,
  })),
];
const recentActivity = "교실은행활동보고서검토완료";
const denseLedger = [
  { account_type: "checking", amount: 12345678901234.12, currency_code: "LUM", entry_type: "credit",
    source_domain: "classroom", source_action: `${recentActivity}${"InternationalClassroomLedger".repeat(4)}`, created_at: "2026-11-11T02:00:00Z" },
  { ...ledgerEntries[0], amount: -25.25 },
  { ...ledgerEntries[0], amount: 100000000000000, amountDecimal: "99999999999999.9999", entry_type: "credit",
    source_action: "local_credit", created_at: "2026-11-11T01:00:00Z" },
];

async function assertFocusedAndVisible(control) {
  assert.equal(await control.evaluate((element) => {
    const rect = element.getBoundingClientRect();
    const dialog = element.closest(".admin-dialog__panel")?.getBoundingClientRect();
    return element === document.activeElement && rect.width > 0 && rect.height > 0
      && rect.left >= 0 && rect.right <= innerWidth + 1 && rect.top >= 0 && rect.bottom <= innerHeight + 1
      && (!dialog || (rect.left >= dialog.left - 1 && rect.right <= dialog.right + 1))
      && element.contains(document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2));
  }), true);
}

async function verifyActivityLayout(browser, fixture, viewport) {
  const context = await browser.newContext({
    viewport, locale: "en-US", hasTouch: viewport.width === 320,
    colorScheme: "dark", reducedMotion: "reduce",
  });
  try {
    await context.addCookies([{ name: "admin-v2-scenario", value: "ready", url: fixture.origin }]);
    await context.addInitScript(({ session, device }) => {
      sessionStorage.setItem("econovaria.admin.auth.v1", JSON.stringify(session));
      localStorage.setItem("econovaria.device.v1", device);
    }, { session: createAdminV2FixtureSession("ready"), device: DEVICE });
    const page = await context.newPage();
    const reads = [];
    await page.route(`${fixture.origin}${BASE}**`, (route) => {
      const request = route.request();
      const { pathname } = new URL(request.url());
      assert.equal(request.method(), "GET");
      reads.push(pathname);
      if (pathname === BASE) return route.fulfill({ json: { data: { players: denseRoster } } });
      assert.equal(pathname, `${BASE}/${PLAYER}/history-audit`);
      return route.fulfill({ json: { data: { ledgerEntries: denseLedger } } });
    });
    await page.goto(`${fixture.origin}/admin/v2.html?game=${GAME}#banking`);
    await state(page, "ready");
    const activity = page.getByRole("button", { name: "Activity", exact: true }).first();
    if (viewport.width === 320) await activity.tap();
    else await activity.press("Enter");
    const panel = page.locator(".admin-banking-route__activity-panel");
    const title = panel.getByRole("heading", { name: denseName, exact: true });
    const table = panel.getByRole("table", { name: "Checking and Savings activity", exact: true });
    await table.waitFor();
    await assertFocusedAndVisible(title);
    await page.screenshot({ path: path.join(output, `banking-activity-open-${viewport.width}.png`) });

    const layout = await table.evaluate((element) => {
      const scroll = element.closest(".admin-data-table__scroll");
      const amount = element.querySelector(".admin-banking-route__ledger-amount");
      const text = document.createRange();
      text.selectNodeContents(amount);
      const bounds = amount.closest("td").getBoundingClientRect();
      return {
        tableWidth: scroll.clientWidth, tableScrollWidth: scroll.scrollWidth,
        rowDisplay: getComputedStyle(element.querySelector("tbody tr")).display,
        allAmountTextFits: [...text.getClientRects()].every((rect) => rect.left >= bounds.left - 1 && rect.right <= bounds.right + 1),
      };
    });
    assert.equal(layout.tableWidth, layout.tableScrollWidth);
    assert.equal(layout.rowDisplay, viewport.width === 1440 ? "table-row" : "grid");
    assert.equal(layout.allAmountTextFits, true);
    await table.getByText("+12,345,678,901,234.12 LUM", { exact: true }).waitFor();
    await page.getByText(exactPostedLabel, { exact: true }).waitFor();
    await assertPresentation(page, fixture);

    for (const label of ["Refresh activity", "Close"]) {
      await page.keyboard.press("Tab");
      await assertFocusedAndVisible(panel.getByRole("button", { name: label, exact: true }));
    }
    await page.keyboard.press("Tab");
    const ascending = table.getByRole("button", { name: "Sort by Date, ascending", exact: true });
    await assertFocusedAndVisible(ascending);
    assert.match(await table.locator("tbody tr").first().innerText(), new RegExp(recentActivity));
    await page.keyboard.press("Enter");
    await assertFocusedAndVisible(table.getByRole("button", { name: "Sort by Date, descending", exact: true }));
    assert.match(await table.locator("tbody tr").first().innerText(), /Account transfer/);
    await page.screenshot({ path: path.join(output, `banking-activity-sort-${viewport.width}.png`) });
    await table.getByRole("button", { name: "Sort by Amount by currency, ascending", exact: true }).press("Enter");
    await assertFocusedAndVisible(table.getByRole("button", { name: "Sort by Amount by currency, descending", exact: true }));
    assert.deepEqual(await table.locator(".admin-banking-route__ledger-amount").allTextContents(), [
      "−25.25 LOC", "+99,999,999,999,999.9999 LOC", "+12,345,678,901,234.12 LUM",
    ]);

    await panel.getByRole("button", { name: "Close", exact: true }).press("Enter");
    await panel.waitFor({ state: "detached" });
    await assertFocusedAndVisible(activity);
    const correctBalance = page.getByRole("button", { name: "Correct balance", exact: true }).first();
    await page.keyboard.press("Tab");
    await assertFocusedAndVisible(correctBalance);
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", { name: `Correct ${denseName}'s balance`, exact: true });
    await dialog.waitFor();
    await until(() => dialog.locator('[name="banking-account"]').evaluate((element) => element === document.activeElement), "Account field has initial focus");
    await assertFocusedAndVisible(dialog.locator('[name="banking-account"]'));
    for (const control of [
      dialog.locator('[name="banking-adjustment-amount"]'),
      dialog.locator('[name="banking-adjustment-reason"]'),
      dialog.getByRole("button", { name: "Cancel", exact: true }),
      dialog.getByRole("button", { name: "Review correction", exact: true }),
    ]) {
      await page.keyboard.press("Tab");
      await assertFocusedAndVisible(control);
    }
    await page.screenshot({ path: path.join(output, `banking-correction-focus-${viewport.width}.png`) });
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden" });
    await assertFocusedAndVisible(correctBalance);
    assert.deepEqual(reads, [BASE, `${BASE}/${PLAYER}/history-audit`]);
    return { viewport, ...layout, accountActivityFocus: true, correctionFocus: true, reads };
  } finally {
    await context.close();
  }
}

async function verifyExactAccountInspector(browser, fixture, viewport) {
  const context = await browser.newContext({
    viewport, locale: "en-US", hasTouch: viewport.width === 320,
    colorScheme: "dark", reducedMotion: "reduce",
  });
  const first = deferred(), retired = deferred();
  try {
    await context.addCookies([{ name: "admin-v2-scenario", value: "ready", url: fixture.origin }]);
    await context.addInitScript(({ session, device }) => {
      sessionStorage.setItem("econovaria.admin.auth.v1", JSON.stringify(session));
      localStorage.setItem("econovaria.device.v1", device);
    }, { session: createAdminV2FixtureSession("ready"), device: DEVICE });
    const page = await context.newPage();
    const updatedLabel = "999,999,999,999,999.012345678901234569 LUM";
    const originalPlayer = { ...players[0], displayName: denseName };
    const updatedPlayer = { ...originalPlayer, balances: originalPlayer.balances.map((account) =>
      account.currencyCode === "LUM" ? { ...account, postedBalanceDecimal: exactPostedDecimal.replace(/8$/, "9") } : account) };
    const otherPlayer = { ...players[1], balances: [{ accountType: "checking", currencyCode: "LUM", balance: 33 }] };
    const exactLedger = [
      { source_action: "reviewed_target_payment", amount: 1e20, amountDecimal: "99999999999999999999.999999999999999999",
        created_at: "2026-11-11T11:04:32.654322+09:00" },
      { source_action: "adjacent_payment", amount: 1e20, amountDecimal: "99999999999999999999.999999999999999998",
        created_at: "2026-11-11T02:04:32.654321Z" },
      { source_action: "subcent_entry", amount: -1e-18, amountDecimal: "-0.000000000000000001", entry_type: "debit" },
      { source_action: "recorded_zero", amount: 0, amountDecimal: "0.0000" },
      { source_action: "missing_exact_amount", amount: 0, amountDecimal: null },
      { source_action: "legacy_entry", amount: 1.25 },
    ].map((entry) => ({ ...denseLedger[0], ...entry }));
    const refreshedLedger = [...exactLedger, {
      ...denseLedger[0], account_type: "savings", source_action: "unrelated_savings",
    }, {
      ...denseLedger[0], currency_code: "LOC", source_action: "unrelated_local_currency", amountDecimal: "99999999999999.9999",
    }];
    let roster = [originalPlayer, otherPlayer];
    const calls = [];
    let historyRequests = 0;
    await page.route(`${fixture.origin}${BASE}**`, async (route) => {
      const request = route.request();
      const { pathname } = new URL(request.url());
      assert.equal(request.method(), "GET");
      calls.push(pathname);
      if (pathname === BASE) return route.fulfill({ json: { data: { players: roster } } });
      assert.equal(pathname, `${BASE}/${PLAYER}/history-audit`);
      assert.equal((await request.allHeaders())["x-econovaria-game-id"], GAME);
      historyRequests += 1;
      if (historyRequests === 1) await first.promise;
      if (historyRequests === 2) {
        return route.fulfill({ status: 503, json: { code: "UPSTREAM_UNAVAILABLE", retryable: true } });
      }
      if (historyRequests === 4) await retired.promise;
      try {
        await route.fulfill({ json: { data: { ledgerEntries: refreshedLedger } } });
      } catch (error) {
        if (!/abort|cancel|interception|closed/i.test(error.message)) throw error;
      }
    });
    await page.goto(`${fixture.origin}/admin/v2.html?game=${GAME}#banking`);
    await state(page, "ready");

    const banking = page.locator(".admin-banking-route");
    const target = banking.getByRole("button", { name: `Inspect ${denseName} LUM Checking`, exact: true });
    const other = banking.getByRole("button", { name: "Inspect Sample Student LUM Checking", exact: true });
    const panel = banking.getByRole("region", { name: `${denseName} LUM Checking account` });
    const accountHeading = panel.getByRole("heading", { name: denseName, exact: true });
    const refresh = page.locator(".admin-page-frame__actions").getByRole("button", { name: "Refresh", exact: true });
    const table = panel.getByRole("table", { name: "LUM Checking recent activity" });
    const search = banking.getByLabel("Search students", { exact: true });

    if (viewport.width === 320) await target.tap();
    else await target.press("Enter");
    await until(() => historyRequests === 1, "Exact account history reached its first response gate");
    await accountHeading.waitFor();
    await assertFocusedAndVisible(accountHeading);
    assert.ok((await panel.innerText()).includes(exactPostedLabel));

    roster = [otherPlayer, updatedPlayer];
    await refresh.click();
    await panel.getByText(updatedLabel, { exact: true }).waitFor();
    assert.equal(await other.evaluate((button) => button.closest("[data-row-key]").dataset.rowKey), "banking-player-1");
    assert.equal(await target.evaluate((button) => button.closest("[data-row-key]").dataset.rowKey), "banking-player-2");
    first.resolve();
    await table.getByText("Reviewed Target Payment", { exact: true }).waitFor();
    assert.doesNotMatch(await panel.innerText(), /Unrelated Savings|Unrelated Local Currency|Sample Student/);
    assert.equal(await table.locator("tbody tr").count(), exactLedger.length);
    const amounts = table.locator(".admin-banking-route__ledger-amount");
    const larger = "+99,999,999,999,999,999,999.999999999999999999 LUM";
    const smaller = "+99,999,999,999,999,999,999.999999999999999998 LUM";
    const debit = "−0.000000000000000001 LUM", zero = "0.0000 LUM", unavailable = "LUM · Unavailable", legacy = "+1.25 LUM";
    assert.deepEqual(await amounts.allTextContents(), [larger, smaller, debit, zero, unavailable, legacy]);
    assert.equal(await table.getByText(debit, { exact: true }).getAttribute("data-direction"), "debit");
    assert.equal(await table.getByText(zero, { exact: true }).getAttribute("data-direction"), "neutral");
    assert.equal(await table.getByText(unavailable, { exact: true }).getAttribute("data-direction"), "neutral");
    const postedAt = table.getByRole("row").filter({ hasText: "Reviewed Target Payment" }).locator("time");
    assert.equal(await postedAt.getAttribute("datetime"), "2026-11-11T02:04:32.654322Z");
    assert.equal(await postedAt.textContent(), "2026-11-11 02:04:32.654322 UTC");
    const nextAmountSort = (direction) => table.getByRole("button", { name: `Sort by Amount, ${direction}`, exact: true });
    await nextAmountSort("ascending").press("Enter");
    await assertFocusedAndVisible(nextAmountSort("descending"));
    assert.deepEqual(await amounts.allTextContents(), [debit, zero, legacy, smaller, larger, unavailable]);
    await nextAmountSort("descending").press("Enter");
    await assertFocusedAndVisible(nextAmountSort("ascending"));
    assert.deepEqual(await amounts.allTextContents(), [unavailable, larger, smaller, legacy, zero, debit]);
    const ledgerLayout = await amounts.evaluateAll((elements) => elements.every((amount) => {
      const range = document.createRange();
      range.selectNodeContents(amount);
      const bounds = amount.closest("td").getBoundingClientRect();
      return [...range.getClientRects()].every((rect) => rect.left >= bounds.left - 1 && rect.right <= bounds.right + 1);
    }));
    assert.equal(ledgerLayout, true);
    await table.getByText(smaller, { exact: true }).evaluate((node) => node.scrollIntoView({ block: "center" }));
    await page.screenshot({ path: path.join(output, `banking-exact-ledger-amount-${viewport.width}.png`) });
    const activityRefresh = panel.getByRole("button", { name: "Refresh activity", exact: true });
    await activityRefresh.press("Enter");
    const stale = panel.getByText("Showing the latest loaded banking activity while refresh is unavailable.", { exact: true });
    await stale.waitFor();
    assert.deepEqual(await amounts.allTextContents(), [larger, smaller, debit, zero, unavailable, legacy]);
    assert.equal(historyRequests, 2);
    await activityRefresh.press("Enter");
    await until(() => historyRequests === 3, "Retried the selected account history");
    await stale.waitFor({ state: "detached" });
    await table.getByText(larger, { exact: true }).waitFor();
    await assertPresentation(page, fixture);
    await accountHeading.evaluate((node) => node.scrollIntoView({ block: "center", behavior: "instant" }));
    const inspectionLayout = await panel.getByText(updatedLabel, { exact: true }).evaluate((balance) => {
      const range = document.createRange();
      range.selectNodeContents(balance);
      const bounds = balance.closest(".admin-banking-route__activity-panel").getBoundingClientRect();
      const heading = balance.closest("header").querySelector("h2").getBoundingClientRect();
      return {
        documentWidth: document.documentElement.scrollWidth,
        viewportWidth: document.documentElement.clientWidth,
        balanceTextFits: [...range.getClientRects()].every((rect) =>
          rect.left >= bounds.left && rect.right <= bounds.right && rect.top > 70 && rect.bottom <= innerHeight),
        headingVisible: heading.top > 70 && heading.bottom <= innerHeight,
      };
    });
    assert.equal(inspectionLayout.documentWidth, inspectionLayout.viewportWidth);
    assert.equal(inspectionLayout.balanceTextFits, true);
    assert.equal(inspectionLayout.headingVisible, true);
    await page.screenshot({ path: path.join(output, `banking-account-inspector-${viewport.width}.png`) });
    await table.getByText("Reviewed Target Payment", { exact: true })
      .evaluate((node) => node.scrollIntoView({ block: "center", behavior: "instant" }));
    await page.screenshot({ path: path.join(output, `banking-account-inspector-activity-${viewport.width}.png`) });

    await page.evaluate(() => { location.hash = "players"; });
    await page.getByRole("heading", { level: 1, name: "Players", exact: true }).waitFor();
    await page.goBack();
    await table.getByText("Reviewed Target Payment", { exact: true }).waitFor();
    assert.equal(historyRequests, 3);
    await panel.getByRole("button", { name: "Close", exact: true }).press("Enter");
    await panel.waitFor({ state: "detached" });
    await assertFocusedAndVisible(target);

    if (viewport.width === 320) await target.tap();
    else await target.press("Enter");
    await until(() => historyRequests === 4, "Account refresh retirement response is held");
    roster = [otherPlayer, { ...updatedPlayer, balances: updatedPlayer.balances.filter((item) => item.currencyCode !== "LUM") }];
    await refresh.click();
    await panel.waitFor({ state: "detached" });
    assert.equal(await target.count(), 0);
    await other.waitFor();
    retired.resolve();
    await assertPresentation(page, fixture);
    assert.equal(await banking.getByText("Reviewed Target Payment", { exact: true }).count(), 0);
    assert.equal(historyRequests, 4);
    assert.equal(await search.inputValue(), "");
    return {
      viewport, ...inspectionLayout, reads: calls.length, historyRequests, sameClassBack: true,
      exactReturnFocus: true, removedAccountRetired: true, exactLedgerAmountSort: true,
      exactLedgerAmountFits: ledgerLayout, retainedAfterFailure: true, writes: 0,
    };
  } finally {
    first.resolve();
    retired.resolve();
    await context.close();
  }
}

async function verifyCorrectionRecovery(browser, fixture, viewport) {
  const context = await browser.newContext({ viewport, locale: "en-US", colorScheme: "dark", reducedMotion: "reduce" });
  let roster = players, posted = false;
  const posts = [], reads = [], pageErrors = [];
  const originalReason = "Recounted classroom deposit · 수업 잔액 확인";
  try {
    await context.addCookies([{ name: "admin-v2-scenario", value: "ready", url: fixture.origin }]);
    await context.addInitScript(({ session, device }) => {
      sessionStorage.setItem("econovaria.admin.auth.v1", JSON.stringify(session));
      localStorage.setItem("econovaria.device.v1", device);
    }, { session: createAdminV2FixtureSession("ready"), device: DEVICE });
    const page = await context.newPage();
    page.on("pageerror", (error) => pageErrors.push(error.message));
    await page.route(`${fixture.origin}${BASE}**`, (route) => {
      const request = route.request();
      const { pathname, search } = new URL(request.url());
      assert.equal(search, "");
      assert.equal(request.headers()["x-econovaria-game-id"], GAME);
      if (request.method() === "GET") {
        reads.push(pathname);
        if (pathname === BASE) return route.fulfill({ json: { data: { players: roster } } });
        assert.equal(pathname, `${BASE}/${PLAYER}/history-audit`);
        const ledger = posted ? [{
          accountType: "checking", amount: 0.01, amountDecimal: "0.010000000000000000", currencyCode: "LOC",
          entryType: "credit", sourceDomain: "banking", sourceAction: "staff_player_balance_adjustment", createdAt: correctionPostedAt,
        }, ...ledgerEntries] : ledgerEntries;
        return route.fulfill({ json: { data: { ledgerEntries: ledger } } });
      }
      assert.equal(request.method(), "POST");
      assert.equal(pathname, `${BASE}/${PLAYER}/ledger-adjustments`);
      const body = request.postDataJSON();
      assert.equal(body.idempotencyKey, request.headers()["idempotency-key"]);
      assert.equal(request.headers().authorization, undefined);
      assert.ok(request.headers()["x-econovaria-csrf-token"]);
      posts.push(body);
      if (posts.length === 1) {
        posted = true;
        return route.fulfill({ status: 500, json: { code: "ledger_adjustment_failed", message: "Internal diagnostic" } });
      }
      if (posts.length === 2) return route.fulfill({ status: 403, json: { code: "staff_mfa_required" } });
      if (posts.length === 3) return route.fulfill({ json: adjustmentReceipt(body, "replayed") });
      assert.equal(posts.length, 4);
      return route.fulfill({ status: 400, json: { code: "ledger_currency_mismatch" } });
    });
    await page.goto(`${fixture.origin}/admin/v2.html?game=${GAME}#banking`);
    await state(page, "ready");
    const row = page.getByRole("row").filter({ hasText: "가상 학생" }).first();
    const account = row.getByRole("button", { name: "Inspect 가상 학생 LOC Checking" });
    await account.press("Enter");
    const accountActivity = page.getByRole("region", { name: "가상 학생 LOC Checking account" });
    await accountActivity.getByRole("table").waitFor();
    const adjust = row.getByRole("button", { name: "Correct balance", exact: true });
    await adjust.press("Enter");
    const form = page.getByRole("dialog", { name: "Correct 가상 학생's balance" });
    const openReview = async (amount, reason) => {
      await form.locator('[name="banking-adjustment-amount"]').fill(amount);
      await form.getByLabel("Teacher reason").fill(reason);
      await form.getByRole("button", { name: "Review correction" }).press("Enter");
      return page.getByRole("alertdialog", { name: "Confirm balance correction" });
    };
    const first = await openReview("0.01", originalReason);
    await first.getByRole("button", { name: "Apply correction" }).press("Enter");
    const recovery = page.getByRole("region", { name: "Balance correction status" });
    const unconfirmed = recovery.getByRole("heading", { name: "Correction unconfirmed" });
    const retry = recovery.getByRole("button", { name: "Retry original correction" });
    await unconfirmed.waitFor();
    await until(() => unconfirmed.evaluate((heading) => heading === document.activeElement), "Correction status gains focus");
    await assertFocusedAndVisible(unconfirmed);
    await recovery.getByText(originalReason, { exact: true }).waitFor();
    await recovery.getByText("가상 학생 · LOC Checking · +0.01 LOC", { exact: true }).waitFor();
    assert.equal(await form.count(), 0);
    await retry.scrollIntoViewIfNeeded();
    await page.screenshot({ path: path.join(output, `banking-correction-unconfirmed-${viewport.width}.png`) });

    roster = [players[1], { ...players[0], balances: players[0].balances.map((item) =>
      item.accountType === "checking" && item.currencyCode === "LOC" ? { ...item, postedBalanceDecimal: "1250.510000000000000000" } : item) }];
    await page.locator('[data-banking-action="refresh"]').press("Enter");
    await state(page, "ready");
    assert.equal(await row.getAttribute("data-row-key"), "banking-player-2");
    await adjust.press("Enter");
    const offered = await form.locator('[name="banking-account"] option').allTextContents();
    assert.ok(offered.some((option) => option.includes("Checking · LUM")));
    assert.ok(offered.some((option) => option.includes("Savings · LOC")));
    assert.ok(offered.every((option) => !option.includes("Checking · LOC")));
    await form.getByRole("button", { name: "Cancel" }).press("Enter");
    await form.waitFor({ state: "hidden" });
    assert.equal(posts.length, 1);
    await page.evaluate(() => { location.hash = "players"; });
    await page.getByRole("heading", { level: 1, name: "Players", exact: true }).waitFor();
    assert.equal(await recovery.count(), 0);
    await page.goBack();
    await unconfirmed.waitFor();
    assert.equal(posts.length, 1);

    await retry.press("Enter");
    await recovery.getByText("Additional administrator verification is required before continuing.", { exact: true }).waitFor();
    await recovery.getByText(originalReason, { exact: true }).waitFor();
    assert.equal(posts.length, 2);
    assert.deepEqual(posts[1], posts[0]);
    await retry.press("Enter");
    const confirmed = recovery.getByRole("heading", { name: "Correction confirmed" });
    await confirmed.waitFor();
    await until(() => confirmed.evaluate((heading) => heading === document.activeElement), "Confirmed correction focus is retained");
    await assertFocusedAndVisible(confirmed);
    assert.equal(await recovery.locator("time").getAttribute("datetime"), "2026-12-10T23:00:00.345678Z");
    assert.deepEqual(posts[2], posts[0]);
    await accountActivity.getByText("+0.010000000000000000 LOC", { exact: true }).waitFor();
    await accountActivity.getByText("1,250.51 LOC", { exact: true }).waitFor();
    await page.screenshot({ path: path.join(output, `banking-correction-confirmed-${viewport.width}.png`) });
    await recovery.getByRole("button", { name: "Dismiss receipt" }).press("Enter");
    await recovery.waitFor({ state: "detached" });
    await assertFocusedAndVisible(account);

    await adjust.press("Enter");
    const rejected = await openReview("0.02", "A separate reviewed correction");
    await rejected.getByRole("button", { name: "Apply correction" }).press("Enter");
    await page.getByText("Correction rejected", { exact: true }).waitFor();
    assert.ok(await rejected.isVisible(), "A conclusive rejection keeps the existing review open");
    assert.equal(await recovery.count(), 0);
    assert.equal(posts.length, 4);
    assert.notEqual(posts[3].idempotencyKey, posts[0].idempotencyKey);
    assert.notEqual(posts[3].reason, originalReason);
    assert.deepEqual(pageErrors, []);
    return { viewport, reads: reads.length, attempts: posts.length, committed: 1, originalKeyRetained: true,
      deniedRetryRetained: true, stableAccount: true, focusedReceipt: true, authoritativeRejection: true };
  } finally {
    await context.close();
  }
}

async function verifyReloadedCorrection(browser, fixture, viewport, cancellation = null) {
  const context = await browser.newContext({ viewport, locale: "en-US", colorScheme: "dark", reducedMotion: "reduce" });
  const markerPrefix = "econovaria.admin.banking.recovery.v1.";
  const requests = { posts: [], lookups: [], cancellations: [] };
  const abandonedResponse = deferred();
  let roster = players;
  let lookupStatus = "unconfirmed";
  try {
    await context.addCookies([{ name: "admin-v2-scenario", value: "ready", url: fixture.origin }]);
    await context.addInitScript(({ session, device, prefix }) => {
      sessionStorage.setItem("econovaria.admin.auth.v1", JSON.stringify(session));
      localStorage.setItem("econovaria.device.v1", device);
      const setItem = Storage.prototype.setItem;
      Storage.prototype.setItem = function(key, value) {
        if (key.startsWith(prefix) && sessionStorage.getItem("banking-fixture-deny-storage")) return;
        return setItem.call(this, key, value);
      };
    }, { session: createAdminV2FixtureSession("ready"), device: DEVICE, prefix: markerPrefix });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.route(`${fixture.origin}${BASE}**`, async (route) => {
      const request = route.request();
      const { pathname, search } = new URL(request.url());
      assert.equal(search, "");
      assert.equal(request.headers()["x-econovaria-game-id"], GAME);
      if (request.method() === "POST") {
        if (pathname.endsWith("/cancel")) {
          assert.ok(cancellation, "A cancellation is only sent after explicit confirmation");
          const marker = requests.posts[0].idempotencyKey;
          assert.equal(pathname, `${BASE}/${PLAYER}/ledger-adjustments/${marker}/cancel`);
          assert.equal(request.headers()["idempotency-key"], marker);
          assert.ok(request.headers()["x-econovaria-csrf-token"]);
          assert.equal(request.headers().authorization, undefined);
          assert.deepEqual(request.postDataJSON(), { accountType: "checking", currencyCode: "LOC" });
          requests.cancellations.push(marker);
          if (requests.cancellations.length === 1) return route.fulfill({ status: 403, json: { code: "staff_mfa_required" } });
          assert.equal(requests.cancellations.length, 2);
          if (cancellation === "lost-acknowledgement") {
            lookupStatus = "cancelled";
            return route.fulfill({ status: 503, json: { code: "service_unavailable" } });
          }
          return route.fulfill({ json: { data: { status: "confirmed", accountType: "checking", currencyCode: "LOC",
            amountDecimal: "-10.500000000000000000", postedAt: correctionPostedAt } } });
        }
        assert.equal(pathname, `${BASE}/${PLAYER}/ledger-adjustments`);
        const body = request.postDataJSON();
        assert.match(body.idempotencyKey, /^bcr2_[0-9a-f]{32}$/);
        assert.equal(body.idempotencyKey, request.headers()["idempotency-key"]);
        requests.posts.push(body);
        await abandonedResponse.promise;
        await route.fulfill({ status: 503, json: { code: "ledger_adjustment_failed" } }).catch(() => {});
        return;
      }
      assert.equal(request.method(), "GET");
      if (pathname === BASE) return route.fulfill({ json: { data: { players: roster } } });
      if (pathname === `${BASE}/${PLAYER}/history-audit`) return route.fulfill({ json: { data: { ledgerEntries } } });
      assert.equal(pathname, `${BASE}/${PLAYER}/ledger-adjustments/${requests.posts[0].idempotencyKey}`);
      assert.equal(request.headers().authorization, undefined);
      assert.equal(request.headers()["idempotency-key"], undefined);
      assert.equal(request.headers()["x-econovaria-csrf-token"], undefined);
      requests.lookups.push(lookupStatus);
      if (lookupStatus === "unavailable") return route.fulfill({ status: 503, json: { code: "service_unavailable" } });
      if (lookupStatus === "unconfirmed") return route.fulfill({ json: { data: { status: "unconfirmed" } } });
      if (lookupStatus === "cancelled") return route.fulfill({ json: { data: { status: "cancelled", accountType: "checking", currencyCode: "LOC" } } });
      return route.fulfill({ json: { data: {
        status: "confirmed", currencyCode: lookupStatus === "wrong-account" ? "LUM" : "LOC",
        accountType: "checking", amountDecimal: "-10.500000000000000000", postedAt: correctionPostedAt,
      } } });
    });
    const storage = () => page.evaluate((prefix) => Object.entries(sessionStorage).filter(([key]) => key.startsWith(prefix)), markerPrefix);
    const editor = page.getByRole("dialog", { name: "Correct 가상 학생's balance" });
    async function openTargetCorrection() {
      await page.getByRole("row").filter({ hasText: "가상 학생" }).first()
        .getByRole("button", { name: "Correct balance", exact: true }).press("Enter");
      await editor.waitFor();
    }
    await page.goto(`${fixture.origin}/admin/v2.html?game=${GAME}#banking`);
    await state(page, "ready");

    await page.evaluate(() => sessionStorage.setItem("banking-fixture-deny-storage", "true"));
    await openTargetCorrection();
    const accountPicker = editor.locator('[name="banking-account"]');
    await accountPicker.selectOption(await accountPicker.getByRole("option", { name: /^Checking · LOC · / }).getAttribute("value"));
    const confirm = await review(page);
    await confirm.getByRole("button", { name: "Apply correction" }).press("Enter");
    await confirm.getByText(/could not save the correction reference/).waitFor();
    assert.equal(requests.posts.length, 0);
    assert.deepEqual(await storage(), []);
    await page.evaluate(() => sessionStorage.removeItem("banking-fixture-deny-storage"));
    await confirm.getByRole("button", { name: "Apply correction" }).press("Enter");
    await until(() => requests.posts.length === 1, "One reviewed correction reaches Banking after its reference is saved");
    const [submitted] = requests.posts;
    const data = await storage();
    assert.equal(data.length, 1);
    const [key, value] = data[0];
    assert.match(key.slice(markerPrefix.length), /^[0-9a-f]{64}$/);
    const [entry] = JSON.parse(value);
    assert.deepEqual(Object.keys(entry), ["marker", "tag"]);
    assert.equal(entry.marker, submitted.idempotencyKey);
    assert.match(entry.tag, /^[0-9a-f]{64}$/);
    assert.doesNotMatch(data.join(), /Synthetic browser correction|(?:checking|LOC)|-10\.5/);
    assert.doesNotMatch(data.join(), UUID);

    const mountedCancellation = cancellation === "posting-won";
    const removeAccount = viewport.width === 1024 && !cancellation;
    const [player, other] = players;
    roster = [other, removeAccount ? { ...player, balances: player.balances.filter((line) => line.currencyCode !== "LOC") } : player];
    if (!mountedCancellation) await page.reload();
    abandonedResponse.resolve();
    await state(page, "ready");
    const recovery = page.getByRole("region", { name: "Balance correction status" });
    const unconfirmed = recovery.getByRole("heading", { name: "Correction unconfirmed" });
    await unconfirmed.waitFor();
    if (removeAccount) {
      await recovery.getByText("The original account is unavailable. Refresh Banking to look for it again.").waitFor();
      assert.equal(requests.lookups.length, 0);
      roster = [other, player];
      await page.locator('[data-banking-action="refresh"]').press("Enter");
    }
    const check = recovery.getByRole("button", { name: "Check correction status" });
    if (cancellation) {
      const cancel = recovery.getByRole("button", { name: "Cancel original correction" });
      if (mountedCancellation) await recovery.getByRole("button", { name: "Retry original correction" }).waitFor();
      else await check.waitFor();
      await cancel.press("Enter");
      const review = page.getByRole("alertdialog", { name: "Cancel original correction?" });
      const keep = review.getByRole("button", { name: "Keep checking" });
      await until(() => keep.evaluate((control) => control === document.activeElement), "Review initially focuses the safe action");
      await assertFocusedAndVisible(keep);
      await review.getByText("가상 학생 · LOC Checking", { exact: true }).waitFor();
      await page.screenshot({ path: path.join(output, `banking-correction-cancel-review-${viewport.width}.png`), animations: "disabled" });
      await keep.press("Escape");
      await review.waitFor({ state: "hidden" });
      await assertFocusedAndVisible(cancel);
      assert.deepEqual(requests.cancellations, []);

      async function confirmCancellation() {
        await cancel.press("Enter");
        await review.getByRole("button", { name: "Cancel correction", exact: true }).press("Enter");
      }
      await confirmCancellation();
      await recovery.getByText("Additional administrator verification is required before continuing.", { exact: true }).waitFor();
      assert.deepEqual(await storage(), data);
      assert.equal(await recovery.getByRole("button", { name: "Retry original correction" }).count(), 0);
      assert.equal(await recovery.getByRole("heading", { name: "Correction cancelled" }).count(), 0);
      await openTargetCorrection();
      const choices = await editor.locator('[name="banking-account"] option').allTextContents();
      assert.ok(choices.some((option) => option.startsWith("Checking · LUM · ")));
      assert.ok(!choices.some((option) => option.startsWith("Checking · LOC · ")));
      await editor.getByRole("button", { name: "Cancel" }).press("Enter");
      await editor.waitFor({ state: "hidden" });

      await confirmCancellation();
      if (!mountedCancellation) {
        await recovery.getByText(/temporarily unavailable/).waitFor();
        assert.deepEqual(await storage(), data);
        await page.reload();
        await state(page, "ready");
      }
      const terminal = recovery.getByRole("heading", { name: mountedCancellation ? "Correction confirmed" : "Correction cancelled" });
      await terminal.waitFor();
      if (mountedCancellation) {
        await until(() => terminal.evaluate((heading) => heading === document.activeElement), "Race receipt gains focus");
        await assertFocusedAndVisible(terminal);
        await recovery.getByText("가상 학생 · LOC Checking · −10.500000000000000000 LOC", { exact: true }).waitFor();
        assert.equal(await recovery.locator("time").getAttribute("datetime"), "2026-12-10T23:00:00.345678Z");
        assert.deepEqual(requests.lookups, []);
      } else {
        await recovery.getByText(/The original correction cannot post/).waitFor();
        assert.equal(await recovery.locator("time").count(), 0);
        assert.ok(requests.lookups.includes("cancelled"));
      }
      assert.equal(await recovery.getByText(submitted.reason, { exact: true }).count(), 0);
      assert.deepEqual(await storage(), []);
      assert.deepEqual(requests.cancellations, [submitted.idempotencyKey, submitted.idempotencyKey]);
      assert.equal(requests.posts.length, 1);
      await assertPresentation(page, fixture);
      const dismiss = recovery.getByRole("button", { name: mountedCancellation ? "Dismiss receipt" : "Dismiss cancellation" });
      await dismiss.scrollIntoViewIfNeeded();
      await page.screenshot({ path: path.join(output, `banking-correction-cancel-result-${viewport.width}.png`), animations: "disabled" });
      await dismiss.press("Enter");
      await recovery.waitFor({ state: "detached" });
      await assertFocusedAndVisible(page.getByRole("button", { name: "Inspect 가상 학생 LOC Checking" }));
      await openTargetCorrection();
      const reenabled = await editor.locator('[name="banking-account"] option').allTextContents();
      assert.ok(reenabled.some((option) => option.startsWith("Checking · LOC · ")));
      assert.deepEqual(errors, []);
      return { viewport, outcome: mountedCancellation ? "confirmed" : "cancelled", originalWrites: 1,
        cancellationAttempts: 2, lookups: requests.lookups.length, sameMarker: true, deniedKeptLock: true,
        dismissalRestoredExactFocus: true, lostCancellationAcknowledgement: !mountedCancellation };
    }
    await check.waitFor();
    await until(() => requests.lookups.length >= 1, "Reload automatically checks the original request");
    await recovery.getByText("가상 학생 · LOC Checking", { exact: true }).waitFor();
    assert.equal(await recovery.getByText(submitted.reason, { exact: true }).count(), 0);
    assert.equal(await recovery.getByRole("button", { name: "Retry original correction" }).count(), 0);
    assert.equal(requests.posts.length, 1);
    await openTargetCorrection();
    const choices = await editor.locator('[name="banking-account"] option').allTextContents();
    assert.ok(choices.some((option) => option.startsWith("Checking · LUM · ")));
    assert.ok(!choices.some((option) => option.startsWith("Checking · LOC · ")));
    await editor.getByRole("button", { name: "Cancel" }).press("Enter");
    await editor.waitFor({ state: "hidden" });
    await check.scrollIntoViewIfNeeded();
    await page.screenshot({ path: path.join(output, `banking-correction-reloaded-${viewport.width}.png`) });

    for (const [status, message] of [["unavailable", /temporarily unavailable/], ["wrong-account", /returned incomplete data/]]) {
      lookupStatus = status;
      await check.press("Enter");
      await recovery.getByText(message).waitFor();
      assert.deepEqual(await storage(), data);
    }
    lookupStatus = "confirmed";
    await check.press("Enter");
    const confirmed = recovery.getByRole("heading", { name: "Correction confirmed" });
    await confirmed.waitFor();
    await until(() => confirmed.evaluate((heading) => heading === document.activeElement), "Read receipt gains focus");
    await assertFocusedAndVisible(confirmed);
    await recovery.getByText("가상 학생 · LOC Checking · −10.500000000000000000 LOC", { exact: true }).waitFor();
    assert.equal(await recovery.locator("time").getAttribute("datetime"), "2026-12-10T23:00:00.345678Z");
    assert.deepEqual(await storage(), []);
    assert.deepEqual(requests.lookups, ["unconfirmed", "unavailable", "wrong-account", "confirmed"]);
    assert.equal(requests.posts.length, 1, "Reload, failures and receipt checks never submit a correction");
    await assertPresentation(page, fixture);
    await page.screenshot({ path: path.join(output, `banking-correction-read-receipt-${viewport.width}.png`) });
    await recovery.getByRole("button", { name: "Dismiss receipt" }).press("Enter");
    await recovery.waitFor({ state: "detached" });
    await assertFocusedAndVisible(page.getByRole("button", { name: "Inspect 가상 학생 LOC Checking" }));
    await openTargetCorrection();
    const reenabled = await editor.locator('[name="banking-account"] option').allTextContents();
    assert.ok(reenabled.some((option) => option.startsWith("Checking · LOC · ")));
    assert.deepEqual(errors, []);
    return { viewport, posts: 1, lookups: requests.lookups.length, opaqueTabStorage: true,
      blockedWithoutStorage: true, removedAccount: removeAccount, exactReceipt: true, keyboardFocus: true };
  } finally {
    abandonedResponse.resolve();
    await context.close();
  }
}

async function verifyActivityClassSwitch(browser, fixture, viewport) {
  const otherGameId = "10000000-0000-4000-8000-000000000002";
  const session = createAdminV2FixtureSession("ready");
  const otherGame = {
    ...session.activeGameSessions[0],
    id: otherGameId, gameSessionId: otherGameId,
    name: "Regional Trade Lab", title: "Regional Trade Lab", gameCode: "REGION2",
  };
  const otherPlayer = { ...players[1], displayName: "지역 교실 Banking Student", rosterLabel: "Second class", status: "active" };
  const proxy = "/functions/v1/web-session-api/proxy/";
  const otherBase = `${proxy}games/${otherGameId}/banking/players`;
  const retiredPath = `${BASE}/${PLAYER}/history-audit`;
  const currentPath = `${otherBase}/${otherPlayer.id}/history-audit`;
  const retiredEntry = { ...ledgerEntries[0], source_action: "retired_class_one_activity" };
  const currentEntries = [
    { ...ledgerEntries[0], amount: 17.25, currency_code: "ALT", entry_type: "credit", source_action: "selected_class_checking_entry" },
    { ...ledgerEntries[0], account_type: "savings", amount: 5, currency_code: "ALT", entry_type: "credit",
      source_action: "selected_class_savings_entry", created_at: "2026-11-11T02:00:00Z" },
  ];
  const reads = [];
  const bootstraps = [];
  const writes = [];
  const cancelled = [];
  const errors = [];
  const release = deferred();
  let held = false;
  let released = false;
  const context = await browser.newContext({
    viewport, locale: "en-US", hasTouch: viewport.width === 320, colorScheme: "dark", reducedMotion: "reduce",
  });
  try {
    await context.addCookies([{ name: "admin-v2-scenario", value: "ready", url: fixture.origin }]);
    await context.addInitScript(({ sessionValue, device }) => {
      sessionStorage.setItem("econovaria.admin.auth.v1", JSON.stringify(sessionValue));
      localStorage.setItem("econovaria.device.v1", device);
    }, { sessionValue: session, device: DEVICE });
    const page = await context.newPage();
    await page.route("**/functions/v1/web-session-api/status", async (route) => {
      const response = await route.fetch();
      const status = await response.json();
      return route.fulfill({ response, json: { ...status, activeGameSessions: [...status.activeGameSessions, otherGame] } });
    });
    await page.route(`**${proxy}session/bootstrap`, (route) => {
      const request = route.request();
      assert.equal(request.method(), "GET");
      bootstraps.push(request.headers()["x-econovaria-game-id"]);
      return route.fallback();
    });
    page.on("request", (request) => {
      const { origin, pathname } = new URL(request.url());
      if (origin === fixture.origin && pathname.startsWith(proxy) && !["GET", "HEAD"].includes(request.method())) {
        writes.push(request.method());
      }
    });
    page.on("requestfailed", (request) => {
      if (new URL(request.url()).pathname === retiredPath) cancelled.push(request.failure()?.errorText);
    });
    page.on("pageerror", (error) => errors.push(error.message));
    await page.route((url) => url.origin === fixture.origin && [BASE, otherBase, retiredPath, currentPath].includes(url.pathname), async (route) => {
      const request = route.request();
      const { pathname } = new URL(request.url());
      assert.equal(request.method(), "GET");
      const other = [otherBase, currentPath].includes(pathname);
      assert.equal(request.headers()["x-econovaria-game-id"], other ? otherGameId : GAME);
      assert.equal(request.headers().authorization, undefined);
      reads.push(pathname);
      if (pathname === BASE || pathname === otherBase) {
        return route.fulfill({ json: { data: { players: [other ? otherPlayer : players[0]] } } });
      }
      if (pathname === currentPath) {
        return route.fulfill({ json: { data: { ledgerEntries: currentEntries } } });
      }
      held = true;
      await release.promise;
      try {
        await route.fulfill({ json: { data: { ledgerEntries: [retiredEntry] } } });
      } catch (error) {
        if (!/abort|cancel|interception|closed/i.test(error.message)) throw error;
      } finally {
        released = true;
      }
    });

    await page.goto(`${fixture.origin}/admin/v2.html?game=${GAME}#banking`);
    await state(page, "ready");
    const banking = page.locator(".admin-banking-route");
    await banking.getByText(players[0].displayName, { exact: true }).waitFor();
    const activity = banking.getByRole("button", { name: "Activity", exact: true });
    if (viewport.width === 320) await activity.tap();
    else await activity.press("Enter");
    await until(() => held, "First class activity reached its response gate");
    await banking.getByRole("heading", { name: players[0].displayName, exact: true }).waitFor();
    assert.deepEqual(reads, [BASE, retiredPath]);

    const menu = page.getByRole("button", { name: "Open navigation" });
    if (await menu.isVisible()) await menu.click();
    await page.getByRole("button", { name: /Select game,/ }).click();
    await page.getByRole("dialog", { name: "Select game" }).getByRole("button", { name: "Regional Trade Lab · active" }).click();
    await page.waitForURL((url) => url.searchParams.get("game") === otherGameId && url.hash === "#banking");
    await state(page, "ready");
    await banking.getByText(otherPlayer.displayName, { exact: true }).waitFor();
    assert.equal(await banking.locator(".admin-banking-route__activity-panel").count(), 0);
    if (viewport.width === 320) await activity.tap();
    else await activity.press("Enter");
    const panel = banking.getByRole("region", { name: `${otherPlayer.displayName} banking activity` });
    const table = panel.getByRole("table", { name: "Checking and Savings activity" });
    const checking = table.getByRole("row").filter({ hasText: "Selected Class Checking Entry" });
    const savings = table.getByRole("row").filter({ hasText: "Selected Class Savings Entry" });
    await checking.getByText("+17.25 ALT", { exact: true }).waitFor();
    await savings.getByText("+5 ALT", { exact: true }).waitFor();
    assert.equal(await checking.getByRole("cell", { name: "Checking", exact: true }).count(), 1);
    assert.equal(await savings.getByRole("cell", { name: "Savings", exact: true }).count(), 1);
    await until(() => cancelled.length > 0, "The class switch cancelled the first activity request");
    release.resolve();
    await until(() => released, "The retired fixture attempted its late response");

    assert.doesNotMatch(await banking.innerText(), /가상 학생|Retired Class One Activity|Banking activity unavailable/);
    assert.equal(await table.locator("tbody tr").count(), 2);
    await assertFocusedAndVisible(panel.getByRole("heading", { name: otherPlayer.displayName, exact: true }));
    assert.deepEqual(bootstraps, [GAME, otherGameId]);
    assert.deepEqual(reads, [BASE, retiredPath, otherBase, currentPath]);
    assert.equal(cancelled.length, 1);
    assert.match(cancelled[0], /abort|cancel/i);
    assert.deepEqual(writes, []);
    assert.deepEqual(errors, []);
    await assertPresentation(page, fixture, otherGameId);
    await page.screenshot({ path: path.join(output, `banking-activity-class-switch-${viewport.width}x${viewport.height}.png`) });
    return { viewport, selectedClasses: bootstraps.length, bankingReads: reads.length, cancelledActivity: cancelled[0],
      lateResponseAttempted: released, currentEntries: await table.locator("tbody tr").count(), writes: writes.length };
  } finally {
    release.resolve();
    await context.close();
  }
}

const fixture = await startAdminV2FixtureServer();
let browser;
try {
  browser = await chromium.launch({ headless: true });
  for (const viewport of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
    const context = await browser.newContext({ viewport, locale: "en-US", reducedMotion: "reduce", colorScheme: "dark" });
    const runId = randomUUID();
    await context.addCookies([{ name: "admin-v2-scenario", value: "ready", url: fixture.origin }, { name: "admin-v2-run", value: runId, url: fixture.origin }]);
    await context.addInitScript(({ session, device }) => {
      sessionStorage.setItem("econovaria.admin.auth.v1", JSON.stringify(session));
      localStorage.setItem("econovaria.device.v1", device);
    }, { session: createAdminV2FixtureSession("ready"), device: DEVICE });
    const page = await context.newPage();
    const requests = [], errors = [], httpFailures = [], failedRequests = [], resources = [];
    const mode = { read: "ready", holdRead: deferred(), holdMutation: null, failMutation: false };
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => {
      if (message.type() === "error" && !/^Failed to load resource: the server responded with a status of 503 /.test(message.text())) errors.push(message.text());
      else if (/content security policy|trusted\s*types?|refused to (?:execute|load|apply|connect)/i.test(message.text())) errors.push(message.text());
    });
    page.on("requestfailed", (request) => failedRequests.push(`${request.method()} ${request.url()} ${request.failure()?.errorText}`));
    page.on("response", (response) => {
      const pathname = new URL(response.url()).pathname;
      if (/\.(?:js|mjs|css)$/.test(pathname)) resources.push({ pathname, status: response.status(), mime: response.headers()["content-type"] || "" });
      if (response.status() >= 400) httpFailures.push({ pathname, status: response.status() });
    });
    await page.route(`${fixture.origin}${BASE}**`, async (route) => {
      const request = route.request(), url = new URL(request.url());
      const record = { method: request.method(), pathname: url.pathname, headers: request.headers(), body: request.postDataJSON() };
      requests.push(record);
      assert.equal(url.origin, fixture.origin); assert.equal(url.search, "");
      const respond = (data, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(data) });
      if (url.pathname === BASE && request.method() === "GET") {
        if (mode.holdRead) await mode.holdRead.promise;
        if (mode.read === "failed") return respond({ error: { code: "UPSTREAM_UNAVAILABLE", retryable: true, message: "SELECT * FROM private.accounts; service_role" } }, 503);
        return respond({ data: { players: mode.read === "empty" ? [] : players } });
      }
      if (url.pathname === `${BASE}/${PLAYER}/history-audit` && request.method() === "GET") return respond({ data: { ledgerEntries } });
      if (url.pathname === `${BASE}/${PLAYER}/ledger-adjustments` && request.method() === "POST") {
        if (mode.holdMutation) await mode.holdMutation.promise;
        return mode.failMutation
          ? respond({ error: { code: "UPSTREAM_UNAVAILABLE", retryable: true } }, 503)
          : respond(adjustmentReceipt(record.body, "replayed"));
      }
      throw new Error(`Unexpected Banking request: ${record.method} ${record.pathname}`);
    });
    try {
      await page.goto(`${fixture.origin}/admin/v2.html?game=${GAME}#banking`);
      await until(() => requests.some((request) => request.method === "GET" && request.pathname === BASE), "Initial Banking read reaches the held BFF fixture");
      await state(page, "initial-loading");
      mode.holdRead.resolve(); mode.holdRead = null;
      await state(page, "ready");
      const gate = page.locator("#adminSessionGate"); if (await gate.count()) await gate.waitFor({ state: "detached" });
      await assertPresentation(page, fixture);
      const catalog = page.getByRole("table", { name: "Student Checking and Savings accounts", exact: true });
      const checking = catalog.getByRole("button", { name: "Sort by Checking posted balance, ascending", exact: true });
      const savings = catalog.getByRole("button", { name: "Sort by Savings posted balance, ascending", exact: true });
      await checking.waitFor();
      await savings.waitFor();
      await page.getByText(/Holds can reduce the amount available to spend/).waitFor();
      const firstStudent = catalog.getByRole("row", { name: /가상 학생/ });
      const secondStudent = catalog.getByRole("row", { name: /Sample Student/ });
      await firstStudent.getByText("1,250.5 LOC", { exact: true }).waitFor();
      const exact = firstStudent.getByText(exactPostedLabel, { exact: true });
      await exact.waitFor();
      assert.equal(await exact.evaluate((element) => {
        const text = document.createRange();
        text.selectNodeContents(element);
        const cell = element.closest("td").getBoundingClientRect();
        return text.getBoundingClientRect().right <= cell.right + 1;
      }), true, "All exact posted digits fit in the cell");
      const zero = firstStudent.getByText("0 LOC", { exact: true });
      await zero.waitFor();
      await secondStudent.getByText("−12 ALT", { exact: true }).waitFor();
      const missing = secondStudent.getByText("Savings not available", { exact: true });
      await missing.waitFor();
      const unknown = secondStudent.locator('[data-column="checking"]').getByText("LUM · Unavailable", { exact: true });
      await unknown.waitFor();
      assert.equal(await secondStudent.getByText("0 ALT", { exact: true }).count(), 0);
      assert.equal(await secondStudent.getByText("0 LUM", { exact: true }).count(), 0);
      const postedBalances = {
        headers: [await checking.innerText(), await savings.innerText()],
        exact: await exact.innerText(),
        reportedZero: await zero.innerText(),
        unknownPostedAmount: await unknown.innerText(),
        missingAccount: await missing.innerText(),
      };
      if (viewport.width < 900) {
        postedBalances.cardLabels = await catalog.evaluate((table) => ["checking", "savings"].map((key) =>
          table.querySelector(`tbody [data-column="${key}"] .admin-data-table__reflow-label`).textContent));
        assert.deepEqual(postedBalances.cardLabels, ["Checking posted balance", "Savings posted balance"]);
      }
      const catalogScroll = page.getByRole("region", {
        name: "Student Checking and Savings accounts",
        exact: true,
      });
      await catalogScroll.evaluate((region) => {
        const checking = region.querySelector('tbody [data-column="checking"]');
        region.scrollLeft = checking.getBoundingClientRect().left - region.getBoundingClientRect().left;
      });
      await catalogScroll.screenshot({ path: path.join(output, `banking-posted-balances-${viewport.width}.png`) });
      await catalogScroll.evaluate((region) => { region.scrollLeft = 0; });
      assert.equal(await page.getByRole("button", { name: "Correct balance", exact: true }).nth(1).isDisabled(), true);
      await page.getByLabel("Search students", { exact: true }).fill("Class A");
      assert.equal(await page.locator('.admin-banking-route__catalog tbody tr').count(), 1);
      await page.getByLabel("Search students", { exact: true }).fill("");
      await page.getByLabel("Currency", { exact: true }).selectOption("alt");
      assert.equal(await page.locator('.admin-banking-route__catalog tbody tr').count(), 1);
      await page.getByLabel("Currency", { exact: true }).selectOption("all");
      await page.getByRole("button", { name: "Activity", exact: true }).first().click();
      await page.getByRole("table", { name: "Checking and Savings activity", exact: true }).waitFor();
      await page.locator('[data-banking-action="close-activity"]').click();
      assert.equal(await page.locator('.admin-banking-route__activity-panel').count(), 0);
      const posts = () => requests.filter((r) => r.method === "POST");
      let dialog = await correction(page);
      await until(() => dialog.locator('[name="banking-account"]').evaluate((node) => node === document.activeElement), "Initial account focus");
      await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
      await dialog.waitFor({ state: "hidden" }); assert.equal(posts().length, 0);
      await until(() => page.getByRole("button", { name: "Correct balance", exact: true }).first().evaluate((node) => node === document.activeElement), "Cancel restores opener focus");
      dialog = await correction(page);
      await dialog.locator('[data-banking-action="submit-adjustment"]').click();
      await dialog.getByText("Enter a non-zero amount.", { exact: true }).first().waitFor();
      assert.equal(await page.getByRole("alertdialog").count(), 0); assert.equal(posts().length, 0);
      const accountSelect = dialog.locator('[name="banking-account"]');
      await accountSelect.selectOption({ label: `Checking · LUM · ${exactPostedLabel}` });
      let confirm = await review(page);
      assert.match(await confirm.innerText(), /Current posted balance 999,999,999,999,999\.012345678901234568 LUM/);
      assert.doesNotMatch(await confirm.innerText(), /→/);
      assert.equal(posts().length, 0);
      await confirm.screenshot({ path: path.join(output, `banking-exact-review-${viewport.width}.png`) });
      await confirm.getByRole("button", { name: "Cancel", exact: true }).click();
      await confirm.waitFor({ state: "hidden" });
      await accountSelect.selectOption({ value: "0" });
      confirm = await review(page);
      await until(() => confirm.getByRole("button", { name: "Cancel", exact: true }).evaluate((node) => node === document.activeElement), "Danger confirmation starts on Cancel");
      assert.match(await confirm.innerText(), /1,250\.5 LOC → 1,240 LOC/);
      assert.equal(posts().length, 0);
      await confirm.getByRole("button", { name: "Cancel", exact: true }).click();
      await confirm.waitFor({ state: "hidden" });
      assert.equal(await dialog.locator('[name="banking-adjustment-amount"]').inputValue(), "-10.5");
      await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
      const discard = page.getByRole("alertdialog", { name: "Discard unsaved changes?", exact: true });
      await discard.waitFor(); await discard.getByRole("button", { name: "Keep editing", exact: true }).click();
      assert.equal(await dialog.locator('[name="banking-adjustment-amount"]').inputValue(), "-10.5");
      await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
      await discard.getByRole("button", { name: "Discard changes", exact: true }).click();
      await dialog.waitFor({ state: "hidden" }); assert.equal(posts().length, 0);
      await correction(page); confirm = await review(page);
      mode.failMutation = true; mode.holdMutation = deferred();
      await confirm.getByRole("button", { name: "Apply correction", exact: true }).evaluate((button) => { button.click(); button.click(); });
      await until(() => posts().length === 1, "One pending adjustment request");
      assert.equal(await confirm.getByRole("button", { name: "Apply correction", exact: true }).isDisabled(), true);
      mode.holdMutation.resolve(); mode.holdMutation = null;
      const recovery = page.getByRole("region", { name: "Balance correction status", exact: true });
      await recovery.getByRole("heading", { name: "Correction unconfirmed" }).waitFor();
      assert.equal(posts().length, 1);
      await confirm.waitFor({ state: "hidden" });
      mode.failMutation = false;
      await recovery.getByRole("button", { name: "Retry original correction", exact: true }).click();
      await recovery.getByRole("heading", { name: "Correction confirmed" }).waitFor();
      await state(page, "ready");
      assert.equal(posts().length, 2);
      assert.deepEqual(posts()[0].body, posts()[1].body, "Retry retains exact request/idempotency ownership");
      const { idempotencyKey, ...payload } = posts()[1].body;
      assert.match(idempotencyKey, /^bcr2_[0-9a-f]{32}$/);
      assert.deepEqual(payload, { amount: -10.5, reason: "Synthetic browser correction", accountType: "checking", currencyCode: "LOC" });
      await correction(page);
      await page.evaluate(() => { location.hash = "overview"; });
      await page.locator('.admin-route-boundary[data-route="overview"][data-mode="source"]').waitFor();
      assert.equal(await page.locator('[data-admin-v2-layer="dialog"][data-open="true"]').count(), 0);
      assert.equal(await page.locator(".admin-banking-adjustment-form").count(), 0);
      await page.goBack(); await state(page, "ready");
      mode.holdRead = deferred();
      await page.locator('[data-banking-action="refresh"]').click(); await state(page, "refreshing");
      mode.read = "failed"; mode.holdRead.resolve(); mode.holdRead = null; await state(page, "stale");
      await assertPresentation(page, fixture);
      mode.read = "empty"; await page.locator('[data-banking-action="refresh"]').click(); await state(page, "empty");
      await page.getByRole("heading", { name: "No students available", exact: true }).waitFor();
      mode.read = "failed"; await page.reload(); await state(page, "failed");
      mode.read = "ready"; await page.getByRole("button", { name: "Try again", exact: true }).click(); await state(page, "ready");
      await assertPresentation(page, fixture);
      for (const request of requests) {
        assert.equal(request.headers.authorization || "", "", "No browser-readable bearer token");
        assert.equal(request.headers["x-econovaria-device-id"], DEVICE);
        if (request.method === "GET") assert.equal(request.body, null);
      }
      assert.deepEqual(errors, []); assert.deepEqual(failedRequests, []);
      assert.ok(httpFailures.length >= 3, "Expected controlled mutation/read failure coverage");
      assert.ok(httpFailures.every((r) => r.status === 503 && [BASE, `${BASE}/${PLAYER}/ledger-adjustments`].includes(r.pathname)));
      assert.ok(resources.some((r) => r.pathname.endsWith("BankingRoute.js")));
      assert.ok(resources.some((r) => r.pathname.endsWith("banking.css")));
      assert.ok(resources.every((r) => r.status >= 200 && r.status < 400 && (/\.css$/.test(r.pathname) ? /^text\/css/.test(r.mime) : /^(?:application|text)\/javascript/.test(r.mime))));
      await page.screenshot({ path: path.join(output, `banking-${viewport.width}.png`), fullPage: false });
      results.push({ viewport, status: "passed", postedBalances, bankingRequests: requests.length, simulatedAdjustments: posts().length });
    } finally { mode.holdRead?.resolve(); mode.holdMutation?.resolve(); await context.close(); }
  }
  const activityLayouts = [];
  for (const viewport of [{ width: 1440, height: 900 }, { width: 1024, height: 540 }, { width: 320, height: 568 }]) {
    activityLayouts.push(await verifyActivityLayout(browser, fixture, viewport));
  }
  const exactAccountInspectors = [];
  for (const viewport of [{ width: 320, height: 568 }, { width: 1024, height: 540 }]) {
    exactAccountInspectors.push(await verifyExactAccountInspector(browser, fixture, viewport));
  }
  const activityClassSwitches = [];
  for (const viewport of [{ width: 320, height: 568 }, { width: 1024, height: 540 }]) {
    activityClassSwitches.push(await verifyActivityClassSwitch(browser, fixture, viewport));
  }
  const correctionRecoveries = [];
  for (const viewport of [{ width: 320, height: 568 }, { width: 1024, height: 540 }]) {
    correctionRecoveries.push(await verifyCorrectionRecovery(browser, fixture, viewport));
  }
  const reloadedCorrections = [];
  for (const viewport of [{ width: 320, height: 568 }, { width: 1024, height: 540 }]) {
    reloadedCorrections.push(await verifyReloadedCorrection(browser, fixture, viewport));
  }
  const correctionCancellations = [
    await verifyReloadedCorrection(browser, fixture, { width: 320, height: 568 }, "lost-acknowledgement"),
    await verifyReloadedCorrection(browser, fixture, { width: 1024, height: 540 }, "posting-won"),
  ];
  const receipt = { passed: true, browser: browser.version(), results, activityLayouts, activityClassSwitches, exactAccountInspectors,
    correctionRecoveries, reloadedCorrections, correctionCancellations };
  writeFileSync(path.join(output, "banking-browser-results.json"), `${JSON.stringify(receipt, null, 2)}\n`);
  process.stdout.write(`${JSON.stringify(receipt)}\n`);
} finally { await browser?.close(); await fixture.close(); }
