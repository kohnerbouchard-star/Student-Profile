import path from "node:path";
import { test, expect } from '@playwright/test';

async function mountReviewFixture(page, { productStyles = false, styled = false, textScale = 100, quoteLifetimeMs = 300_000, relatedNewsTitle, newsEnabled = true, newsUnavailable = false } = {}) {
  if (productStyles || styled) {
    // Load the installed page and its style order, then mount the existing synthetic Market owner below.
    await page.route("**/src/main.js", (route) => route.fulfill({ contentType: "application/javascript", body: "" }));
    await page.route("**/src/recovery/player-recovery-bootstrap.js", (route) => route.fulfill({ contentType: "application/javascript", body: "" }));
    await page.goto("/index.html?review-layout-fixture#market");
    if (textScale === 200) await page.addStyleTag({ content: "html { font-size: 200%; }" });
  } else {
    await page.route('**/market-refresh-fixture', route => route.fulfill({
    contentType: 'text/html', body: '<!doctype html><div id="playerTerminal"></div>',
  }));
    await page.goto('/market-refresh-fixture#market');
  }
  await page.evaluate(async ({ styled, quoteLifetimeMs, relatedNewsTitle, newsEnabled, newsUnavailable }) => {
    const [{ createPlayerTerminal }, { installMarketOrderFlow }, { PlayerApi },
      { installPlayerInvalidationController }, { installMarketObservationView }, fixture] = await Promise.all([
      import('/src/app.js'), import('/src/features/market/market-order-flow.js'),
      import('/src/api/player-api.js'), import('/src/realtime/player-invalidation-controller.js'),
      import('/src/features/market/market-observation-view.js'),
      import('/tests/fixtures/business-market-fixture.mjs'),
    ]);
    const data = fixture.businessMarketData(), actions = [];
    data.capabilities.routes.news = newsEnabled;
    if (newsUnavailable) data.resourceStatus.news = { state: "unavailable" };
    if (relatedNewsTitle) {
      data.market.assets[0].newsIds = ["long-related-story"];
      data.news.items = [{
        id: "long-related-story", title: relatedNewsTitle, time: "Dec 18, 10:30 UTC", severity: "", tone: "neutral",
      }];
    }
    const price = styled ? 12345678.1234 : 2.5;
    if (styled) {
      const asset = data.market.assets[0];
      asset.name = 'Northreach Intercontinental Cooperative Advanced Materials and Fabrication Holdings';
      asset.price = price;
      asset.history = Array.from({ length: 8 }, (_, index) => ({
        tickIndex: index + 1, price, priceDecimal: String(price), resolution: '5m',
        createdAt: new Date(Date.UTC(2026, 8, 18, 0, index * 5)).toISOString(),
        openDecimal: '12345678.1234', highDecimal: '12345679.1234',
        lowDecimal: '12345677.1234', closeDecimal: '12345678.1234',
      }));
      data.bankingFx.balances[0].availableAmount = '987654321098.7654';
    }
    let reads = 0, delivered = 0, hold = false, release;
    PlayerApi.prototype.bootstrap = async function () {
      return this.freshness.track(structuredClone(data), this.freshness.capture([]));
    };
    PlayerApi.prototype.loadRoute = async function () {
      const routeData = structuredClone(data);
      if (!newsEnabled) {
        // A Market route read does not replace the bootstrap capability snapshot.
        delete routeData.session;
        delete routeData.dashboard;
      }
      return this.freshness.track({ data: routeData, errors: {} }, this.freshness.capture(['market']));
    };
    PlayerApi.prototype.loadResources = async function (keys) {
      if (keys.length !== 1 || keys[0] !== 'market') throw new Error('Unexpected refresh resource');
      const ticket = this.freshness.capture(keys);
      reads += 1;
      if (hold) { hold = false; await new Promise(resolve => { release = resolve; }); }
      delivered += 1;
      return this.freshness.track({ data: { market: structuredClone(data.market) }, errors: {} }, ticket);
    };
    const mount = document.getElementById('playerTerminal');
    const terminal = createPlayerTerminal({ mount, config: {
      usePreviewData: true, environment: 'development', capabilities: data.capabilities,
    } });
    await new Promise(resolve => setTimeout(resolve, 0));
    const config = {
      usePreviewData: false, authenticated: true, csrfToken: 'a'.repeat(43),
      publishableKey: 'sb_publishable_market_fixture', deviceId: '00000000-0000-4000-8000-000000000001',
      requestTimeoutMs: 1000, writeCooldownMs: 0,
      apiCall: async context => {
        if (context.endpointKey === 'marketAsset') return {
          ok: true,
          asset: { ...fixture.listedBusiness(), currentPrice: price, companyName: data.market.assets[0].name },
          tickIndex: 1, history: [],
        };
        if (context.payload?.action !== 'create_buy_quote') throw new Error('Unexpected trade mutation');
        actions.push(context.payload.action);
        const result = fixture.tradeResponse(context.payload.action, context.payload.quantity || 1);
        result.quote.expiresAt = new Date(Date.now() + quoteLifetimeMs).toISOString();
        if (styled) {
          result.quote.quotedPrice = price;
          result.quote.grossValue = price;
          Object.assign(result.quote.funding.lines[0], {
            source_currency_code: 'ELD', source_debit: '98765432.1234',
            target_contribution: String(price), requires_fx: true, customer_rate: '0.125000000000000001',
          });
        }
        return result;
      },
    };
    const flow = installMarketOrderFlow({ mount, terminal, config });
    const controller = installPlayerInvalidationController({
      mount, terminal, config, debounceMs: 5, checkIntervalMs: 60000,
    });
    globalThis.marketRefreshProbe = {
      terminal, flow, controller, actions, disposeObservations: styled ? installMarketObservationView({ mount, terminal }) : () => {}, reads: () => reads, delivered: () => delivered,
      hold: () => { hold = true; }, release: () => release?.(),
    };
  }, { styled, quoteLifetimeMs, relatedNewsTitle, newsEnabled, newsUnavailable });
}

