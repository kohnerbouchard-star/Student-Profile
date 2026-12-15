import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { loansFixture } from "../loans-lifecycle-fixture.mjs";
test.use({ locale: "en-US", timezoneId: "America/Los_Angeles" });
const styles = [...readFileSync(new URL("../../index.html", import.meta.url), "utf8").matchAll(/<link rel="stylesheet" href="\.([^\"]+)"\s*\/>/g)].map((match) => `<link rel="stylesheet" href="${match[1]}">`).join("");
async function mount(page) {
  await page.route("**/loans-lifecycle-fixture", (route) => route.fulfill({ contentType: "text/html", body: `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1">${styles}</head><body><div id="fixture"></div></body></html>` }));
  await page.goto("/loans-lifecycle-fixture#loans");
  await page.evaluate(async (loans) => {
    const { createPlayerTerminal } = await import("/src/app.js");
    const { buildPlayerTerminalConfig } = await import("/src/config/player-terminal.config.js");
    const { previewData } = await import("/src/data/preview-data.js");
    const models = structuredClone(previewData); models.loans = loans;
    models.banking.checking.available = 0;
    const calls = [], repayments = [];
    const config = buildPlayerTerminalConfig({ usePreviewData: false, authenticated: true, csrfToken: "L".repeat(43), gameSessionId: "loans-fixture",
      capabilities: { routes: { loans: true, news: true }, actions: { loanRepay: true, loanApply: true } },
      apiCall: async (context) => {
        calls.push(context.endpointKey);
        if (context.endpointKey === "loanRepay") {
          repayments.push(structuredClone({ params: context.params, payload: context.payload, key: context.idempotencyKey }));
          if (globalThis.loansTest.rejectRepayment) throw { status: 409, code: "INSUFFICIENT_FUNDS" };
          if (loansTest.timeout) throw { status: 504, code: "REQUEST_TIMEOUT" };
          const payment = models.loans.lifecycle.payments.items[0];
          return { ok: true, result: { payment_key: payment.id, loan_key: context.params.loanId, status: "active",
            replayed: false, ...loansTest.reply }, refreshRequired: true };
        }
        if (context.endpointKey === "loans" && globalThis.loansTest?.holdRefresh) {
          loansTest.holdRefresh = false;
          await new Promise(resolve => { loansTest.release = resolve; });
        }
        if (context.endpointKey === "loans" && globalThis.loansTest?.failRefresh) throw { status: 503 };
        return context.method === "GET" ? structuredClone(models[context.endpointKey]) : { ok: true };
      } });
    const terminal = createPlayerTerminal({ mount: document.querySelector("#fixture"), config });
    globalThis.loansTest = { terminal, models, calls, repayments, rejectRepayment: false };
  }, loansFixture());
  await expect(page.locator(".player-terminal-loans-page")).toBeVisible();
}
test.beforeEach(async ({ page }) => { page.loanErrors = []; page.on("pageerror", (error) => page.loanErrors.push(error.message)); await mount(page); });
test.afterEach(async ({ page }) => { expect(page.loanErrors).toEqual([]); });
test("default history and exact partial-installment forecast are usable and fit the viewport", async ({ page }) => {
  await expect(page.getByText("This loan is in default. You still owe the balance, but you can’t make a payment here right now.", { exact: false })).toBeVisible();
  const disclosure = page.locator("[data-loan-forecast]");
  await disclosure.locator(":scope > summary").focus(); await page.keyboard.press("Enter");
  await expect(disclosure).toHaveAttribute("open", ""); await expect(disclosure.getByText("NRC 2.01", { exact: true })).toBeVisible();
  await page.keyboard.press("Enter"); await expect(disclosure).not.toHaveAttribute("open", "");
  await disclosure.locator(":scope > summary").click(); await expect(disclosure.getByText("NRC 2.01", { exact: true })).toBeVisible();
  await expect(page.locator('[data-endpoint="loanRepay"]')).toHaveCount(1);
  await expect(page.locator('[data-endpoint="loanRepay"] input')).toHaveValue("2.00");
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  await page.screenshot({ path: test.info().outputPath("loans-lifecycle.png"), fullPage: true });
});
test("projected installments keep calendar days and display exact zoned due times in UTC", async ({ page }, testInfo) => {
  const loans = loansFixture();
  const title = "정밀재고운용자금분할상환시설 " + "CrossClassroomWorkingCapitalRepaymentFacility".repeat(3);
  loans.lifecycle.facilities.items[0].currentProduct.name = title;
  const raw = "2028-03-01T00:05:06.123456+09:00";
  loans.repaymentForecast.facilities[0].installments = [
    { due: "2028-02-29", amount: "1.00", status: "Projected" },
    { due: raw, amount: "1.00", status: "Projected" },
    { due: "2028-03-02T09:00:00", amount: "2.01", status: "Projected" },
  ];
  await page.evaluate(async value => {
    loansTest.models.loans = value;
    await loansTest.terminal.refreshResources(["loans"]);
    await document.fonts.ready;
  }, loans);
  await page.locator("[data-loan-forecast-link]").press("Enter");
  const plan = page.locator("[data-loan-forecast]");
  await expect(plan.locator(":scope > summary")).toBeFocused();
  await expect(plan.locator("summary strong").first()).toHaveText(title);
  const rows = plan.locator("article");
  await expect(rows).toHaveCount(3);
  const day = rows.nth(0).locator("time");
  await expect(day).toHaveText("2028-02-29");
  expect(await day.getAttribute("datetime")).toBeNull();
  const stamp = rows.nth(1).locator("time");
  await expect(stamp).toHaveAttribute("datetime", raw);
  await expect(stamp).toHaveAttribute("title", raw);
  await expect(stamp).toHaveText(/Feb 29, 2028.*03:05:06.*PM UTC$/u);
  await expect(rows.nth(2)).toContainText("Due date unavailable");
  await expect(rows.nth(2).locator("time")).toHaveCount(0);
  await expect(plan).not.toContainText("2028-03-");
  await stamp.evaluate(node => node.scrollIntoView({block:"center", behavior:"instant"}));
  expect(await rows.evaluateAll(items => items.every(row => {
    const due = row.querySelector("small");
    const amount = row.querySelector("div:last-child");
    return row.scrollWidth <= row.clientWidth + 1 && due.scrollWidth <= due.clientWidth + 1 &&
      due.getBoundingClientRect().right <= amount.getBoundingClientRect().left + 1;
  }))).toBe(true);
  expect(await page.evaluate(() => loansTest.repayments)).toEqual([]);
  await page.screenshot({ path: testInfo.outputPath("loan-forecast-dates.png") });
});
test("route departure, return, refresh and optional history failure do not keep stale records", async ({ page }) => {
  await page.evaluate(() => loansTest.terminal.navigate("news")); await expect(page.locator(".player-terminal-loans-page")).toHaveCount(0);
  await page.evaluate(() => loansTest.terminal.navigate("loans")); await expect(page.locator(".player-terminal-loans-page")).toBeVisible();
  await page.evaluate(async () => { loansTest.models.loans.lifecycle = { version: 1, state: "unavailable" }; loansTest.models.loans.repaymentForecast = null; await loansTest.terminal.refreshResources(["loans"]); });
  await expect(page.getByText("Loan history unavailable", { exact: true })).toBeVisible();
  await expect(page.getByText("This loan is in default. You still owe the balance, but you can’t make a payment here right now.", { exact: false })).toHaveCount(0);
  await expect(page.locator('[data-endpoint="loanRepay"]')).toHaveCount(1);
  await page.evaluate(async (loans) => { loansTest.models.loans = loans; await loansTest.terminal.refreshResources(["loans"]); }, loansFixture());
  await expect(page.getByText("This loan is in default. You still owe the balance, but you can’t make a payment here right now.", { exact: false })).toBeVisible();
  expect(await page.evaluate(() => loansTest.calls.filter((key) => key === "loanRepay"))).toEqual([]);
});

