import { test, expect } from '@playwright/test';

async function mountReviewFixture(page, exact = false, styled = false, delayed = null) {
  await page.route('**/market-refresh-fixture', route => route.fulfill({
    contentType: 'text/html', body: '<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><div id="playerTerminal"></div>',
  }));
  await page.goto('/market-refresh-fixture#market');
  if (styled) await page.evaluate(async () => {
    const response = await fetch('/index.html');
    if (!response.ok) throw new Error('Could not read Player Terminal stylesheet entries');
    const index = new DOMParser().parseFromString(await response.text(), 'text/html');
    await Promise.all([...index.querySelectorAll('link[rel="stylesheet"]')].map((entry) => {
      const url = new URL(entry.getAttribute('href'), location.href);
      if (url.origin !== location.origin || !url.pathname.startsWith('/css/')) throw new Error('Unexpected stylesheet target');
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = url.href;
      return new Promise((resolve, reject) => {
        link.onload = resolve;
        link.onerror = () => reject(new Error('Could not load a Player Terminal stylesheet'));
        document.head.append(link);
      });
    }));
  });
  await page.evaluate(async ({ exact, delayed }) => {
    const [{ createPlayerTerminal }, { installMarketOrderFlow }, { PlayerApi },
      { installPlayerInvalidationController }, fixture] = await Promise.all([
      import('/src/app.js'), import('/src/features/market/market-order-flow.js'),
      import('/src/api/player-api.js'), import('/src/realtime/player-invalidation-controller.js'),
      import('/tests/fixtures/business-market-fixture.mjs'),
    ]);
    const data = fixture.businessMarketData(), actions = [], requests = [];
    const heldPrice = '999999999999.9997', adjacent = '999999999999.9998';
    let reply;
    const settlementReply = delayed ? new Promise(resolve => { reply = resolve; }) : null;
    let detailPrice = heldPrice, detailTick = 0, attempts = 0;
    if (exact) {
      Object.assign(data.market.assets[0], { currentPriceDecimal: heldPrice, price: Number(heldPrice) });
      data.bankingFx.currencies = [{ currencyCode: 'NRC', minorUnit: 4 }];
      data.bankingFx.balances[0].availableAmount = '1000000000000.0000';
    }
    let reads = 0, delivered = 0, hold = false, release;
    PlayerApi.prototype.bootstrap = async function () {
      return this.freshness.track(structuredClone(data), this.freshness.capture([]));
    };
    PlayerApi.prototype.loadRoute = async function () {
      return this.freshness.track({ data: structuredClone(data), errors: {} }, this.freshness.capture(['market']));
    };
    PlayerApi.prototype.loadResources = async function (keys) {
      if (!exact && (keys.length !== 1 || keys[0] !== 'market')) throw new Error('Unexpected refresh resource');
      const ticket = this.freshness.capture(keys);
      reads += 1;
      if (hold) { hold = false; await new Promise(resolve => { release = resolve; }); }
      delivered += 1;
      if (delayed === 'partial' && keys.includes('portfolio')) {
        const resourceStatus = { portfolio: { state: 'unavailable', status: 503 } };
        return this.freshness.track({ data: { resourceStatus }, errors: { portfolio: { status: 503 } } }, ticket);
      }
      const refreshed = { market: structuredClone(data.market) };
      if (keys.includes('portfolio')) {
        refreshed.portfolio = structuredClone(data.portfolio);
        refreshed.portfolio.holdings[0].quantity = requests.at(-1)?.payload.action === 'settle_sell' ? 19 : 21;
        refreshed.resourceStatus = { portfolio: { state: 'ready' } };
      }
      return this.freshness.track({ data: refreshed, errors: {} }, ticket);
    };
    const mount = document.getElementById('playerTerminal');
    const terminal = createPlayerTerminal({ mount, config: {
      usePreviewData: true, environment: 'development', capabilities: data.capabilities,
    } });
    await new Promise(resolve => setTimeout(resolve, 0));
    const config = {
      usePreviewData: false, authenticated: true, csrfToken: 'a'.repeat(43),
      publishableKey: 'sb_publishable_market_fixture', deviceId: '00000000-0000-4000-8000-000000000001',
      requestTimeoutMs: delayed ? 15000 : 1000, writeCooldownMs: 0,
      apiCall: async context => {
        if (context.endpointKey === 'marketAsset') {
          if (delayed === 'detail') {
            globalThis.marketRefreshProbe.holdingDetail = true;
            await settlementReply;
          }
          const asset = fixture.listedBusiness();
          if (exact) Object.assign(asset, { currentPriceDecimal: detailPrice, currentPrice: Number(detailPrice) });
          return { ok: true, asset, tickIndex: exact ? detailTick : 1, history: [] };
        }
        if (exact) {
          const { action } = context.payload;
          requests.push({ payload: context.payload, key: context.idempotencyKey });
          if (settlementReply && action !== 'create_buy_quote') await settlementReply;
          const response = fixture.tradeResponse(action);
          const value = response.quote ?? response.settlement;
          Object.assign(value, { quantityDecimal: '1.0000', priceTickIndex: 0,
            grossValue: Number(heldPrice), grossValueDecimal: heldPrice });
          if (value.funding) {
            Object.assign(value.funding, { funding_context_kind: 'stocks.immediate-buy',
              funding_context_key: value.quoteKey, target_currency_code: 'NRC', target_minor_unit: 4, target_amount: heldPrice });
            Object.assign(value.funding.lines[0], { source_minor_unit: 4, target_minor_unit: 4,
              source_debit: heldPrice, target_contribution: heldPrice });
          }
          if (action === 'create_buy_quote') {
            Object.assign(value, { quotedPrice: Number(heldPrice), quotedPriceDecimal: heldPrice });
            if (marketRefreshProbe.lifetime) value.expiresAt = new Date(Date.now() + marketRefreshProbe.lifetime).toISOString();
          } else {
            attempts += 1;
            Object.assign(value, { executionPrice: Number(heldPrice), executionPriceDecimal: attempts === 1 && (!delayed || delayed === "ambiguous") ? adjacent : heldPrice,
              holdingQuantityAfterDecimal: action === 'settle_sell' ? '19.0000' : '21.0000',
              averageCostAfterDecimal: heldPrice, alreadyCompleted: attempts > 1 });
          }
          return response;
        }
        if (context.payload?.action !== 'create_buy_quote') throw new Error('Unexpected trade mutation');
        actions.push(context.payload.action);
        return fixture.tradeResponse(context.payload.action, context.payload.quantity || 1);
      },
    };
    const flow = installMarketOrderFlow({ mount, terminal, config });
    const controller = installPlayerInvalidationController({
      mount, terminal, config, debounceMs: 5, checkIntervalMs: 60000,
    });
    globalThis.marketRefreshProbe = {
      terminal, flow, controller, actions, reads: () => reads, delivered: () => delivered,
      hold: () => { hold = true; }, release: () => release?.(),
      requests, reply, setDetail: (price, tick) => { detailPrice = price; detailTick = tick; },
      publishAdjacent: () => { data.market.assets[0].currentPriceDecimal = adjacent; data.market.tickIndex = 1; },
    };
  }, { exact, delayed });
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
      await page.evaluate(() => { marketRefreshProbe.controller.destroy(); marketRefreshProbe.flow.destroy(); });
    });
  }
}

