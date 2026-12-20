import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";

const exactQuote = { quote: {
  quoteKey: "fxq_11111111111111111111111111111111", product: "instant",
  sourceAccountKey: "bac_11111111111111111111111111111111", targetAccountKey: "bac_22222222222222222222222222222222",
  sourceCurrencyCode: "ECO", targetCurrencyCode: "ELD", sourceMinorUnit: 2, targetMinorUnit: 2,
  sourceAmountMode: "source_debit", sourceAmount: "100", referenceRate: "1.5", customerRate: "1.49", spreadRate: "0.005",
  feeAmount: "2.00", targetAmount: "149.00", fixingKey: "fxf_11111111111111111111111111111111", policyVersion: "fx-policy-v1",
  expiresAt: "2099-08-26T08:02:00.000Z", settlesAt: "2099-08-26T08:01:01.000Z", requiresFx: true,
} };

async function fixture(page) {
  await page.route("**/banking-freshness-fixture", (route) => route.fulfill({
    contentType: "text/html",
    body: '<!doctype html><html><body><div id="banking-fixture"></div></body></html>',
  }));
  await page.goto("/banking-freshness-fixture#banking");
  await page.evaluate(async () => {
    const { createPlayerTerminal } = await import("/src/app.js");
    const { buildPlayerTerminalConfig } = await import("/src/config/player-terminal.config.js");
    const { installBankingReadFlow } = await import("/src/features/banking/banking-read-flow.js");
    const { installFormDraftPreserver } = await import("/src/forms/form-draft-preserver.js");
    const { previewData } = await import("/src/data/preview-data.js");
    const models = structuredClone(previewData), holds = new Map(), calls = [], invalid = [];
    models.banking.pagination = { cursor: null, nextCursor: "offset_2", hasMore: true, limit: 2 };
    models.banking.transactions = models.banking.transactions.slice(0, 2);
    models.banking.transactions[0].description = "initial Banking activity";
    const config = buildPlayerTerminalConfig({
      usePreviewData: false, authenticated: true, csrfToken: "B".repeat(43), gameSessionId: "browser-fixture",
      capabilities: { routes: { banking: true, news: true }, actions: { bankingFxQuote: true, bankingFxInstant: true, bankingFxStandard: true, bankingFxCancel: true } },
      onSessionInvalid: (detail) => invalid.push(detail),
      apiCall: async (context) => {
        calls.push({ endpointKey: context.endpointKey, payload: context.payload, idempotencyKey: context.idempotencyKey });
        const hold = holds.get(context.endpointKey);
        if (hold) { holds.delete(context.endpointKey); hold.started = true; return hold.promise; }
        return structuredClone(models[context.endpointKey]);
      },
    });
    const mount = document.querySelector("#banking-fixture");
    const drafts = installFormDraftPreserver(mount);
    const terminal = createPlayerTerminal({ mount, config });
    const flow = installBankingReadFlow({ mount, terminal, config });
    globalThis.bankingFixture = { models, calls, invalid, config, terminal, flow, drafts,
      hold(key) {
        let resolve, reject;
        const hold = { promise: new Promise((yes, no) => { resolve = yes; reject = no; }) };
        hold.resolve = resolve; hold.reject = reject; holds.set(key, hold); this.pending = hold;
      },
    };
  });
  await expect(page.locator('[data-page="banking"]')).toBeVisible();
  await expect(page.locator("[data-player-banking-load-more]")).toBeEnabled();
}

test.beforeEach(async ({ page }) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.bankingErrors = errors;
  await fixture(page);
});

test.afterEach(async ({ page }) => {
  await page.evaluate(() => {
    bankingFixture.flow.destroy(); bankingFixture.drafts.destroy(); bankingFixture.terminal.destroy();
  });
  expect(page.bankingErrors).toEqual([]);
});

async function waitStarted(page) {
  await expect.poll(() => page.evaluate(() => Boolean(bankingFixture.pending?.started))).toBe(true);
}

async function release(page, value, failure = false) {
  await page.evaluate(async ({ value, failure }) => {
    bankingFixture.pending[failure ? "reject" : "resolve"](value);
    await new Promise(requestAnimationFrame);
  }, { value, failure });
}

