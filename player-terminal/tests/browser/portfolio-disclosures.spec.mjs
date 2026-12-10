import { readFile } from 'node:fs/promises';
import { test, expect } from '@playwright/test';

async function render(page, holdings, state = 'ready') {
  await page.route('**/portfolio-disclosure-fixture', route => route.fulfill({
    contentType: 'text/html', body: '<!doctype html><div id="portfolio"></div>',
  }));
  await page.goto('/portfolio-disclosure-fixture');
  await page.evaluate(async ({ holdings, state }) => {
    const { renderPortfolioPositions } = await import('/src/features/market/portfolio-positions-view.js');
    document.querySelector('#portfolio').innerHTML = renderPortfolioPositions({
      portfolio: { holdings }, resourceStatus: { portfolio: { state } },
    });
  }, { holdings, state });
}

test('zero basis is unavailable while a genuine zero return is preserved', async ({ page }) => {
  const base = { quantity: 2, averageCost: 100, marketValue: 200, unrealizedPnl: 0, currencyCode: 'ECO' };
  await render(page, [{ ...base, ticker: 'ZERO', costBasis: 0 }, { ...base, ticker: 'FLAT', costBasis: 200 }]);
  await expect(page.getByRole('button', { name: 'Open ZERO market details' })).toContainText('Return unavailable');
  await expect(page.getByRole('button', { name: 'Open FLAT market details' })).toContainText('+0.00%');
  await expect(page.getByRole('button', { name: 'Refresh portfolio' })).toBeEnabled();
});

test('unavailable empty positions never claim there are no active holdings', async ({ page }) => {
  await render(page, [], 'unavailable');
  await expect(page.getByText('Positions unavailable', { exact: true })).toBeVisible();
  await expect(page.getByRole('status')).toContainText('could not be refreshed');
  await expect(page.getByText('No active positions', { exact: true })).toHaveCount(0);
  await render(page, []);
  await expect(page.getByText('No active positions', { exact: true })).toBeVisible();
});

test.use({ locale: 'en-US' });

const portfolioPath = '/players/me/stocks/portfolio';
const bankingPath = '/players/me/ledger';
const bankingFxPath = '/players/me/banking/fx';
const dashboardPath = '/players/me/game/dashboard';
const cashAccount = (key, currencyCode, postedAmount, heldAmount, availableAmount) => ({
  accountKey: 'bac_' + key.repeat(32), accountKind: 'checking', currencyCode, postedAmount, heldAmount, availableAmount,
});
const accounts = [
  cashAccount('a', 'ECO', '500000.0000', '499999.9999', '0.0001'),
  cashAccount('b', 'ELD', '0', '0', '0'),
];

