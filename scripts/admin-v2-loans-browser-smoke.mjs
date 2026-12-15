import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import { chromium } from "playwright";
import { mountNoticeWorkspaceFixture } from "./admin-v2-notice-workspace-browser-check.mjs";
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
const PAYMENT = "pay_0123456789abcdef0123456789abcdef";
const REVERSED_PAYMENT = "pay_1123456789abcdef0123456789abcdef";
const PAYMENT_RECORDED = "2026-11-01T05:30:00.123456Z";
const APPLIED_INSTALLMENT = "2026-11-01T06:30:00.654321Z";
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
      delinquentCount: 0, defaultedCount: 0, paidCount: 0, paymentCount: 1,
    },
    loans: decision === "approve" ? [approvedLoan] : [],
    payments: [
      { id: PAYMENT, borrower, loanId: LOAN, currencyCode: "CRD", status: "posted", amount: 999_999_999_999.99,
        principalAmount: 999_999_999_999.99, interestAmount: 0, createdAt: "2026-11-01T05:30:00.123Z",
        createdAtExact: PAYMENT_RECORDED, appliedDueAt: APPLIED_INSTALLMENT },
      { id: REVERSED_PAYMENT, borrower, loanId: null, currencyCode: "", status: "reversed",
        amount: 5, principalAmount: null, interestAmount: 0, createdAt: NOW, appliedDueAt: null },
    ], applications: [application, other], products: [], currencyTotals: [],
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
    locale: "en-US", timezoneId: "America/Los_Angeles",
  });
  let decisionState = null;
  let releaseDecision;
  const decisionGate = new Promise((resolveGate) => { releaseDecision = resolveGate; });
  const requests = [];
  const browserErrors = [];
  const label = `${viewport.width}x${viewport.height}-${decision}`;
  let notices;
  try {
    await context.addCookies([{ name: "admin-v2-scenario", value: "ready", url: fixture.origin }]);
    await context.addInitScript((session) => {
      sessionStorage.setItem("econovaria.admin.auth.v1", JSON.stringify(session));
      localStorage.setItem("econovaria.device.v1", "a0000000-0000-4000-8000-00000000000a");
    }, createAdminV2FixtureSession("ready"));
    const page = await context.newPage();
    page.setDefaultTimeout(8_000);
    page.on("pageerror", (error) => browserErrors.push(error.message));
    notices = await mountNoticeWorkspaceFixture(page, fixture.origin, {
      applicationId: APPLICATION, reviewCompleted: () => decisionState !== null,
    });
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
    await page.goto(`${fixture.origin}/admin/v2.html?game=${ADMIN_V2_FIXTURE_GAME_ID}#loans`, { waitUntil: "domcontentloaded", timeout: 15_000 });
    const shell = page.locator('[data-admin-v2-state="ready"]');
    await shell.waitFor();
    const receipts = shell.getByRole("table", { name: "Loan repayment history" });
    const posted = receipts.locator(`tr[data-row-key="${PAYMENT}"]`);
    const reversed = receipts.locator(`tr[data-row-key="${REVERSED_PAYMENT}"]`);
    assert.equal(await posted.locator("time").count(), 2);
    for (const [index, datetime] of [PAYMENT_RECORDED, APPLIED_INSTALLMENT].entries()) {
      const clock = posted.locator("time").nth(index);
      assert.equal(await clock.getAttribute("datetime"), datetime);
      assert.equal(await clock.getAttribute("title"), datetime);
      assert.match(await clock.textContent(), new RegExp(`0${5 + index}:30:00.*UTC$`, "u"));
    }
    assert.equal(await posted.getByRole("cell", { name: "999,999,999,999.99 CRD", exact: true }).count(), 2);
    assert.equal(await posted.getByRole("cell", { name: "0 CRD", exact: true }).count(), 1);
    assert.equal(await reversed.getByRole("cell", { name: "Currency unavailable", exact: true }).count(), 3);
    await reversed.getByRole("cell", { name: "Not recorded", exact: true }).waitFor({ state: "attached" });
    assert.equal(await reversed.locator("time").count(), 1);
    const receiptLayout = await posted.evaluate((record) => {
      const dimensions = (element) => ({
        left: element.getBoundingClientRect().left,
        right: element.getBoundingClientRect().right,
        clientWidth: element.clientWidth,
        scrollWidth: element.scrollWidth,
      });
      return {
        wrapper: dimensions(record.closest(".admin-data-table__scroll")),
        row: dimensions(record),
        fields: Object.fromEntries(
          ["createdAt", "appliedDueAt", "amount", "principalAmount", "interestAmount"].map((key) => [
            key, dimensions(record.querySelector(`[data-column="${key}"]`)),
          ]),
        ),
      };
    });
    for (const box of [receiptLayout.wrapper, receiptLayout.row, ...Object.values(receiptLayout.fields)]) {
      assert.ok(box.left >= 0 && box.right <= viewport.width, `${label}: clipped repayment field ${JSON.stringify(box)}`);
      assert.ok(box.scrollWidth <= box.clientWidth + 1, `${label}: repayment content overflow ${JSON.stringify(box)}`);
    }
    const receiptSort = receipts.getByRole("button", { name: "Sort by Recorded, ascending" });
    await receiptSort.press("Enter");
    assert.equal(await receipts.locator("tbody tr").first().getAttribute("data-row-key"), REVERSED_PAYMENT);
    const reversedSort = receipts.getByRole("button", { name: "Sort by Recorded, descending" });
    assert.equal(await reversedSort.evaluate((button) => button === document.activeElement), true);
    await reversedSort.press("Enter");
    assert.equal(await receipts.locator("tbody tr").first().getAttribute("data-row-key"), PAYMENT);
    await posted.locator('[data-column="appliedDueAt"]').evaluate((cell) => cell.scrollIntoView({ block: "center" }));
    await page.screenshot({ path: join(ARTIFACT_DIRECTORY, `${label}-repayment-dates.png`) });
    await posted.locator('[data-column="amount"]').evaluate((cell) => cell.scrollIntoView({ block: "center" }));
    await page.screenshot({ path: join(ARTIFACT_DIRECTORY, `${label}-repayment-amounts.png`) });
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
    const workspace = page.locator('[data-route="loans"][data-mode="source"]');
    const workspaceNode = await workspace.elementHandle();
    const queueRow = await row.elementHandle();
    await notices.begin();
    await opener.press("Enter");
    await reason.fill(REASON);
    await reason.press("ArrowLeft");
    const reasonNode = await reason.elementHandle();
    const reviewNode = await dialog.elementHandle();
    const reviewState = () => dialog.evaluate((panel) => {
      const field = panel.querySelector('textarea[name="loan-review-reason"]');
      return { focused: field === document.activeElement, value: field.value, caret: field.selectionStart,
        scrollTop: panel.querySelector(".admin-dialog__body").scrollTop,
        terms: panel.querySelector(".admin-dialog__description").textContent };
    });
    const beforeNotice = await reviewState();
    const queueScroll = () => queueRow.evaluate((node) => node.closest(".admin-data-table__scroll").scrollLeft);
    const queueScrollLeft = await queueScroll();
    assert.ok(queueScrollLeft > 0);
    assert.equal(beforeNotice.focused, true);
    assert.equal(beforeNotice.caret, REASON.length - 1);
    assert.ok(beforeNotice.terms.includes(BORROWER));
    assert.match(beforeNotice.terms, /75\.25 CRD/);
    await notices.publish();
    assert.equal(await dialog.evaluate((node, previous) => node === previous, reviewNode), true);
    assert.equal(await reason.evaluate((node, previous) => node === previous, reasonNode), true);
    assert.equal(await workspace.evaluate((node, previous) => node === previous, workspaceNode), true);
    assert.equal(await queueRow.evaluate((node) => node.isConnected), true);
    assert.equal(await queueScroll(), queueScrollLeft);
    assert.deepEqual(await reviewState(), beforeNotice);
    const gamePath = `/games/${ADMIN_V2_FIXTURE_GAME_ID}`;
    const noticeRead = `GET ${gamePath}/notifications`;
    assert.deepEqual(notices.traffic(), ["GET /session/bootstrap", `GET ${gamePath}/economy/loans`, noticeRead, noticeRead]);
    assert.equal(new URL(page.url()).searchParams.get("game"), ADMIN_V2_FIXTURE_GAME_ID);
    await page.screenshot({ path: join(ARTIFACT_DIRECTORY, `${label}-notice-retained-review.png`) });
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
    await notices.confirmCompleted();
    const workspaceTraffic = notices.traffic();
    assert.equal(workspaceTraffic[4], `POST ${gamePath}/economy/loan-applications/${APPLICATION}/review`);
    assert.deepEqual(workspaceTraffic.slice(5).sort(), [`GET ${gamePath}/economy/loans`, noticeRead].sort());
    assert.deepEqual(browserErrors, []);
    return { label, receiptLayout, queueLayout, geometry, cancelReturned, footerCancelReturned, invalidReturned, busy, completedFocus, documentWidth, requests,
      noticeWorkspace: { noticeCounts: [1, 2, 1], retainedNodes: ["workspace", "application", "review", "reason"],
        focused: beforeNotice.focused, caret: beforeNotice.caret, scrollTop: beforeNotice.scrollTop, queueScrollLeft, requests: workspaceTraffic } };
  } finally {
    notices?.release();
    releaseDecision();
    await context.close();
  }
}

