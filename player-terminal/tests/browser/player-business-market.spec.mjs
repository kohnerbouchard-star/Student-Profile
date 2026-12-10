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
    if(options.unavailable)state.data.resourceStatus.bankingFx={state:'unavailable'};
    if(options.stale)state.data.resourceStatus.portfolio={state:'unavailable'};
    const host=document.getElementById('market-mount');
    const render=()=>{host.innerHTML=state.route==='portfolio'?renderPortfolioPage(state.data):renderMarketPage(state.data,{});};
    const config={usePreviewData:false,authenticated:true,csrfToken:'a'.repeat(43),publishableKey:'sb_publishable_market_fixture',deviceId:'00000000-0000-4000-8000-000000000001',requestTimeoutMs:1000,writeCooldownMs:0,apiCall:async context=>{
      if(context.endpointKey==='marketAsset') return {ok:true,asset:fixture.listedBusiness(),tickIndex:1,history:[]};
      calls.push({key:context.idempotencyKey,request:resolvePlayerBackendRequest({...context,payload:{...context.payload,idempotencyKey:context.idempotencyKey}})});
      const action=context.payload.action;
      if(action!=='create_buy_quote' && options.uncertain && ++attempt===1)throw new ApiRequestError('Fixture response lost',{code:'REQUEST_TIMEOUT'});
      if(options.denied)throw new ApiRequestError('There are not enough common shares available on the Market.',{code:'insufficient_shares',status:409});
      return fixture.tradeResponse(action,context.payload.quantity||1);
    }};
    const terminal={getState:()=>state,requestRender:render,showToast:message=>toasts.push(message),navigate:route=>{state.route=route;render();},refreshResources:async()=>{
      if(options.refreshFailure)throw new Error('Fixture refresh failed');
      state.data.portfolio.holdings[0].quantity=21;state.data.portfolio.holdings[0].marketValue=52.5;render();return{errors:{}};
    }};
    render();const flow=installMarketOrderFlow({mount:host,terminal,config});globalThis.marketTest={state,calls,toasts,flow,render,terminal};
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
  await page.getByRole('button',{name:'Create exact quote'}).focus();await page.keyboard.press('Enter');
  const dialog=page.locator('[data-player-market-order-dialog]');await expect(dialog).toContainText('NRC 2.5');
  await dialog.getByRole('button',{name:'Confirm settlement'}).click();await expect(dialog.locator('[role="alert"]')).toContainText('Fixture response lost');
  await dialog.getByRole('button',{name:'Confirm settlement'}).click();await expect(dialog).toContainText('FILLED · REFRESH PENDING');
  const calls=await page.evaluate(()=>marketTest.calls);expect(calls).toHaveLength(3);expect(calls[1].key).toBe(calls[2].key);
  expect(calls[1].request.payload.quoteKey).toMatch(/^sbq_/);expect(JSON.stringify(calls)).not.toMatch(/gameSessionId|playerId|stockAssetId/);
});
test("short Market reviews keep scrolling and footer actions in the keyboard sequence", async ({page}) => {
  await page.setViewportSize({width: 320, height: 568});
  await mount(page);
  for (const review of [
    {opener: "Create exact quote", details: "Buy quote details", confirmation: "Confirm settlement", tail: "AUTHORITATIVE FUNDING"},
    {opener: "Review sale", details: "Sale review details", confirmation: "Confirm immediate sale", tail: "DESTINATION CURRENCY"},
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
test('common-share sale returns Checking proceeds through the retained review',async({page})=>{
  await mount(page,{refreshFailure:true});await page.getByRole('button',{name:'Review sale'}).click();
  const dialog=page.locator('[data-player-market-order-dialog]');await expect(dialog).toContainText('NRC');
  await dialog.getByRole('button',{name:'Confirm immediate sale'}).click();await expect(dialog).toContainText('FILLED · REFRESH PENDING');
  expect((await page.evaluate(()=>marketTest.calls))[0].request.payload.destinationAccountKey).toMatch(/^bac_/);
  await expect(page.locator('body')).not.toContainText(/00000000-0000-4000/);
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
  await mount(page,{unavailable:true});await expect(page.getByRole('button',{name:'Create exact quote'})).toBeDisabled();
  await expect(page.getByRole('button',{name:'Review sale'})).toBeDisabled();
  await mount(page,{portfolio:true,stale:true});await expect(page.locator('[data-page="portfolio"]')).toContainText('last loaded amounts');
});