test("repayment reaches the command despite zero unrelated Checking and retains native required input", async ({ page }) => {
  const form = page.locator('[data-endpoint="loanRepay"]');
  await form.locator('..').locator('summary').click();
  await form.locator('input[name="amount"]').fill('');
  await form.locator('button[type="submit"]').click();
  expect(await page.evaluate(() => loansTest.repayments.length)).toBe(0);
  await form.locator('input[name="amount"]').fill('2.00');
  await form.locator('button[type="submit"]').click();
  await expect.poll(() => page.evaluate(() => loansTest.repayments.length)).toBe(1);
  const repayment = await page.evaluate(() => loansTest.repayments[0]);
  expect(repayment.params.loanId).toBe(loansFixture().activeLoans[0].id);
  expect(repayment.payload.amount).toBe(2);
  const outcome = page.locator("[data-player-loan-payment-outcome]");
  await expect(outcome).toBeFocused();
  await expect(outcome).toHaveAttribute("role", "status");
  await expect(outcome).toContainText("Payment recorded");
  // The server can cap a payment. Only the matched receipt supplies the amount.
  await expect(outcome).toContainText("NRC 1.00");
  await expect(outcome).not.toContainText(/NRC 2.00|pay_|lon_/);
  await expect(page.locator(".player-terminal-toast")).toHaveCount(0);
  const bounds = await outcome.evaluate((message) => {
    const nav = document.querySelector(".player-terminal-mobile-nav").getBoundingClientRect();
    const rect = message.getBoundingClientRect();
    return { top: rect.top, bottom: rect.bottom, limit: nav.height ? nav.top : innerHeight };
  });
  expect(bounds.top).toBeGreaterThanOrEqual(0);
  expect(bounds.bottom).toBeLessThanOrEqual(bounds.limit);
  await page.screenshot({ path: test.info().outputPath("payment-recorded.png"), scale: "css", animations: "disabled" });
  await outcome.getByRole("button", { name: "View receipt" }).press("Enter");
  const payment = page.locator("[data-player-loan-payment-history] article").first();
  await expect(payment).toBeFocused();
  await expect(payment).toContainText("NRC 1.00");
  await expect(payment).toContainText(/posted/i);
  expect(await page.evaluate(() => loansTest.repayments.length)).toBe(1);
});