for (const side of ['buy-quote', 'sell-review']) {
  for (const inFlight of [false, true]) {
    test(`${side} retains its DOM and focus through ${inFlight ? 'an in-flight' : 'a deferred'} realtime refresh`, async ({ page }) => {
      await mountReviewFixture(page);
      if (inFlight) {
        await page.evaluate(() => { marketRefreshProbe.hold(); marketRefreshProbe.controller.refreshNow(['market']); });
        await expect.poll(() => page.evaluate(() => marketRefreshProbe.reads())).toBe(1);
      }
      await page.locator(`form[data-player-market-order-form="${side}"] button[type="submit"]`).click();
      const dialog = page.locator('[data-player-market-order-dialog]');
      const confirm = dialog.locator('[data-player-market-order-confirm]');
      await expect(dialog).toBeVisible();
      await confirm.focus();
      await page.evaluate(() => {
        marketRefreshProbe.dialog = document.querySelector('[data-player-market-order-dialog]');
        marketRefreshProbe.before = marketRefreshProbe.terminal.getState().data.market;
        if (marketRefreshProbe.reads()) marketRefreshProbe.release();
        else marketRefreshProbe.controller.refreshNow(['market']);
      });
      if (inFlight) await expect.poll(() => page.evaluate(() => marketRefreshProbe.delivered())).toBe(1);
      await page.waitForTimeout(120);
      await expect(confirm).toBeFocused();
      await expect(dialog).toHaveCount(1);
      expect(await page.evaluate(() => ({
        sameDialog: marketRefreshProbe.dialog === document.querySelector('[data-player-market-order-dialog]'),
        sameData: marketRefreshProbe.before === marketRefreshProbe.terminal.getState().data.market,
        modal: marketRefreshProbe.terminal.getState().modal,
        pending: marketRefreshProbe.terminal.freshness.isPending('market'),
        reads: marketRefreshProbe.reads(), actions: marketRefreshProbe.actions,
      }))).toEqual({ sameDialog: true, sameData: true, modal: null, pending: true,
        reads: inFlight ? 1 : 0, actions: side === 'buy-quote' ? ['create_buy_quote'] : [] });
      await dialog.getByRole('button', { name: 'Close', exact: true }).click();
      await expect(dialog).toHaveCount(0);
      await expect.poll(() => page.evaluate(() => ({
        reads: marketRefreshProbe.reads(), pending: marketRefreshProbe.terminal.freshness.isPending('market'),
        changed: marketRefreshProbe.before !== marketRefreshProbe.terminal.getState().data.market,
      }))).toEqual({ reads: inFlight ? 2 : 1, pending: false, changed: true });
      await page.evaluate(() => { marketRefreshProbe.controller.destroy(); marketRefreshProbe.flow.destroy(); marketRefreshProbe.disposeObservations(); });
    });
  }
}