test("a held page cannot overwrite a newer refresh in the real terminal store and DOM", async ({ page }) => {
  const old = await page.evaluate(() => {
    bankingFixture.hold("banking"); return structuredClone(bankingFixture.models.banking);
  });
  await page.locator("[data-player-banking-load-more]").click(); await waitStarted(page);
  await page.evaluate(async () => {
    bankingFixture.models.banking.checking.balance = 98765;
    bankingFixture.models.banking.transactions[0].description = "new authoritative Banking activity";
    await bankingFixture.terminal.refreshResources(["banking"]);
  });
  await release(page, old);
  await expect(page.getByText("new authoritative Banking activity", { exact: true })).toBeVisible();
  expect(await page.evaluate(() => bankingFixture.terminal.getState().data.banking.checking.balance)).toBe(98765);
  await expect(page.locator("[data-player-banking-page-error]")).toBeHidden();
});

test("pagination deduplicates through subscribers, preserves a draft and restores keyboard focus", async ({ page }) => {
  const next = await page.evaluate(() => {
    bankingFixture.hold("banking");
    bankingFixture.before = bankingFixture.terminal.getState();
    const next = structuredClone(bankingFixture.models.banking);
    next.transactions = [next.transactions[1], { ...next.transactions[0], id: "next-row", description: "next page activity" }];
    next.pagination.nextCursor = "offset_3";
    return next;
  });
  await page.locator("#player-banking-fx-amount").fill("123.45");
  await page.locator("[data-player-banking-load-more]").focus();
  await page.keyboard.press("Enter"); await waitStarted(page); await release(page, next);
  await expect(page.getByText("next page activity", { exact: true })).toBeVisible();
  expect(await page.evaluate(() => ({
    ids: bankingFixture.terminal.getState().data.banking.transactions.map(({ id }) => id),
    priorCount: bankingFixture.before.data.banking.transactions.length,
    immutable: bankingFixture.before !== bankingFixture.terminal.getState(),
  }))).toEqual({ ids: ["txn-1", "txn-2", "next-row"], priorCount: 2, immutable: true });
  await expect(page.locator("#player-banking-fx-amount")).toHaveValue("123.45");
  await expect(page.locator("[data-player-banking-load-more]")).toBeFocused();
});

test("leaving and returning retires a held page and its obsolete session error", async ({ page }) => {
  await page.evaluate(() => bankingFixture.hold("banking"));
  await page.locator("[data-player-banking-load-more]").click(); await waitStarted(page);
  await page.evaluate(() => bankingFixture.terminal.navigate("news"));
  await expect.poll(() => page.evaluate(() => bankingFixture.terminal.getState().route)).toBe("news");
  await page.evaluate(() => bankingFixture.terminal.navigate("banking"));
  await expect(page.locator('[data-page="banking"]')).toBeVisible();
  await release(page, { status: 401, code: "SESSION_INVALID" }, true);
  expect(await page.evaluate(() => ({ status: bankingFixture.terminal.getState().status, invalid: bankingFixture.invalid }))).toEqual({ status: "ready", invalid: [] });
  await expect(page.locator("[data-player-banking-page-error]")).toBeHidden();
  await expect(page.locator("[data-player-banking-load-more]")).toBeEnabled();
});

test("changing FX intent rejects an obsolete quote without a toast or focus theft", async ({ page }) => {
  await page.locator("#player-banking-fx-amount").fill("100");
  await page.evaluate(() => bankingFixture.hold("bankingFxQuote"));
  await page.locator('[data-player-banking-fx-form="quote"] button[type="submit"]').click(); await waitStarted(page);
  await page.locator("#player-banking-fx-amount").fill("200");
  await release(page, exactQuote);
  expect(await page.evaluate(() => bankingFixture.terminal.getState().data.bankingFx.currentQuote)).toBeNull();
  await expect(page.locator(".player-terminal-toast")).toHaveCount(0);
  await expect(page.locator("[data-player-banking-fx-error]")).toBeHidden();
  await expect(page.locator("#player-banking-fx-amount")).toHaveValue("200");
  await expect(page.locator("#player-banking-fx-amount")).toBeFocused();
});