async function makePayment(page, amount) {
  const form = page.locator('[data-endpoint="loanRepay"]');
  await form.locator("..").locator("summary").press("Enter");
  if (amount) await form.locator("input").fill(amount);
  await form.getByRole("button", { name: "Make payment" }).press("Enter");
  return page.locator("[data-player-loan-payment-outcome]");
}

test("a replay and a missing receipt never claim another payment or an estimated amount", async ({ page }) => {
  await page.evaluate(() => { loansTest.reply = { replayed: true, payment_key: "pay_" + "c".repeat(32) }; });
  const outcome = await makePayment(page);
  await expect(outcome).toContainText("Payment already recorded");
  await expect(outcome).toContainText("No second payment");
  await expect(outcome).not.toContainText(/NRC|pay_|lon_/);
  await expect(outcome.getByRole("button", { name: "View receipt" })).toHaveCount(0);
  await page.screenshot({ path: test.info().outputPath("payment-replayed.png"), scale: "css", animations: "disabled" });
});

test("a recorded payment survives a failed Loans refresh without an invitation to pay twice", async ({ page }) => {
  await page.evaluate(() => { loansTest.failRefresh = true; });
  const outcome = await makePayment(page);
  await expect(outcome).toContainText("Payment recorded");
  await expect(outcome).toContainText("couldn’t refresh");
  await expect(outcome).not.toContainText(/failed|try again|NRC/i);
  await expect(outcome).toBeFocused();
  await expect(page.locator(".player-terminal-toast")).toHaveCount(0);
  await page.screenshot({ path: test.info().outputPath("payment-stale.png"), scale: "css", animations: "disabled" });
  expect(await page.evaluate(() => loansTest.repayments.length)).toBe(1);
});

test("a committed payment stays locked until the loan read settles", async ({ page }) => {
  await page.evaluate(() => { loansTest.holdRefresh = true; });
  const outcome = await makePayment(page);
  const form = page.locator('[data-endpoint="loanRepay"]');
  await expect(form.locator("button")).toBeDisabled();
  await expect(form.locator("button")).toContainText("Payment recorded. Updating");
  await expect(outcome).toHaveCount(0);
  await form.evaluate(el => el.requestSubmit());
  expect(await page.evaluate(() => loansTest.repayments.length)).toBe(1);
  await page.evaluate(() => loansTest.release());
  await expect(outcome).toContainText("Payment recorded");
  await expect(outcome).toBeFocused();
  expect(await page.evaluate(() => loansTest.repayments.length)).toBe(1);
});

