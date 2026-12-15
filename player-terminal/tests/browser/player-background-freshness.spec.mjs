import { expect, test } from "@playwright/test";

const fxOrderKey = "fxo_11111111111111111111111111111111";

async function mountPlayer(page, route, freshnessMs) {
  await page.clock.install();
  await page.route("**/background-freshness-fixture", (route) => route.fulfill({
    contentType: "text/html",
    body: '<!doctype html><div id="playerTerminal"></div>',
  }));
  await page.goto(`/background-freshness-fixture#${route}`);
  await page.evaluate(async ({ route, freshnessMs }) => {
    const { previewData } = await import("/src/data/preview-data.js");
    const models = structuredClone(previewData);
    const businessKey = `biz_${"1".repeat(32)}`;
    models.business.company.id = businessKey;
    models.businessWorkforce = {
      candidates: [{
        candidateKey: `bwc_${"1".repeat(32)}`,
        displayLabel: "First available machinist",
        roleKey: "workforce.machinist",
        roleName: "Machinist",
        laborClass: "skilled",
        contractType: "hourly",
        wagePerCycle: 40,
        currencyCode: "ECO",
        laborMinutesPerCycle: 60,
        skillBasisPoints: 9000,
      }],
    };
    models.bankingFxQuote = { quote: {
      quoteKey: "fxq_33333333333333333333333333333333", product: "standard",
      sourceAccountKey: models.bankingFx.balances[0].accountKey,
      targetAccountKey: models.bankingFx.balances[1].accountKey,
      sourceCurrencyCode: "ECO", targetCurrencyCode: "ELD", sourceMinorUnit: 2, targetMinorUnit: 2,
      sourceAmountMode: "source_debit", sourceAmount: "100", referenceRate: "1.5", customerRate: "1.49",
      spreadRate: "0.005", feeAmount: "0", targetAmount: "149.00", fixingKey: models.bankingFx.fixing.fixingKey,
      policyVersion: "fx-policy-v1", expiresAt: "2099-08-26T08:02:00.000Z",
      settlesAt: "2099-08-27T08:00:00.000Z", requiresFx: true,
    } };
    models.session.capabilityEndpointKeys = [
      "dashboard", "notifications", "banking", "bankingFx", "bankingFxQuote", "bankingFxStandard",
      "business", "businessWorkforce", "businessCandidateHire", "countries",
    ];
    const calls = [];
    let held = null;
    let visibility = "visible";
    Object.defineProperty(document, "visibilityState", { get: () => visibility });

    globalThis.ECONOVARIA_PLAYER_TERMINAL_CONFIG = {
      usePreviewData: false, authenticated: true, csrfToken: "B".repeat(43), gameSessionId: "fixture-game",
      capabilities: {
        routes: { banking: true, business: true },
        actions: { bankingFxQuote: true, bankingFxStandard: true, businessCandidateHire: true },
      },
      resourceFreshnessMs: { [route === "banking" ? "bankingFx" : "businessWorkforce"]: freshnessMs },
      apiCall: async ({ endpointKey }) => {
        calls.push(endpointKey);
        const value = structuredClone(models[endpointKey]);
        if (held?.key === endpointKey && !held.started) {
          held.started = true;
          await held.promise;
        }
        return value;
      },
    };
    globalThis.freshnessFixture = {
      models,
      reads: (key) => calls.filter((call) => call === key).length,
      settleOrder() {
        const order = models.bankingFx.pendingOrders.shift();
        models.bankingFx.completedOrders.push({
          ...order,
          status: "settled",
          completedAt: order.settlesAt,
          receiptKey: `fxr_${"1".repeat(32)}`,
          cancellable: false,
        });
      },
      setVisibility(value) {
        visibility = value;
        document.dispatchEvent(new Event("visibilitychange"));
      },
      signal(resource, gameSessionId = "fixture-game") {
        dispatchEvent(new CustomEvent("econovaria:player-resources-invalidated", {
          detail: { gameSessionId, resources: [resource, resource] },
        }));
      },
      hold(key) {
        let release;
        const promise = new Promise((resolve) => { release = resolve; });
        held = { key, started: false, promise, release };
      },
      started: () => held?.started,
      release: () => held?.release(),
    };
    await import("/src/main.js");
  }, { route, freshnessMs });
}

test("Banking publishes a background settlement on cadence and keeps the active draft", async ({ page }) => {
  await mountPlayer(page, "banking");
  const order = page.locator(`[data-player-banking-fx-order="${fxOrderKey}"]`);
  const source = page.locator("#player-banking-fx-source");
  const target = page.locator("#player-banking-fx-target");
  const amount = page.locator("#player-banking-fx-amount");
  await expect(order).toContainText("PENDING");
  await target.selectOption("LUM");
  const [eldAccount] = await source.selectOption({ index: 1 });
  await expect(target).toHaveValue("LUM");
  await amount.fill("123.45");
  await page.evaluate(() => freshnessFixture.settleOrder());

  // Optional route resources use the default 30-second idle cadence.
  await page.clock.runFor(31_100);
  await expect(order).toContainText("PENDING");
  await expect(amount).toBeFocused();
  await expect(amount).toHaveValue("123.45");
  expect(await page.evaluate(() => freshnessFixture.reads("bankingFx"))).toBe(1);

  await amount.blur();
  await page.clock.runFor(1_100);
  await expect(order).toContainText("SETTLED");
  await expect(source).toHaveValue(eldAccount);
  await expect(target).toHaveValue("LUM");
  await expect(target.locator('option[value="ECO"]')).toHaveJSProperty("disabled", false);
  await expect(target.locator('option[value="ELD"]')).toHaveJSProperty("disabled", true);
  await expect(amount).toHaveValue("123.45");
  expect(await page.evaluate(() => freshnessFixture.reads("bankingFx"))).toBeGreaterThan(1);
});

