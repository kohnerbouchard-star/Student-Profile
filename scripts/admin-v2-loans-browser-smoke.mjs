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

const ARTIFACT_DIRECTORY = process.env.ADMIN_V2_EVIDENCE_DIR
  ? resolve(process.env.ADMIN_V2_EVIDENCE_DIR)
  : mkdtempSync(join(tmpdir(), "admin-v2-loans-"));
const GAME_PATH = `/functions/v1/web-session-api/proxy/games/${ADMIN_V2_FIXTURE_GAME_ID}/economy`;
const APPLICATION = "lna_0123456789abcdef0123456789abcdef";
const OTHER_APPLICATION = "lna_1123456789abcdef0123456789abcdef";
const LOAN = "lon_0123456789abcdef0123456789abcdef";
const BORROWER = "김하늘 ".padEnd(110, "InternationalClassroomMarketReview");
const OTHER_BORROWER = "Second borrower";
const REASON = "Reviewed the class loan terms · 한국어 심사 기록";
const NOW = "2026-08-07T02:30:00.000Z";
const PORTFOLIO_DUE = "2026-08-14T02:30:00.000Z";
const CASES = [
  { viewport: { width: 320, height: 568 }, decision: "decline" },
  { viewport: { width: 1024, height: 540 }, decision: "approve" },
];
mkdirSync(ARTIFACT_DIRECTORY, { recursive: true });

function portfolio(decision) {
  const product = { name: "Class lending", currencyCode: "CRD" };
  const borrower = { displayName: BORROWER, playerIdentifier: "PLAYER-PUBLIC-01" };
  const application = {
    id: APPLICATION, borrower, product, amount: "75.25", creditScore: 600, projectedPayment: "8.25",
    affordabilityRatio: "0.12", status: decision ? `${decision}d` : "pending_review", createdAt: NOW,
    reviewedAt: decision ? NOW : null,
  };
  const other = {
    ...application, id: OTHER_APPLICATION, borrower: { displayName: OTHER_BORROWER },
    status: "pending_review", reviewedAt: null,
  };
  const approvedLoan = {
    id: LOAN, borrower, product, applicationId: APPLICATION, currencyCode: "CRD",
    originalPrincipal: "75.25", principalBalance: "75.25", accruedInterest: "0", outstanding: "75.25",
    annualRate: "0.05", originationFee: "0.00", scheduledPayment: "8.25", status: "active",
    nextDueAt: PORTFOLIO_DUE, lastAccruedAt: NOW, createdAt: NOW,
  };
  return {
    summary: {
      loanCount: decision === "approve" ? 1 : 0, openLoanCount: decision === "approve" ? 1 : 0,
      pendingApplicationCount: decision ? 1 : 2,
      delinquentCount: 0, defaultedCount: 0, paidCount: 0, paymentCount: 0,
    },
    loans: decision === "approve" ? [approvedLoan] : [],
    payments: [], applications: [application, other], products: [], currencyTotals: [],
  };
}

async function measureDialog(dialog) {
  return dialog.evaluate(async (panel) => {
    await Promise.allSettled(panel.getAnimations().map((animation) => animation.finished));
    const dims = (element) => {
      const { left, right, top, bottom } = element.getBoundingClientRect();
      return { x: [left, right], y: [top, bottom], clientWidth: element.clientWidth, scrollWidth: element.scrollWidth };
    };
    const description = panel.querySelector(".admin-dialog__description");
    const footer = panel.querySelector(".admin-dialog__footer");
    const close = panel.querySelector(".admin-dialog__close");
    const closeRect = close.getBoundingClientRect();
    const closeHit = close.contains(document.elementFromPoint((closeRect.left + closeRect.right) / 2, (closeRect.top + closeRect.bottom) / 2));
    return {
      panel: dims(panel), body: dims(panel.querySelector(".admin-dialog__body")), description: dims(description),
      footer: dims(footer), close: dims(close), closeHit,
      cancel: dims(panel.querySelector('[data-loans-action="cancel-dialog"]')),
      submit: dims(panel.querySelector('[data-loans-action="submit-dialog"]')),
      screen: [innerWidth, innerHeight],
    };
  });
}