test("Market keeps chart and keyboard focus during banking freshness updates", async ({ page }) => {
  await mountReviewFixture(page);
  const chart = page.locator(".player-terminal-chart-panel");
  const quantity = page.locator('[data-player-market-order-form="buy-quote"] [name="quantity"]');
  const originalChart = await chart.elementHandle();
  await quantity.fill("3");
  await expect(quantity).toBeFocused();

  await page.evaluate(async () => {
    const { updateStoreFromSnapshot } = await import("/src/core/store.js");
    const state = marketRefreshProbe.terminal.getState();
    updateStoreFromSnapshot(state, {
      data: {
        ...state.data,
        banking: { ...state.data.banking, generatedAt: "2026-12-18T01:00:00Z", staleAt: "2026-12-18T01:01:00Z" },
        bankingFx: { ...state.data.bankingFx, generatedAt: "2026-12-18T01:00:00Z" },
      },
    });
  });
  expect(await originalChart.evaluate((node) => node.isConnected)).toBe(true);
  await expect(quantity).toBeFocused();
  await expect(quantity).toHaveValue("3");

  await page.evaluate(async () => {
    const { updateStoreFromSnapshot } = await import("/src/core/store.js");
    const state = marketRefreshProbe.terminal.getState();
    updateStoreFromSnapshot(state, {
      data: {
        ...state.data,
        resourceStatus: {
          ...state.data.resourceStatus,
          bankingFx: { state: "unavailable", status: 403, code: "CAPABILITY_UNAVAILABLE" },
        },
      },
    });
  });
  await expect(page.getByText("Trading accounts aren’t available for this class.").first()).toBeVisible();
});

test('Market review preserves focus moved inside before its initial frame', async ({ page }) => {
  await mountReviewFixture(page);
  await page.evaluate(() => {
    const schedule = window.requestAnimationFrame.bind(window);
    let pendingFocus;
    window.requestAnimationFrame = callback => {
      if (document.querySelector('[data-player-market-order-dialog]')
        && new Error().stack.includes('focusFirstInteractive')) {
        pendingFocus = callback;
        return -1;
      }
      return schedule(callback);
    };
    marketRefreshProbe.releaseInitialFocus = () => {
      window.requestAnimationFrame = schedule;
      if (!pendingFocus) throw new Error('The dialog did not schedule its initial focus');
      pendingFocus(performance.now());
    };
  });
  await page.getByRole('button', { name: 'Review sale' }).click();
  const confirm = page.locator('[data-player-market-order-confirm]');
  await expect(confirm).toBeVisible();
  await confirm.focus();
  await expect(confirm).toBeFocused();
  await page.evaluate(() => marketRefreshProbe.releaseInitialFocus());
  await expect(confirm).toBeFocused();
});