async function mountInstalledPortfolio(page, baseURL, profile, { className, holdings }) {
  const viewport = profile.includes('mobile') ? { width: 320, height: 568 } : { width: 1024, height: 540 };
  await page.setViewportSize(viewport);
  const gameSession = { name: className, status: 'active' };
  const player = { playerIdentifier: 'CARD-42', displayName: 'Portfolio student', currencyCode: 'ECO', status: 'active' };
  const expiresAt = '2099-08-28T03:00:00.000Z';
  await page.context().addCookies([{
    name: 'econovaria_player_session', value: 'v1.portfolio-fixture.http-only-envelope',
    url: baseURL, httpOnly: true, sameSite: 'Strict',
  }]);
  await page.addInitScript((session) => {
    sessionStorage.setItem('econovaria.player.auth.v1', JSON.stringify(session));
  }, { authenticated: true, sessionExpiresAt: expiresAt, absoluteExpiresAt: expiresAt,
    csrfToken: 'P'.repeat(43), gameSession, player, storedAt: new Date().toISOString() });
  await page.route('**/*', (route) => new URL(route.request().url()).origin === baseURL ? route.continue() : route.abort());
  const config = await readFile(new URL('../../../frontend/src/core/runtime-config.js', import.meta.url), 'utf8');
  await page.route('**/frontend/src/core/runtime-config.js', (route) => route.fulfill({ contentType: 'application/javascript', body: config }));
  await page.route('**/runtime-config.env.js', (route) => route.fulfill({
    contentType: 'application/javascript',
    body: `window.__ECONOVARIA_RUNTIME_CONFIG__ = ${JSON.stringify({
      environment: 'development', projectRef: 'localdevelopment0000', supabaseUrl: baseURL,
      supabasePublishableKey: 'sb_publishable_player_portfolio_fixture',
    })};`,
  }));
  const requests = [];
  const prefix = '/functions/v1/player-web-session-api/proxy';
  await page.route((url) => url.origin === baseURL && url.pathname.startsWith(prefix + '/'), async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.slice(prefix.length);
    requests.push({ path, method: request.method(), search: url.search });
    if (path === '/players/me') return route.fulfill({ json: {
      ok: true, player, gameSession, session: { status: 'active', expiresAt }, balances: [],
    } });
    if (path === '/players/me/capabilities') return route.fulfill({ json: {
      ok: true, schemaVersion: 1, manifestVersion: 'portfolio-precision-fixture', service: 'classroom-api', servingService: 'player-api',
      capabilities: { routes: { dashboard: true, portfolio: true, banking: true }, actions: {} },
      endpoints: [
        ['bootstrap', '/players/me'], ['dashboard', dashboardPath], ['portfolio', portfolioPath],
        ['banking', bankingPath], ['bankingFx', bankingFxPath],
      ].map(([key, pathTemplate]) => ({ key, operations: [{ method: 'GET', pathTemplate }] })),
    } });
    if (path === dashboardPath) return route.fulfill({ json: { gameSession, me: { ...player, cash: { totalBalance: 500000 } }, public: {} } });
    if (path === portfolioPath) {
      if (holdings === null) return route.fulfill({ status: 503, json: { error: { code: 'PORTFOLIO_UNAVAILABLE' } } });
      return route.fulfill({ json: {
        ok: true,
        cash: { accountType: 'checking', currencyCode: 'ECO', balance: 500000 },
        summary: { currencyCode: 'ECO', holdingsMarketValue: 0, totalEquity: 500000, valuationStatus: 'partial_unconverted' },
        holdings,
      } });
    }
    if (path === bankingPath) return route.fulfill({ json: { ok: true, currentBalances: accounts, ledgerEntries: [] } });
    if (path === bankingFxPath) return route.fulfill({ json: { ok: true, balances: accounts, currencies: [
      { currencyCode: 'ECO', minorUnit: 4 }, { currencyCode: 'ELD', minorUnit: 2 },
    ] } });
    return route.fulfill({ status: 404, json: {} });
  });
  await page.goto('/?api=1#portfolio');
  return { requests, reportHoldings(value) { holdings = value; } };
}

test('installed Portfolio separates listing-currency valuations from the Banking available balance', async ({ page, baseURL }, testInfo) => {
  const base = { ticker: 'BIG', currencyCode: 'NRC', countryCode: 'NORTHREACH',
    companyName: 'InternationalClassroomMaterialsForSustainableProduction · 국제 교실 생산 자료', quantity: 1,
    averageCost: 98_765_432_109.0049, currentPrice: 98_765_432_109.0049,
    costBasis: 98_765_432_109.0049, marketValue: 98_765_432_109.0049, unrealizedPnl: 0, realizedPnl: 0 };
  const holding = (ticker, fields) => ({ ...base, ticker, ...fields });
  const fixture = await mountInstalledPortfolio(page, baseURL, testInfo.project.name, {
    className: 'Portfolio class A',
    holdings: [
      base,
      holding('FINE', { quantity: 0.125, averageCost: 0.0392, currentPrice: 0.0392, costBasis: 0.0049, marketValue: 0.0049 }),
      holding('ZERO', { currencyCode: 'ELD', averageCost: 0, currentPrice: 0, costBasis: 0, marketValue: 0 }),
      holding('PART', { currencyCode: 'LUM', averageCost: 5, currentPrice: 5, costBasis: 5, marketValue: 5 }),
      holding('MISSING', { currencyCode: 'LUM', averageCost: null, currentPrice: null, costBasis: null, marketValue: null, unrealizedPnl: null }),
      holding('UNITS', { currencyCode: 'UNKNOWN' }),
    ],
  });
  const portfolio = page.locator('[data-page="portfolio"]');
  const position = (ticker) => portfolio.getByRole('button', { name: `Open ${ticker} market details` });
  const field = (ticker, name) => position(ticker).locator(`[data-label="${name}"]`);
  const total = (currency) => portfolio.getByText(`${currency} MARKET VALUE`, { exact: true }).locator('..').locator('strong');
  await expect(total('NRC')).toHaveText('NRC 98,765,432,109.0098');
  await expect(total('ELD')).toHaveText('ELD 0');
  await expect(total('LUM')).toHaveText('Unavailable');
  await expect(field('BIG', 'Value')).toHaveText('NRC 98,765,432,109.0049');
  await expect(field('FINE', 'Shares')).toContainText('0.125');
  await expect(field('FINE', 'Value')).toHaveText('NRC 0.0049');
  await expect(field('FINE', 'Gain / loss')).toContainText('+0.00%');
  await expect(field('ZERO', 'Value')).toHaveText('ELD 0');
  await expect(field('MISSING', 'Value')).toHaveText('Unavailable');
  await expect(field('MISSING', 'Gain / loss')).toContainText('Return unavailable');
  await expect(field('UNITS', 'Value')).toHaveText('Currency unavailable');
  await expect(field('UNITS', 'Gain / loss')).toContainText('Return unavailable');
  await expect(portfolio).toContainText('See Banking for available cash.');
  await expect(portfolio).not.toContainText(/LIQUID FUNDS|ECO 500,000/);
  expect(fixture.requests.some(({ path }) => path === bankingPath || path === bankingFxPath)).toBe(false);

  const overflow = await portfolio.locator('.player-terminal-portfolio-metrics article strong, [data-label="Value"]').evaluateAll((terms) => (
    terms.filter((term) => {
      const bounds = term.getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(term);
      return [...range.getClientRects()].some(({ left, right }) => left < bounds.left - 1 || right > bounds.right + 1);
    }).map((term) => term.textContent)
  ));
  expect(overflow).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  await total('NRC').scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath('portfolio-currency-valuations.png') });

  await portfolio.getByRole('button', { name: 'Open Banking' }).click();
  const checking = page.locator('[data-page="banking"] .player-terminal-bank-card.is-checking');
  const available = (currency) => checking.filter({ has: page.getByText(currency, { exact: true }) })
    .getByText('Available', { exact: true }).locator('..').locator('dd');
  await expect(available('ECO')).toHaveText('ECO 0.0001');
  await expect(available('ELD')).toHaveText('ELD 0');
  expect(fixture.requests.some(({ path }) => path === bankingFxPath)).toBe(true);
  expect(fixture.requests.every(({ method, search }) => method === 'GET' && !/class|playerId|gameSessionId/iu.test(search))).toBe(true);
});