test("a reversal in history replaces the original result without a second payment", async ({ page }) => {
  const outcome = await makePayment(page);
  await expect(outcome).toContainText("Payment recorded");
  await page.evaluate(async () => {
    loansTest.models.loans.lifecycle.payments.items[0].status = "reversed";
    await loansTest.terminal.refreshResources(["loans"]);
  });
  await expect(outcome).toContainText("Payment reversed");
  await expect(outcome).not.toContainText("Payment recorded");
  expect(await page.evaluate(() => loansTest.repayments.length)).toBe(1);
});

for (const mode of ["wrong loan", "timeout"]) {
  test(`${mode} keeps payment unconfirmed and preserves the request identity`, async ({ page }) => {
    await page.evaluate((lost) => {
      if (lost) loansTest.timeout = true;
      else loansTest.reply = { loan_key: "lon_" + "b".repeat(32) };
    }, mode === "timeout");
    const outcome = await makePayment(page, "1.50");
    await expect(outcome).toContainText("Payment unconfirmed");
    await expect(page.locator('[data-endpoint="loanRepay"] input')).toHaveValue("1.50");
    await expect(outcome).toContainText("Payment history");
    await expect(outcome).not.toContainText(/recorded|completed|failed|try again|NRC|pay_|lon_/i);
    await expect(outcome).toBeFocused();
    await expect(page.locator(".player-terminal-toast")).toHaveCount(0);
    await page.screenshot({ path: test.info().outputPath("payment-uncertain.png"), scale: "css", animations: "disabled" });
    expect(await page.evaluate(() => loansTest.repayments.length)).toBe(1);
    await page.evaluate(() => { loansTest.timeout = false; loansTest.reply = { replayed: true }; });
    await makePayment(page);
    await expect(outcome).toContainText("Payment already recorded");
    const keys = await page.evaluate(() => loansTest.repayments.map(r => r.key));
    expect(keys.length).toBe(2);
    expect(keys[0]).toBeTruthy();
    expect(keys[1]).toBe(keys[0]);
  });
}

test("bound-account rejection remains an error and does not fabricate repaid debt", async ({ page }) => {
  await page.evaluate(() => { loansTest.rejectRepayment = true; });
  const form = page.locator('[data-endpoint="loanRepay"]');
  await form.locator('..').locator('summary').click();
  await form.locator('input[name="amount"]').fill('2.00');
  await form.locator('button[type="submit"]').click();
  await expect.poll(() => page.evaluate(() => loansTest.repayments.length)).toBe(1);
  const result = page.locator('[data-player-loan-payment-outcome]');
  await expect(result).toBeFocused();
  await expect(result).toHaveAttribute("role", "alert");
  await expect(result).toContainText("Payment declined");
  await expect(result).toContainText("Your repayment account doesn’t have enough money");
  await expect(result).not.toContainText(/recorded|unconfirmed|newer update|try again/i);
  await expect(page.locator(".player-terminal-toast")).toHaveCount(0);
  await page.screenshot({ path: test.info().outputPath("payment-declined.png"), scale: "css", animations: "disabled" });
  expect(await page.evaluate(() => loansTest.terminal.getState().data.loans.activeLoans[0].balance)).toBe(4.01);
  await expect(form.locator('button[type="submit"]')).toBeEnabled();
});

test("facility-bound repayment account updates on refresh without sending a payment", async ({ page }) => {
  const disclosure = page.locator('[data-player-loan-repayment-account]');
  await page.locator('[data-endpoint="loanRepay"]').locator('..').locator('summary').click();
  await expect(disclosure).toContainText("Repayment account unavailable");
  for (const [account, label] of [["savings", "Savings account"], ["business", "Business operating account"], ["checking", "Checking account"]]) {
    await page.evaluate(async (value) => { loansTest.models.loans.activeLoans[0].repaymentAccountType = value; await loansTest.terminal.refreshResources(["loans"]); }, account);
    await expect(disclosure).toContainText(`Payments come from your ${label} in NRC`);
  }
  await page.evaluate(async () => { delete loansTest.models.loans.activeLoans[0].repaymentAccountType; await loansTest.terminal.refreshResources(["loans"]); });
  await expect(disclosure).toContainText("Repayment account unavailable");
  expect(await page.evaluate(() => loansTest.repayments)).toEqual([]);
});