test("Market review fits compact and enlarged text with the installed styles", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "chromium-desktop", "Exact CSS viewport matrix runs once.");
  test.setTimeout(90_000);
  const evidence = process.env.FRD310_PLAYER_EVIDENCE_DIR;
  for (const [width, height] of [[360, 568], [390, 844], [683, 384], [768, 960], [1440, 900]]) {
    for (const textScale of [200, 100]) {
      const label = `${width}x${height}-${textScale}`;
      await test.step(label, async () => {
        await page.goto("about:blank");
        await page.unrouteAll({ behavior: "wait" });
        await page.setViewportSize({ width, height });
        await mountReviewFixture(page, { productStyles: true, textScale });
        expect(await page.evaluate(() => getComputedStyle(document.documentElement).fontSize)).toBe(`${16 * textScale / 100}px`);

        for (const side of ["buy-quote", "sell-review"]) {
          const opener = page.locator(`form[data-player-market-order-form="${side}"] button[type="submit"]`);
          const quoteRequests = side === "buy-quote" ? ["create_buy_quote"] : [];
          await opener.press("Enter");
          const dialog = page.locator("[data-player-market-order-dialog]");
          await expect(dialog).toBeVisible();
          const details = dialog.locator("[data-player-market-order-details]");
          const cancel = dialog.getByRole("button", { name: "Cancel", exact: true });
          const confirm = dialog.locator("[data-player-market-order-confirm]");
          await expect(details).toContainText("NRC");
          await expect(details).toContainText(/NRC 2\.50*\b/);
          await page.evaluate(() => document.fonts.ready.then(() => {}));
          const dimensions = await dialog.evaluate((panel) => [...panel.querySelectorAll(
            ".player-terminal-modal-body, .player-terminal-modal-footer, .player-terminal-connector-meta",
          )].map((node) => ({
            part: node.className, visible: node.clientWidth, content: node.scrollWidth, height: node.clientHeight,
          })));
          expect(dimensions.filter(({ visible, content }) => content > visible + 1), `${label} ${side}`).toEqual([]);
          expect(dimensions[0].height, `${label} ${side} readable review viewport`).toBeGreaterThanOrEqual(44);
          for (const control of [cancel, confirm]) {
            const rect = await control.boundingBox();
            expect(rect && rect.x >= 0 && rect.x + rect.width <= width + 1
              && rect.y >= 0 && rect.y + rect.height <= height + 1, `${label} ${side} ${JSON.stringify(rect)}`).toBe(true);
            expect(await control.evaluate((node) => {
              const { x, y, width, height } = node.getBoundingClientRect();
              return node.contains(document.elementFromPoint(x + width / 2, y + height / 2));
            }), `${label} ${side} action hit target`).toBe(true);
            expect(await control.evaluate((button) => {
              const range = new Range();
              const text = [...button.childNodes].filter(node => node.nodeType === Node.TEXT_NODE);
              return text.length > 0 && text.every(node => [...node.textContent.matchAll(/\S+/g)].every(word => {
                range.setStart(node, word.index);
                range.setEnd(node, word.index + word[0].length);
                return range.getClientRects().length === 1;
              }));
            }), `${label} ${side} intact action labels`).toBe(true);
          }
          await details.focus();
          await expect(details).toBeFocused();
          if (await details.evaluate((node) => node.scrollHeight > node.clientHeight + 1)) {
            await page.keyboard.press("PageDown");
            await expect.poll(() => details.evaluate((node) => node.scrollTop)).toBeGreaterThan(0);
          }
          await cancel.focus();
          if (evidence && width === 360 && textScale === 200) {
            await page.screenshot({ path: path.join(evidence, `market-${side}-${label}.png`), animations: "disabled" });
          }
          await page.keyboard.press("Tab");
          await expect(confirm).toBeFocused();
          await page.keyboard.press("Escape");
          await expect(dialog).toHaveCount(0);
          await expect(opener).toBeFocused();
          expect(await page.evaluate((start) => marketRefreshProbe.actions.slice(start), side === "sell-review" ? 1 : 0)).toEqual(quoteRequests);
        }
        await page.evaluate(() => { marketRefreshProbe.controller.destroy(); marketRefreshProbe.flow.destroy(); });
      });
    }
  }
});

