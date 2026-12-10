import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';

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

for (const timezoneId of ['Asia/Seoul', 'America/Los_Angeles']) {
  test.describe(timezoneId, () => {
    test.use({ timezoneId, locale: 'en-US', viewport: { width: 393, height: 844 } });

    test('shows separate UTC schedule, submission and completion times', async ({ page }) => {
      await page.route('**/contract-time-fixture', route => route.fulfill({
        contentType: 'text/html',
        body: '<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/css/player-terminal-interior-v2.css"><main id="fixture"></main>',
      }));
      await page.goto('/contract-time-fixture');
      const schedule = {
        deadlineAt: '2026-08-17T02:00:00.000Z',
        expiresAt: '2026-08-18T03:00:00.000Z',
      };
      await page.evaluate(async ({ deadlineAt, expiresAt }) => {
        const { renderContractsPage } = await import('/src/pages/contracts-page.js');
        const { normalizePlayerContracts } = await import('/src/features/contracts/contract-read-model.js');
        const contractKey = 'timed-classroom-contract';
        const contract = { contractKey, title: 'Classroom contract', deadlineAt, expiresAt };
        const progress = { contractKey, submittedAt: '2026-08-15T01:00:00.000Z' };
        const fixture = document.querySelector('#fixture');
        for (const { status, completedAt } of [
          { status: 'submitted', completedAt: null },
          { status: 'completed', completedAt: '2026-08-16T01:00:00.000Z' },
        ]) {
          const view = document.createElement('div');
          view.dataset.fixtureStatus = status;
          const contracts = normalizePlayerContracts({ contracts: [contract], progress: [{ ...progress, status, completedAt }] });
          view.innerHTML = renderContractsPage({ contracts, session: { currencyCode: 'ECO' } }, {});
          fixture.append(view);
        }
      }, schedule);
      const submitted = page.locator('[data-fixture-status="submitted"]');
      const completed = page.locator('[data-fixture-status="completed"]');
      await expect(submitted.locator('.player-terminal-contract-row')).toContainText('Aug 15, 2026, 01:00 AM UTC');
      await expect(completed.locator('.player-terminal-contract-row')).toContainText('Aug 16, 2026, 01:00 AM UTC');
      await expect(completed.locator('.player-terminal-contract-detail > header')).toContainText('Due Aug 17, 2026, 02:00 AM UTC · Expires Aug 18, 2026, 03:00 AM UTC');
      await expect(completed.locator('[data-player-form="contract-submit"], [data-player-contract-accept]')).toHaveCount(0);
    });
  });
}

const storyKey = "contract.meridian.compare-financing-governance.v1";
const bilingualCopy = "공동 의사 결정과 검토 자료 GovernanceEvidenceReferenceForMultilateralClassroomDecisions".repeat(6);
const rationale = "공동 의사 결정이 적합합니다. Shared oversight gives the classroom a documented correction path.";

