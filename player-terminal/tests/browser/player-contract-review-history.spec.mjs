import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { changedStoryPresentation, originalStoryPresentation, storyContractKey as storyKey } from "../fixtures/story-presentation.mjs";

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
      await expect(submitted.locator('.player-terminal-contract-row')).toContainText(/Aug 15, 2026(?:,| at) 01:00 AM UTC/);
      await expect(completed.locator('.player-terminal-contract-row')).toContainText(/Aug 16, 2026(?:,| at) 01:00 AM UTC/);
      await expect(completed.locator('.player-terminal-contract-detail > header')).toContainText(/Due Aug 17, 2026(?:,| at) 02:00 AM UTC · Expires Aug 18, 2026(?:,| at) 03:00 AM UTC/);
      await expect(completed.locator('[data-player-form="contract-submit"], [data-player-contract-accept]')).toHaveCount(0);
    });
  });
}

const bilingualCopy = "공동 의사 결정과 검토 자료 GovernanceEvidenceReferenceForMultilateralClassroomDecisions".repeat(6);
const rationale = "공동 의사 결정이 적합합니다. Shared oversight gives the classroom a documented correction path.";

const evidencePayload = { storyDecision: { optionKey: "multilateral", rationale, presentationVersion: originalStoryPresentation.presentationVersion } };
const savedProgress = { contractKey: storyKey, status: "submitted", submittedAt: "2026-12-10T00:00:00.000Z",
  evidencePayload, recordedStoryPresentation: originalStoryPresentation };

async function mountStoryFixture(page, baseURL, options = {}) {
  const contract = options.contract ?? { contractKey: storyKey, title: "Meridian conversation · 교실 경제", description: bilingualCopy,
    status: "active", storyPresentation: options.presentation ?? originalStoryPresentation,
    requirementsPayload: { items: [{ label: bilingualCopy }] } };
  const state = { contracts: [contract], record: options.progress ?? { contractKey: storyKey, status: "accepted" }, reads: 0, writes: [] };
  const player = { playerIdentifier: "CARD-42", displayName: "Fixture student", currencyCode: "ECO", status: "active" };
  const gameSession = { name: "Contract fixture", status: "active" };
  const expiresAt = "2099-08-28T03:00:00.000Z";
  const csrfToken = "C".repeat(43);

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
    if (path === "/players/me/contracts" && request.method() === "GET") {
      state.reads += 1;
      if (state.holdRead) await state.holdRead;
      if (state.readError) return route.fulfill({ status: 503, json: { error: { code: "read_unavailable" } } });
      return respond({
        ok: true,
        contracts: state.contracts,
        progress: [state.record, ...(state.extraProgress || [])],
      });
    }
    if (path === `/players/me/contracts/${storyKey}/submit` && request.method() === "POST") {
      expect((await request.allHeaders())["x-econovaria-csrf-token"]).toBe(csrfToken);
      state.writes.push(request.postDataJSON());
      const reply = await options.submit?.(state);
      if (reply) return route.fulfill(reply);
      state.record = savedProgress;
      return respond({
        ok: true, progress: savedProgress,
        storyRoleplay: { characterName: "Mera Dalen · 메라 달렌", dialogue: bilingualCopy },
      });
    }
    return route.fulfill({ status: 404, json: {} });
  });
  await page.goto("/?api=1#contracts");
  return state;
}