for (const phase of ['open', 'retry', 'pending', 'resumed']) {
  test(`Buy quote expiry preserves the ${phase} review and never sends another order`, async ({ page }) => {
    await page.clock.install();
    await mountReviewFixture(page, true, true, phase === 'pending' ? 'accepted' : null);
    await page.evaluate(() => { marketRefreshProbe.lifetime = 10000; });
    const buy = page.getByRole('button', { name: 'Get a buy quote' });
    await buy.press('Enter');
    const dialog = page.getByRole('dialog');
    const action = dialog.locator('[data-player-market-order-confirm]');
    await expect(action).toBeEnabled();
    const deadline = await dialog.locator('time').evaluate(time => Date.parse(time.dateTime));
    await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now() + 500)));
    const submitted = phase === 'pending' || phase === 'retry';
    if (submitted) await action.press('Enter');
    if (phase === 'retry') await expect(action).toHaveText('Retry same order');
    if (phase === 'pending') await expect(action).toHaveAttribute('aria-busy', 'true');
    const summary = dialog.locator('summary');
    await summary.press('Enter');
    if (phase === 'open') await action.focus();
    await dialog.evaluate((node, change) => {
      marketRefreshProbe.review = node;
      if (change) marketRefreshProbe.publishAdjacent();
    }, phase !== 'resumed');
    await page.evaluate(() => marketRefreshProbe.terminal.refreshResources(['market']));
    await page.clock.fastForward(deadline - await page.evaluate(() => Date.now()) - 1);
    if (phase !== 'pending') await expect(action).toBeEnabled();
    if (phase === 'resumed') {
      await page.clock.setSystemTime(deadline + 1000);
      await page.evaluate(() => window.dispatchEvent(new Event('pageshow')));
    } else await page.clock.fastForward(1);
    expect(await dialog.evaluate(node => node === marketRefreshProbe.review)).toBe(true);
    await expect(dialog.locator('details')).toHaveJSProperty('open', true);
    await expect(phase === 'open' ? dialog.getByRole('region') : summary).toBeFocused();
    await expect(dialog).toContainText('NRC 999,999,999,999.9997');
    await expect(dialog).not.toContainText('999,999,999,999.9998');
    await expect(action).toBeDisabled();
    if (phase === 'pending') {
      await expect(action).toHaveText('Confirming trade');
      await expect(dialog).not.toContainText('expired');
      await page.evaluate(() => marketRefreshProbe.reply());
      await expect(dialog).toContainText('Trade complete');
      await page.clock.resume();
      await expect(dialog.getByRole('button', { name: 'Close', exact: true })).toBeFocused();
    } else if (phase === 'retry') {
      await expect(dialog).toContainText('Trade unconfirmed');
      await expect(dialog.getByRole('alert')).toContainText('This quote expired. Check your holdings');
      await expect(action).toHaveText('Retry unavailable');
    } else {
      await expect(dialog.getByRole('status')).toContainText('This buy quote expired.');
      await expect(action).toHaveText('Expired');
    }
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    if (!submitted) {
      await expect(page.getByLabel('TARGET AMOUNT 1', { exact: true })).toHaveValue('999999999999.9997');
      if (phase === 'open') {
        await expect(buy).toBeDisabled();
        await expect(page.getByRole('button', { name: 'Refresh market data', exact: true })).toBeFocused();
      } else await expect(buy).toBeFocused();
    }
    expect(await page.evaluate(() => marketRefreshProbe.requests.map(item => item.payload.action)))
      .toEqual(submitted ? ['create_buy_quote', 'settle_buy_quote'] : ['create_buy_quote']);
  });
}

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

