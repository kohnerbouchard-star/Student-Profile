import {test,expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';
const index=await readFile(new URL('../../index.html',import.meta.url),'utf8').catch(()=>readFile(new URL('../../../index.html',import.meta.url),'utf8'));
async function mount(page,options={}) {
  const links=(index.match(/<link[^>]+rel="stylesheet"[^>]*>/gu)||[]).join('\n').replaceAll('href="./','href="/');
  await page.route('**/business-market-test',route=>route.fulfill({contentType:'text/html',body:`<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1">${links}</head><body><div id="playerTerminal" class="player-terminal"><main id="market-mount" class="player-terminal-main"></main></div></body></html>`}));
  await page.goto('/business-market-test');
  await page.evaluate(async options=>{
    const [{renderMarketPage},{renderPortfolioPage},{installMarketOrderFlow},fixture,{ApiRequestError},{resolvePlayerBackendRequest}]=await Promise.all([
      import('/src/pages/market-page.js'),import('/src/pages/portfolio-page.js'),import('/src/features/market/market-order-flow.js'),import('/tests/fixtures/business-market-fixture.mjs'),import('/src/api/errors.js'),import('/src/api/backend-routes.js')]);
    const state={route:options.portfolio?'portfolio':'market',data:fixture.businessMarketData()};const calls=[],toasts=[];let attempt=0;
    let releaseConfirmation;
    const heldConfirmation = options.holdConfirmation ? new Promise(resolve => { releaseConfirmation = resolve; }) : null;
    if(options.unavailable)state.data.resourceStatus.bankingFx={state:'unavailable'};
    if(options.emptyAccounts)state.data.bankingFx={...state.data.bankingFx,balances:[]};
    if(options.stale)state.data.resourceStatus.portfolio={state:'unavailable'};
    const host=document.getElementById('market-mount');
    const render = () => {
      const content = state.route === "portfolio" ? renderPortfolioPage(state.data) : renderMarketPage(state.data, {});
      host.innerHTML = options.recovery ? `<div class="player-terminal-app-root">${content}</div>` : content;
    };
    const config={usePreviewData:false,authenticated:true,csrfToken:'a'.repeat(43),publishableKey:'sb_publishable_market_fixture',deviceId:'00000000-0000-4000-8000-000000000001',requestTimeoutMs: options.holdConfirmation ? 5000 : 1000,writeCooldownMs:0,apiCall:async context=>{
      if(context.endpointKey==='marketAsset') {
        if (options.holdDetail) await new Promise(resolve => { globalThis.marketTest.releaseDetail = resolve; });
        return {ok:true,asset:fixture.listedBusiness(),tickIndex:1,history:[]};
      }
      calls.push({key:context.idempotencyKey,request:resolvePlayerBackendRequest({...context,payload:{...context.payload,idempotencyKey:context.idempotencyKey}})});
      const action=context.payload.action;
      if (heldConfirmation && action !== "create_buy_quote") await heldConfirmation;
      if(action!=='create_buy_quote' && options.uncertain && ++attempt===1)throw new ApiRequestError('Fixture response lost',{code:'REQUEST_TIMEOUT'});
      if(options.confirmationDenied && action!=='create_buy_quote')throw new ApiRequestError('Internal description',{
        code:options.confirmationCode || 'stale_stock_price',status:409,requestId:'ptr_market_review_fixture'
      });
      if(options.confirmationMissingReceipt && action!=='create_buy_quote')return {ok:true};
      if(options.denied)throw new ApiRequestError('There are not enough common shares available on the Market.',{code:'insufficient_shares',status:409});
      return fixture.tradeResponse(action,context.payload.quantity||1);
    }};
    const terminal={getState:()=>state,requestRender:render,showToast:message=>toasts.push(message),navigate:route=>{state.route=route;render();},refreshResources:async()=>{
      if(options.refreshFailure)throw new Error('Fixture refresh failed');
    if (options.portfolioFailure) {
      state.data.resourceStatus.portfolio = {state: "unavailable", status: 503};
      render();
      return {errors: {portfolio: {status: 503}}};
    }
      state.data.portfolio.holdings[0].quantity=21;state.data.portfolio.holdings[0].marketValue=52.5;render();return{errors:{}};
    }};
    if (options.recovery) {
      const { createResourceFreshnessCoordinator } = await import('/src/api/resource-freshness-coordinator.js');
      terminal.freshness = createResourceFreshnessCoordinator();
      const { installPlayerRecoveryController, installPlayerRecoveryInstrumentation } =
        await import('/src/recovery/player-recovery-controller.js');
      terminal.refresh = terminal.refreshResources;
      installPlayerRecoveryInstrumentation();
      installPlayerRecoveryController({ mount: host, terminal, config });
    }
    render();const flow=installMarketOrderFlow({mount:host,terminal,config});globalThis.marketTest={state,calls,toasts,flow,render,terminal,config,releaseConfirmation};
  },options);
}
test('listed common shares show exact closed financials, authoritative positions and whole-share tickets',async({page})=>{
  await mount(page);
  await expect(page.locator('[data-business-share-facts]')).toContainText('1000.123456789123456789');
  await expect(page.locator('[data-business-share-facts]')).toContainText('Closed period 1');
  await expect(page.locator('.player-terminal-position-strip')).toContainText('20 shares');
  await expect(page.locator('[data-player-form="market-buy"] [name="quantity"]')).toHaveAttribute('step','1');
  await expect(page.locator('[data-player-form="market-sell"] [name="quantity"]')).toHaveAttribute('step','1');
  await page.evaluate(()=>marketTest.terminal.navigate('portfolio'));
  await expect(page.locator('[data-page="portfolio"]')).toContainText('NRC 50');
  await expect(page.locator('[data-page="portfolio"]')).toContainText('20');
  await expect(page.locator('[data-page="portfolio"]')).not.toContainText('NET WORTH');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});
test('common-share purchase reviews by keyboard and preserves uncertain retry and committed success',async({page})=>{
  await mount(page,{uncertain:true,refreshFailure:true});
  await page.getByRole('button',{name:'Get a buy quote'}).focus();await page.keyboard.press('Enter');
  const dialog=page.locator('[data-player-market-order-dialog]');await expect(dialog).toContainText('NRC 2.5');
  const payment = dialog.locator(".player-terminal-connector-status").filter({ hasText: "Payment breakdown" });
  await expect(payment.getByText("NRC Checking", { exact: true })).toBeVisible();
  await expect(payment).not.toContainText(/bac_[a-f0-9]{32}/u);
  const support = dialog.locator("details").filter({ hasText: "Support details" });
  await expect(support.getByText(/^sbq_[a-f0-9]{32}$/u)).toBeHidden();
  await expect(support.getByText(/^bac_[a-f0-9]{32}$/u)).toBeHidden();
  await expect(support.getByText("Price tick", { exact: true })).toBeHidden();
  await support.locator("summary").press("Enter");
  await expect(support.getByText(/^sbq_[a-f0-9]{32}$/u)).toBeVisible();
  await expect(support.getByText(/^bac_[a-f0-9]{32}$/u)).toBeVisible();
  await expect(support.getByText("Price tick", { exact: true })).toBeVisible();
  await support.locator("summary").press("Enter");
  await dialog.getByRole('button',{name:'Confirm purchase'}).click();await expect(dialog.locator('[role="alert"]')).toContainText('We couldn’t confirm this trade. Check your holdings and checking activity before placing another order.');
  await dialog.getByRole('button',{name:'Retry same order'}).click();await expect(dialog).toContainText('Trade complete');
  await expect(dialog).toContainText('Refresh Market data to update your balances and holdings');
  const calls=await page.evaluate(()=>marketTest.calls);expect(calls).toHaveLength(3);expect(calls[1].key).toBe(calls[2].key);
  expect(calls[1].request.payload.quoteKey).toMatch(/^sbq_/);expect(JSON.stringify(calls)).not.toMatch(/gameSessionId|playerId|stockAssetId/);
});
test("Market distinguishes a changed price from a trade with no confirmed receipt", async ({ page }, testInfo) => {
  await page.setViewportSize(testInfo.project.name.includes("mobile")
    ? { width: 320, height: 568 } : { width: 1024, height: 540 });
  for (const scenario of [
    { fixture: { confirmationDenied: true }, status: "Order declined", text: "The price changed. Close this review and check the new price." },
    { fixture: { confirmationMissingReceipt: true }, status: "Trade unconfirmed", text: "We couldn’t confirm this trade. Check your holdings and checking activity before placing another order." },
  ]) {
    for (const review of [
      { opener: "Get a buy quote", confirm: "Confirm purchase", guidance: "Check the price, payment", actions: ["create_buy_quote", "settle_buy_quote"] },
      { opener: "Review sale", confirm: "Confirm sale", guidance: "Sale proceeds go to your NRC checking account.", actions: ["settle_sell"] },
    ]) {
      await mount(page, { ...scenario.fixture, holdConfirmation: true, recovery: true });
      const opener = page.getByRole("button", { name: review.opener, exact: true });
      await opener.press("Enter");
      const dialog = page.getByRole("dialog");
      const heading = dialog.getByRole("heading");
      const confirm = dialog.getByRole("button", { name: review.confirm, exact: true });
      await expect(dialog).toContainText(review.guidance);
      await confirm.press("Enter");
      await expect(dialog.locator("[data-player-market-order-confirm]")).toHaveAttribute("aria-busy", "true");
      await expect(dialog.getByRole("region")).toBeFocused();
      await page.keyboard.press("Tab");
      expect(await dialog.evaluate(node => node.contains(document.activeElement))).toBe(true);
      await page.evaluate(() => marketTest.releaseConfirmation());
      await expect(dialog.getByText(scenario.status, { exact: true })).toBeVisible();
      const reason = dialog.getByRole("alert");
      await expect(reason).toHaveText(scenario.text);
      await expect.poll(() => reason.evaluate((message) => {
        const dialog = message.closest('[role="dialog"]');
        const body = message.closest(".player-terminal-modal-body");
        const top = dialog.querySelector("h3").getBoundingClientRect().top;
        const viewport = body.getBoundingClientRect();
        const reason = message.getBoundingClientRect();
        return body.scrollTop === 0 && top >= 0 && reason.top >= viewport.top
          && reason.bottom <= viewport.bottom && reason.bottom <= window.innerHeight;
      })).toBe(true);
      await expect(reason).toBeFocused();
      await expect(heading).toBeVisible();
      await expect(dialog).not.toContainText(review.guidance);
      await expect(dialog.getByRole("button", { name: "Retry same order", exact: true })).toHaveCount(0);
      await expect(confirm).toBeDisabled();
      if (scenario.fixture.confirmationDenied) {
        await expect(page.locator("[data-player-recovery-region]")).toHaveCount(0);
        const support = dialog.locator("details").filter({ hasText: "Request reference" });
        const reference = support.getByText("ptr_market_review_fixture", { exact: true });
        await expect(support.locator("summary strong")).toHaveText("Support details");
        await expect(reference).toBeHidden();
        await support.locator("summary").press("Enter");
        await expect(reference).toBeVisible();
        await reason.focus();
      }
      await page.keyboard.press("Tab");
      await expect(dialog.getByRole("button", { name: "Close", exact: true })).toBeFocused();
      await page.keyboard.press("Escape");
      await expect(dialog).toHaveCount(0);
      await expect(opener).toBeFocused();
      expect(await page.evaluate(() => marketTest.calls.map(({ request }) => request.payload.action))).toEqual(review.actions);
    }
  }
});
test("a rejected Market retry leaves the original trade unconfirmed", async ({ page }) => {
  await mount(page, { uncertain: true, confirmationDenied: true, recovery: true });
  await page.getByRole("button", { name: "Review sale", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Confirm sale", exact: true }).click();
  const notice = page.locator("[data-player-recovery-region]");
  await expect(dialog.getByRole("alert")).toBeFocused();
  await expect(notice).toHaveCount(0);
  await dialog.getByRole("button", { name: "Retry same order", exact: true }).click();
  await expect(dialog.getByRole("button", { name: "Retry same order", exact: true })).toHaveCount(0);
  await expect(notice).toHaveCount(0);
  await expect(dialog.getByText("Trade unconfirmed", { exact: true })).toBeVisible();
  await expect(dialog.getByRole("alert")).toContainText("Check your holdings and checking activity");
  await page.keyboard.press("Escape");
  await expect(notice).toHaveAttribute("data-recovery-kind", "ambiguous_write");
  await expect(notice).toContainText("Trade unconfirmed");
  await expect(notice).toContainText("Check your holdings and checking activity");
  await expect(notice).not.toContainText(/conflict|ptr_|stale_stock|try again/i);
  for (const size of ["200%", ""]) {
    await page.evaluate(value => { document.documentElement.style.fontSize = value; }, size);
    expect(await notice.evaluate(async element => {
      await document.fonts.ready;
      const region = element.getBoundingClientRect();
      const copy = element.querySelector("p").getBoundingClientRect();
      const actions = [...element.querySelectorAll("button")];
      return region.left >= 0 && region.right <= innerWidth && region.bottom <= innerHeight &&
        element.scrollWidth <= element.clientWidth + 1 && actions.length === 2 && actions.every(action => {
          const box = action.getBoundingClientRect();
          return box.top >= copy.bottom && box.bottom <= region.bottom && box.height >= 44 &&
            action.scrollWidth <= action.clientWidth + 1 && action.scrollHeight <= action.clientHeight + 1;
        });
    })).toBe(true);
  }
  await notice.getByRole("button", { name: "Refresh and check result" }).click();
  await expect(page.locator(".player-terminal-position-strip")).toContainText("21 shares");
  await expect(notice).toContainText("Trade unconfirmed");
  const calls = await page.evaluate(() => marketTest.calls);
  expect(calls.map(({ request }) => request.payload.action)).toEqual(["settle_sell", "settle_sell"]);
  expect(calls[0].key).toBe(calls[1].key);
  await page.getByRole("button", { name: "Get a buy quote", exact: true }).click();
  await expect(dialog.getByRole("button", { name: "Confirm purchase" })).toBeVisible();
  await expect(notice).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(notice).toContainText("Trade unconfirmed");
  await notice.getByRole("button", { name: "Hide notice" }).press("Enter");
  await expect(notice).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Get a buy quote", exact: true })).toBeFocused();
  expect(await page.evaluate(() => marketTest.calls.length)).toBe(3);
});
test("a Market retry cannot become a fresh order after losing its original key", async ({ page }) => {
  await mount(page, { uncertain: true, recovery: true });
  await page.getByRole("button", { name: "Review sale", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Confirm sale", exact: true }).click();
  const retry = dialog.getByRole("button", { name: "Retry same order" });
  await expect(retry).toBeVisible();
  await page.evaluate(() => { marketTest.config.csrfToken = "b".repeat(43); });
  await retry.click();
  await expect(retry).toHaveCount(0);
  await expect(dialog.getByRole("alert")).toContainText("We couldn’t confirm this trade.");
  expect(await page.evaluate(() => marketTest.calls.length)).toBe(1);
});
test("a late lost trade receipt follows navigation only in the submitting session", async ({ page }) => {
  for (const changedSession of [false, true]) {
    await mount(page, { uncertain: true, holdConfirmation: true, recovery: true });
    await page.getByRole("button", { name: "Review sale", exact: true }).click();
    await page.getByRole("button", { name: "Confirm sale", exact: true }).click();
    await expect.poll(() => page.evaluate(() => marketTest.calls.length)).toBe(1);
    await page.evaluate(async changed => {
      const { terminal, releaseConfirmation } = marketTest;
      terminal.navigate("portfolio");
      if (changed) terminal.freshness.reset();
      const finished = new Promise(resolve => window.addEventListener("econovaria:player-operation-state", resolve, { once: true }));
      releaseConfirmation();
      await finished;
      await new Promise(requestAnimationFrame);
    }, changedSession);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    const notice = page.locator("[data-player-recovery-region]");
    if (changedSession) await expect(notice).toHaveCount(0);
    else {
      await expect(notice).toContainText("Trade unconfirmed");
      await page.evaluate(() => window.dispatchEvent(new Event("econovaria:player-session-invalid")));
      await expect(notice).toHaveCount(0);
    }
  }
});
async function minimizeConfirmation(page, { buy = false, retry = false, overlap = false } = {}) {
  await mount(page, { confirmationDenied: true, confirmationCode: buy ? "stale_stock_price" : "stale_stock_tick",
    holdConfirmation: true, recovery: true, uncertain: retry });
  await page.evaluate(() => {
    marketTest.reads = [];
    marketTest.terminal.refreshResources = async keys => {
      marketTest.reads.push(keys);
      if (marketTest.holdRead) await new Promise(resolve => { marketTest.releaseRead = resolve; });
      if (marketTest.failedRead) return { errors: { market: { status: 503 } } };
      return { errors: {}, data: { market: marketTest.state.data.market } };
    };
    marketTest.shellNotices = [];
    const observer = new MutationObserver(records => {
      for (const record of records) for (const node of record.addedNodes) {
        if (node.matches?.("[data-player-recovery-region]")) marketTest.shellNotices.push(node.textContent);
      }
    });
    observer.observe(document.querySelector("#market-mount"), { childList: true, subtree: true });
  });
  if (overlap) await installOverlappingReads(page, overlap === "reconnect");
  await page.getByRole("button", { name: buy ? "Get a buy quote" : "Review sale", exact: true }).press("Enter");
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: buy ? "Confirm purchase" : "Confirm sale", exact: true }).press("Enter");
  await expect(dialog.locator("[data-player-market-order-confirm]")).toHaveAttribute("aria-busy", "true");
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  const status = page.locator("[data-player-market-trade-status]");
  await expect(status).toBeFocused();
  // A pending scroll to the trade button must not take the newly focused status off screen.
  expect(await status.evaluate(node => {
    const { top, bottom } = node.getBoundingClientRect();
    return top >= 0 && bottom <= innerHeight;
  })).toBe(true);
  await expect(status).toBeInViewport({ ratio: 1 });
  await page.evaluate(() => marketTest.releaseConfirmation());
  await expect(status.getByRole("button", { name: "Review outcome" })).toBeVisible();
  return { status, dialog, notice: page.locator("[data-player-recovery-region]") };
}

for (const buy of [false, true]) {
  test(`minimized ${buy ? "buy" : "sale"} hands a first price refusal to Refresh Market only after dismissal`, async ({ page }, testInfo) => {
    const { status, dialog, notice } = await minimizeConfirmation(page, { buy });
    await expect(notice).toHaveCount(0);
    await expect(status.getByRole("status")).toHaveText(buy
      ? "Order declined. The price changed." : "Order declined. The market updated.");
    const bounds = await status.evaluate(async node => {
      const start = node.getBoundingClientRect().top;
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      return [start, node.getBoundingClientRect().top];
    });
    expect(Math.abs(bounds[1] - bounds[0])).toBeLessThanOrEqual(1);
    await expect(status).toBeInViewport({ ratio: 1 });
    await expect(status.getByRole("status")).toBeInViewport({ ratio: 1 });
    await expect(status.getByRole("button", { name: "Review outcome" })).toBeInViewport({ ratio: 1 });
    await page.screenshot({ path: testInfo.outputPath("minimized-decline.png"), scale: "css" });
    await status.getByRole("button", { name: "Review outcome" }).press("Enter");
    await expect(dialog.getByRole("alert")).toBeFocused();
    await expect(dialog.getByText("Order declined", { exact: true })).toBeVisible();
    await expect(dialog.getByRole("button", { name: /retry/i })).toHaveCount(0);
    await expect(dialog.getByRole("button", { name: "Cancel", exact: true })).toHaveCount(0);
    await expect(status).toHaveCount(0);
    expect(await page.evaluate(() => marketTest.shellNotices)).toEqual([]);
    await dialog.getByRole("button", { name: "Close review", exact: true }).press("Enter");
    await expect(notice).toContainText("Check the latest prices before reviewing a new order.");
    await expect(notice).not.toContainText(/Diagnostic:|STALE_STOCK|Status 409|unconfirmed/i);
    const refresh = notice.getByRole("button", { name: "Refresh Market", exact: true });
    await expect(refresh).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath("dismissed-decline.png"), scale: "css" });
    await page.evaluate(() => { marketTest.holdRead = true; });
    await refresh.click();
    await expect(notice.getByRole("button", { name: "Refreshing Market…" })).toBeDisabled();
    await page.evaluate(() => marketTest.releaseRead());
    await expect(notice).toHaveCount(0);
    expect(await page.evaluate(() => marketTest.reads)).toEqual([["market"]]);
    expect(await page.evaluate(() => marketTest.calls.map(({ request }) => request.payload.action)))
      .toEqual(buy ? ["create_buy_quote", "settle_buy_quote"] : ["settle_sell"]);
  });
}

async function installOverlappingReads(page, reconnect) {
  await page.evaluate(async reconnect => {
    // Exercise the actual manual and scheduled readers against a single delayed adapter.
    const [{ PlayerApi }, { createStore }, { createPlayerTerminalLifecycle }, { installPlayerInvalidationController },
      { publishMarketWorkspace }, { subscribeTerminalRender }] = await Promise.all([
      import("/src/api/player-api.js"), import("/src/core/store.js"), import("/src/core/player-terminal-lifecycle.js"),
      import("/src/realtime/player-invalidation-controller.js"), import("/src/features/market/market-quote-publication.js"),
      import("/src/core/terminal-render-subscription.js")
    ]);
    const { state, terminal } = marketTest;
    const mount = document.querySelector("#market-mount");
    const store = createStore({ ...state, status: "ready", ui: {} });
    terminal.getState = store.getState;
    terminal.subscribe = store.subscribe;
    marketTest.transport = [];
    const { installMarketHistoryFlow } = await import("/src/features/market/market-history-flow.js");
    const { listedBusiness } = await import("/tests/fixtures/business-market-fixture.mjs");
    const { ApiRequestError } = await import("/src/api/errors.js");
    let historyReads = 0;
    const config = { ...marketTest.config, apiCall: async ({ endpointKey, method }) => {
      if (reconnect && endpointKey === "marketAsset") {
        const prices = ++historyReads === 1 ? [2, 2.5] : [2, 2.5, 3.5];
        const history = prices.map((price, tickIndex) => ({
          price, priceDecimal: String(price), tickIndex, createdAt: new Date(tickIndex * 60000).toISOString()
        }));
        return { ok: true, tickIndex: history.length - 1, history, asset: { ...listedBusiness(),
          currentPrice: prices.at(-1), currentPriceDecimal: String(prices.at(-1)) } };
      }
      marketTest.transport.push([endpointKey, method]);
      if (marketTest.transport.length === 1 || (reconnect && marketTest.transport.length === 2)) {
        await new Promise(resolve => { marketTest.releaseRead = resolve; });
        marketTest.releaseRead = null;
      }
      if (reconnect && !navigator.onLine) throw new ApiRequestError("Private transport detail", { code: "NETWORK_ERROR" });
      const market = structuredClone(state.data.market);
      market.tickIndex = reconnect ? 2 : 1 + marketTest.transport.length;
      market.assets[0].price = 2.5 + marketTest.transport.length / 2;
      return market;
    }};
    const { freshness } = terminal;
    const api = new PlayerApi(config, { freshness, deferFreshnessSettlement: true });
    const lifecycle = createPlayerTerminalLifecycle({ api, store, config, freshness, mount });
    terminal.refreshResources = keys => {
      marketTest.reads.push(keys);
      return lifecycle.refreshResources(keys);
    };
    subscribeTerminalRender(store, (previous, next) => {
      if (!publishMarketWorkspace(mount, previous, next, config)) throw new Error("Market draft remounted");
    });
    const marketHistory = reconnect ? installMarketHistoryFlow({ mount, terminal, config }) : null;
    installPlayerInvalidationController({ terminal, config, mount, marketHistory, checkIntervalMs: 500 });
  }, reconnect);
}

async function disconnectMarketRefresh(page, context) {
  await page.clock.install();
  const { status, dialog, notice } = await minimizeConfirmation(page, { overlap: "reconnect" });
  const price = page.locator(".player-terminal-selected-price > strong");
  const latest = page.locator("[data-player-market-chart-latest]");
  const line = page.locator(".player-terminal-chart-line");
  const stale = page.locator("[data-player-market-quote-status]");
  const sale = page.locator('[data-player-market-order-form="sell-review"]');
  const quantity = sale.locator('[name="quantity"]');
  const destination = sale.locator('[name="destinationAccountKey"]');
  const checking = await destination.inputValue();
  const opener = sale.getByRole("button", { name: "Review sale", exact: true });
  await status.getByRole("button", { name: "Review outcome" }).press("Enter");
  await expect(dialog.getByRole("alert")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(latest).toHaveText("NRC 2.5");
  const initialPath = await line.getAttribute("d");
  await quantity.fill("3");
  const refresh = notice.getByRole("button", { name: "Refresh Market", exact: true });
  await refresh.press("Enter");
  await expect(notice.getByRole("button", { name: "Refreshing Market…" })).toBeDisabled();
  await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now() + 150)));
  await context.setOffline(true);
  await expect(notice).toContainText("Connection lost");
  await expect(opener).toBeDisabled();
  await page.evaluate(() => marketTest.releaseRead());
  await expect(stale).toContainText("Showing the last loaded quotes");
  await expect(price).toHaveText("NRC 2.5");
  await expect(line).toHaveAttribute("d", initialPath);
  return { notice, refresh, dialog, quantity, destination, checking, opener, price, latest, stale, line, initialPath };
}

