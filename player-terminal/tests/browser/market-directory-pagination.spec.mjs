import { test, expect } from '@playwright/test';
async function setup(page, { installedShell = false, singleInstrument = false } = {}) {
  if (installedShell) {
    // The browser loads the installed document and styles. The fixture supplies startup.
    const productStartup = new Set([
      '/runtime-config.env.js',
      '/frontend/src/core/runtime-config.js',
      '/host-runtime.js',
      '/src/main.js',
      '/src/recovery/player-recovery-bootstrap.js',
    ]);
    await page.route(url => productStartup.has(url.pathname), route =>
      route.fulfill({ contentType: 'text/javascript', body: '' }));
    await page.goto('/index.html#market');
  } else {
    const shell = '<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><div id="playerTerminal"></div>';
    await page.route('**/directory-fixture', route => route.fulfill({ contentType: 'text/html', body: shell }));
    await page.goto('/directory-fixture#market');
  }
  await page.evaluate(async(singleInstrument)=>{
    const [{createPlayerTerminal},{installMarketDirectoryFlow},{installLocalControlsFlow},{PlayerApi},{businessMarketData}]=await Promise.all([
      import('/src/app.js'),import('/src/features/market/market-directory-flow.js'),import('/src/features/local-controls/local-controls-flow.js'),import('/src/api/player-api.js'),import('/tests/fixtures/business-market-fixture.mjs')]);
    const data=businessMarketData();
    if (!singleInstrument) {
      data.market.assets.push({...structuredClone(data.market.assets[0]),id:'second',symbol:'SECOND',name:'Second instrument'});
    }
    const initialCount = data.market.assets.length;
    data.capabilities.endpointKeys.market=true;
    data.capabilities.actions.marketSearch=true;
    data.market.pagination={offset:0,limit:initialCount,returned:initialCount,hasMore:true,nextOffset:initialCount};
    PlayerApi.prototype.bootstrap=async function(){return this.freshness.track(structuredClone(data),this.freshness.capture([]));};
    PlayerApi.prototype.loadRoute=async function(){return this.freshness.track({data:structuredClone(data),errors:{}},this.freshness.capture(['market']));};
    const mount=document.getElementById('playerTerminal');
    const terminal=createPlayerTerminal({mount,config:{usePreviewData:true,environment:'development',capabilities:data.capabilities}});
    await new Promise(r=>setTimeout(r,0));
    let release,calls=0;
    const config={usePreviewData:false,authenticated:true,csrfToken:'a'.repeat(43),gameSessionId:'fixture-game',requestTimeoutMs:5000,apiCall:async context=>{
      if(context.endpointKey!=='market'||context.payload.offset!==initialCount)throw new Error('Unexpected request');calls++;
      await new Promise(r=>release=r);
      return {...data.market,assets:[{...data.market.assets[0],id:'additional',symbol:'ADDL',name:'Additional instrument'}],pagination:{offset:initialCount,limit:initialCount,returned:1,hasMore:false,nextOffset:null}};
    }};
    const controls=installLocalControlsFlow({mount,terminal});
    const flow=installMarketDirectoryFlow({mount,terminal,config});
    globalThis.probe={terminal,flow,controls,release:()=>release(),calls:()=>calls};
  }, singleInstrument);
  await expect(page).toHaveURL(/#market$/);
  await expect(page.locator('[data-page="market"]')).toBeVisible();
  await expect(page.getByRole('button',{name:'Load more instruments'})).toBeEnabled();
}
test('load more retains search and shows newly loaded matching assets',async({page})=>{
  await setup(page);
  await page.locator('[data-player-local-action="market-search"]').click();
  await page.locator('[data-player-market-search]').fill('Additional');
  await expect(page.locator('[data-player-market-search-empty]')).toBeVisible();
  await expect(page.locator('[data-player-market-search-status]')).toHaveText('0 matching instruments');
  await page.locator('form[data-player-market-order-form="buy-quote"] input[name="quantity"]').fill('7');
  const loadMore = page.getByRole('button',{name:'Load more instruments'});
  await loadMore.focus();
  await expect(loadMore).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button',{name:'Loading instruments'})).toBeDisabled();
  await page.evaluate(()=>probe.release());
  await expect(page.locator('[data-player-market-search]')).toHaveValue('Additional');
  await expect(page.locator('[data-player-market-select="additional"]')).toBeVisible();
  await expect(page.locator('[data-player-market-search-status]')).toHaveText('1 matching instrument');
  await expect(page.locator('[data-player-market-directory-status]')).toContainText('3 instruments loaded');
  await expect(page.locator('[data-player-market-directory-status]')).toBeFocused();
  await expect(page.locator('form[data-player-market-order-form="buy-quote"] input[name="quantity"]')).toHaveValue('7');
  expect(await page.evaluate(()=>probe.calls())).toBe(1);
});
test('leave and return prevents old page from modifying new route data',async({page})=>{
  await setup(page);
  await page.getByRole('button',{name:'Load more instruments'}).click();
  await page.evaluate(()=>probe.terminal.navigate('portfolio'));
  await expect(page).toHaveURL(/#portfolio$/);
  await page.evaluate(()=>probe.terminal.navigate('market'));
  await expect(page.getByRole('button',{name:'Load more instruments'})).toBeEnabled();
  await page.evaluate(()=>probe.release());
  await expect(page.locator('[data-player-market-directory-status]')).toContainText('2 instruments loaded');
  await expect(page.locator('[data-player-market-select="additional"]')).toHaveCount(0);
});

test('compact Market leads with the chart and returns keyboard selection to it', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await setup(page, { installedShell: true });
  const chart = page.locator('.player-terminal-chart-panel');
  const directory = page.getByRole('region', { name: 'Asset directory' });
  const find = page.getByRole('button', { name: 'Find asset' });
  await expect(find).toBeVisible();
  await expect(chart).toBeVisible();
  const order = await chart.evaluate(element => {
    const directory = element.parentElement.querySelector('.player-terminal-asset-browser');
    return {
      chartFirst: Boolean(element.compareDocumentPosition(directory) & Node.DOCUMENT_POSITION_FOLLOWING),
      chartAbove: element.getBoundingClientRect().bottom <= directory.getBoundingClientRect().top,
      noPageOverflow: document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1,
    };
  });
  expect(order).toEqual({ chartFirst: true, chartAbove: true, noPageOverflow: true });
  await find.focus();
  await page.keyboard.press('Enter');
  const search = directory.locator('[data-player-market-search]');
  await expect(search).toBeFocused();
  await search.fill('Second');
  const second = directory.getByRole('button', { name: /Second instrument/ });
  await second.focus();
  await page.keyboard.press('Enter');
  const heading = chart.getByRole('heading', { name: 'Second instrument' });
  await expect(heading).toBeFocused();
  await expect(heading).toBeInViewport();
  await expect(search).toHaveValue('Second');
  expect(await page.evaluate(() => probe.calls())).toBe(0);
});

test('single-instrument directory and search counts stay singular', async ({ page }) => {
  await setup(page, { installedShell: true, singleInstrument: true });
  const directory = page.getByRole('region', { name: 'Asset directory' });
  const count = directory.locator('header strong');
  const loaded = directory.locator('[data-player-market-directory-status]');
  const search = directory.getByRole('searchbox', { name: 'Search by company or ticker' });
  const announcement = directory.locator('[data-player-market-search-status]');

  await expect(count).toHaveText('1 instrument');
  await expect(loaded).toContainText('1 instrument loaded.');
  await expect(announcement).toHaveText('1 listed instrument');
  await directory.getByRole('button', { name: 'Search assets' }).click();
  await expect(announcement).toBeVisible();
  await expect(announcement).toHaveText('1 listed instrument');
  await search.fill('Northreach');
  await expect(announcement).toHaveText('1 matching instrument');
  await search.fill('missing fixture asset');
  await expect(announcement).toHaveText('0 matching instruments');
  await expect(directory.getByText('No listed assets match this search.')).toBeVisible();
  await search.clear();
  await expect(announcement).toHaveText('1 listed instrument');
  await expect(count).toHaveText('1 instrument');
  expect(await page.evaluate(() => probe.calls())).toBe(0);
});