test('exact Buy requires an observed tick and stops before quoting an adjacent changed price', async ({ page }) => {
  const heldPrice = '999999999999.9997', adjacent = '999999999999.9998';
  await mountReviewFixture(page, true);
  const buy = page.getByRole('button', { name: 'Get a buy quote' });
  const amount = page.getByLabel('TARGET AMOUNT 1', { exact: true });
  await expect(amount).toHaveValue(heldPrice);
  await page.evaluate(price => marketRefreshProbe.setDetail(price, undefined), heldPrice);
  await buy.click();
  await expect(page.getByText('We couldn’t read the current share price.', { exact: false })).toBeVisible();
  expect(await page.evaluate(() => marketRefreshProbe.requests.length)).toBe(0);

  await page.evaluate(price => marketRefreshProbe.setDetail(price, 0), adjacent);
  await buy.click();
  await expect(page.getByText('The share price changed.', { exact: false })).toBeVisible();
  expect(await page.evaluate(() => marketRefreshProbe.requests.length)).toBe(0);
});

test('exact Buy holds its reviewed decimal terms and retries an uncertain receipt with the original key', async ({ page }, testInfo) => {
  const heldPrice = '999999999999.9997';
  await mountReviewFixture(page, true, true);
  const buy = page.getByRole('button', { name: 'Get a buy quote' });
  const dialog = page.locator('[data-player-market-order-dialog]');
  const previousReads = await page.evaluate(() => marketRefreshProbe.reads());
  await page.evaluate(() => { marketRefreshProbe.hold(); marketRefreshProbe.controller.refreshNow(['market']); });
  await expect.poll(() => page.evaluate(() => marketRefreshProbe.reads())).toBe(previousReads + 1);
  await buy.click();
  const confirm = dialog.getByRole('button', { name: 'Confirm purchase' });
  await expect(confirm).toBeInViewport({ ratio: 1 });
  const tradeTotal = dialog.locator('.player-terminal-connector-meta > div')
    .filter({ has: page.getByText('TRADE TOTAL', { exact: true }) });
  await expect(tradeTotal.locator('dd')).toHaveText('NRC 999,999,999,999.9997');
  const { rowBottom, readableBottom } = await tradeTotal.evaluate(row => {
    const dialog = row.closest('[data-player-market-order-dialog]');
    const details = row.closest('[data-player-market-order-details]');
    const footer = dialog.querySelector('.player-terminal-modal-footer');
    return {
      rowBottom: row.getBoundingClientRect().bottom,
      readableBottom: Math.min(details.getBoundingClientRect().bottom, footer.getBoundingClientRect().top, innerHeight),
    };
  });
  expect(rowBottom).toBeLessThanOrEqual(readableBottom);
  await expect(tradeTotal).toBeInViewport({ ratio: 1 });
  const unitPrice = dialog.locator('.player-terminal-connector-meta > div')
    .filter({ has: page.getByText('PRICE PER SHARE', { exact: true }) });
  await expect(unitPrice.locator('dd')).toHaveText('NRC 999,999,999,999.9997');
  await expect(unitPrice).toBeInViewport({ ratio: 1 });
  await page.screenshot({ path: testInfo.outputPath('exact-buy-review.png'), animations: 'disabled', scale: 'css' });
  await confirm.focus();
  await page.evaluate(() => {
    marketRefreshProbe.dialog = document.querySelector('[data-player-market-order-dialog]');
    marketRefreshProbe.publishAdjacent();
    marketRefreshProbe.release();
  });
  await expect.poll(() => page.evaluate(() => marketRefreshProbe.delivered())).toBe(1);
  expect(await page.evaluate(() => marketRefreshProbe.dialog === document.querySelector('[data-player-market-order-dialog]'))).toBe(true);
  await expect(confirm).toBeFocused();
  await expect(dialog).not.toContainText('999,999,999,999.9998');

  await confirm.press('Enter');
  await expect(dialog.getByText('Trade unconfirmed', { exact: true })).toBeVisible();
  await expect(dialog.locator('[data-player-market-order-outcome]')).toBeFocused();
  await dialog.getByRole('button', { name: 'Retry same order' }).click();
  await expect(dialog.getByText('Order already completed', { exact: true })).toBeVisible();
  await expect(dialog.getByText('NRC 999,999,999,999.9997', { exact: true }).first()).toBeVisible();
  const requests = await page.evaluate(() => marketRefreshProbe.requests);
  expect(requests).toHaveLength(3);
  expect(requests[0].payload).toMatchObject({ action: 'create_buy_quote', expectedPriceDecimal: heldPrice, expectedTickIndex: 0,
    allocations: [{ targetAmountDecimal: heldPrice }] });
  expect(requests[0].payload).not.toHaveProperty('expectedPrice');
  expect(requests[1].payload).toEqual({ action: 'settle_buy_quote', quoteKey: 'sbq_' + 'e'.repeat(32) });
  expect(requests[2]).toEqual(requests[1]);
});