for (const width of [360, 390, 768, 1440]) {
  test(`Market recorded prices and reviews reflow at ${width}px`, async ({ page }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width, height: 844 });
    await mountReviewFixture(page, { styled: true });
    const watch = page.locator('[data-player-market-watchlist]');
    for (const textSize of [100, 200]) {
      await page.evaluate(size => { document.documentElement.style.fontSize = `${size}%`; }, textSize);
      await expect(watch).toBeVisible();
      const metrics = await watch.evaluate(button => {
        const { left, right, height } = button.getBoundingClientRect();
        return { left, right, height, fontSize: parseFloat(getComputedStyle(button).fontSize) };
      });
      expect(metrics.left).toBeGreaterThanOrEqual(0);
      expect(metrics.right).toBeLessThanOrEqual(width + 1);
      expect(Math.round(metrics.height * 100) / 100).toBeGreaterThanOrEqual(44);
      expect(metrics.fontSize).toBeGreaterThanOrEqual(13 * textSize / 100);
    }
    await page.evaluate(() => { document.documentElement.style.fontSize = ''; });
    await expect(page.locator('.player-terminal-market-summary')).toContainText('987,654,321,098.77');
    await expect(page.getByText("1 instrument", { exact: true })).toHaveCount(1);
    await expect(page.locator('.player-terminal-balance-chip strong')).toHaveText(/^[A-Z]{3} -?[\d,]+\.\d{2}$/u);
    await expect(page.locator('[data-player-market-estimated-total]')).toHaveText(/12,345,678\.12/);
    const evidence = process.env.MARKET_REFLOW_EVIDENCE_DIR;
    if (evidence && width >= 390) {
      await page.evaluate(() => document.fonts.ready.then(() => {}));
      await page.screenshot({ path: path.join(evidence, `market-workspace-${width}x844.png`) });
    }
    const observations = page.locator('[data-player-market-observations]');
    await observations.locator('summary').press('Enter');
    const rows = observations.locator('#playerMarketObservationRows');
    await expect(rows.locator('tbody tr')).toHaveCount(8);
    const first = rows.locator('tbody tr').first();
    await expect(first.locator('[data-player-market-observation-price]')).toContainText('12,345,678.1234');
    await expect(first).toContainText('5-minute archive');
    const picker = observations.getByLabel('Inspect an observation');
    await picker.focus();
    await picker.selectOption({ index: 1 });
    await expect(first).toHaveAttribute('data-inspected', '');
    await expect(picker).toBeFocused();
    const verify = async (name, target, extra = []) => {
      for (const size of [100, 200]) {
        await page.evaluate(size => { document.documentElement.style.fontSize = size + '%'; }, size);
        const geometry = await target.evaluate((root, extra) => {
          const controls = extra.flatMap(selector => [...root.querySelectorAll(selector)]);
          return {
            scroll: Math.max(...[root, ...controls].map(el => el.scrollWidth - el.clientWidth)),
            vertical: root.scrollHeight - root.clientHeight,
            document: document.documentElement.scrollWidth - innerWidth,
          };
        }, extra);
        expect(geometry.scroll, `${name} at ${size}%`).toBeLessThanOrEqual(1);
        expect(geometry.document, `${name} document at ${size}%`).toBeLessThanOrEqual(1);
        if (name === 'observations') expect(geometry.vertical, name).toBeLessThanOrEqual(1);
        else {
          const actionCount = await target.locator("footer button").evaluateAll(buttons => buttons.filter(el => {
            const rect = el.getBoundingClientRect();
            return el.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
          }).length);
          expect(actionCount, `${name} visible actions at ${size}%`).toBe(2);
        }
      }
      await page.evaluate(() => { document.documentElement.style.fontSize = ''; });
    };
    await verify('observations', rows, ['table', 'tbody tr']);
    if (width === 390 && process.env.MARKET_REFLOW_EVIDENCE_DIR) {
      await first.evaluate(row => row.scrollIntoView({ block: "center" }));
      await first.screenshot({ path: `${process.env.MARKET_REFLOW_EVIDENCE_DIR}/recorded-prices-390.png` });
    }
    await observations.locator('summary').press('Enter');
    for (const side of ['buy-quote', 'sell-review']) {
      const opener = page.locator(`form[data-player-market-order-form="${side}"] button[type=submit]`);
      await opener.click();
      const dialog = page.locator('[data-player-market-order-dialog]');
      await expect(dialog).toBeVisible();
      if (side === 'buy-quote') {
        await expect(dialog).toContainText('Exchange rate');
        if (width === 390) {
          const shortcut = dialog.getByRole("button", { name: "Review payment breakdown" });
          await shortcut.press("Enter");
          const heading = dialog.getByRole("heading", { name: "Payment breakdown" });
          await expect(heading).toBeFocused();
          await expect(heading).toBeInViewport({ ratio: 1 });
          await page.keyboard.press("Shift+Tab");
          await expect(shortcut).toBeFocused();
        }
      }
      await expect(dialog).toContainText('12,345,678.1234');
      const confirm = dialog.locator('[data-player-market-order-confirm]');
      await confirm.focus();
      await page.evaluate(() => {
        marketRefreshProbe.dialog = document.querySelector('[data-player-market-order-dialog]');
        marketRefreshProbe.controller.refreshNow(['market']);
      });
      await verify(side, dialog, ['.player-terminal-modal-body', 'footer', 'dl', 'dd']);
      expect(await page.evaluate(() => marketRefreshProbe.dialog === document.querySelector('[data-player-market-order-dialog]'))).toBe(true);
      await expect(confirm).toBeFocused();
      if (width === 390 && process.env.MARKET_REFLOW_EVIDENCE_DIR) {
        await dialog.screenshot({ path: `${process.env.MARKET_REFLOW_EVIDENCE_DIR}/${side}-390.png` });
        if (side === 'buy-quote') {
          await dialog.getByRole('region', { name: 'Buy quote details' }).press('End');
          await dialog.screenshot({ path: `${process.env.MARKET_REFLOW_EVIDENCE_DIR}/buy-funding-390.png` });
        }
      }
      await page.keyboard.press('Escape');
      await expect(dialog).toHaveCount(0);
      await expect(opener).toBeFocused();
    }
    expect(await page.evaluate(() => marketRefreshProbe.actions)).toEqual(['create_buy_quote']);
    await page.evaluate(() => { marketRefreshProbe.controller.destroy(); marketRefreshProbe.flow.destroy(); marketRefreshProbe.disposeObservations(); });
  });
}