test("reconnecting during a Market price refresh keeps the next review and its draft intact", async ({ page, context }, testInfo) => {
  const { notice, refresh, dialog, quantity, destination, checking, opener, price, latest, stale, line, initialPath } =
    await disconnectMarketRefresh(page, context);
  await context.setOffline(false);
  await expect(notice).toContainText("We couldn’t refresh prices. Refresh Market before reviewing a new order.");
  await expect(notice).not.toContainText(/unconfirmed|Private transport detail|NETWORK_ERROR|retry same order/i);
  await expect(refresh).toBeFocused();
  await expect(opener).toBeEnabled();
  await expect(refresh).toBeInViewport({ ratio: 1 });
  await page.screenshot({ path: testInfo.outputPath("market-reconnected.png"), animations: "disabled", scale: "css" });
  await refresh.press("Enter");
  await expect(notice.getByRole("button", { name: "Refreshing Market…" })).toBeDisabled();
  await opener.press("Enter");
  const confirm = dialog.getByRole("button", { name: "Confirm sale", exact: true });
  await confirm.focus();
  await expect(dialog).toContainText("NRC 7.5");
  const review = await dialog.ariaSnapshot();
  await expect(notice).toHaveCount(0);
  await page.evaluate(() => marketTest.releaseRead());
  await expect(stale).toBeHidden();
  await expect(price).toHaveText("NRC 3.5");
  await expect(confirm).toBeFocused();
  await expect(confirm).toBeInViewport({ ratio: 1 });
  await page.screenshot({ path: testInfo.outputPath("market-reconnected-review.png"), animations: "disabled", scale: "css" });
  await expect(notice).toHaveCount(0);
  await page.clock.fastForward(15100);
  await expect(latest).toHaveText("NRC 3.5");
  await expect(line).not.toHaveAttribute("d", initialPath);
  expect(await dialog.ariaSnapshot()).toBe(review);
  await expect(confirm).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(opener).toBeFocused();
  await expect(quantity).toHaveValue("3");
  await expect(destination).toHaveValue(checking);
  await expect(notice).toHaveCount(0);
  expect(await page.evaluate(() => marketTest.transport)).toEqual([["market", "GET"], ["market", "GET"]]);
  expect(await page.evaluate(() => marketTest.reads)).toEqual([["market"], ["market"]]);
  expect(await page.evaluate(() => marketTest.calls.map(({ request }) => request.payload.action))).toEqual(["settle_sell"]);
});