async function verifyUnconfirmedReview(browser, fixture, { viewport, decision }) {
  const context = await browser.newContext({ viewport, reducedMotion: "reduce", colorScheme: "dark" });
  const classId = ADMIN_V2_FIXTURE_GAME_ID;
  const reviewPath = `${GAME_PATH}/loan-applications/${APPLICATION}/review`;
  const requestId = "loan-review-outcome-unconfirmed";
  const requests = [];
  const browserErrors = [];
  const label = `${viewport.width}x${viewport.height}-${decision}`;
  const closeBeforeCheck = viewport.width === 320;
  let reads = 0;
  let committed = false;
  try {
    await context.addCookies([{ name: "admin-v2-scenario", value: "ready", url: fixture.origin }]);
    await context.addInitScript((session) => {
      sessionStorage.setItem("econovaria.admin.auth.v1", JSON.stringify(session));
      localStorage.setItem("econovaria.device.v1", "a0000000-0000-4000-8000-00000000000a");
    }, createAdminV2FixtureSession("ready"));
    const page = await context.newPage();
    page.setDefaultTimeout(8_000);
    page.on("pageerror", (error) => browserErrors.push(error.message));
    await page.route((url) => url.origin === fixture.origin && url.pathname.startsWith(GAME_PATH), (route) => {
      const request = route.request();
      const path = new URL(request.url()).pathname;
      assert.equal(request.headers()["x-econovaria-game-id"], classId);
      assert.equal(request.headers().authorization, undefined);
      requests.push(request.method());
      if (request.method() === "GET") {
        assert.equal(path, `${GAME_PATH}/loans`);
        reads += 1;
        if (reads === 1 || (closeBeforeCheck && reads === 4)) {
          return route.fulfill({ status: 503, json: { error: { code: "UPSTREAM_UNAVAILABLE" } } });
        }
        const stillPending = closeBeforeCheck && reads === 5;
        const data = portfolio(committed && !stillPending ? decision : null);
        if (reads === 2) {
          data.applications = [];
          data.summary.pendingApplicationCount = 0;
        }
        return route.fulfill({ json: { data } });
      }
      assert.equal(request.method(), "POST");
      assert.equal(path, reviewPath);
      assert.equal(committed, false, "Check application must not submit another decision");
      assert.equal(request.headers()["x-econovaria-csrf-token"], ADMIN_V2_FIXTURE_CSRF);
      const input = request.postDataJSON();
      assert.deepEqual(input, { decision, reason: REASON, idempotencyKey: request.headers()["idempotency-key"] });
      assert.match(input.idempotencyKey, /^admin\.loans\.review\./u);
      committed = true;
      return route.fulfill({ status: 504, headers: { "x-request-id": requestId }, json: {
        error: { code: "VALIDATION_FAILED", message: "PRIVATE FAILURE DETAIL" },
      } });
    });
    await page.goto(`${fixture.origin}/admin/v2.html?game=${classId}#loans`, { waitUntil: "domcontentloaded", timeout: 15_000 });
    const main = page.locator("main");
    const error = main.getByRole("alert", { name: "We couldn’t load Loans" });
    await error.getByRole("button", { name: "Try again" }).waitFor();
    assert.equal(await main.getByText("No applications need review", { exact: true }).count(), 0);
    await error.getByRole("button", { name: "Try again" }).click();
    await main.getByRole("heading", { name: "No applications need review", exact: true }).waitFor();
    assert.equal(await main.getByText("Review loan applications, balances, and repayments for this class.").isVisible(), true);
    assert.equal(await main.getByRole("button", { name: "Approve", exact: true }).count(), 0);
    await main.locator(".admin-page-frame__actions").getByRole("button", { name: "Refresh", exact: true }).click();

    const row = page.locator(`tr[data-row-key="${APPLICATION}"]`);
    const action = decision === "approve" ? "Approve" : "Decline";
    await row.getByRole("button", { name: action, exact: true }).press("Enter");
    const dialog = page.getByRole("dialog", { name: `${action} loan application`, exact: true });
    const reason = dialog.getByRole("textbox", { name: "Review reason" });
    await reason.fill(REASON);
    await dialog.getByRole("button", { name: action, exact: true }).press("Enter");
    const feedback = dialog.getByRole("alert").filter({ hasText: "We couldn’t confirm this decision. Check the application’s current status." });
    await feedback.waitFor({ state: "visible" });
    assert.equal(await reason.inputValue(), REASON);
    assert.equal(await reason.evaluate((control) => control.readOnly), true);
    assert.equal(await dialog.getByRole("button", { name: action, exact: true }).count(), 0);
    assert.equal(await dialog.getByRole("button", { name: "Close review", exact: true }).isVisible(), true);
    assert.equal(await page.getByText(`Reference: ${requestId}`, { exact: true }).isVisible(), false);
    assert.doesNotMatch(await dialog.innerText(), /PRIVATE FAILURE DETAIL|Try again|approved failed|declined failed/);
    const check = dialog.getByRole("button", { name: "Check application", exact: true });
    const bounds = await check.evaluate((button) => ({ focused: button === document.activeElement, ...button.getBoundingClientRect().toJSON() }));
    assert.ok(bounds.focused && bounds.left >= 0 && bounds.right <= viewport.width && bounds.top >= 0 && bounds.bottom <= viewport.height);
    await page.screenshot({ path: join(ARTIFACT_DIRECTORY, `${label}-unconfirmed-review.png`) });
    await dialog.getByText("Support details", { exact: true }).click();
    await dialog.getByText(`Reference: ${requestId}`, { exact: true }).waitFor();
    assert.deepEqual(requests, ["GET", "GET", "GET", "POST"]);
    if (closeBeforeCheck) {
      await dialog.getByRole("button", { name: "Close review", exact: true }).press("Enter");
      const rowCheck = row.getByRole("button", { name: "Check application", exact: true });
      await rowCheck.waitFor();
      assert.equal(await row.getByText("Decision unconfirmed", { exact: true }).count(), 1);
      assert.equal(await row.getByRole("button", { name: /Approve|Decline/ }).count(), 0);
      assert.deepEqual(requests, ["GET", "GET", "GET", "POST"]);
      await rowCheck.press("Enter");
      await main.getByText("Showing the last loaded loan portfolio. Refresh before applying a change.").waitFor();
      assert.equal(await row.getByText("Decision unconfirmed", { exact: true }).count(), 1);
      assert.equal(await row.getByRole("button", { name: /Approve|Decline/ }).count(), 0);
      await rowCheck.press("Enter");
      await page.locator('[data-admin-v2-root][data-admin-v2-state="ready"]').waitFor();
      assert.equal(await row.getByText("Decision unconfirmed", { exact: true }).count(), 1);
      assert.equal(await row.getByRole("button", { name: /Approve|Decline/ }).count(), 0);
      assert.deepEqual(requests, ["GET", "GET", "GET", "POST", "GET", "GET"]);
      await rowCheck.press("Enter");
    } else {
      await check.press("Enter");
    }
    await row.getByText(decision === "approve" ? "Approved" : "Declined", { exact: true }).first().waitFor();
    assert.equal(await row.evaluate((element) => element === document.activeElement), true);
    assert.equal(await dialog.count(), 0);
    assert.equal(await row.getByRole("button", { name: action, exact: true }).count(), 0);
    assert.deepEqual(requests, ["GET", "GET", "GET", "POST", "GET", ...(closeBeforeCheck ? ["GET", "GET"] : [])]);
    assert.deepEqual(browserErrors, []);
    return { label, requests, focusedRecovery: bounds.focused, closeBeforeCheck, readBack: decision === "approve" ? "approved" : "declined" };
  } finally {
    await context.close();
  }
}

