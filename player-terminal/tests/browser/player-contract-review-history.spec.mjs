import { test, expect } from '@playwright/test';

test('reviewed response remains readable without write controls at narrow widths', async ({ page }) => {
  await page.route('**/contract-history-fixture', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/css/player-terminal-interior-v2.css"><main id="fixture"></main>' }));
  await page.goto('/contract-history-fixture');
  await page.evaluate(async () => {
    const { renderContractsPage } = await import('/src/pages/contracts-page.js');
    const { normalizePlayerContracts } = await import('/src/features/contracts/contract-read-model.js');
    const contracts = normalizePlayerContracts({ contracts: [{ contractKey: 'recorded', title: 'Reviewed mission' }], progress: [{ contractKey: 'recorded', status: 'completed', evidencePayload: { note: 'Recorded explanation', submissionUrl: `https://example.test/${'x'.repeat(1000)}` }, resultPayload: { feedback: 'Reviewed feedback' } }] });
    document.querySelector('#fixture').innerHTML = renderContractsPage({ contracts, session: { currencyCode: 'ECO' } }, {});
  });
  const recorded = page.getByRole('region', { name: 'Recorded submission' });
  await expect(recorded).toContainText('Recorded explanation');
  await expect(recorded).toContainText('Reviewed feedback');
  await expect(page.locator('[data-player-form="contract-submit"], [data-player-contract-accept]')).toHaveCount(0);
  for (const width of [320, 393, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await recorded.evaluate(element => element.scrollWidth <= element.clientWidth + 1)).toBe(true);
  }
});

test('empty contract status stays selected after click, keyboard and refresh', async ({ page }) => {
  await page.route('**/contract-tab-fixture', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><main id="fixture"></main>' }));
  await page.goto('/contract-tab-fixture');
  await page.evaluate(async () => {
    const { renderContractsPage } = await import('/src/pages/contracts-page.js');
    const { normalizePlayerContracts } = await import('/src/features/contracts/contract-read-model.js');
    const { createPlayerTerminalActions } = await import('/src/core/player-terminal-actions.js');
    const data = { contracts: normalizePlayerContracts({ contracts: [{ contractKey: 'active', title: 'Active mission' }], progress: [{ contractKey: 'active', status: 'accepted' }] }), session: { currencyCode: 'ECO' } };
    const ui = { contractTab: 'Active', contractId: 'active' };
    const mount = document.querySelector('#fixture');
    const render = () => { mount.innerHTML = renderContractsPage(data, ui); };
    const actions = createPlayerTerminalActions({ store: { getState: () => ({ ui, data }) }, mount, config: {}, lifecycle: {}, updateUi: patch => { Object.assign(ui, patch); render(); }, rememberFocus: () => {}, restoreFocus: () => {}, focusElement: () => {} });
    mount.addEventListener('click', actions.handleClick);
    window.refreshContractFixture = render;
    render();
  });
  for (const status of ['Completed', 'Submitted', 'Available']) {
    const button = page.locator(`[data-player-contract-tab="${status}"]`);
    await button.click();
    await expect(button).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.player-terminal-inline-empty')).toContainText('No contracts in this state.');
    await expect(page.locator('.player-terminal-contract-detail')).toHaveCount(0);
    await page.evaluate(() => window.refreshContractFixture());
    await expect(button).toHaveAttribute('aria-pressed', 'true');
  }
  const active = page.locator('[data-player-contract-tab="Active"]');
  await active.focus();
  await page.keyboard.press('Enter');
  await expect(active).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.player-terminal-contract-detail')).toContainText('Active mission');
});

test('mounted Player Contracts keeps teacher requirements and terms readable', async ({ page }, testInfo) => {
  const styles = (await (await page.request.get('/')).text()).match(/<link rel="stylesheet"[^>]+>/g).join('');
  await page.route('**/contract-requirements-fixture', route => route.fulfill({
    contentType: 'text/html',
    body: `<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1">${styles}<main id="fixture"></main>`,
  }));
  await page.goto('/contract-requirements-fixture#contracts');
  const requirement = '교실 관찰 기록을 제출하세요. Use the <ledger> label & include quantities.\nInclude InternationalWorkshopObservationsReferenceForClassroomEvidence.';
  await page.evaluate(async (manualText) => {
    const { createPlayerTerminal } = await import('/src/app.js');
    const { buildPlayerTerminalConfig } = await import('/src/config/player-terminal.config.js');
    const { normalizePlayerContracts } = await import('/src/features/contracts/contract-read-model.js');
    const { previewData } = await import('/src/data/preview-data.js');
    const contract = { contractKey: 'workshop-observations', title: 'Workshop observations · 교실 경제',
      status: 'active', instructions: 'Write a short report.', description: 'Summarize the results.',
      deadlineAt: '2099-08-28T03:00:00.000Z', requirementsPayload: { manualText },
      rewardPayload: { cash: { amount: 50, currencyCode: 'ECO' } },
    };
    const other = { ...contract, contractKey: 'other', title: 'Another workshop' };
    const models = structuredClone(previewData);
    models.contracts = normalizePlayerContracts({
      contracts: [contract, other],
      progress: [contract, other].map(({ contractKey }) => ({ contractKey, status: 'in_progress' })),
    });
    const writes = [];
    const config = buildPlayerTerminalConfig({
      usePreviewData: false, authenticated: true, csrfToken: 'R'.repeat(43),
      gameSessionId: 'requirements-fixture', capabilities: { routes: { contracts: true }, actions: { contractSubmit: true } },
      apiCall: async (context) => {
        if (context.method === 'GET') return structuredClone(models[context.endpointKey]);
        writes.push(context.endpointKey);
        throw new Error('The layout fixture should only read data.');
      },
    });
    globalThis.contractLayout = { terminal: createPlayerTerminal({ mount: document.querySelector('#fixture'), config }), writes };
  }, requirement);

  const row = page.locator('[data-player-contract-select="workshop-observations"]');
  await page.locator('[data-player-contract-select="other"]').press('Enter');
  await row.press('Enter');
  await expect(row).toBeFocused();
  await expect(row).toHaveAttribute('aria-pressed', 'true');
  const facts = row.locator('.player-terminal-contract-row-facts');
  for (const label of ['STATUS', 'DUE', 'LISTED CASH']) await expect(facts.getByText(label, { exact: true })).toBeVisible();
  await expect(facts).toContainText('ECO 50');
  const timeZone = await page.evaluate(() => new Intl.DateTimeFormat(undefined, { timeZoneName: 'short' })
    .formatToParts(new Date('2099-08-28T03:00:00.000Z')).find(({ type }) => type === 'timeZoneName').value);
  const due = facts.getByText('DUE', { exact: true }).locator('..');
  await expect(due).toContainText('2099');
  await expect(due).toContainText(timeZone);

  const detail = page.locator('.player-terminal-contract-detail');
  const requirements = detail.getByRole('region', { name: 'Submission requirements' });
  await expect(requirements.getByRole('listitem')).toHaveCount(1);
  expect(await requirements.getByRole('listitem').locator('span').innerText()).toBe(requirement);
  await expect(requirements.locator('br')).toHaveCount(1);
  await expect(requirements.locator('ledger')).toHaveCount(0);
  const submit = detail.getByRole('button', { name: 'Submit for review', exact: true });
  await expect(submit).toBeEnabled();

  for (const width of [360, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    for (const size of [100, 200]) {
      await page.evaluate((size) => { document.documentElement.style.fontSize = size + '%'; }, size);
      const overflow = await page.locator('[data-page="contracts"]').evaluate((root) => {
        const elements = root.querySelectorAll('.player-terminal-contract-row, .player-terminal-contract-detail, .player-terminal-contract-section, .player-terminal-contract-submit, .player-terminal-contract-tabs');
        return Math.max(document.documentElement.scrollWidth - innerWidth,
          ...[...elements].map((node) => node.scrollWidth - node.clientWidth));
      });
      expect(overflow, `Contracts at ${width}px and ${size}% text`).toBeLessThanOrEqual(1);
      await submit.evaluate((button) => button.scrollIntoView({ block: 'center', behavior: 'instant' }));
      expect(await submit.evaluate((button) => {
        const rect = button.getBoundingClientRect();
        return button.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
      })).toBe(true);
    }
  }
  await page.evaluate(() => { document.documentElement.style.fontSize = ''; });
  await page.setViewportSize({ width: testInfo.project.name.includes('mobile') ? 390 : 1440, height: 844 });
  await requirements.evaluate((section) => section.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await page.screenshot({ path: testInfo.outputPath('contract-requirements.png'), scale: 'css' });
  expect(await page.evaluate(() => contractLayout.writes)).toEqual([]);
});

test('Story reply refreshes the affected resources and restores keyboard focus', async ({ page }) => {
  await page.route('**/story-reply-fixture', route => route.fulfill({
    contentType: 'text/html',
    body: '<!doctype html><main id="fixture"></main>',
  }));
  await page.goto('/story-reply-fixture');
  await page.evaluate(async () => {
    const { installStoryDecisionFlow } = await import('/src/features/contracts/story-decision-flow.js');
    const { normalizePlayerContracts } = await import('/src/features/contracts/contract-read-model.js');
    const { renderContractsPage } = await import('/src/pages/contracts-page.js');
    const { buildPlayerTerminalConfig } = await import('/src/config/player-terminal.config.js');
    const mount = document.querySelector('#fixture');
    const contractKey = 'contract.meridian.compare-financing-governance.v1';
    const contract = { contractKey, title: 'Compare Meridian models', status: 'active' };
    const config = buildPlayerTerminalConfig({
      usePreviewData: false, authenticated: true, csrfToken: 'R'.repeat(43),
      gameSessionId: 'story-fixture',
      capabilities: { routes: { contracts: true }, actions: { contractSubmit: true } },
      apiCall: async () => ({ ok: true, storyRoleplay: { characterName: 'Fixture sponsor', dialogue: 'I heard your recommendation.' } }),
    });
    const render = (progress, contractTab) => {
      const contracts = normalizePlayerContracts({ contracts: [contract], progress: [{ contractKey, ...progress }] });
      mount.innerHTML = '<div class="player-terminal-app-root">' +
        renderContractsPage({ contracts, session: { currencyCode: 'ECO' } }, { contractTab }) + '</div>';
    };
    render({ status: 'in_progress' }, 'Active');
    const terminal = {
      async refreshResources(keys) {
        window.refreshedStoryResources = keys;
        render({ status: 'submitted' }, 'Submitted');
        return { data: { contracts: {} }, errors: {} };
      },
      refresh() { throw new Error('Unexpected full application refresh'); },
    };
    installStoryDecisionFlow({ mount, terminal, config });
  });
  const form = page.locator('.player-terminal-story-decision');
  await form.getByRole('radio', { name: /Multilateral governance/ }).check();
  await form.locator('[name="storyRationale"]').fill('Shared governance helps each institution review the decision.');
  await form.getByRole('button', { name: 'Commit decision' }).press('Enter');
  const reply = page.getByRole('dialog', { name: 'Fixture sponsor' });
  await expect(reply).toContainText('I heard your recommendation.');
  await reply.getByRole('button', { name: 'Continue' }).press('Enter');
  await expect(reply).toHaveCount(0);
  await expect(page.locator('[data-player-contract-tab="Submitted"]')).toBeFocused();
  expect(await page.evaluate(() => window.refreshedStoryResources)).toEqual(['dashboard', 'contracts']);
});