test("reconnecting during a Market price refresh respects moved focus and a successful scheduled read", async ({ page, context }) => {
  const { notice, quantity, opener, price, stale, latest } = await disconnectMarketRefresh(page, context);
  await quantity.fill("4");
  await context.setOffline(false);
  await expect(notice).toContainText("We couldn’t refresh prices.");
  await expect(quantity).toBeFocused();
  await opener.focus();
  await page.clock.runFor(2000);
  await expect.poll(() => page.evaluate(() => Boolean(marketTest.releaseRead))).toBe(true);
  await page.getByRole("button", { name: "Refresh price history" }).press("Enter");
  await expect(latest).toHaveText("NRC 3.5");
  await expect(stale).toBeVisible();
  await expect(notice).toContainText("We couldn’t refresh prices.");
  await opener.focus();
  await page.evaluate(() => marketTest.releaseRead());
  await expect(price).toHaveText("NRC 3.5");
  await expect(stale).toBeHidden();
  await expect(notice).toHaveCount(0);
  await expect(opener).toBeFocused();
  await expect(quantity).toHaveValue("4");
  expect(await page.evaluate(() => marketTest.reads)).toEqual([["market"]]);
  expect(await page.evaluate(() => marketTest.calls.map(({ request }) => request.payload.action))).toEqual(["settle_sell"]);
});

