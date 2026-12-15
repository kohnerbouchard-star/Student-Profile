import { test, expect } from '@playwright/test';
async function mount(page, deferPostRefresh = false, { side = 'sell', single = false } = {}) {
  const styles = single
    ? [...(await (await page.request.get('/index.html')).text()).matchAll(/<link rel="stylesheet" href="\.\/(css\/[^"]+)"/gu)]
      .map(([, href]) => `<link rel="stylesheet" href="/${href}">`).join('')
    : '';
  if (single) expect(styles).toContain('player-terminal-finance-v2.css');
  const viewport = single ? '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">' : '';
  await page.route('**/receipt-fixture', route => route.fulfill({contentType:'text/html',body:`<!doctype html>${viewport}${styles}<div id="playerTerminal"></div>`}));
  await page.goto('/receipt-fixture#market');
  await page.evaluate(async({deferPostRefresh, side, single})=>{
    const [{createPlayerTerminal},{installMarketOrderFlow},{PlayerApi},fixture]=await Promise.all([
      import('/src/app.js'),import('/src/features/market/market-order-flow.js'),import('/src/api/player-api.js'),import('/tests/fixtures/business-market-fixture.mjs')]);
    const data=fixture.businessMarketData(),events=[];let mutations=0,releaseLate,releasePost;
    if (single) {
      const { attachPortfolioHoldings } = await import('/src/api/portfolio-market-holdings.js');
      const [holding] = data.portfolio.holdings;
      data.portfolio = attachPortfolioHoldings(data.portfolio, { holdings: side === 'sell' ? [{ ...holding, quantity: 2 }] : [] });
    }
    PlayerApi.prototype.bootstrap=async function(){return this.freshness.track(structuredClone(data),this.freshness.capture([]));};
    PlayerApi.prototype.loadRoute=async function(){return this.freshness.track({data:{market:data.market,portfolio:data.portfolio,bankingFx:data.bankingFx},errors:{}},this.freshness.capture(['market']));};
    PlayerApi.prototype.refreshResources=async function(keys){
      const ticket=this.freshness.capture(keys);
      if(keys.includes('notifications')){events.push('late-read-start');await new Promise(r=>releaseLate=r);events.push('late-read-resolved');}
      else { events.push('post-settlement-refresh'); if(deferPostRefresh) await new Promise(r=>releasePost=r); }
      const updated = {};
      if (keys.includes("portfolio")) {
        updated.portfolio = structuredClone(data.portfolio);
        updated.portfolio.holdings = [{ ...fixture.businessMarketData().portfolio.holdings[0], quantity: single ? 1 : 19 }];
        updated.resourceStatus = { portfolio: { state: "ready" } };
      }
      return this.freshness.track({ data: updated, errors: {} }, ticket);
    };
    const mount=document.getElementById('playerTerminal');
    const terminal=createPlayerTerminal({mount,config:{usePreviewData:true,environment:'development',capabilities:data.capabilities}});
    await new Promise(r=>setTimeout(r,0));
    const config={usePreviewData:false,authenticated:true,csrfToken:'a'.repeat(43),publishableKey:'sb_publishable_market_fixture',deviceId:'00000000-0000-4000-8000-000000000001',requestTimeoutMs:1000,writeCooldownMs:0,apiCall:async context=>{
      if(context.endpointKey==='marketAsset')return {ok:true,asset:fixture.listedBusiness(),tickIndex:1,history:[]};
      const { action, quantity } = context.payload;
      if (side === 'buy' && action === 'create_buy_quote') return fixture.tradeResponse(action, quantity);
      if (action !== (side === 'buy' ? 'settle_buy_quote' : 'settle_sell')) throw new Error('Unexpected mutation ' + action);
      mutations++;
      events.push('accepted-synthetic-settlement');
      const result = fixture.tradeResponse(action, quantity || 1);
      if (single) result.settlement.holdingQuantityAfter = 1;
      return result;
    }};
    let subscriptions=0; const subscribe=terminal.subscribe; terminal.subscribe=(fn)=>{subscriptions++;const off=subscribe(fn);return()=>{subscriptions--;off();};};
    const flow=installMarketOrderFlow({mount,terminal,config});
    const observer=new MutationObserver(records=>{for(const record of records)for(const node of record.removedNodes)if(node.nodeType===1&&(node.matches?.('[data-player-market-order-dialog]')||node.querySelector?.('[data-player-market-order-dialog]')))events.push('dialog-node-removed');});observer.observe(mount,{childList:true});
    const pending=terminal.refreshResources(['notifications']);
    globalThis.probe={terminal,flow,events,observer,pending,release:()=>releaseLate?.(),releasePost:()=>releasePost?.(),count:()=>mutations,subscriptions:()=>subscriptions,recreate:()=>installMarketOrderFlow({mount,terminal,config})};
  }, { deferPostRefresh, side, single });
  const form = side === 'buy' ? 'buy-quote' : 'sell-review';
  const review = page.locator(`form[data-player-market-order-form="${form}"] button[type="submit"]`);
  if (single) {
    // The order form can be below the fold with the mobile navigation fixed over it.
    await review.evaluate(button => button.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await expect(review).toBeInViewport({ ratio: 1 });
    const delivery = await review.evaluateHandle(button => {
      const events = [];
      document.addEventListener('click', event => {
        const hit = document.elementFromPoint(event.clientX, event.clientY);
        events.push(event.isTrusted && event.detail > 0 && button.contains(event.target) && button.contains(hit)
          ? 'review' : 'missed');
      }, { capture: true, once: true });
      document.addEventListener('submit', event => {
        events.push(event.isTrusted && event.submitter === button ? 'submit' : 'unexpected submit');
      }, { capture: true });
      return events;
    });
    await review.click();
    expect(await delivery.jsonValue()).toEqual(['review', 'submit']);
    expect(await page.evaluate(() => probe.count())).toBe(0);
  } else await review.click();
  if (single && side === 'sell') {
    await expect(page.getByRole('region', { name: 'Sale review details' })).toContainText('Sale proceeds go to your NRC checking account. This sale does not convert currencies.');
  }
  await page.locator('[data-player-market-order-confirm]').click();
  if (!deferPostRefresh) await expect(page.locator('[data-player-market-order-dialog]').getByText('Trade complete', { exact: true })).toBeVisible();
}

for (const side of ['buy', 'sell']) {
  test(`a completed Market ${side} names one resulting share in the mounted receipt`, async ({ page }, testInfo) => {
    await mount(page, false, { side, single: true });
    const receipt = page.getByRole('region', { name: 'Receipt details' });
    const holding = receipt.getByText('1 share', { exact: true });
    await holding.scrollIntoViewIfNeeded();
    await expect(holding).toBeInViewport({ ratio: 1 });
    await expect(receipt.getByText('1 shares', { exact: true })).toHaveCount(0);
    expect(await page.evaluate(() => probe.count())).toBe(1);
    const width = page.viewportSize().width;
    expect(await page.evaluate(() => [innerWidth, document.documentElement.scrollWidth])).toEqual([width, width]);
    await page.screenshot({ path: testInfo.outputPath('single-share-receipt.png'), animations: 'disabled' });
  });
}
test('accepted receipt survives late and repeated real terminal renders with focus and one mutation', async({page})=>{
  await mount(page);
  const close=page.getByRole('button',{name:'Close receipt',exact:true});
  await close.focus();
  await page.evaluate(async()=>{probe.release();await probe.pending;});
  await expect(close).toBeFocused();
  for(let i=0;i<3;i++)await page.evaluate(()=>probe.terminal.refreshResources(['market']));
  await expect(close).toBeFocused();
  await expect(page.locator('[data-player-market-order-dialog]')).toHaveCount(1);
  expect(await page.locator('.player-terminal-app-root').evaluate(el=>el.inert)).toBe(true);
  expect(await page.evaluate(()=>probe.count())).toBe(1);
  await close.click();
  await expect(page.locator('form[data-player-market-order-form="sell-review"] button[type="submit"]')).toBeFocused();
  await page.evaluate(()=>probe.terminal.refreshResources(['market']));
  await expect(page.locator('[data-player-market-order-dialog]')).toHaveCount(0);
  expect(await page.locator('.player-terminal-app-root').evaluate(el=>el.inert)).toBe(false);
});
test('destroy/recreate unsubscribes and cannot resurrect the old receipt',async({page})=>{
  await mount(page);
  expect(await page.evaluate(()=>probe.subscriptions())).toBe(1);
  await page.evaluate(async()=>{probe.flow.destroy();probe.flow=probe.recreate();probe.release();await probe.pending;});
  expect(await page.evaluate(()=>probe.subscriptions())).toBe(1);
  await expect(page.locator('[data-player-market-order-dialog]')).toHaveCount(0);
  await page.evaluate(()=>probe.terminal.refreshResources(['market']));
  expect(await page.evaluate(()=>probe.count())).toBe(1);
  await page.evaluate(()=>probe.flow.destroy());
  expect(await page.evaluate(()=>probe.subscriptions())).toBe(0);
});
test('navigation retires the accepted receipt before a delayed refresh',async({page})=>{
  await mount(page);
  await page.evaluate(()=>probe.terminal.navigate('portfolio'));
  await expect(page).toHaveURL(/#portfolio$/);
  await page.evaluate(async()=>{probe.release();await probe.pending;});
  await expect(page.locator('[data-player-market-order-dialog]')).toHaveCount(0);
  expect(await page.evaluate(()=>probe.count())).toBe(1);
});
test('destroy during accepted settlement refresh cannot resurrect a receipt',async({page})=>{
  await mount(page,true);
  await page.waitForFunction(()=>probe.events.includes('post-settlement-refresh'));
  await page.evaluate(async()=>{probe.flow.destroy();probe.flow=probe.recreate();probe.releasePost();probe.release();await probe.pending;});
  await expect(page.locator('[data-player-market-order-dialog]')).toHaveCount(0);
  expect(await page.evaluate(()=>probe.count())).toBe(1);
  expect(await page.evaluate(()=>probe.subscriptions())).toBe(1);
});
test('away and back during settlement refresh permanently retires the pending receipt',async({page})=>{
  await mount(page,true);
  await page.waitForFunction(()=>probe.events.includes('post-settlement-refresh'));
  await page.evaluate(()=>probe.terminal.navigate('portfolio'));
  await page.waitForFunction(()=>probe.terminal.getState().route==='portfolio');
  await page.evaluate(()=>probe.terminal.navigate('market'));
  await page.waitForFunction(()=>probe.terminal.getState().route==='market');
  await page.evaluate(async()=>{probe.releasePost();probe.release();await probe.pending;});
  await expect(page.locator('[data-player-market-order-dialog]')).toHaveCount(0);
  expect(await page.evaluate(()=>probe.count())).toBe(1);
  await page.evaluate(()=>probe.terminal.requestRender());
  await expect(page.locator('[data-player-market-order-dialog]')).toHaveCount(0);
});
test('keyboard dismissal does not resurrect a receipt',async({page})=>{
  await mount(page);
  const receipt = page.locator('[data-player-market-order-dialog]');
  await expect(receipt.locator(':focus')).toHaveCount(1);
  await expect(page.getByRole('dialog').getByRole('button', { name: 'Close', exact: true })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(receipt).toHaveCount(0);
  await page.evaluate(async()=>{probe.release();await probe.pending;});
  await expect(receipt).toHaveCount(0);
});
test('session exit retires a receipt',async({page})=>{
  await mount(page);
  await page.evaluate(async()=>{
    const {updateStoreFromSnapshot}=await import('/src/core/store.js');
    updateStoreFromSnapshot(probe.terminal.getState(),{status:'waiting'});
    probe.release();await probe.pending;
  });
  await expect(page.locator('[data-player-market-order-dialog]')).toHaveCount(0);
  expect(await page.evaluate(()=>probe.count())).toBe(1);
});

test('accepted sale shows its receipt while holdings refresh and keeps keyboard focus', async ({page}) => {
  await mount(page, true);
  await page.waitForFunction(() => probe.events.includes('post-settlement-refresh'));
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('Trade complete', { exact: true })).toBeVisible();
  await expect(dialog).toContainText('Updating your balances and holdings');
  const close = dialog.getByRole('button', { name: 'Close receipt' });
  await close.focus();
  const sell = page.locator('form[data-player-market-order-form="sell-review"] button[type="submit"]');
  await expect(sell).toBeDisabled();
  await page.evaluate(() => probe.releasePost());
  await expect(dialog).not.toContainText('Updating your balances and holdings');
  await expect(page.locator('.player-terminal-position-strip')).toContainText('19 shares');
  await expect(close).toBeFocused();
  await close.press('Enter');
  await expect(sell).toBeFocused();
  await page.evaluate(async () => { probe.release(); await probe.pending; });
  await expect(dialog).toHaveCount(0);
  expect(await page.evaluate(() => probe.count())).toBe(1);
});