test('exact sale rejects a missing tick or an adjacent changed price before showing its review', async ({ page }) => {
  const heldPrice = '999999999999.9997', adjacent = '999999999999.9998';
  await mountReviewFixture(page, true);
  const sale = page.getByRole('button', { name: 'Review sale' });
  const dialog = page.locator('[data-player-market-order-dialog]');
  await expect(page.locator('[data-player-market-sell-proceeds]')).toHaveText('NRC 999,999,999,999.9997');
  await page.evaluate(price => marketRefreshProbe.setDetail(price, undefined), heldPrice);
  await sale.click();
  await expect(page.getByText('We couldn’t read the current share price.', { exact: false })).toBeVisible();
  await expect(dialog).toHaveCount(0);
  await page.evaluate(price => marketRefreshProbe.setDetail(price, 0), adjacent);
  await sale.click();
  await expect(page.getByText('The share price changed.', { exact: false })).toBeVisible();
  await expect(dialog).toHaveCount(0);
  expect(await page.evaluate(() => marketRefreshProbe.requests)).toEqual([]);
});

test('exact sale keeps its review and verifies the same receipt after an uncertain result', async ({ page }, testInfo) => {
  const heldPrice = '999999999999.9997';
  await mountReviewFixture(page, true, true);
  await page.evaluate(() => { marketRefreshProbe.hold(); marketRefreshProbe.controller.refreshNow(['market']); });
  await expect.poll(() => page.evaluate(() => marketRefreshProbe.reads())).toBe(1);
  await page.getByRole('button', { name: 'Review sale' }).click();
  const dialog = page.locator('[data-player-market-order-dialog]');
  const confirm = dialog.getByRole('button', { name: 'Confirm sale' });
  await expect(dialog.getByText('NRC 999,999,999,999.9997', { exact: true })).toHaveCount(2);
  await expect(dialog.getByText('NRC 999,999,999,999.9997', { exact: true }).first()).toBeInViewport();
  expect(await dialog.evaluate((modal) => modal.scrollWidth - modal.clientWidth)).toBeLessThanOrEqual(1);
  await dialog.screenshot({ path: testInfo.outputPath('exact-sale-review.png'), animations: 'disabled' });
  await confirm.focus();
  await page.evaluate(() => {
    marketRefreshProbe.dialog = document.querySelector('[data-player-market-order-dialog]');
    marketRefreshProbe.publishAdjacent();
    marketRefreshProbe.release();
  });
  await expect.poll(() => page.evaluate(() => marketRefreshProbe.delivered())).toBe(1);
  expect(await page.evaluate(() => marketRefreshProbe.dialog === document.querySelector('[data-player-market-order-dialog]'))).toBe(true);
  await expect(confirm).toBeFocused();
  await expect(dialog).not.toContainText('999,999,999,999.9998');
  expect(await page.evaluate(() => marketRefreshProbe.requests)).toEqual([]);

  await confirm.press('Enter');
  await expect(dialog.getByText('Trade unconfirmed', { exact: true })).toBeVisible();
  await expect(dialog.locator('[data-player-market-order-outcome]')).toBeFocused();
  await dialog.getByRole('button', { name: 'Retry same order' }).click();
  await expect(dialog.getByText('Order already completed', { exact: true })).toBeVisible();
  await expect(dialog.getByText('NRC 999,999,999,999.9997', { exact: true }).first()).toBeVisible();
  await expect(dialog.getByText('19 shares', { exact: true })).toBeVisible();
  await dialog.screenshot({ path: testInfo.outputPath('exact-sale-receipt.png'), animations: 'disabled' });
  const requests = await page.evaluate(() => marketRefreshProbe.requests);
  expect(requests).toHaveLength(2);
  expect(requests[0].key).toBeTruthy();
  expect(requests[0].payload).toMatchObject({ action: 'settle_sell', quantity: 1, expectedPriceDecimal: heldPrice, expectedTickIndex: 0,
    destinationAccountKey: expect.stringMatching(/^bac_[0-9a-f]{32}$/u) });
  expect(requests[0].payload).not.toHaveProperty('expectedPrice');
  expect(requests[1]).toEqual(requests[0]);
});