for (const viewport of [{ width: 320, height: 568 }, { width: 1024, height: 540 }, { width: 1440, height: 900 }]) {
  test(`mounted Contracts keeps the Story response readable and returns focus at ${viewport.width}px`, async ({ page, baseURL }, testInfo) => {
    const mobile = testInfo.project.name.includes("mobile");
    test.skip(mobile !== (viewport.width === 320), "Use touch at 320px and keyboard on desktop");
    await page.setViewportSize(viewport);
    const player = { playerIdentifier: "CARD-42", displayName: "Fixture student", currencyCode: "ECO", status: "active" };
    const gameSession = { name: "Contract fixture", status: "active" };
    const expiresAt = "2099-08-28T03:00:00.000Z";
    const csrfToken = "C".repeat(43);
    const evidencePayload = { storyDecision: { optionKey: "multilateral", rationale } };
    let committed = false;
    const writes = [];
    await page.route("**/*", route => new URL(route.request().url()).origin === baseURL ? route.continue() : route.abort());
    await page.context().addCookies([{
      name: "econovaria_player_session", value: "v1.contracts-fixture.http-only-envelope", url: baseURL, httpOnly: true, sameSite: "Strict",
    }]);
    await page.addInitScript(session => {
      sessionStorage.setItem("econovaria.player.auth.v1", JSON.stringify(session));
    }, { authenticated: true, csrfToken, player, gameSession, sessionExpiresAt: expiresAt, absoluteExpiresAt: expiresAt, storedAt: expiresAt });
    const runtimeConfig = await readFile(new URL("../../../frontend/src/core/runtime-config.js", import.meta.url), "utf8");
    await page.route("**/frontend/src/core/runtime-config.js", route => route.fulfill({ contentType: "application/javascript", body: runtimeConfig }));
    await page.route("**/runtime-config.env.js", route => route.fulfill({
      contentType: "application/javascript",
      body: `window.__ECONOVARIA_RUNTIME_CONFIG__ = ${JSON.stringify({
        environment: "development", projectRef: "localdevelopment0000", supabaseUrl: baseURL,
        supabasePublishableKey: "sb_publishable_player_contracts_fixture",
      })};`,
    }));
    await page.route("**/functions/v1/player-web-session-api/proxy/**", async route => {
      const request = route.request();
      const path = new URL(request.url()).pathname.split("/proxy")[1];
      const respond = json => route.fulfill({ json });
      if (path === "/players/me") return respond({ ok: true, player, gameSession, session: { status: "active", expiresAt }, balances: [] });
      if (path === "/players/me/capabilities") return respond({
        ok: true, schemaVersion: 1, manifestVersion: "contract-review-fixture", service: "classroom-api",
        capabilities: { routes: { dashboard: true, contracts: true }, actions: { contractSubmit: true } },
        endpoints: [
          { key: "bootstrap", operations: [{ method: "GET", pathTemplate: "/players/me" }] },
          { key: "dashboard", operations: [{ method: "GET", pathTemplate: "/players/me/game/dashboard" }] },
          { key: "contracts", operations: [{ method: "GET", pathTemplate: "/players/me/contracts" }] },
          { key: "contractSubmit", operations: [{ method: "POST", pathTemplate: "/players/me/contracts/:contractKey/submit" }] },
        ],
      });
      if (path === "/players/me/game/dashboard") return respond({ gameSession, me: player, public: {} });
      if (path === "/players/me/contracts" && request.method() === "GET") return respond({
        ok: true,
        contracts: [{ contractKey: storyKey, title: "Meridian conversation · 교실 경제", description: bilingualCopy,
          status: "active", requirementsPayload: { items: [{ label: bilingualCopy }] } }],
        progress: [{ contractKey: storyKey, status: committed ? "submitted" : "accepted",
          submittedAt: committed ? "2026-12-10T00:00:00.000Z" : null, evidencePayload: committed ? evidencePayload : {} }],
      });
      if (path === `/players/me/contracts/${storyKey}/submit` && request.method() === "POST") {
        expect((await request.allHeaders())["x-econovaria-csrf-token"]).toBe(csrfToken);
        writes.push(request.postDataJSON());
        committed = true;
        return respond({ ok: true, storyRoleplay: { characterName: "Mera Dalen · 메라 달렌", dialogue: bilingualCopy } });
      }
      return route.fulfill({ status: 404, json: {} });
    });

    await page.goto("/?api=1#contracts");
    const detail = page.locator(".player-terminal-contract-detail");
    const option = detail.getByRole("radio", { name: /Multilateral governance/ });
    await expect(option).toBeVisible();
    await page.locator('[data-player-contract-tab="Active"]').click();
    expect(await detail.evaluate(element => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(1);
    if (mobile) await option.locator("..").tap();
    else {
      await option.focus();
      await page.keyboard.press("Space");
    }
    await detail.getByRole("textbox", { name: "Your explanation" }).fill(rationale);
    const action = detail.getByRole("button", { name: "Commit decision" });
    if (mobile) await action.tap();
    else {
      await action.focus();
      await page.keyboard.press("Enter");
    }

    const dialog = page.getByRole("dialog", { name: "Story conversation" });
    const response = dialog.getByRole("region", { name: "Story response" });
    const close = dialog.getByRole("button", { name: "Close" });
    const continueButton = dialog.getByRole("button", { name: "Continue" });
    await expect(close).toBeFocused();
    await expect(response).toContainText(bilingualCopy);
    expect(await response.evaluate(element => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(1);
    await page.keyboard.press("Tab");
    await expect(response).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(continueButton).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(close).toBeFocused();
    if (mobile) await continueButton.tap();
    else await page.keyboard.press("Escape");

    await expect(dialog).toHaveCount(0);
    const submitted = page.locator('[data-player-contract-tab="Submitted"]');
    await expect(submitted).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(detail).toContainText("Decision committed");
    expect(writes).toEqual([{ evidencePayload }]);
  });
}