test("reconnecting during a Market price refresh hands focus to the updated price after a scheduled recovery", async ({ page, context }) => {
  const { notice, refresh, price, stale } = await disconnectMarketRefresh(page, context);
  await context.setOffline(false);
  await expect(refresh).toBeFocused();
  await page.clock.runFor(2000);
  await expect.poll(() => page.evaluate(() => Boolean(marketTest.releaseRead))).toBe(true);
  await expect(refresh).toBeFocused();
  await page.evaluate(() => marketTest.releaseRead());
  await expect(price).toHaveText("NRC 3.5");
  await expect(stale).toBeHidden();
  await expect(notice).toHaveCount(0);
  await expect(page.locator("[data-player-market-selected-asset]")).toBeFocused();
  expect(await page.evaluate(() => marketTest.calls.map(({ request }) => request.payload.action))).toEqual(["settle_sell"]);
});

test("overlapping Market refresh and poll preserve a new review and draft on the same ticker", async ({ page }) => {
  const { status, dialog, notice } = await minimizeConfirmation(page, { overlap: true });
  await status.getByRole("button", { name: "Review outcome" }).press("Enter");
  await expect(dialog.getByRole("alert")).toBeFocused();
  await page.keyboard.press("Escape");
  await notice.getByRole("button", { name: "Refresh Market", exact: true }).press("Enter");
  await expect(notice.getByRole("button", { name: "Refreshing Market…" })).toBeDisabled();
  await page.waitForFunction(() => marketTest.releaseRead && marketTest.terminal.getState().live?.status === "updating");
  const sale = page.locator('[data-player-market-order-form="sell-review"]');
  const quantity = sale.locator('[name="quantity"]');
  const destination = sale.locator('[name="destinationAccountKey"]');
  const checking = await destination.inputValue();
  const opener = sale.getByRole("button", { name: "Review sale", exact: true });
  await quantity.fill("3");
  await opener.press("Enter");
  const confirm = dialog.getByRole("button", { name: "Confirm sale", exact: true });
  await confirm.focus();
  await expect(dialog).toContainText("NRC 7.5");
  const original = await dialog.elementHandle();
  const review = await dialog.ariaSnapshot();
  await expect(notice).toHaveCount(0);
  expect(await page.evaluate(() => marketTest.transport)).toEqual([["market", "GET"]]);
  await page.evaluate(() => marketTest.releaseRead());
  await expect(page.locator(".player-terminal-selected-price > strong")).toHaveText("NRC 3");
  await expect(confirm).toBeFocused();
  expect(await original.evaluate(node => node.isConnected)).toBe(true);
  expect(await dialog.ariaSnapshot()).toBe(review);
  await expect(notice).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(opener).toBeFocused();
  // The poll deferred behind the open review can publish its next tick on dismissal.
  await expect(page.locator(".player-terminal-selected-price > strong")).toHaveText("NRC 3.5");
  await expect(opener).toBeFocused();
  await expect(quantity).toHaveValue("3");
  await expect(destination).toHaveValue(checking);
  await expect(notice).toHaveCount(0);
  expect(await page.evaluate(() => marketTest.transport)).toEqual([["market", "GET"], ["market", "GET"]]);
  expect(await page.evaluate(() => marketTest.reads)).toEqual([["market"]]);
  expect(await page.evaluate(() => marketTest.calls.map(({ request }) => request.payload.action))).toEqual(["settle_sell"]);
});