async function runCase(browser, fixture, { viewport, decision }) {
  const context = await browser.newContext({
    viewport, colorScheme: "dark", reducedMotion: "reduce", hasTouch: viewport.width === 320,
  });
  let decisionState = null;
  let releaseDecision;
  const decisionGate = new Promise((resolveGate) => { releaseDecision = resolveGate; });
  const requests = [];
  const browserErrors = [];
  const label = `${viewport.width}x${viewport.height}-${decision}`;
  try {
    await context.addCookies([{ name: "admin-v2-scenario", value: "ready", url: fixture.origin }]);
    await context.addInitScript((session) => {
      sessionStorage.setItem("econovaria.admin.auth.v1", JSON.stringify(session));
      localStorage.setItem("econovaria.device.v1", "a0000000-0000-4000-8000-00000000000a");
    }, createAdminV2FixtureSession("ready"));
    const page = await context.newPage();
    page.setDefaultTimeout(8_000);
    page.on("pageerror", (error) => browserErrors.push(error.message));
    await page.route((url) => url.origin === fixture.origin && url.pathname.startsWith(GAME_PATH), async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      assert.equal(request.headers().authorization, undefined);
      if (request.method() === "GET" && url.pathname === `${GAME_PATH}/loans`) {
        requests.push({ method: "GET", status: decisionState || "pending_review" });
        await route.fulfill({ json: { data: portfolio(decisionState) } });
        return;
      }
      assert.equal(request.method(), "POST");
      assert.equal(url.pathname, `${GAME_PATH}/loan-applications/${APPLICATION}/review`);
      assert.equal(request.headers()["x-econovaria-csrf-token"], ADMIN_V2_FIXTURE_CSRF);
      const input = request.postDataJSON();
      assert.deepEqual(Object.keys(input).sort(), ["decision", "idempotencyKey", "reason"]);
      assert.equal(input.decision, decision);
      assert.equal(input.reason, REASON);
      assert.match(input.idempotencyKey, /^admin\.loans\.review\./u);
      assert.equal(request.headers()["idempotency-key"], input.idempotencyKey);
      requests.push({ method: "POST", status: decision });
      await decisionGate;
      decisionState = decision;
      await route.fulfill({ json: { data: { result: { status: `${decision}d` } } } });
    });
    await page.goto(`${fixture.origin}/admin/v2.html?game=${ADMIN_V2_FIXTURE_GAME_ID}#loans`, { waitUntil: "domcontentloaded" });
    const shell = page.locator('[data-admin-v2-state="ready"]');
    await shell.waitFor();
    const queue = shell.getByRole("table", { name: "Loan applications" });
    const row = queue.locator(`tr[data-row-key="${APPLICATION}"]`);
    const otherRow = queue.locator(`tr[data-row-key="${OTHER_APPLICATION}"]`);
    const summary = shell.getByRole("term").filter({ hasText: "Pending applications" }).locator("..").getByRole("definition");
    assert.equal(await summary.innerText(), "2");
    const button = decision === "approve" ? "Approve" : "Decline";
    const opener = row.getByRole("button", { name: button, exact: true });
    const queueLayout = await queue.evaluate((table) => {
      const scroller = table.closest(".admin-data-table__scroll");
      const frame = table.closest(".admin-loans-route");
      const { left, right } = scroller.getBoundingClientRect();
      scroller.scrollLeft = scroller.scrollWidth;
      return {
        left, right, clientWidth: scroller.clientWidth, scrollWidth: scroller.scrollWidth,
        scrollLeft: scroller.scrollLeft, frameWidth: frame.clientWidth, frameScrollWidth: frame.scrollWidth,
      };
    });
    assert.ok(queueLayout.left >= 0 && queueLayout.right <= viewport.width, label);
    assert.ok(queueLayout.scrollLeft > 0, label);
    assert.ok(queueLayout.frameScrollWidth <= queueLayout.frameWidth + 1, label);
    if (viewport.width === 320) await opener.tap();
    else await opener.click();
    const dialog = page.getByRole("dialog", { name: `${button} loan application` });
    await dialog.waitFor();
    const geometry = await measureDialog(dialog);
    for (const box of [geometry.panel, geometry.body, geometry.description, geometry.footer]) {
      assert.ok(box.scrollWidth <= box.clientWidth + 1, `${label}: dialog content overflow ${JSON.stringify(geometry)}`);
    }
    assert.equal(geometry.closeHit, true, label);
    for (const control of [geometry.cancel, geometry.submit]) {
      assert.ok(control.x[0] >= 0 && control.x[1] <= viewport.width && control.y[0] >= 0 && control.y[1] <= viewport.height, label);
    }
    const reason = dialog.getByRole("textbox", { name: "Review reason" });
    const cancel = dialog.getByRole("button", { name: "Cancel" });
    const submit = dialog.getByRole("button", { name: button, exact: true });
    assert.equal(await reason.evaluate((field) => document.activeElement === field), true);
    await page.screenshot({ path: join(ARTIFACT_DIRECTORY, `${label}-open.png`) });
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "detached" });
    const cancelReturned = await opener.evaluate((control) => document.activeElement === control);
    assert.equal(cancelReturned, true, label);
    await opener.press("Enter");
    await reason.fill("x");
    await submit.press("Enter");
    await dialog.getByText("Enter at least 2 characters.").waitFor();
    const invalidReturned = await reason.evaluate((field) => document.activeElement === field);
    assert.equal(invalidReturned, true, label);
    assert.equal(requests.filter((entry) => entry.method === "POST").length, 0);
    if (viewport.width === 320) await cancel.tap();
    else await cancel.click();
    await dialog.waitFor({ state: "detached" });
    const footerCancelReturned = await opener.evaluate((control) => document.activeElement === control);
    assert.equal(footerCancelReturned, true, label);
    assert.equal(requests.filter((entry) => entry.method === "POST").length, 0);
    await opener.press("Enter");
    await reason.fill(REASON);
    await page.keyboard.press("Tab");
    assert.equal(await cancel.evaluate((button) => button === document.activeElement), true, label);
    await page.keyboard.press("Tab");
    assert.equal(await submit.evaluate((button) => button === document.activeElement), true, label);
    await page.keyboard.press("Enter");
    await dialog.and(page.locator('[aria-busy="true"]')).waitFor();
    const busy = { reason: await reason.isDisabled(), cancel: await cancel.isDisabled(), submit: await submit.isDisabled() };
    assert.deepEqual(busy, { reason: true, cancel: true, submit: true }, label);
    await page.keyboard.press("Escape");
    assert.equal(await dialog.isVisible(), true, label);
    await page.screenshot({ path: join(ARTIFACT_DIRECTORY, `${label}-busy.png`) });
    releaseDecision();
    await dialog.waitFor({ state: "detached" });
    await row.getByText(decision === "approve" ? "Approved" : "Declined", { exact: true }).first().waitFor();
    assert.equal(await summary.innerText(), "1");
    assert.equal(await row.getByRole("button").count(), 0);
    assert.equal(await otherRow.getByRole("button", { name: "Approve", exact: true }).count(), 1);
    if (decision === "approve") await shell.getByRole("table", { name: "Loan portfolio" }).getByText("Active", { exact: true }).waitFor();
    const completedFocus = await page.evaluate(() => ({
      tag: document.activeElement.tagName, row: document.activeElement.dataset.rowKey || null,
    }));
    assert.deepEqual(completedFocus, { tag: "TR", row: APPLICATION }, label);
    const documentWidth = await page.evaluate(() => [document.documentElement.clientWidth, document.documentElement.scrollWidth]);
    assert.deepEqual(documentWidth, [viewport.width, viewport.width], label);
    assert.doesNotMatch(await queue.innerText(), /[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/i);
    await page.screenshot({ path: join(ARTIFACT_DIRECTORY, `${label}-completed.png`) });
    assert.deepEqual(requests, [
      { method: "GET", status: "pending_review" }, { method: "POST", status: decision }, { method: "GET", status: decision },
    ]);
    assert.deepEqual(browserErrors, []);
    return { label, queueLayout, geometry, cancelReturned, footerCancelReturned, invalidReturned, busy, completedFocus, documentWidth, requests };
  } finally {
    releaseDecision();
    await context.close();
  }
}

const fixture = await startAdminV2FixtureServer();
let browser;
try {
  browser = await chromium.launch({ headless: true });
  const results = [];
  for (const entry of CASES) {
    const result = await runCase(browser, fixture, entry);
    results.push(result);
    process.stdout.write(`${JSON.stringify(result)}\n`);
  }
  writeFileSync(join(ARTIFACT_DIRECTORY, "results.json"), `${JSON.stringify(results, null, 2)}\n`);
} finally {
  await browser?.close();
  await fixture.close();
}