for (const side of ["buy-quote", "sell-review"]) {
  test(`${side} shows connection status without covering confirmation`, async ({ page, context }, testInfo) => {
    const phone = testInfo.project.name.includes("mobile");
    await page.setViewportSize(phone ? { width: 320, height: 568 } : { width: 1024, height: 540 });
    await mountReviewFixture(page, { productStyles: true });
    await page.evaluate(async () => {
      const { installPlayerRecoveryController } = await import("/src/recovery/player-recovery-controller.js");
      installPlayerRecoveryController({ mount: document.getElementById("playerTerminal"), terminal: marketRefreshProbe.terminal });
    });
    await page.locator(`form[data-player-market-order-form="${side}"] button[type="submit"]`).press("Enter");
    const review = page.locator("[data-player-market-order-dialog]");
    const details = review.locator("[data-player-market-order-details]");
    const confirm = review.locator("[data-player-market-order-confirm]");
    const connection = review.locator("[data-player-market-connection-status]");
    await confirm.focus();
    await expect(confirm).toBeFocused();
    const terms = await details.innerText();

    await context.setOffline(true);
    await expect(confirm).toBeDisabled();
    await expect(details).toBeFocused();
    await expect(connection).toHaveText("Offline. Reconnect to confirm.");
    await expect(connection).toBeInViewport();
    await expect(details).toHaveText(terms, { useInnerText: true });
    await context.setOffline(false);
    await expect(confirm).toBeEnabled();
    await expect(details).toBeFocused();
    await expect(connection).toHaveText("Connection restored.");
    await expect(connection).toBeInViewport();
    await expect(confirm).toBeInViewport({ ratio: 1 });
    await expect(page.locator("[data-player-recovery-region], .player-terminal-toast.is-visible")).toHaveCount(0);
    await expect(details).toHaveText(terms, { useInnerText: true });
    expect(await page.evaluate(() => marketRefreshProbe.actions)).toEqual(side === "buy-quote" ? ["create_buy_quote"] : []);
  });
}

test("An open Market buy quote expires in place without submitting a trade", async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 1024 });
  await page.clock.install();
  await mountReviewFixture(page, { styled: true, quoteLifetimeMs: 30_000 });
  const opener = page.locator('form[data-player-market-order-form="buy-quote"] button[type=submit]');
  await opener.click();
  const dialog = page.getByRole("dialog");
  const confirm = dialog.getByRole("button", { name: "Confirm purchase" });
  await expect(confirm).toBeEnabled();
  await confirm.focus();
  await page.evaluate(() => { marketRefreshProbe.dialog = document.querySelector("[data-player-market-order-dialog]"); });
  await page.clock.fastForward(31_000);
  await expect(dialog.getByRole("status", { name: "Buy quote status" })).toContainText("Quote expired");
  await expect(dialog).toContainText("12,345,678.1234");
  await expect(confirm).toBeDisabled();
  await expect(dialog.getByRole("button", { name: "Close", exact: true }).first()).toBeFocused();
  expect(await page.evaluate(() => marketRefreshProbe.dialog === document.querySelector("[data-player-market-order-dialog]"))).toBe(true);
  expect(await page.evaluate(() => marketRefreshProbe.actions)).toEqual(["create_buy_quote"]);
  await page.keyboard.press("Escape");
  await expect(opener).toBeFocused();
  await page.evaluate(() => { marketRefreshProbe.controller.destroy(); marketRefreshProbe.flow.destroy(); });
});