test("mounted Contracts shows Staff-authored submission requirements", async ({ page, baseURL }, testInfo) => {
  await page.setViewportSize(testInfo.project.name.includes("mobile") ? { width: 320, height: 568 } : { width: 1024, height: 540 });
  const contractKey = "workshop-observations";
  const manualText = "1. 교실 관찰 기록을 제출하세요. Use the <ledger> label & include quantities.\n2. Include InternationalWorkshopObservationsReferenceForClassroomEvidence.";
  const { writes } = await mountStoryFixture(page, baseURL, {
    contract: { contractKey, title: "Workshop observations", status: "active", description: "Summarize the workshop’s results.", instructions: "Write a short report.",
      requirementsPayload: { manualText } },
    progress: { contractKey, status: "in_progress" },
  });
  const detail = page.locator(".player-terminal-contract-detail");
  await expect(detail.getByRole("heading", { name: "Workshop observations" })).toBeVisible();
  const requirements = detail.getByRole("region", { name: "Submission requirements" });
  const requirement = requirements.getByRole("listitem");
  await expect(requirement).toHaveCount(1);
  expect(await requirement.locator("span").innerText()).toBe(manualText);
  await expect(requirement.locator("br")).toHaveCount(1);
  await expect(requirement.locator("ledger")).toHaveCount(0);
  await expect(detail.getByText("Write a short report.")).toBeVisible();
  await expect(detail.getByRole("button", { name: "Submit for review" })).toBeEnabled();
  await requirements.scrollIntoViewIfNeeded();
  await expect(requirements).toBeInViewport({ ratio: 0.99 });
  expect(await requirements.evaluate((element) => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(1);
  await page.screenshot({ path: testInfo.outputPath("staff-authored-contract-requirements.png"), animations: "disabled", scale: "css" });
  expect(writes).toEqual([]);
});

for (const viewport of [{ width: 320, height: 568 }, { width: 1024, height: 540 }, { width: 1440, height: 900 }]) {
  test(`mounted Contracts keeps the Story response readable and returns focus at ${viewport.width}px`, async ({ page, baseURL }, testInfo) => {
    const mobile = testInfo.project.name.includes("mobile");
    test.skip(mobile !== (viewport.width === 320), "Use touch at 320px and keyboard on desktop");
    await page.setViewportSize(viewport);
    const { writes } = await mountStoryFixture(page, baseURL);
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
    const action = detail.getByRole("button", { name: "Save choice" });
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
    await expect(response).toContainText("Your choice was saved.");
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

for (const viewport of [{ width: 320, height: 568 }, { width: 1024, height: 540 }]) {
  test(`mounted Story requires review after a presentation change at ${viewport.width}px`, async ({ page, baseURL }, testInfo) => {
    test.skip(testInfo.project.name.includes("mobile") !== (viewport.width === 320), "Match compact profile to its input mode");
    await page.setViewportSize(viewport);
    const updatedProgress = { ...savedProgress, recordedStoryPresentation: changedStoryPresentation,
      evidencePayload: { storyDecision: { ...evidencePayload.storyDecision, presentationVersion: changedStoryPresentation.presentationVersion } } };
    const state = await mountStoryFixture(page, baseURL, {
      submit: fixture => {
        if (fixture.writes.length === 1) {
          fixture.readError = true;
          return { status: 409, json: { error: { code: "story_presentation_changed", message: "internal source metadata" } } };
        }
        fixture.record = updatedProgress;
        return { json: { ok: true, progress: updatedProgress } };
      },
    });
    const detail = page.locator(".player-terminal-contract-detail");
    const original = detail.getByRole("radio", { name: /Multilateral governance/ });
    const action = detail.getByRole("button", { name: "Save choice" });
    const explanation = detail.getByRole("textbox", { name: "Your explanation" });
    const check = detail.getByRole("button", { name: "Check for updated choices" });
    await original.check();
    await explanation.fill(rationale);
    await action.click();
    await expect(check).toBeFocused();
    await expect(action).toBeDisabled();
    await expect(explanation).toHaveValue(rationale);
    expect(state.writes).toEqual([{ evidencePayload }]);

    state.readError = false;
    await check.click();
    await expect(check).toBeFocused();
    await expect(action).toBeDisabled();
    const beforeUpdate = state.reads;
    state.contracts[0].storyPresentation = changedStoryPresentation;
    await check.click();
    const updatedQuestion = detail.getByText(changedStoryPresentation.question, { exact: true });
    await expect(updatedQuestion).toBeFocused();
    expect(state.reads).toBeGreaterThan(beforeUpdate);
    await expect(original).toHaveCount(0);
    await expect(detail.getByRole("status")).toHaveText("The Story choices changed. Review them and choose an answer before saving.");
    const updated = detail.getByRole("radio", { name: /Independent regional councils/ });
    await expect(updated).not.toBeChecked();
    await expect(explanation).toBeHidden();
    await expect(page.getByRole("dialog", { name: "Story conversation" })).toHaveCount(0);
    await action.click();
    expect(state.writes).toEqual([{ evidencePayload }]);
    await updated.check();
    await expect(explanation).toHaveValue(rationale);
    expect(await detail.evaluate(element => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(1);
    await page.screenshot({ path: testInfo.outputPath("updated-story-choice.png") });
    await action.click();
    await expect(page.getByRole("dialog", { name: "Story conversation" })).toContainText("Your choice was saved.");
    expect(state.writes).toEqual([{ evidencePayload }, { evidencePayload: updatedProgress.evidencePayload }]);
  });

  test(`mounted Story checks a replacement assignment with the same wording at ${viewport.width}px`, async ({ page, baseURL }, testInfo) => {
    test.skip(testInfo.project.name.includes("mobile") !== (viewport.width === 320), "Match compact profile to its input mode");
    await page.setViewportSize(viewport);
    const originalReference = `scl_${"a".repeat(64)}`;
    const replacementReference = `scl_${"b".repeat(64)}`;
    const state = await mountStoryFixture(page, baseURL, {
      contract: { contractKey: storyKey, title: "Original Story assignment", status: "active",
        storyPresentation: originalStoryPresentation, storyContractRef: originalReference },
      submit: fixture => {
        if (fixture.writes.length === 1) {
          fixture.contracts[0] = { ...fixture.contracts[0], title: "Replacement Story assignment", storyContractRef: replacementReference };
          return { status: 409, json: { error: { code: "story_contract_changed", message: "Review the current assignment." } } };
        }
        fixture.record = savedProgress;
        return { json: { ok: true, contract: { storyContractRef: replacementReference }, progress: savedProgress } };
      },
    });
    const detail = page.locator(".player-terminal-contract-detail");
    const option = detail.getByRole("radio", { name: /Multilateral governance/ });
    const action = detail.getByRole("button", { name: "Save choice" });
    const explanation = detail.getByRole("textbox", { name: "Your explanation" });
    await option.check();
    await explanation.fill(rationale);
    await action.click();

    await expect(detail.getByRole("heading", { name: "Replacement Story assignment" })).toBeVisible();
    const question = detail.getByText(originalStoryPresentation.question, { exact: true });
    await expect(question).toBeFocused();
    await expect(question).toBeInViewport({ ratio: 1 });
    const reviewNotice = detail.getByRole("status");
    await expect(reviewNotice).toHaveText("This Story assignment changed. Review it and choose an answer before saving.");
    await expect(reviewNotice).toBeInViewport({ ratio: 1 });
    await expect(option).not.toBeChecked();
    await expect(page.getByRole("dialog", { name: "Story conversation" })).toHaveCount(0);
    await page.screenshot({ path: testInfo.outputPath("replacement-story-assignment.png"), animations: "disabled" });
    await action.click();
    expect(state.writes).toEqual([{ evidencePayload, storyContractRef: originalReference }]);
    await option.check();
    await expect(explanation).toHaveValue(rationale);
    await action.click();
    await expect(page.getByRole("dialog", { name: "Story conversation" })).toContainText("Your choice was saved.");
    expect(state.writes).toEqual([
      { evidencePayload, storyContractRef: originalReference },
      { evidencePayload, storyContractRef: replacementReference },
    ]);
  });

  test(`mounted Story revises the original wording after a definition edit at ${viewport.width}px`, async ({ page, baseURL }, testInfo) => {
    test.skip(testInfo.project.name.includes("mobile") !== (viewport.width === 320), "Match compact profile to its input mode");
    await page.setViewportSize(viewport);
    const revised = "Revised explanation for the original agreement. Shared oversight supports review across every region.";
    const revisedEvidence = { storyDecision: { ...evidencePayload.storyDecision, rationale: revised } };
    const state = await mountStoryFixture(page, baseURL, {
      presentation: changedStoryPresentation,
      progress: { ...savedProgress, status: "in_progress" },
      submit: fixture => {
        fixture.record = { ...savedProgress, evidencePayload: revisedEvidence, submittedAt: "2026-12-10T00:01:00.000Z" };
        return { json: { ok: true, progress: fixture.record } };
      },
    });
    const detail = page.locator(".player-terminal-contract-detail");
    await page.locator('[data-player-contract-tab="Revision Required"]').click();
    await expect(detail.getByText(originalStoryPresentation.question, { exact: true })).toBeVisible();
    await expect(detail.getByRole("radio", { name: /Multilateral governance/ })).toBeChecked();
    await expect(detail.getByRole("radio")).toHaveCount(1);
    await expect(detail).not.toContainText("Independent regional councils");
    const explanation = detail.getByRole("textbox", { name: "Your explanation" });
    await expect(explanation).toHaveValue(rationale);
    await explanation.fill(revised);
    await explanation.scrollIntoViewIfNeeded();
    await page.screenshot({ path: testInfo.outputPath("original-story-wording-revision.png") });
    await detail.getByRole("button", { name: "Send revised explanation" }).click();
    await expect(page.getByRole("dialog", { name: "Story conversation" })).toContainText("Your revised explanation was saved.");
    expect(state.writes).toEqual([{ evidencePayload: revisedEvidence }]);
    await page.reload();
    await page.locator('[data-player-contract-tab="Submitted"]').click();
    await expect(detail).toContainText("Multilateral governance");
    await expect(detail).toContainText(revised);
    await expect(detail).not.toContainText("Independent regional councils");
    expect(state.writes).toHaveLength(1);
  });
}

test("mounted Story hides a malformed current choice and allows a versionless explanation revision", async ({ page, baseURL }, testInfo) => {
  test.skip(!testInfo.project.name.includes("mobile"), "Exercise the mixed-version ordering at 320px");
  await page.setViewportSize({ width: 320, height: 568 });
  const revised = "An updated explanation for the originally saved council choice.";
  const revision = { storyDecision: { optionKey: "multilateral", rationale: revised } };
  const state = await mountStoryFixture(page, baseURL, {
    presentation: { ...originalStoryPresentation, presentationVersion: "incomplete" },
    submit: fixture => {
      fixture.record = { contractKey: storyKey, status: "submitted", evidencePayload: revision, submittedAt: "2026-12-10T00:01:00.000Z" };
      return { json: { ok: true, progress: fixture.record } };
    },
  });
  const detail = page.locator(".player-terminal-contract-detail");
  await expect(detail).toContainText("Story choices are unavailable. Refresh Contracts to check again.");
  await expect(detail.getByRole("radio")).toHaveCount(0);
  await expect(detail.getByRole("button", { name: "Save choice" })).toHaveCount(0);
  expect(state.writes).toEqual([]);
  state.contracts[0].storyPresentation = changedStoryPresentation;
  const olderProgress = { contractKey: storyKey, status: "in_progress", submittedAt: savedProgress.submittedAt,
    evidencePayload: { storyDecision: { optionKey: "multilateral", rationale } } };
  state.record = { ...olderProgress, recordedStoryPresentation: null };
  await page.evaluate(() => window.Econovaria.playerTerminal.refreshResources(["contracts"]));
  await page.locator('[data-player-contract-tab="Revision Required"]').click();
  await expect(detail).toContainText("Meridian conversation");
  await expect(detail).toContainText("We couldn’t verify the saved choice for this revision.");
  await expect(detail.getByRole("button", { name: "Send revised explanation" })).toHaveCount(0);
  await expect(detail).not.toContainText("Independent regional councils");
  expect(state.writes).toEqual([]);
  state.record = olderProgress;
  await page.evaluate(() => window.Econovaria.playerTerminal.refreshResources(["contracts"]));
  await expect(detail.getByRole("radio", { name: "Original choice wording unavailable" })).toBeChecked();
  await expect(detail).not.toContainText("Independent regional councils");
  await detail.getByRole("textbox", { name: "Your explanation" }).fill(revised);
  await detail.getByRole("button", { name: "Send revised explanation" }).click();
  await expect(page.getByRole("dialog", { name: "Story conversation" })).toContainText("Your revised explanation was saved.");
  expect(state.writes).toEqual([{ evidencePayload: revision }]);
});


for (const viewport of [{ width: 320, height: 568 }, { width: 1024, height: 540 }]) {
  test(`mounted Story choice can be checked without another write at ${viewport.width}px`, async ({ page, baseURL }, testInfo) => {
    test.skip(testInfo.project.name.includes("mobile") !== (viewport.width === 320), "Match compact profile to its input mode");
    await page.setViewportSize(viewport);
    const state = await mountStoryFixture(page, baseURL, {
      submit: ({ writes }) => ({
        status: writes.length === 1 ? 400 : 504,
        json: { requestId: "story-synthetic-89", error: { code: "invalid_player_contract_submit_request", message: "internal handler text" } },
      }),
    });
    const detail = page.locator(".player-terminal-contract-detail");
    await page.locator('[data-player-contract-tab="Active"]').click();
    await detail.getByRole("radio", { name: /Multilateral governance/ }).check();
    const explanation = detail.getByRole("textbox", { name: "Your explanation" });
    await explanation.fill(rationale);
    const action = detail.getByRole("button", { name: "Save choice" });
    const status = detail.getByRole("status");
    const check = detail.getByRole("button", { name: "Check saved response" });
    await action.click();
    await expect(status).toHaveText("Your response wasn’t accepted. Choose an answer and check that your explanation is 20–4,000 characters.");
    await expect(status).toBeFocused();
    await expect(action).toBeEnabled();
    await expect(explanation).toHaveValue(rationale);
    await expect(check).toBeHidden();
    await page.evaluate(() => window.Econovaria.playerTerminal.requestRender());
    await expect(explanation).toHaveValue(rationale);
    await expect(action).toBeEnabled();

    await action.click();
    await expect(status).toHaveText("We couldn’t confirm your response. Check what was saved in Contracts.");
    await expect(check).toBeFocused();
    await expect(action).toBeDisabled();
    await expect(explanation).toHaveJSProperty("readOnly", true);
    await expect(explanation).toHaveValue(rationale);
    await expect(page.getByText(/INVALID_PLAYER_CONTRACT_SUBMIT_REQUEST/)).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Refresh and check result" })).toHaveCount(0);
    await expect(detail).not.toContainText("internal handler text");
    const viewportAction = await check.boundingBox();
    expect(viewportAction.height).toBeGreaterThanOrEqual(44);
    expect(viewportAction.y).toBeGreaterThan(0);
    expect(viewportAction.y + viewportAction.height).toBeLessThanOrEqual(viewport.height);
    await expect(page.getByRole("dialog", { name: "Story conversation" })).toHaveCount(0);
    expect(await detail.evaluate(element => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(1);
    await page.screenshot({ path: testInfo.outputPath("unconfirmed-story-choice.png") });

    const reads = state.reads;
    state.readError = true;
    await check.click();
    await expect(status).toHaveText("We couldn’t load your saved response. You can check again.");
    expect(state.reads).toBeGreaterThan(reads);
    state.readError = false;
    await check.click();
    await expect(status).toHaveText("Contracts hasn’t confirmed this response yet. You can check again.");
    await expect(check).toBeFocused();
    await expect(action).toBeDisabled();
    state.record = savedProgress;
    await check.click();
    await expect(page.getByText("Your choice was saved.", { exact: true })).toBeVisible();
    const submitted = page.locator('[data-player-contract-tab="Submitted"]');
    await expect(submitted).toBeFocused();
    await submitted.click();
    await expect(detail).toContainText(rationale);
    expect(state.writes).toEqual([{ evidencePayload }, { evidencePayload }]);
  });

  test(`mounted Story choice keeps confirmed success when Contracts cannot refresh at ${viewport.width}px`, async ({ page, baseURL }, testInfo) => {
    test.skip(testInfo.project.name.includes("mobile") !== (viewport.width === 320), "Match compact profile to its input mode");
    await page.setViewportSize(viewport);
    const state = await mountStoryFixture(page, baseURL, {
      submit: fixture => {
        fixture.record = savedProgress;
        fixture.readError = true;
        return { json: { ok: true, progress: savedProgress } };
      },
    });
    const detail = page.locator(".player-terminal-contract-detail");
    await page.locator('[data-player-contract-tab="Active"]').click();
    await detail.getByRole("radio", { name: /Multilateral governance/ }).check();
    await detail.getByRole("textbox", { name: "Your explanation" }).fill(rationale);
    await detail.getByRole("button", { name: "Save choice" }).click();
    const dialog = page.getByRole("dialog", { name: "Story conversation" });
    await expect(dialog).toContainText("Your choice was saved.");
    await expect(dialog).toContainText("Contracts could not refresh yet.");
    await page.screenshot({ path: testInfo.outputPath("confirmed-story-choice-refresh-failed.png") });
    await dialog.getByRole("button", { name: "Continue" }).click();
    const check = page.getByRole("button", { name: "Check saved response" });
    await expect(check).toBeFocused();
    await expect(page.getByRole("button", { name: "Save choice" })).toBeDisabled();
    let releaseRead;
    state.holdRead = new Promise(resolve => { releaseRead = resolve; });
    await check.press("Enter");
    state.readError = false;
    releaseRead();
    await expect(page.locator('[data-player-contract-tab="Submitted"]')).toBeFocused();
    expect(state.writes).toEqual([{ evidencePayload }]);
  });
}


test("a delayed saved Story response does not open over a different Contract", async ({ page, baseURL }, testInfo) => {
  test.skip(testInfo.project.name.includes("mobile"), "Exercise this ordering once over the installed cookie BFF");
  await page.setViewportSize({ width: 1024, height: 540 });
  let finishWrite;
  const hold = new Promise(resolve => { finishWrite = resolve; });
  const state = await mountStoryFixture(page, baseURL, {
    submit: async () => {
      await hold;
      return { json: { ok: true, progress: savedProgress } };
    },
  });
  const detail = page.locator(".player-terminal-contract-detail");
  await detail.getByRole("radio", { name: /Multilateral governance/ }).check();
  await detail.getByRole("textbox", { name: "Your explanation" }).fill(rationale);
  await detail.getByRole("button", { name: "Save choice" }).click();
  await expect.poll(() => state.writes.length).toBe(1);
  const alternate = { contractKey: "alternate-class-contract", title: "Alternate classroom Contract", status: "active" };
  state.contracts = [alternate];
  state.extraProgress = [{ contractKey: alternate.contractKey, status: "accepted" }];
  await page.evaluate(() => window.Econovaria.playerTerminal.refreshResources(["contracts"]));
  await expect(detail).toContainText(alternate.title);
  const reads = state.reads;
  finishWrite();
  await expect.poll(() => state.reads).toBeGreaterThan(reads);
  await expect(detail).toContainText(alternate.title);
  await expect(page.getByRole("dialog", { name: "Story conversation" })).toHaveCount(0);
  expect(state.writes).toEqual([{ evidencePayload }]);
});