test('installed Portfolio keeps a cold unavailable read distinct from a confirmed empty class', async ({ page, baseURL }, testInfo) => {
  const fixture = await mountInstalledPortfolio(page, baseURL, testInfo.project.name, {
    className: 'Portfolio class B', holdings: null,
  });
  const portfolio = page.locator('[data-page="portfolio"]');
  const main = page.locator('#player-main-content');
  await expect(main.getByRole('alert')).toContainText('PORTFOLIO_UNAVAILABLE');
  await expect(main).not.toContainText(/No active positions|LIQUID FUNDS|ECO 500,000/);
  fixture.reportHoldings(undefined);
  await main.getByRole('button', { name: 'Retry this section' }).click();
  await expect(portfolio.getByText('Positions unavailable', { exact: true })).toBeVisible();
  await expect(portfolio.getByText('Holdings unavailable', { exact: true })).toBeVisible();
  await expect(portfolio).not.toContainText(/No active positions|LIQUID FUNDS|ECO 500,000/);
  fixture.reportHoldings([]);
  await portfolio.getByRole('button', { name: 'Refresh portfolio' }).click();
  await expect(portfolio.getByText('No active positions', { exact: true })).toBeVisible();
  await expect(portfolio.getByText('0 holdings', { exact: true })).toBeVisible();
  expect(fixture.requests.filter(({ path }) => path === portfolioPath).length).toBeGreaterThanOrEqual(2);
});