test("Reconnecting does not reopen a Market quote that expired offline", async ({ page, context }) => {
  await page.clock.install();
  await mountReviewFixture(page, { styled: true, quoteLifetimeMs: 30_000 });
  await page.evaluate(async () => {
    const { installPlayerRecoveryController } = await import("/src/recovery/player-recovery-controller.js");
    installPlayerRecoveryController({ mount: document.getElementById("playerTerminal"), terminal: marketRefreshProbe.terminal });
  });
  await page.locator('form[data-player-market-order-form="buy-quote"] button[type=submit]').click();
  const dialog = page.getByRole("dialog");
  const confirm = dialog.getByRole("button", { name: "Confirm purchase" });
  const quoteStatus = dialog.getByRole("status", { name: "Buy quote status" });
  await expect(confirm).toBeEnabled();
  await context.setOffline(true);
  await expect(confirm).toBeDisabled();
  await page.clock.fastForward(31_000);
  await expect(quoteStatus).toContainText("Quote expired");
  await context.setOffline(false);
  await expect(dialog.locator("[data-player-market-connection-status]")).toHaveText("Connection restored.");
  await expect(confirm).toBeDisabled();
  expect(await page.evaluate(() => marketRefreshProbe.actions)).toEqual(["create_buy_quote"]);
});

test("Market time labels fit a phone at 200% text", async ({ page }, testInfo) => {
  test.skip(!testInfo.project.name.endsWith("desktop"), "The phone-width matrix runs once");
  await page.setViewportSize({ width: 390, height: 844 });
  await mountReviewFixture(page, { styled: true, textScale: 200 });
  const axis = page.locator("[data-player-market-chart-time-axis]");
  const labels = axis.locator("time");
  await expect(labels).toHaveCount(2);
  const metrics = await axis.evaluate((root) => ({
    overflow: Math.max(...[root, ...root.children].map((node) => node.scrollWidth - node.clientWidth)),
    documentOverflow: document.documentElement.scrollWidth - innerWidth,
    sizes: [...root.children].map((node) => Number.parseFloat(getComputedStyle(node).fontSize)),
  }));
  expect(metrics.overflow).toBeLessThanOrEqual(1);
  expect(metrics.documentOverflow).toBeLessThanOrEqual(1);
  expect(metrics.sizes.every((size) => size >= 20)).toBe(true);
  const evidence = process.env.MARKET_REFLOW_EVIDENCE_DIR;
  if (evidence) await axis.screenshot({ path: path.join(evidence, "market-time-axis-390-200.png") });
});

test("Market related news keeps long linked headlines readable at 200% text", async ({ page }, testInfo) => {
  const title = "Regional trade and classroom production · WorkshopMaterialPlanningReferenceWorkshopMaterialPlanningReference";
  const widths = testInfo.project.name.includes("mobile") ? [360, 768] : [1440];
  for (const width of widths) {
    await page.setViewportSize({ width, height: 1024 });
    await mountReviewFixture(page, { styled: true, textScale: 200, relatedNewsTitle: title });
    const story = page.locator(".player-terminal-market-news-strip [data-player-news-link]");
    await expect(story.locator("strong")).toHaveText(title);
    await expect(story.locator("small")).toHaveText("Dec 18, 10:30 UTC");
    await story.evaluate((control) => control.scrollIntoView({ block: "center", behavior: "instant" }));
    const layout = await story.evaluate((control) => {
      const headline = control.querySelector("strong");
      const box = control.getBoundingClientRect();
      const style = getComputedStyle(headline);
      return {
        wraps: style.whiteSpace === "normal",
        textSize: parseFloat(style.fontSize),
        overflow: Math.max(...[document.documentElement, control, headline]
          .map((element) => element.scrollWidth - element.clientWidth)),
        reachable: control.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)),
      };
    });
    expect(layout.wraps, `${width}px headline wraps`).toBe(true);
    expect(layout.textSize, `${width}px headline scales`).toBeGreaterThanOrEqual(24);
    expect(layout.overflow, `${width}px horizontal overflow`).toBeLessThanOrEqual(1);
    expect(layout.reachable, `${width}px story link is unobstructed`).toBe(true);
  }
});

for (const [label, options, message] of [
  ["unavailable in this game", { newsEnabled: false, relatedNewsTitle: "Previous story" }, "News isn’t available in this game."],
  ["failed read", { newsUnavailable: true }, "We couldn’t load related news."],
  ["confirmed empty", {}, "No recent stories for this asset."],
]) {
  test(`Market related news distinguishes ${label}`, async ({ page }) => {
    await mountReviewFixture(page, options);
    const news = page.locator(".player-terminal-market-news-strip");
    await expect(news.getByText(message, { exact: true })).toBeVisible();
    await expect(news.getByRole("button", { name: "Open news" })).toHaveCount(options.newsEnabled === false ? 0 : 1);
    await expect(news.locator("[data-player-news-link]")).toHaveCount(0);
  });
}