test("an accepted FX quote stays reachable and editing preserves the draft", async ({ page, isMobile }, testInfo) => {
  await page.setViewportSize(isMobile ? { width: 320, height: 568 } : { width: 1024, height: 540 });
  const index = await readFile(new URL("../../index.html", import.meta.url), "utf8");
  const styles = [...index.matchAll(/<link rel="stylesheet" href="\.([^"]+)"\s*\/>/g)].map(match => match[1]);
  await page.evaluate(async (paths) => {
    const viewport = document.createElement("meta");
    viewport.name = "viewport";
    viewport.content = "width=device-width,initial-scale=1";
    document.head.append(viewport);
    await Promise.all(paths.map(path => new Promise((resolve, reject) => {
      const link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = path;
      link.onload = resolve;
      link.onerror = reject;
      document.head.append(link);
    })));
    await document.fonts.ready;
  }, styles);
  const disclosure = "정확한 예상 수령 금액 ReviewSettlementRoundingAndClassroomCurrencyPrecisionBeforeConversion".repeat(3);
  await page.locator('[name="product"]').selectOption("instant");
  await page.locator("#player-banking-fx-amount").fill("100");
  await page.evaluate(() => bankingFixture.hold("bankingFxQuote"));
  const review = page.locator('[data-player-banking-fx-form="quote"] button[type="submit"]');
  await review.evaluate(button => button.scrollIntoView({ block: "center" }));
  if (isMobile) await review.tap();
  else {
    await review.focus();
    await page.keyboard.press("Enter");
  }
  await waitStarted(page);
  await release(page, { quote: { ...exactQuote.quote, roundingDisclosure: disclosure } });
  const confirm = page.locator('[data-player-banking-fx-form="order"] button[type="submit"]');
  await expect(confirm).toBeFocused();
  await expect.poll(() => confirm.evaluate((button) => {
    const { top, bottom, left, width } = button.getBoundingClientRect();
    const navigation = document.querySelector(".player-terminal-mobile-nav")?.getBoundingClientRect();
    const visibleBottom = navigation?.height ? navigation.top : innerHeight;
    return top >= 0 && bottom <= visibleBottom && [top + 3, bottom - 3].every(y =>
      button.contains(document.elementFromPoint(left + width / 2, y)));
  })).toBe(true);
  const quote = page.locator("[data-player-banking-fx-quote]");
  await expect(quote).toContainText(disclosure);
  await expect(quote).toContainText("ELD 149.00");
  expect(await quote.evaluate(element => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(1);
  expect(await page.evaluate(() => bankingFixture.terminal.getState().data.bankingFx.currentQuote.quoteKey)).toBe(exactQuote.quote.quoteKey);
  await expect(page.locator("#player-banking-fx-amount")).toHaveValue("100");
  for (const width of [360, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    for (const size of [100, 200]) {
      await page.evaluate((size) => { document.documentElement.style.fontSize = size + "%"; }, size);
      const overflow = await page.locator('[data-page="banking"]').evaluate((root) => {
        const elements = root.querySelectorAll(".player-terminal-bank-card, .player-terminal-bank-balance-breakdown, .player-terminal-fx-panel, .player-terminal-fx-quote, .player-terminal-fx-quote dl");
        const spills = [document.documentElement, ...elements].filter((node) => node.scrollWidth > node.clientWidth + 1)
          .map((node) => `${node.getAttribute("class") || node.tagName} +${node.scrollWidth - node.clientWidth}`);
        const panel = root.querySelector(".player-terminal-fx-panel");
        const panelRight = panel.getBoundingClientRect().right;
        if (panel.scrollWidth > panel.clientWidth + 1) {
          spills.push(...[...panel.querySelectorAll("*")].filter((node) => node.getBoundingClientRect().right > panelRight + 1)
            .slice(0, 8).map((node) => node.getAttribute("class") || node.tagName));
        }
        return { width: Math.max(document.documentElement.scrollWidth - innerWidth,
          ...[...elements].map((node) => node.scrollWidth - node.clientWidth)), spills };
      });
      expect(overflow.width, `Banking at ${width}px and ${size}% text: ${overflow.spills.join(", ")}`).toBeLessThanOrEqual(1);
      await confirm.evaluate((button) => button.scrollIntoView({ block: "center", behavior: "instant" }));
      expect(await confirm.evaluate((button) => {
        const rect = button.getBoundingClientRect();
        return button.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
      })).toBe(true);
    }
  }
  await page.evaluate(() => { document.documentElement.style.fontSize = ""; });
  await page.setViewportSize({ width: isMobile ? 390 : 1440, height: 844 });
  await confirm.evaluate((button) => button.scrollIntoView({ block: "center", behavior: "instant" }));
  await page.screenshot({ path: testInfo.outputPath("banking-exchange-review.png"), scale: "css" });

  await page.locator("#player-banking-fx-amount").fill("275.25");
  expect(await page.evaluate(() => bankingFixture.terminal.getState().data.bankingFx.currentQuote)).toBeNull();
  await expect(page.locator("#player-banking-fx-amount")).toHaveValue("275.25");
  await expect(page.locator("#player-banking-fx-amount")).toBeFocused();
  await expect(page.getByText("Selections changed", { exact: true })).toBeVisible();
  await expect(page.locator('[data-player-banking-fx-form="order"]')).toHaveCount(0);
});