test('installed Portfolio renders full-range amounts and tiny signed returns from the exact holdings DTO', async ({ page, baseURL }, testInfo) => {
  const high = '99999999999999.9999';
  const low = '99999999999999.9998';
  const rounded = 100_000_000_000_000;
  const common = {
    quantity: 1, quantityDecimal: '1.0000', currencyCode: 'NRC',
    averageCost: rounded, averageCostDecimal: low, currentPrice: rounded, currentPriceDecimal: high,
    marketValue: rounded, marketValueDecimal: high, costBasis: rounded, costBasisDecimal: low,
    unrealizedPnl: 0, unrealizedPnlDecimal: '0.00010000', realizedPnl: 0, realizedPnlDecimal: '0',
  };
  const fixture = await mountInstalledPortfolio(page, baseURL, testInfo.project.name, {
    className: 'Exact valuations class',
    holdings: [
      { ...common, ticker: 'RISE' },
      { ...common, ticker: 'FALL', averageCostDecimal: high, currentPriceDecimal: low,
        marketValueDecimal: low, costBasisDecimal: high, unrealizedPnlDecimal: '-0.00010000' },
      { ...common, ticker: 'MAX', quantity: 10_000_000_000_000_000, quantityDecimal: '9999999999999999.9999',
        marketValue: 1e30, marketValueDecimal: '999999999999999998990000000000.00000001',
        costBasis: 1e30, costBasisDecimal: '999999999999999997990000000000.00000002',
        unrealizedPnlDecimal: '999999999999.99999999' },
      { ...common, ticker: 'EQUITY', currencyCode: 'ELD', quantity: 3, quantityDecimal: '3.0000',
        averageCost: 1 / 3, averageCostDecimal: '0.' + '3'.repeat(48),
        currentPrice: 0.3333, currentPriceDecimal: '0.3333', marketValue: 0.9999, marketValueDecimal: '0.9999',
        costBasis: 1, costBasisDecimal: '0.' + '9'.repeat(48),
        unrealizedPnl: -0.0001, unrealizedPnlDecimal: '-0.0000' + '9'.repeat(44) },
      { ...common, ticker: 'ZERO', currencyCode: 'ECO', marketValue: 0, marketValueDecimal: '0.00000000',
        unrealizedPnl: 0, unrealizedPnlDecimal: '0.00000000' },
      { ...common, ticker: 'MISSING', currencyCode: 'LUM', marketValue: 0, marketValueDecimal: null,
        unrealizedPnl: 0, unrealizedPnlDecimal: null, costBasisDecimal: null },
      { ...common, ticker: 'UNKNOWN', currencyCode: 'UNKNOWN', marketValue: 0, marketValueDecimal: null },
    ],
  });
  const portfolio = page.locator('[data-page="portfolio"]');
  const field = (ticker, label) => portfolio.getByRole('button', { name: `Open ${ticker} market details` })
    .locator(`[data-label="${label}"]`);
  const total = (currency) => portfolio.getByText(`${currency} MARKET VALUE`, { exact: true }).locator('..').locator('strong');
  await expect(field('RISE', 'Value')).toHaveText('NRC 99,999,999,999,999.9999');
  await expect(field('RISE', 'Gain / loss')).toContainText('NRC 0.0001');
  await expect(field('RISE', 'Gain / loss')).toContainText('Gain under 0.01%');
  await expect(field('FALL', 'Value')).toHaveText('NRC 99,999,999,999,999.9998');
  await expect(field('FALL', 'Gain / loss')).toContainText('NRC -0.0001');
  await expect(field('FALL', 'Gain / loss')).toContainText('Loss under 0.01%');
  await expect(field('MAX', 'Shares')).toContainText('9,999,999,999,999,999.9999');
  await expect(field('MAX', 'Value')).toHaveText('NRC 999,999,999,999,999,998,990,000,000,000.00000001');
  await expect(total('NRC')).toHaveText('NRC 1,000,000,000,000,000,198,989,999,999,999.99970001');
  await expect(field('EQUITY', 'Shares')).toContainText('avg ELD 0.' + '3'.repeat(48));
  await expect(field('EQUITY', 'Gain / loss')).toContainText('ELD -0.0000' + '9'.repeat(44));
  await expect(total('ECO')).toHaveText('ECO 0');
  await expect(total('LUM')).toHaveText('Unavailable');
  await expect(field('MISSING', 'Value')).toHaveText('Unavailable');
  await expect(field('MISSING', 'Gain / loss')).toContainText('Return unavailable');
  await expect(field('UNKNOWN', 'Value')).toHaveText('Currency unavailable');

  const geometry = await portfolio.locator('.player-terminal-portfolio-metrics strong, [data-label="Value"], [data-label="Shares"]').evaluateAll((terms) => {
    const overflow = terms.filter((term) => {
      const bounds = term.getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(term);
      return [...range.getClientRects()].some(({ left, right }) => left < bounds.left - 1 || right > bounds.right + 1);
    }).map((term) => term.textContent);
    const table = document.querySelector('.player-terminal-holdings-table');
    return {
      viewportWidth: innerWidth, scrollWidth: document.documentElement.scrollWidth,
      tableWidth: table.clientWidth, tableScrollWidth: table.scrollWidth, overflow,
    };
  });
  expect(geometry.overflow).toEqual([]);
  expect(geometry.scrollWidth).toBeLessThanOrEqual(geometry.viewportWidth + 1);
  expect(geometry.tableScrollWidth).toBeLessThanOrEqual(geometry.tableWidth + 1);
  await testInfo.attach('portfolio-exact-layout', { body: JSON.stringify(geometry), contentType: 'application/json' });
  await field('MAX', 'Value').scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath('portfolio-full-range-position.png') });
  await total('NRC').scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath('portfolio-full-range-total.png') });
  expect(fixture.requests.some(({ path }) => path === portfolioPath)).toBe(true);
  expect(fixture.requests.every(({ method }) => method === 'GET')).toBe(true);
});