async function verifyAlertHandoff(browser, fixture, viewport) {
  const context = await browser.newContext({ viewport, reducedMotion: "reduce", colorScheme: "dark" });
  const delayed = Promise.withResolvers();
  const retired = Promise.withResolvers();
  const errors = [];
  let applicationId = OTHER_APPLICATION;
  let reads = 0;
  try {
    await context.addCookies([{ name: "admin-v2-scenario", value: "ready", url: fixture.origin }]);
    await context.addInitScript((session) => {
      sessionStorage.setItem("econovaria.admin.auth.v1", JSON.stringify(session));
      localStorage.setItem("econovaria.device.v1", "a0000000-0000-4000-8000-00000000000a");
    }, createAdminV2FixtureSession("ready"));
    const page = await context.newPage();
    page.setDefaultTimeout(8_000);
    page.on("pageerror", (error) => errors.push(error.message));
    const game = ADMIN_V2_FIXTURE_GAME_ID;
    const classPath = `${fixture.origin}/functions/v1/web-session-api/proxy/games/${game}`;
    await page.route(`${classPath}/notifications`, (route) => {
      assert.equal(route.request().headers()["x-econovaria-game-id"], game);
      assert.equal(route.request().method(), "GET");
      const notice = { title: "Loan application needs review", kind: "loan_application_review", applicationId, createdAt: NOW };
      return route.fulfill({ json: { data: { notifications: [notice], notificationCount: 1, implementationStatus: "available" } } });
    });
    const loanPath = `${classPath}/economy/loans`;
    await page.route(`${classPath}/economy/**`, async (route) => {
      const request = route.request();
      assert.equal(request.url(), loanPath);
      assert.equal(request.method(), "GET");
      assert.equal(request.headers()["x-econovaria-game-id"], game);
      const read = ++reads;
      if (read === 2) {
        await delayed.promise;
        return route.fulfill({ status: 503, json: { error: { code: "UPSTREAM_UNAVAILABLE" } } });
      }
      if (read === 7) await retired.promise;
      if (read === 4 || read === 7) return route.fulfill({ status: 403, json: { error: { code: "PERMISSION_DENIED" } } });
      if (read === 6) return route.fulfill({ status: 404, json: { error: { code: "GAME_NOT_FOUND" } } });
      const data = portfolio();
      data.loans = [{ ...portfolio("approve").loans[0], applicationId: null }];
      data.summary.loanCount = data.summary.openLoanCount = 1;
      data.products = [{
        id: "lop_0123456789abcdef0123456789abcdef", name: "Class lending", status: "active", borrowerType: "player",
        currencyCode: "CRD", minimumAmount: 10, maximumAmount: 100, annualRate: 0.05, originationFeeRate: 0,
        termCycles: 10, paymentFrequencyCycles: 1, minimumCreditScore: 500, maximumPaymentToIncome: 0.25,
        delinquencyGraceDays: 2, defaultAfterDays: 30,
      }];
      if (read === 5) {
        data.applications = data.applications.filter((entry) => entry.id !== OTHER_APPLICATION);
        data.summary.pendingApplicationCount = 1;
      }
      return route.fulfill({ json: { data } });
    });
    const main = page.locator("main");
    const decisions = main.getByRole("button", { name: /^(Approve|Decline)$/u });
    const edits = main.locator('[data-loans-action="restructure-loan"]:enabled, [data-loans-action="edit-product"]:enabled');
    const capture = (step) => page.screenshot({ path: join(ARTIFACT_DIRECTORY, `alert-${step}-${viewport.width}.png`) });
    const openDrawerAlert = async () => {
      await page.locator("button.admin-topbar__notification").press("Enter");
      const drawer = page.getByRole("dialog", { name: "Notifications", exact: true });
      await drawer.locator(`[data-loan-review="${applicationId}"]`).press("Enter");
    };
    const focusedRow = () => main.locator(`tr[data-row-key="${applicationId}"]:focus`).waitFor();
    const expectAccessLost = async (message) => {
      await openDrawerAlert();
      const alert = main.getByRole("alert", { name: "We couldn’t load Loans" });
      await alert.getByText(message, { exact: true }).waitFor();
      assert.equal(await alert.evaluate((node) => node === document.activeElement), true);
      assert.equal(await main.getByRole("table").count(), 0);
      assert.equal(await main.getByRole("button", { name: /Approve|Decline|New product|Service statuses/ }).count(), 0);
      assert.doesNotMatch(await main.innerText(), /Second borrower|김하늘/u);
    };

    await page.goto(`${fixture.origin}/admin/v2.html?game=${game}#overview`, { waitUntil: "domcontentloaded" });
    await main.locator(`[data-loan-review="${applicationId}"]`).press("Enter");
    await focusedRow();
    assert.equal(await decisions.count(), 4);
    assert.equal(await edits.count(), 2);
    assert.equal(await main.locator(".admin-page-frame__header").evaluate((root) => {
      const text = root.querySelector(".admin-page-frame__copy").getBoundingClientRect();
      const controls = root.querySelector(".admin-page-frame__actions").getBoundingClientRect();
      return text.right <= controls.left || text.bottom <= controls.top;
    }), true, "The class description and loan controls must not overlap");
    await openDrawerAlert();
    await page.locator('[data-admin-v2-root][data-admin-v2-state="refreshing"]').waitFor();
    assert.equal(await decisions.count(), 0);
    assert.equal(await edits.count(), 0);
    delayed.resolve();
    const refresh = main.locator(".admin-stale-state__banner button:focus");
    await refresh.waitFor();
    assert.equal(await refresh.evaluate((node) => {
      const box = node.getBoundingClientRect();
      return node.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2));
    }), true);
    assert.equal(await decisions.count(), 0);
    assert.equal(await edits.count(), 0);
    assert.equal(await main.getByRole("button", { name: /New product|Service statuses/ }).count(), 0);
    await capture("stale");
    await page.keyboard.press("Enter");
    await focusedRow();
    await capture("recovered");
    await expectAccessLost("You don’t have permission to view loans for this class.");
    const freshness = page.locator(".admin-freshness");
    assert.equal(await freshness.getByRole("status").innerText(), "Access denied");
    assert.equal(await freshness.getByRole("button", { name: "Retry" }).count(), 0);
    await capture("denied");
    await openDrawerAlert();
    const missing = main.locator('[role="status"]:focus').filter({ hasText: "This application isn’t in the latest list for this class." });
    await missing.waitFor();
    assert.equal(await missing.evaluate((node) => {
      const box = node.getBoundingClientRect();
      const bell = document.querySelector(".admin-topbar__notification").getBoundingClientRect();
      return bell.top >= 0 && box.top >= bell.bottom && box.bottom <= innerHeight;
    }), true, "The missing-application message and the referenced notification control must stay in view");
    assert.equal(await main.locator(`tr[data-row-key="${APPLICATION}"]`).count(), 1);
    await capture("missing");
    await expectAccessLost("Loan records aren’t available here. Check the selected class.");
    assert.equal(await freshness.getByRole("status").innerText(), "Data unavailable");

    // Retire a still-pending handoff, then open a different alert in this class.
    await Promise.all([page.waitForRequest(loanPath), openDrawerAlert()]);
    applicationId = APPLICATION;
    const aborted = page.waitForEvent("requestfailed", { predicate: (request) => request.url() === loanPath });
    await page.goBack();
    await main.getByRole("heading", { name: "Overview", exact: true, level: 1 }).waitFor();
    await aborted;
    await openDrawerAlert();
    await focusedRow();
    retired.resolve();
    await capture("current");
    await focusedRow();
    assert.equal(reads, 8);
    assert.deepEqual(errors, []);
    return { viewport, reads, focusedApplication: true, staleRecovery: true, accessLostCleared: true, retiredReadCancelled: true };
  } finally {
    delayed.resolve();
    retired.resolve();
    await context.close();
  }
}

const fixture = await startAdminV2FixtureServer();
let browser;
try {
  browser = await chromium.launch({ headless: true });
  const results = [];
  const unconfirmedReviews = [];
  const handoffs = [];
  for (const [width, height] of [[320, 568], [768, 1024], [1366, 768]]) {
    handoffs.push(await verifyAlertHandoff(browser, fixture, { width, height }));
  }
  writeFileSync(join(ARTIFACT_DIRECTORY, "alert-handoffs.json"), JSON.stringify(handoffs, null, 2));
  for (const entry of CASES) {
    const result = await runCase(browser, fixture, entry);
    results.push(result);
    process.stdout.write(`${JSON.stringify(result)}\n`);
  }
  for (const entry of CASES) unconfirmedReviews.push(await verifyUnconfirmedReview(browser, fixture, entry));
  writeFileSync(join(ARTIFACT_DIRECTORY, "results.json"), `${JSON.stringify(results, null, 2)}\n`);
  writeFileSync(join(ARTIFACT_DIRECTORY, "unconfirmed-review-results.json"), `${JSON.stringify(unconfirmedReviews, null, 2)}\n`);
} finally {
  await browser?.close();
  await fixture.close();
}