test("an open Workforce disclosure refreshes after the tab becomes visible", async ({ page }) => {
  await mountPlayer(page, "business");
  const workforce = page.locator('[data-business-workspace-section="workforce"]');
  const disclosure = workforce.locator("details");
  const summary = disclosure.locator("summary");
  await summary.click();
  await summary.focus();
  await expect(disclosure.getByText("First available machinist")).toBeVisible();

  await page.evaluate(() => {
    freshnessFixture.setVisibility("hidden");
    freshnessFixture.models.businessWorkforce.candidates[0].displayLabel = "Replacement machinist";
  });
  await page.clock.runFor(31_100);
  await expect(disclosure.getByText("First available machinist")).toBeVisible();
  expect(await page.evaluate(() => freshnessFixture.reads("businessWorkforce"))).toBe(1);

  const hire = disclosure.getByRole("button", { name: "Hire candidate" });
  await hire.focus();
  await page.evaluate(() => freshnessFixture.setVisibility("visible"));
  await page.clock.runFor(1_100);
  await expect(hire).toBeFocused();
  await expect(disclosure.getByText("First available machinist")).toBeVisible();

  await summary.focus();
  await page.clock.runFor(1_100);
  await expect(disclosure.getByText("Replacement machinist")).toBeVisible();
  await expect(summary).toBeFocused();
  expect(await page.evaluate(() => freshnessFixture.reads("businessWorkforce"))).toBeGreaterThan(1);
});

test("a background settlement retains an unexpired Banking quote", async ({ page }) => {
  await mountPlayer(page, "banking", 60_000);
  const order = page.locator(`[data-player-banking-fx-order="${fxOrderKey}"]`);
  const source = page.locator("#player-banking-fx-source option:checked");
  const target = page.locator("#player-banking-fx-target");
  await expect(source).toContainText("ECO 31,480 available");
  await expect(target).toHaveValue("ELD");
  await expect(target.locator('option[value="ECO"]')).toHaveJSProperty("disabled", true);
  await page.locator("#player-banking-fx-amount").fill("100");
  await page.getByRole("button", { name: "Review exact quote" }).click();
  const confirm = page.getByRole("button", { name: "Submit standard order" });
  await expect(confirm).toBeFocused();
  const quote = page.locator("[data-player-banking-fx-quote]");
  await expect(quote).toContainText("ECO 100.00");
  await expect(quote).toContainText("ELD 149.00");
  const terms = await quote.innerText();

  await page.evaluate(() => {
    freshnessFixture.settleOrder();
    Object.assign(freshnessFixture.models.bankingFx.balances[0], { postedAmount: 32705, availableAmount: 31505 });
    freshnessFixture.signal("bankingFx");
  });
  await page.clock.runFor(250);
  await expect(order).toContainText("PENDING");
  await expect(confirm).toBeFocused();

  await confirm.blur();
  await page.clock.runFor(1_100);
  await expect(order).toContainText("SETTLED");
  await expect(confirm).toBeEnabled();
  await expect(source).toContainText("ECO 31,505 available");
  await expect(target).toHaveValue("ELD");
  expect(await quote.innerText()).toBe(terms);
  expect(await page.evaluate(() => freshnessFixture.reads("bankingFxQuote"))).toBe(1);
  expect(await page.evaluate(() => freshnessFixture.reads("bankingFxStandard"))).toBe(0);
  await expect(page.locator("#player-banking-fx-amount")).toHaveValue("100");
});

test("Banking ignores foreign signals and obsolete results while combining duplicate invalidations", async ({ page }) => {
  await mountPlayer(page, "banking", 60_000);
  const order = page.locator(`[data-player-banking-fx-order="${fxOrderKey}"]`);
  await expect(order).toContainText("PENDING");

  await page.evaluate(() => freshnessFixture.signal("bankingFx", "foreign-game"));
  await page.clock.runFor(150);
  expect(await page.evaluate(() => freshnessFixture.reads("bankingFx"))).toBe(1);

  await page.evaluate(() => {
    freshnessFixture.hold("bankingFx");
    freshnessFixture.signal("bankingFx");
  });
  await expect.poll(() => page.evaluate(() => freshnessFixture.started())).toBe(true);
  await page.evaluate(() => {
    freshnessFixture.settleOrder();
    freshnessFixture.signal("bankingFx");
    freshnessFixture.signal("bankingFx");
  });
  await expect(order).toContainText("SETTLED");
  await page.evaluate(() => freshnessFixture.release());
  await page.clock.runFor(150);
  await expect(order).toContainText("SETTLED");
  expect(await page.evaluate(() => freshnessFixture.reads("bankingFx"))).toBe(3);
});
