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
const CASES = [360, 390, 768, 1440].flatMap((width) =>
  [100, 200].map((text) => ({
    viewport: { width, height: width < 768 ? 844 : 900 },
    decision: width < 768 ? "decline" : "approve",
    text,
  }))
);
mkdirSync(ARTIFACT_DIRECTORY, { recursive: true });

function portfolio(decision) {
  const product = { name: "Class lending", currencyCode: "CRD" };
  const borrower = { displayName: BORROWER, playerIdentifier: "PLAYER-PUBLIC-01" };
  const application = {
    id: APPLICATION, borrower, product, amount: "123456789.12", purpose: "Open a classroom market stall", creditScore: 600, projectedPayment: "8.25",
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
      delinquentCount: 0, defaultedCount: 0, paidCount: 0, paymentCount: 1,
    },
    loans: decision === "approve" ? [approvedLoan] : [],
    payments: [{
      id: "pay_0123456789abcdef0123456789abcdef", borrower, currencyCode: "CRD",
      amount: 1800.25, principalAmount: 1800, interestAmount: 0.25, createdAt: NOW, status: "posted",
    }],
    applications: [application, other],
    products: [{
      ...product, id: "lop_0123456789abcdef0123456789abcdef", borrowerType: "player", status: "active",
      minimumAmount: 10, maximumAmount: 123456789.12, annualRate: 0.05, originationFeeRate: 0.01,
      termCycles: 8, paymentFrequencyCycles: 1, minimumCreditScore: 550, maximumPaymentToIncome: 0.35,
      delinquencyGraceDays: 7, defaultAfterDays: 30, disclosureText: "Rates and payment dates are listed here.",
    }],
    currencyTotals: [{ currencyCode: "CRD", principal: 1800, accruedInterest: 0.25, outstanding: 1800.25 }],
  };
}

async function measureDialog(dialog) {
  return dialog.evaluate(async (panel) => {
    await Promise.allSettled(panel.getAnimations().map((animation) => animation.finished));
    const dims = (element) => {
      const { left, right, top, bottom } = element.getBoundingClientRect();
      return { x: [left, right], y: [top, bottom], clientWidth: element.clientWidth, scrollWidth: element.scrollWidth };
    };
    const terms = panel.querySelector(".admin-loans-review-terms");
    const footer = panel.querySelector(".admin-dialog__footer");
    const close = panel.querySelector(".admin-dialog__close");
    const closeRect = close.getBoundingClientRect();
    const closeHit = close.contains(document.elementFromPoint((closeRect.left + closeRect.right) / 2, (closeRect.top + closeRect.bottom) / 2));
    return {
      panel: dims(panel), body: dims(panel.querySelector(".admin-dialog__body")), terms: dims(terms),
      footer: dims(footer), close: dims(close), closeHit,
      cancel: dims(panel.querySelector('[data-loans-action="cancel-dialog"]')),
      submit: dims(panel.querySelector('[data-loans-action="submit-dialog"]')),
      screen: [innerWidth, innerHeight],
    };
  });
}