for (const [side, outcome] of [['Buy', 'accepted'], ['Sell', 'ambiguous'], ['Sell', 'partial']]) {
  test(`a dismissed exact ${side} retains its ${outcome} outcome across shell updates`, async ({ page }, testInfo) => {
    await mountReviewFixture(page, true, true, outcome);
    const buy = side === 'Buy';
    await page.getByRole('button', { name: buy ? 'Get a buy quote' : 'Review sale', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: buy ? 'Confirm purchase' : 'Confirm sale' }).press('Enter');
    await expect(dialog.getByRole('status')).toContainText('Closing this review won’t cancel your order.');
    await expect.poll(() => page.evaluate(() => marketRefreshProbe.requests.length)).toBe(buy ? 2 : 1);
    if (buy) await page.keyboard.press('Escape');
    else if (outcome === 'partial') await dialog.getByRole('button', { name: 'Close review' }).click();
    else await page.locator('.player-terminal-modal-backdrop').dispatchEvent('click');
    await expect(dialog).toHaveCount(0);
    const notice = page.locator('[data-player-market-trade-status]');
    await expect(notice).toBeFocused();
    await page.evaluate(() => marketRefreshProbe.terminal.refreshResources(['market']));
    await expect(notice.getByRole('status')).toContainText('Awaiting confirmation');
    await page.evaluate(() => marketRefreshProbe.reply());
    const ambiguous = outcome === 'ambiguous';
    await expect(notice.getByRole('status')).toContainText(ambiguous ? 'We couldn’t confirm this trade' : 'Trade complete');
    await expect(dialog).toHaveCount(0);
    await expect(notice).toHaveCount(1);
    if (outcome === 'partial') {
      await expect(notice).toContainText('Refresh Market data');
      await expect(page.getByRole('button', { name: 'Review sale', exact: true })).toBeDisabled();
      await expect(page.locator('.player-terminal-position-strip')).toContainText('LAST LOADED POSITION');
    }
    if (!ambiguous) expect(await page.evaluate(() => marketRefreshProbe.reads())).toBe(2);
    const positions = page.locator('.player-terminal-position-strip > div');
    await expect(positions).toHaveCount(4);
    expect(await positions.evaluateAll(cells => cells.every(cell => cell.scrollWidth <= cell.clientWidth + 1))).toBe(true);
    const totals = page.locator('.player-terminal-order-review > span');
    expect(await totals.count()).toBeGreaterThan(0);
    expect(await totals.evaluateAll(cells => cells.every(cell => cell.scrollWidth <= cell.clientWidth + 1))).toBe(true);
    await notice.scrollIntoViewIfNeeded();
    expect(await notice.evaluate(element => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(1);
    await page.screenshot({ path: testInfo.outputPath(`closed-${outcome}.png`), scale: 'css' });
    await notice.getByRole('button', { name: ambiguous ? 'Review outcome' : 'View receipt' }).press('Enter');
    if (ambiguous) {
      await expect(dialog.getByRole('alert')).toBeFocused();
      await dialog.getByRole('button', { name: 'Retry same order' }).click();
      await expect(dialog.getByText('Order already completed', { exact: true })).toBeVisible();
    } else {
      await expect(dialog.getByText('Trade complete', { exact: true })).toBeVisible();
    }
    const settlements = await page.evaluate(() => marketRefreshProbe.requests.filter(item => item.payload.action.startsWith('settle_')));
    expect(settlements).toHaveLength(ambiguous ? 2 : 1);
    expect(settlements[0].key).toBeTruthy();
    if (ambiguous) expect(settlements[1]).toEqual(settlements[0]);
    await page.keyboard.press('Escape');
    await expect(notice).toHaveCount(0);
    await expect(dialog).toHaveCount(0);
  });
}

test('leaving Market retires a dismissed exact order even if the same route is reopened', async ({ page }) => {
  await mountReviewFixture(page, true, true, 'accepted');
  await page.getByRole('button', { name: 'Review sale', exact: true }).click();
  await page.getByRole('button', { name: 'Confirm sale' }).click();
  await expect.poll(() => page.evaluate(() => marketRefreshProbe.requests.length)).toBe(1);
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(page.locator('[data-player-market-trade-status]')).toBeVisible();
  await page.evaluate(() => marketRefreshProbe.terminal.navigate('portfolio'));
  await page.waitForFunction(() => marketRefreshProbe.terminal.getState().route === 'portfolio');
  await expect(page.locator('[data-player-market-trade-status]')).toHaveCount(0);
  await page.evaluate(() => marketRefreshProbe.terminal.navigate('market'));
  await page.waitForFunction(() => marketRefreshProbe.terminal.getState().route === 'market');
  await page.evaluate(async () => {
    marketRefreshProbe.reply();
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
  await expect(page.locator('[data-player-market-trade-status], [data-player-market-order-dialog]')).toHaveCount(0);
  expect(await page.evaluate(() => marketRefreshProbe.requests.length)).toBe(1);
});

for (const exact of [false, true]) {
  for (const opener of ['Get a buy quote', 'Review sale']) {
    test(`${exact ? 'exact' : 'numeric'} ${opener} retires its price read when leaving and returning`, async ({ page }) => {
      await mountReviewFixture(page, exact, false, 'detail');
      await page.getByRole('button', { name: opener, exact: true }).click();
      await page.waitForFunction(() => marketRefreshProbe.holdingDetail);
      for (const route of ['portfolio', 'market']) {
        await page.evaluate(route => marketRefreshProbe.terminal.navigate(route), route);
        await page.waitForFunction(route => marketRefreshProbe.terminal.getState().route === route, route);
      }
      await page.evaluate(async () => {
        marketRefreshProbe.reply();
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      });
      expect(await page.evaluate(() => [...marketRefreshProbe.actions, ...marketRefreshProbe.requests])).toEqual([]);
      await expect(page.getByRole('dialog')).toHaveCount(0);
    });
  }
}

test('superseded post-sale refresh cannot make cached shares current', async ({ page }, testInfo) => {
  await mountReviewFixture(page, true, true, 'accepted');
  const sale = page.getByRole('button', { name: 'Review sale', exact: true });
  await sale.click();
  await page.evaluate(() => marketRefreshProbe.hold());
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Confirm sale' }).click();
  await page.evaluate(() => marketRefreshProbe.reply());
  await page.waitForFunction(() => marketRefreshProbe.reads() === 1);
  await page.evaluate(async () => {
    await marketRefreshProbe.terminal.refreshResources(['market']);
    marketRefreshProbe.release();
  });
  await expect(dialog).toContainText('Refresh Market data to update your balances and holdings');
  await expect(dialog).toContainText('19 shares');
  await dialog.getByRole('button', { name: 'Close receipt' }).click();
  await expect(sale).toBeDisabled();
  const position = page.locator('.player-terminal-position-strip');
  await expect(position).toContainText('LAST LOADED POSITION');
  await expect(position).toContainText('20 shares');
  const form = page.locator('form[data-player-market-order-form="sell-review"]');
  await form.dispatchEvent('submit');
  await expect(dialog).toHaveCount(0);
  await form.scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath('stale-sale.png'), scale: 'css' });
  await page.evaluate(() => marketRefreshProbe.terminal.refreshResources(['portfolio']));
  await expect(position).toContainText('19 shares');
  await expect(position).not.toContainText('LAST LOADED');
  await expect(sale).toBeEnabled();
  expect(await page.evaluate(() => marketRefreshProbe.requests.length)).toBe(1);
});

test('a newer Portfolio read survives the superseded refresh after receipt dismissal', async ({ page }) => {
  await mountReviewFixture(page, true, false, 'accepted');
  const sale = page.getByRole('button', { name: 'Review sale', exact: true });
  await sale.click();
  await page.evaluate(() => marketRefreshProbe.hold());
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Confirm sale' }).click();
  await page.evaluate(() => marketRefreshProbe.reply());
  await page.waitForFunction(() => marketRefreshProbe.reads() === 1);
  await expect(dialog).toContainText('19 shares');
  await dialog.getByRole('button', { name: 'Close receipt' }).click();
  await expect(sale).toBeDisabled();
  await expect(page.getByText('Updating your holdings after this trade.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Refresh market data', exact: true })).toBeFocused();
  await page.evaluate(async () => {
    await marketRefreshProbe.terminal.refreshResources(['portfolio']);
    marketRefreshProbe.release();
  });
  await page.waitForFunction(() => marketRefreshProbe.delivered() === 2);
  await expect(page.locator('.player-terminal-position-strip')).toContainText('19 shares');
  await expect(sale).toBeEnabled();
  await expect(dialog).toHaveCount(0);
  await expect(page.locator('[data-player-market-trade-status]')).toHaveCount(0);
  expect(await page.evaluate(() => marketRefreshProbe.requests.length)).toBe(1);
});