test("a minimized uncertain trade stays unconfirmed after a refused retry", async ({ page }) => {
  const { status, dialog, notice } = await minimizeConfirmation(page, { retry: true });
  await expect(status.getByRole("status")).toContainText("We couldn’t confirm this trade.");
  await status.getByRole("button", { name: "Review outcome" }).click();
  await dialog.getByRole("button", { name: "Retry same order" }).click();
  await expect(dialog.getByRole("button", { name: "Retry same order" })).toHaveCount(0);
  await expect(dialog.getByRole("alert")).toBeFocused();
  expect(await page.evaluate(() => marketTest.shellNotices)).toEqual([]);
  await page.keyboard.press("Escape");
  await expect(notice).toContainText("Trade unconfirmed");
  await expect(notice).not.toContainText(/Order declined|Refresh Market/);
  const keys = await page.evaluate(() => marketTest.calls.map(call => call.key));
  expect(keys).toHaveLength(2);
  expect(keys[0]).toBeTruthy();
  expect(keys[1]).toBe(keys[0]);
});

test("a Market refresh after a decline preserves failed reads and retires at navigation", async ({ page }) => {
  const { status, dialog } = await minimizeConfirmation(page);
  await status.getByRole("button", { name: "Review outcome" }).click();
  await expect(dialog.getByRole("alert")).toBeFocused();
  await page.keyboard.press("Escape");
  const notice = page.locator("[data-player-recovery-region]");
  await page.evaluate(() => { marketTest.failedRead = true; });
  const refresh = notice.getByRole("button", { name: "Refresh Market" });
  await refresh.press("Enter");
  await expect(notice).toContainText("We couldn’t refresh prices.");
  await expect(refresh).toBeFocused();
  await page.evaluate(() => { marketTest.holdRead = true; });
  await refresh.press("Enter");
  await page.waitForFunction(() => Boolean(marketTest.releaseRead));
  await page.evaluate(() => marketTest.terminal.navigate("portfolio"));
  await expect(notice).toHaveCount(0);
  await page.evaluate(() => { marketTest.releaseRead(); marketTest.terminal.navigate("market"); });
  await expect(notice).toHaveCount(0);
  expect(await page.evaluate(() => marketTest.reads)).toEqual([["market"], ["market"]]);
  expect(await page.evaluate(() => marketTest.calls.map(({ request }) => request.payload.action))).toEqual(["settle_sell"]);
});
test("a first price refusal cannot appear after the submitting session is retired", async ({ page }) => {
  await mount(page, { confirmationDenied: true, holdConfirmation: true, recovery: true });
  await page.getByRole("button", { name: "Review sale", exact: true }).press("Enter");
  await page.getByRole("button", { name: "Confirm sale", exact: true }).press("Enter");
  await expect.poll(() => page.evaluate(() => marketTest.calls.length)).toBe(1);
  await page.keyboard.press("Escape");
  await page.evaluate(async () => {
    const { terminal, render, releaseConfirmation } = marketTest;
    const completed = new Promise(resolve => window.addEventListener("econovaria:player-operation-state", resolve, { once: true }));
    terminal.freshness.reset();
    render();
    releaseConfirmation();
    await completed;
    await new Promise(requestAnimationFrame);
  });
  await expect(page.locator("[data-player-recovery-region], [data-player-market-trade-status], [role=dialog]")).toHaveCount(0);
  expect(await page.evaluate(() => marketTest.calls.length)).toBe(1);
});
test("short Market reviews keep scrolling and footer actions in the keyboard sequence", async ({page}) => {
  await page.setViewportSize({width: 320, height: 568});
  await mount(page);
  for (const review of [
    {opener: "Get a buy quote", details: "Buy quote details", confirmation: "Confirm purchase", tail: "Payment breakdown"},
    {opener: "Review sale", details: "Sale review details", confirmation: "Confirm sale", tail: "EXPECTED PRICE PER SHARE"},
  ]) {
    const opener = page.getByRole("button", {name: review.opener, exact: true});
    await opener.focus();
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog");
    const close = dialog.getByRole("button", {name: "Close", exact: true});
    const details = dialog.getByRole("region", {name: review.details, exact: true});
    const cancel = dialog.getByRole("button", {name: "Cancel", exact: true});
    const confirm = dialog.getByRole("button", {name: review.confirmation, exact: true});
    await expect(close).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(details).toBeFocused();
    await page.keyboard.press("End");
    await expect.poll(() => details.getByText(review.tail, {exact: true}).evaluate((element) => {
      const area = element.closest(".player-terminal-modal-body");
      const viewport = area.getBoundingClientRect();
      const item = element.getBoundingClientRect();
      return area.scrollTop > 0 && item.top >= viewport.top && item.bottom <= viewport.bottom;
    })).toBe(true);
    const support = details.locator("summary").filter({ hasText: "Support details" });
    await page.keyboard.press("Tab");
    await expect(support).toBeFocused();
    await page.keyboard.press("Space");
    await expect(details.getByText("Account reference", { exact: true })).toBeVisible();
    await page.keyboard.press("Space");
    await page.keyboard.press("Tab");
    await expect(cancel).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(confirm).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(close).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await expect(confirm).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(opener).toBeFocused();
  }
  expect(await page.evaluate(() => marketTest.calls.map(({request}) => request.payload.action))).toEqual(["create_buy_quote"]);
});
test("keyboard scrolling at the end of a short buy review keeps the Market page in place", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 540 });
  await mount(page);
  const opener = page.getByRole("button", { name: "Get a buy quote", exact: true });
  await opener.press("Enter");
  const dialog = page.getByRole("dialog");
  const details = dialog.getByRole("region", { name: "Buy quote details", exact: true });
  await expect(dialog.getByRole("button", { name: "Close", exact: true })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(details).toBeFocused();
  await page.evaluate(async () => {
    await document.fonts.ready;
    const middle = (document.documentElement.scrollHeight - window.innerHeight) / 2;
    window.scrollTo({ top: middle, behavior: "instant" });
    await new Promise(requestAnimationFrame);
  });
  const marketOffset = await page.evaluate(() => window.scrollY);
  expect(marketOffset).toBeGreaterThan(0);

  await page.keyboard.press("PageDown");
  await expect.poll(() => details.evaluate((node) => node.scrollTop)).toBeGreaterThan(0);
  await page.keyboard.press("End");
  await expect.poll(() => details.evaluate((node) => (
    node.scrollHeight - node.clientHeight - node.scrollTop
  ))).toBeLessThanOrEqual(1);
  await page.keyboard.press("End");
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  expect(await page.evaluate(() => window.scrollY)).toBe(marketOffset);
  await expect(details).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(opener).toBeFocused();
  expect(await page.evaluate(() => window.scrollY)).toBe(marketOffset);
  expect(await page.evaluate(() => marketTest.calls.map(({request}) => request.payload.action))).toEqual(["create_buy_quote"]);
});
test("common-share sale keeps keyboard focus in the review until its Checking receipt", async ({ page }) => {
  await mount(page, { refreshFailure: true, holdConfirmation: true });
  const opener = page.getByRole("button", { name: "Review sale", exact: true });
  await opener.press("Enter");
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("NRC");
  await dialog.getByRole("button", { name: "Confirm sale", exact: true }).press("Enter");
  await expect(dialog.locator("[data-player-market-order-confirm]")).toHaveAttribute("aria-busy", "true");
  const details = dialog.getByRole("region", { name: "Sale review details", exact: true });
  await expect(details).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(dialog.locator("summary").filter({ hasText: "Support details" })).toBeFocused();
  await page.evaluate(() => marketTest.releaseConfirmation());
  await expect(dialog).toContainText("Trade complete");
  await expect(dialog.getByRole("button", { name: "Close", exact: true })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(opener).toBeFocused();
  const calls = await page.evaluate(() => marketTest.calls);
  expect(calls).toHaveLength(1);
  expect(calls[0].request.payload.destinationAccountKey).toMatch(/^bac_/);
  await expect(page.locator("body")).not.toContainText(/00000000-0000-4000/);
});
test('fractional or unavailable common-share tickets cannot settle and Portfolio labels stale positions',async({page})=>{
  await mount(page);
  const buy = page.locator('[data-player-form="market-buy"]');
  const quantity = buy.locator('[name="quantity"]');
  await quantity.evaluate(field => {
    const help = Object.assign(document.createElement('span'), { id: 'quantity-help', textContent: 'Enter the purchase quantity.' });
    field.after(help);
    field.setAttribute('aria-describedby', help.id);
  });
  await quantity.fill('0.5');
  await buy.evaluate(form => form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
  const error = buy.getByRole('alert');
  await expect(error).toContainText('whole shares');
  await expect(quantity).toBeFocused();
  await expect(quantity).toHaveAttribute('aria-invalid', 'true');
  await expect(quantity).toHaveAttribute('aria-describedby', `quantity-help ${await error.getAttribute('id')}`);
  expect(await page.evaluate(() => marketTest.calls.length)).toBe(0);
  await quantity.fill('1');
  await expect(error).toHaveCount(0);
  await expect(quantity).not.toHaveAttribute('aria-invalid', 'true');
  await expect(quantity).toHaveAttribute('aria-describedby', 'quantity-help');
  const account = buy.locator('[name="sourceAccountKey1"]');
  await account.selectOption('');
  await buy.evaluate(form => form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
  await expect(error).toBeVisible();
  await expect(account).toBeFocused();
  await expect(account).toHaveAttribute('aria-invalid', 'true');
  await expect(account).toHaveAttribute('aria-describedby', await error.getAttribute('id'));
  expect(await page.evaluate(() => marketTest.calls.length)).toBe(0);
  await mount(page,{unavailable:true});await expect(page.getByRole('button',{name:'Get a buy quote'})).toBeDisabled();
  await expect(page.getByRole('button',{name:'Review sale'})).toBeDisabled();
  await expect(page.getByText('We couldn’t load your checking accounts. Refresh Market data before trading.')).toBeVisible();
  await expect(page.getByText('You need an eligible checking account to trade.')).toHaveCount(0);
  await mount(page,{emptyAccounts:true});
  await expect(page.getByText('You need an eligible checking account to trade.')).toBeVisible();
  await expect(page.getByText('We couldn’t load your checking accounts. Refresh Market data before trading.')).toHaveCount(0);
  await expect(page.getByRole('button',{name:'Get a buy quote'})).toBeDisabled();
  await expect(page.getByRole('button',{name:'Review sale'})).toBeDisabled();
  await mount(page,{portfolio:true,stale:true});await expect(page.locator('[data-page="portfolio"]')).toContainText('last loaded amounts');
});
for (const [side, opener, action] of [
  ["buy", "Get a buy quote", "Confirm purchase"],
  ["sell", "Review sale", "Confirm sale"],
]) {
  test(`closing a submitted ${side} preserves its result without reopening the review`, async ({ page }, testInfo) => {
    await mount(page, { holdConfirmation: true, refreshFailure: side === "sell" });
    await page.getByRole("button", { name: opener, exact: true }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("button", { name: action }).press("Enter");
    await expect(dialog.locator("[data-player-market-order-confirm]")).toHaveAttribute("aria-busy", "true");
    if (side === "buy") await page.keyboard.press("Escape");
    else await dialog.locator("footer [data-player-market-order-close]").click();
    await expect(dialog).toHaveCount(0);
    await page.evaluate(() => marketTest.releaseConfirmation());
    const status = page.locator("[data-player-market-trade-status]");
    await expect(status.getByRole("status")).toContainText("Trade complete");
    await expect(dialog).toHaveCount(0);
    if (side === "sell") await expect(status).toContainText("Refresh Market data");
    else await expect(page.locator(".player-terminal-position-strip")).toContainText("21 shares");
    await status.scrollIntoViewIfNeeded();
    await page.screenshot({ path: testInfo.outputPath(`closed-${side}.png`), scale: "css" });
    await status.getByRole("button", { name: "View receipt" }).press("Enter");
    await expect(dialog.getByText("Trade complete", { exact: true })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(status).toHaveCount(0);
    await expect(page.getByRole("button", {name: opener, exact: true})).toBeFocused();
    expect(await page.evaluate(() => marketTest.calls.map(({request}) => request.payload.action)))
      .toEqual(side === "sell" ? ["settle_sell"] : ["create_buy_quote", "settle_buy_quote"]);
  });
}

test("closing a submitted sale preserves the original retry after an uncertain reply", async ({ page }) => {
  await mount(page, { holdConfirmation: true, uncertain: true, recovery: true });
  await page.getByRole("button", { name: "Review sale", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Confirm sale" }).click();
  await expect(dialog.getByRole("status")).toContainText("Closing this review won’t cancel your order.");
  await expect(dialog.getByRole("button", { name: "Cancel" })).toHaveCount(0);
  await dialog.getByRole("button", { name: "Close review" }).click();
  const status = page.locator("[data-player-market-trade-status]");
  await expect(status).toBeFocused();
  await expect(status.getByRole("status")).toContainText("Awaiting confirmation");
  await page.evaluate(() => marketTest.releaseConfirmation());
  await expect(status.getByRole("status")).toContainText("We couldn’t confirm this trade.");
  await expect(page.locator("[data-player-recovery-region]")).toHaveCount(0);
  await page.getByRole("button", { name: "Review sale", exact: true }).click();
  await expect(status.getByRole("button", { name: "Review outcome" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(dialog.getByRole("alert")).toBeFocused();
  await dialog.getByRole("button", { name: "Retry same order" }).click();
  await expect(dialog.getByText("Trade complete", { exact: true })).toBeVisible();
  const calls = await page.evaluate(() => marketTest.calls);
  expect(calls).toHaveLength(2);
  expect(calls[0].key).toBeTruthy();
  expect(calls[1]).toEqual(calls[0]);
  await expect(dialog.getByRole("button", { name: "Close", exact: true })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(page.locator("[data-player-recovery-region]")).toHaveCount(0);
});

test("a partial Portfolio refresh keeps the receipt and prevents another sale from cached shares", async ({ page }) => {
  await mount(page, { portfolioFailure: true });
  const sell = page.getByRole("button", { name: "Review sale", exact: true });
  await sell.click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Confirm sale" }).click();
  await expect(dialog.getByText("Trade complete", { exact: true })).toBeVisible();
  await expect(dialog).toContainText("Refresh Market data to update your balances and holdings");
  await dialog.getByRole("button", { name: "Close receipt" }).click();
  await expect(sell).toBeDisabled();
  await expect(page.locator(".player-terminal-order-ticket")).toContainText("Refresh Market data before selling");
  const form = page.locator('[data-player-market-order-form="sell-review"]');
  await form.locator('[name="quantity"]').dispatchEvent("input");
  await expect(sell).toBeDisabled();
  await form.dispatchEvent("submit");
  await expect(dialog).toHaveCount(0);
  expect(await page.evaluate(() => marketTest.calls.length)).toBe(1);
});

for (const opener of ["Get a buy quote", "Review sale"]) {
  test(`${opener} ignores a late price read after navigating away`, async ({ page }) => {
    await mount(page, { holdDetail: true });
    await page.getByRole("button", { name: opener, exact: true }).click();
    await page.waitForFunction(() => Boolean(marketTest.releaseDetail));
    await page.evaluate(async () => {
      marketTest.terminal.navigate("portfolio");
      marketTest.releaseDetail();
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    });
    await expect(page.locator('[data-page="portfolio"]')).toBeVisible();
    expect(await page.evaluate(() => marketTest.calls)).toEqual([]);
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });
}