async function runCase(browser, fixture, { viewport, decision, text }) {
  const context = await browser.newContext({
    viewport, colorScheme: "dark", reducedMotion: "reduce", hasTouch: viewport.width < 768,
  });
  let decisionState = null;
  let releaseDecision;
  const decisionGate = new Promise((resolveGate) => { releaseDecision = resolveGate; });
  const requests = [];
  const browserErrors = [];
  const label = `${viewport.width}x${viewport.height}-${decision}-${text}`;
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
    if (text === 200) {
      await page.evaluate(() => document.documentElement.style.setProperty("font-size", "200%", "important"));
      assert.equal(await page.locator("html").evaluate((root) => getComputedStyle(root).fontSize), "32px");
    }
    const queue = shell.getByRole("table", { name: "Loan applications" });
    const row = queue.locator(`tr[data-row-key="${APPLICATION}"]`);
    const otherRow = queue.locator(`tr[data-row-key="${OTHER_APPLICATION}"]`);
    const summary = shell.getByRole("term").filter({ hasText: "Pending applications" }).locator("..").getByRole("definition");
    assert.equal(await summary.innerText(), "2");
    const button = decision === "approve" ? "Approve" : "Decline";
    const opener = row.getByRole("button", { name: button, exact: true });
    const sort = queue.getByRole("button", { name: /Sort by Borrower/ });
    await sort.press("Enter");
    assert.equal(await sort.evaluate((element) => document.activeElement === element), true, label);
    assert.equal(await sort.locator("..").getAttribute("aria-sort"), "ascending");
    await opener.scrollIntoViewIfNeeded();
    const queueLayout = await queue.evaluate((table) => {
      const scroller = table.closest(".admin-data-table__scroll");
      const frame = table.closest(".admin-loans-route");
      const { left, right } = scroller.getBoundingClientRect();
      const button = table.querySelector('[data-loans-action="approve-application"]');
      const rect = button.getBoundingClientRect();
      const actionInside = rect.left >= left && rect.right <= right;
      scroller.scrollLeft = scroller.scrollWidth;
      return {
        left, right, actionInside, clientWidth: scroller.clientWidth, scrollWidth: scroller.scrollWidth,
        scrollLeft: scroller.scrollLeft, frameWidth: frame.clientWidth, frameScrollWidth: frame.scrollWidth,

      };
    });
    assert.ok(queueLayout.left >= 0 && queueLayout.right <= viewport.width, label);
    assert.equal(queueLayout.scrollLeft, 0, label);
    assert.equal(queueLayout.actionInside, true, label);
    assert.ok(queueLayout.scrollWidth <= queueLayout.clientWidth + 1, JSON.stringify(queueLayout));
    await page.screenshot({ path: join(ARTIFACT_DIRECTORY, `${label}-queue.png`) });
    assert.ok(queueLayout.frameScrollWidth <= queueLayout.frameWidth + 1, JSON.stringify(queueLayout));
    if (viewport.width < 768) await opener.tap();
    else await opener.click();
    const dialog = page.getByRole("dialog", { name: `${button} loan application` });
    await dialog.waitFor();
    await dialog.getByText("123,456,789.12 CRD", { exact: true }).waitFor();
    await dialog.getByText("8.25 CRD", { exact: true }).waitFor();
    await dialog.getByText("Open a classroom market stall", { exact: true }).waitFor();
    const geometry = await measureDialog(dialog);
    for (const box of [geometry.panel, geometry.body, geometry.terms, geometry.footer]) {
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
    if (viewport.width < 768) await cancel.tap();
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
    const tables = await shell.locator(".admin-data-table__scroll:visible").evaluateAll((elements) => elements.map((element) => ({
      name: element.querySelector("caption").textContent,
      clientWidth: element.clientWidth,
      scrollWidth: element.scrollWidth,
    })));
    assert.equal(tables.length, decision === "approve" ? 5 : 4, label);
    for (const table of tables) assert.ok(table.scrollWidth <= table.clientWidth + 1, JSON.stringify(table));
    assert.equal(await shell.getByRole("table", { name: "Loan repayment history" })
      .getByText("1,800.00 CRD", { exact: true }).count(), 1);
    if ([390, 1440].includes(viewport.width)) {
      const create = shell.getByRole("button", { name: "New product", exact: true });
      await create.press("Enter");
      const form = page.getByRole("dialog", { name: "Create loan product" });
      await form.waitFor();
      const formFits = await form.evaluate((panel) => [panel, ...panel.querySelectorAll(
        ".admin-dialog__body, .admin-dialog__footer, fieldset, input, select, textarea"
      )].every((element) => element.scrollWidth <= element.clientWidth + 1));
      assert.equal(formFits, true, `${label}: product form width`);
      const save = form.getByRole("button", { name: "Create product", exact: true });
      await save.press("Enter");
      await form.getByText("Use at least 2 characters.", { exact: true }).first().waitFor();
      await form.getByRole("button", { name: "Cancel", exact: true }).press("Enter");
      await form.waitFor({ state: "detached" });
      assert.equal(await create.evaluate((control) => document.activeElement === control), true, label);
    }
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