test("facility receipts open by keyboard, retain reversals, and clear after unavailable refresh", async ({ page }) => {
  const receipts = page.locator('[data-player-loan-payment-history]');
  await expect(receipts).toHaveCount(1);
  await expect(receipts.locator(':scope > summary')).toContainText('Payments for Working capital');
  await receipts.locator(':scope > summary').focus();
  await page.keyboard.press('Enter');
  await expect(receipts).toHaveAttribute('open', '');
  await expect(receipts.getByText('Principal NRC 0.80', { exact: false })).toHaveCount(2);
  await expect(receipts.getByText('Reversed payment; not counted toward installment payments.')).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(receipts).not.toHaveAttribute('open', '');
  await receipts.locator(':scope > summary').click();
  await expect(receipts).toHaveAttribute('open', '');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  await page.evaluate(async () => { loansTest.models.loans.lifecycle = { version: 1, state: 'unavailable' }; await loansTest.terminal.refreshResources(['loans']); });
  await expect(receipts).toHaveCount(0);
  await expect(page.getByText('Loan history unavailable', { exact: true })).toBeVisible();
  await page.evaluate(async (loans) => { loansTest.models.loans = loans; await loansTest.terminal.refreshResources(['loans']); }, loansFixture());
  await expect(receipts).toHaveCount(1);
  expect(await page.evaluate(() => loansTest.repayments)).toEqual([]);
});

test("repayment receipts label UTC instants and keep exact recorded and applied times", async ({ page, isMobile }, testInfo) => {
  await page.setViewportSize(isMobile ? { width: 320, height: 568 } : { width: 1024, height: 540 });
  const recorded = "2026-11-01T05:30:00.123456Z";
  const applied = "2026-11-01T06:30:00.654321Z";
  await page.evaluate(async ({ recorded, applied }) => {
    const [posted, reversed] = loansTest.models.loans.lifecycle.payments.items;
    Object.assign(posted, { createdAt: recorded, appliedDueAt: applied, amount: "999999999999.99",
      principalAmount: "999999999999.99", interestAmount: "0.00" });
    Object.assign(reversed, { appliedDueAt: null, currencyCode: null });
    await loansTest.terminal.refreshResources(["loans"]);
  }, { recorded, applied });
  const receipts = page.locator('[data-player-loan-payment-history]');
  await receipts.locator(":scope > summary").focus();
  await page.keyboard.press("Enter");
  await expect(receipts).toHaveAttribute("open", "");
  const posted = receipts.locator("article").first();
  const reversed = receipts.locator("article").last();
  await expect(posted.locator("time")).toHaveCount(2);
  for (const [index, datetime] of [recorded, applied].entries()) {
    const time = posted.locator("time").nth(index);
    await expect(time).toHaveAttribute("datetime", datetime);
    await expect(time).toHaveAttribute("title", datetime);
    await expect(time).toHaveText(new RegExp(`0${5 + index}:30:00.*UTC$`, "u"));
  }
  await expect(posted).toContainText("NRC 999,999,999,999.99");
  await expect(posted).toContainText("Interest NRC 0.00");
  await expect(reversed).toContainText("Currency unavailable");
  await expect(reversed).toContainText("No installment date recorded");
  await expect(reversed.locator("time")).toHaveCount(1);
  await posted.scrollIntoViewIfNeeded();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  await page.screenshot({ path: testInfo.outputPath("loan-repayment-exact-time.png") });

  const { facilities, payments } = loansFixture().lifecycle;
  const loanId = facilities.items[0].id;
  const facility = page.locator("section.player-terminal-active-loans")
    .filter({ has: page.getByText("FACILITY HISTORY", { exact: true }) })
    .locator(":scope > article").filter({ hasText: "Recorded outstanding: NRC 4.01" });
  const witnesses = [
    { owner: facility, label: "Loan reference", reference: loanId },
    { owner: receipts, label: "Loan reference", reference: loanId },
    { owner: posted, label: "Payment reference", reference: payments.items[0].id },
    { owner: reversed, label: "Payment reference", reference: payments.items[1].id },
  ];
  await expect(receipts.locator(":scope > summary")).toContainText("2 recorded receipts");
  await expect(receipts.locator(":scope > summary")).not.toContainText(loanId);
  for (const { owner, label, reference } of witnesses) {
    const support = owner.locator(":scope > [data-player-loan-support]");
    const toggle = support.locator(":scope > summary");
    const value = support.locator("dd");
    await expect(toggle).toHaveText("Support details");
    await expect(support).not.toHaveAttribute("open", "");
    const renderedReference = owner.getByText(reference, { exact: true });
    await expect(renderedReference).toHaveCount(1);
    await expect(renderedReference).toBeHidden();
    if (isMobile) await toggle.tap();
    else {
      await toggle.focus();
      await page.keyboard.press("Enter");
      await expect(toggle).toBeFocused();
    }
    await expect(support).toHaveAttribute("open", "");
    await expect(support.locator("dt")).toHaveText(label);
    await expect(value).toHaveText(reference);
    await expect(value).toBeVisible();
    expect(await value.evaluate((node) => node.scrollWidth <= node.clientWidth + 1)).toBe(true);
    if (owner === posted) {
      await value.scrollIntoViewIfNeeded();
      await page.screenshot({ path: testInfo.outputPath("loan-repayment-support-details.png") });
    }
    await toggle.focus();
    await page.keyboard.press("Enter");
    await expect(value).toBeHidden();
    await expect(receipts).toHaveAttribute("open", "");
  }
  expect(await page.evaluate(() => loansTest.repayments)).toEqual([]);
});

test('active facility opens its own recorded repayment plan by keyboard without submitting payment', async ({ page }) => {
  const id = await page.evaluate(() => loansTest.models.loans.activeLoans[0].id);
  const amount = page.locator(`[data-loan-id="${id}"] input[name="amount"]`);
  const active = page.locator("article").filter({ has: amount });
  const reference = active.locator("[data-player-loan-support]");
  await expect(reference.locator("dd")).toBeHidden();
  await expect(active.locator(".player-terminal-active-loan-head")).not.toContainText(id);
  await expect(active.locator(".player-terminal-active-loan-head time")).toContainText("UTC");
  await reference.locator("summary").press("Enter");
  await expect(reference.locator("dd")).toHaveText(id);
  await page.locator('.player-terminal-active-loans details').filter({ has: amount }).locator('summary').click();
  await amount.fill('1.23');
  const shortcut = page.locator(`[data-loan-forecast-link="${id}"]`);
  await shortcut.focus(); await page.keyboard.press('Enter');
  const plan = page.locator(`[data-loan-forecast="${id}"]`);
  await expect(plan).toHaveAttribute('open', '');
  await expect(plan.locator(':scope > summary')).toBeFocused();
  await expect(plan.locator(':scope > summary')).toContainText("Working capital");
  await expect(plan.locator(':scope > summary')).toContainText("NRC 4.01 recorded balance");
  await expect(plan.locator(':scope > summary')).not.toContainText(id);
  const support = plan.locator("[data-player-loan-support]");
  await expect(support.locator("dd")).toBeHidden();
  await support.locator("summary").press("Enter");
  await expect(support.locator("dd")).toHaveText(id);
  await expect(amount).toHaveValue('1.23');
  expect(await page.evaluate(() => loansTest.repayments)).toEqual([]);
});

test('compact repayment review wraps long facility details and exposes the recorded installment and receipts', async ({ page, isMobile }) => {
  await page.setViewportSize(isMobile ? { width: 320, height: 568 } : { width: 1024, height: 540 });
  const name = '정밀재고운용자금분할상환시설 ' + 'CrossClassroomWorkingCapitalRepaymentFacility'.repeat(3);
  const loans = loansFixture();
  const id = loans.activeLoans[0].id;
  loans.activeLoans[0].name = name;
  loans.lifecycle.facilities.items[0].currentProduct.name = name;
  loans.lifecycle.payments.items[0].amount = '9999999999999999.97';
  loans.lifecycle.payments.items[0].principalAmount = '9999999999999999.76';
  loans.lifecycle.payments.items[0].interestAmount = '0.21';
  await page.evaluate(async (value) => {
    loansTest.models.loans = value;
    await loansTest.terminal.refreshResources(['loans']);
  }, loans);
  await page.evaluate(() => document.fonts.ready);

  const form = page.locator(`[data-loan-id="${id}"]`);
  await form.locator('..').locator('summary').click();
  await form.getByRole('spinbutton').fill('1.23');
  const review = page.locator(`[data-loan-forecast-link="${id}"]`);
  await review.focus();
  await page.keyboard.press('Enter');
  const plan = page.locator(`[data-loan-forecast="${id}"]`);
  const summary = plan.locator(':scope > summary');
  await expect(summary).toBeFocused();
  await expect(summary).toContainText(name);
  await expect(form.getByRole('spinbutton')).toHaveValue('1.23');
  await expect(plan.getByText('NRC 2.00', { exact: true })).toBeVisible();
  await expect.poll(() => plan.evaluate((panel) => {
    const title = panel.querySelector('summary');
    const installment = panel.querySelector('article');
    const nav = document.querySelector('.player-terminal-mobile-nav')?.getBoundingClientRect();
    const bottom = nav?.height ? nav.top : innerHeight;
    const bounds = title.getBoundingClientRect();
    return {
      titleFits: title.scrollWidth <= title.clientWidth + 1,
      titleIsVisible: bounds.top >= 0 && bounds.bottom < bottom,
      installmentStartsInView: installment.getBoundingClientRect().top < bottom,
    };
  })).toEqual({ titleFits: true, titleIsVisible: true, installmentStartsInView: true });

  const receipts = page.locator(`[data-player-loan-payment-history="${id}"]`);
  await receipts.locator(':scope > summary').click();
  await expect(receipts.getByText('NRC 9,999,999,999,999,999.97', { exact: true })).toBeVisible();
  await expect(receipts.getByText('Reversed payment; not counted toward installment payments.')).toBeVisible();
  expect(await receipts.evaluate((panel) => {
    const title = panel.querySelector('summary');
    const activeDetails = document.querySelector('.player-terminal-active-loan-head');
    return title.scrollWidth <= title.clientWidth + 1 && panel.scrollWidth <= panel.clientWidth + 1 &&
      activeDetails.scrollWidth <= activeDetails.clientWidth + 1;
  })).toBe(true);
  expect(await page.evaluate(() => loansTest.repayments)).toEqual([]);
});

test("the repayment summary keeps a long loan name and exact payment count readable", async ({ page }, testInfo) => {
  const title = "Workshop Credit 국제 교실 프로젝트 NorthreachInternationalEquipmentInvestment";
  await page.evaluate(async (name) => {
    const loans = loansTest.models.loans;
    loans.lifecycle.facilities.items[0].currentProduct.name = name;
    loans.paymentsMade = 1;
    await loansTest.terminal.refreshResources(["loans"]);
  }, title);
  await expect(page.getByText("1 recent payment posted", { exact: true })).toBeVisible();
  const summary = page.locator("[data-player-loan-payment-history] > summary");
  await expect(summary.locator("strong")).toHaveText("Payments for " + title);
  await summary.focus();
  await page.keyboard.press("Enter");
  await summary.scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath("payment-summary.png") });
  expect(await summary.evaluate(node => {
    const label = node.querySelector("strong"), arrow = node.querySelector(":scope > svg");
    return label.scrollWidth <= label.clientWidth + 1 &&
      label.getBoundingClientRect().right <= arrow.getBoundingClientRect().left + 1 &&
      node.scrollWidth <= node.clientWidth + 1;
  })).toBe(true);
  const reference = page.locator("[data-player-loan-support]").filter({ hasText: "Application reference" }).first();
  await expect(reference.locator("dd")).toBeHidden();
  await reference.locator("summary").click();
  await expect(reference.locator("dd")).toHaveText(loansFixture().lifecycle.applications.items[0].id);
  expect(await page.evaluate(() => loansTest.repayments)).toEqual([]);
});
