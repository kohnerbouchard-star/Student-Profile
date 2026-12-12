import { test, expect } from "@playwright/test";
import { openConnectedDepartureFixture } from "../fixtures/world-departure-browser.mjs";

test("installed World checks the original departure and confirms only the matching active trip", async ({ page, baseURL }, testInfo) => {
  await page.setViewportSize(testInfo.project.name.includes("mobile") ? { width: 320, height: 568 } : { width: 1024, height: 540 });
  const state = await openConnectedDepartureFixture(page, baseURL);
  const destination = page.getByRole("combobox", { name: "Destination", exact: true });
  const quote = page.locator('[data-world-form="travelExecute"]');
  const travelPanel = page.locator('[aria-labelledby="world-travel-title"]');
  const active = page.locator(".player-world-journey");
  const check = quote.getByRole("button", { name: "Check your trip", exact: true });
  const status = page.locator(".player-world-page-status");
  await expect(destination).toBeEnabled();
  await expect(travelPanel.getByRole("heading", { name: state.originName })).toBeVisible();
  await expect(destination.locator('option[value="loc_finish"]')).toHaveText(`${state.destinationName} · Normal`);
  await destination.selectOption("loc_finish");
  const selectedDestination = travelPanel.locator("[data-world-destination-selection]");
  await expect(selectedDestination).toHaveText(`${state.destinationName} · Normal`);
  expect(state.writes).toEqual([]);
  await page.getByRole("button", { name: "Calculate authoritative quote" }).press("Enter");
  const quoteExpiry = quote.locator("time");
  await expect(quoteExpiry).toHaveAttribute("datetime", state.quoteExpiry);
  await expect(quoteExpiry).toHaveText(/UTC$/u);
  await expect(quoteExpiry).not.toHaveText(state.quoteExpiry);
  await expect(quote.locator("ol li")).toContainText(`${state.originName} → ${state.destinationName}`);
  await expect(selectedDestination).toHaveText(`${state.destinationName} · Normal`);
  await expect(travelPanel).not.toContainText(/\b(?:loc_|rte_)|world revision|route revision/iu);
  expect(await quote.evaluate((form) => form.scrollWidth - form.clientWidth)).toBeLessThanOrEqual(1);
  await quote.locator("ol").scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath("world-reviewed-named-travel.png"), animations: "disabled", scale: "css" });
  await quote.getByRole("button", { name: "Confirm travel" }).press("Enter");
  await expect(check).toBeEnabled();
  await expect(quote).toContainText("We couldn’t confirm your departure. Check your trip before trying again.");
  await expect(page.getByText("Do not submit a different request", { exact: true })).toHaveCount(0);
  await expect(quote.getByRole("button", { name: "Recover departure result" })).toBeEnabled();
  await expect(destination).toBeDisabled();
  await page.evaluate(() => { location.hash = "dashboard"; });
  await expect(page.locator('[data-page="dashboard"]')).toBeVisible();
  await page.evaluate(() => { location.hash = "world"; });
  await expect(check).toBeEnabled();
  await expect(destination).toBeDisabled();

  for (const [response, message] of [
    [{ json: { ok: true, context: state.missing } }, "This check didn’t confirm your departure."],
    [{ status: 403, json: { error: { code: "denied" } } }, "We couldn’t check your trip. Your departure is still unconfirmed."],
    [{ json: { ok: true, context: state.mismatch } }, "This check didn’t confirm your departure."],
  ]) {
    state.result = () => response;
    const before = state.reads;
    await check.press("Enter");
    await expect.poll(() => state.reads).toBeGreaterThan(before);
    await expect(status).toHaveText(message);
    await expect(check).toBeFocused();
    await expect(destination).toBeDisabled();
  }
  await expect(active).toContainText(`${state.originName} → ${state.destinationName}`);
  state.result = () => ({ json: { ok: true, context: state.matched } });
  await check.press("Enter");
  await expect(status).toHaveText("Departure confirmed. Your trip is in progress.");
  await expect(check).toHaveCount(0);
  const activeHeading = active.locator("#worldActiveJourneyHeading");
  await expect(activeHeading).toBeFocused();
  await expect(activeHeading).toContainText(`${state.originName} → ${state.destinationName}`);
  const arrival = travelPanel.locator("time");
  await expect(arrival).toHaveAttribute("datetime", state.arrivalAt);
  await expect(arrival).toHaveText(/2090.*03:12:20.*UTC/u);
  await expect(travelPanel).not.toContainText(/\b(?:loc_|rte_)|world revision|route revision/iu);
  expect(await active.evaluate((trip) => trip.scrollWidth - trip.clientWidth)).toBeLessThanOrEqual(1);
  await expect(active).toContainText("ELD 1.25");
  await expect(destination).toBeDisabled();
  await expect(page.getByText("Finish this trip before requesting another quote.")).toBeVisible();
  await expect(page.getByText("Do not submit a different request", { exact: true })).toHaveCount(0);
  await active.scrollIntoViewIfNeeded();
  await expect(active).toBeInViewport();
  await page.screenshot({ path: testInfo.outputPath("world-confirmed-departure.png"), animations: "disabled", scale: "css" });
  expect(state.writes.map(({ path }) => path)).toEqual(["/players/me/travel/quotes", "/players/me/travel"]);
  expect(state.writes[1].payload).toMatchObject({ quoteId: state.quoteId });
  expect(state.writes[1].idempotencyKey).toBeTruthy();
});

test("installed World restores only the scoped trip receipt across reload and arrival", async ({ page, baseURL }, testInfo) => {
  await page.setViewportSize(testInfo.project.name.includes("mobile") ? { width: 320, height: 568 } : { width: 1024, height: 540 });
  const scopeRef = `trs_${"a".repeat(32)}`;
  const state = await openConnectedDepartureFixture(page, baseURL, { receiptScope: scopeRef });
  const quoteForm = page.locator('[data-world-form="travelExecute"]');
  const destination = page.locator('[data-world-form="travelQuote"] select');
  const check = page.getByRole("button", { name: "Check your trip", exact: true });
  const dismiss = page.getByRole("button", { name: "Dismiss receipt" });
  const journal = () => page.evaluate(() => Object.fromEntries(Object.entries(sessionStorage).filter(([key]) => key.startsWith("econovaria.player.travel-recovery."))));

  await destination.selectOption("loc_finish");
  await page.getByRole("button", { name: "Calculate authoritative quote" }).press("Enter");
  await quoteForm.getByRole("button", { name: "Confirm travel" }).press("Enter");
  await expect(check).toBeEnabled();
  const replay = quoteForm.getByRole("button", { name: "Recover departure result" });
  await expect(replay).toBeEnabled();
  state.executionResponse = { status: 409, json: { error: { code: "world_travel_unavailable" } } };
  await replay.press("Enter");
  await expect.poll(() => state.writes.length).toBe(3);
  await expect(replay).toBeDisabled();
  await expect(check).toBeEnabled();
  expect(state.writes[2]).toEqual(state.writes[1]);
  expect(await journal()).toEqual({ [`econovaria.player.travel-recovery.v1.${scopeRef}`]: state.quoteId });
  await page.reload();
  await expect(check).toBeEnabled();
  await expect(quoteForm).toHaveCount(0);
  await expect(destination).toBeDisabled();
  expect(state.receiptReads).toHaveLength(0);

  await check.press("Enter");
  await expect(page.getByRole("status").filter({ hasText: "No trip receipt was found. Your departure is still unconfirmed." })).toBeVisible();
  await expect(check).toBeFocused();
  await expect(dismiss).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Close quote if expired" })).toHaveCount(0);
  state.receiptResponse = { status: 403, json: { error: { code: "denied" } } };
  await check.press("Enter");
  await expect(page.getByText("We couldn’t check your trip receipt. Your departure is still unconfirmed.")).toBeVisible();
  await expect(destination).toBeDisabled();
  state.receiptResponse = { json: { receipt: state.matched.travel.activeJourney } };
  state.result = () => ({ json: { ok: true, context: state.matched } });
  const readsBeforeConfirmation = state.reads;
  await check.press("Enter");
  const recordedTrip = page.getByRole("region", { name: "Trip receipt", exact: true });
  await expect(recordedTrip.getByRole("heading")).toBeFocused();
  await expect(recordedTrip).toContainText("In progress when checked");
  await expect.poll(() => state.reads).toBeGreaterThan(readsBeforeConfirmation);
  await expect(page.getByRole("button", { name: "Complete eligible arrival" })).toBeEnabled();
  await expect(dismiss).toHaveCount(0);
  await expect(destination).toBeDisabled();
  expect(state.receiptReads).toHaveLength(3);

  state.receiptScope = `trs_${"b".repeat(32)}`;
  state.result = () => ({ json: { ok: true, context: state.missing } });
  await page.reload();
  await expect(destination).toBeEnabled();
  await expect(check).toHaveCount(0);
  expect(state.receiptReads).toHaveLength(3);

  state.receiptScope = scopeRef;
  const completedAt = "2090-02-05T03:28:38.123456Z";
  state.receiptResponse = { json: { receipt: { ...state.matched.travel.activeJourney, status: "completed", completedAt } } };
  state.result = () => ({ json: { ok: true, context: state.matched } });
  await page.reload();
  await expect(check).toBeEnabled();
  await expect(page.getByRole("button", { name: "Complete eligible arrival" })).toBeEnabled();
  await expect(destination).toBeDisabled();
  state.result = () => ({ status: 503, json: { error: { code: "world_runtime_unavailable" } } });
  await check.press("Enter");
  const completed = page.getByRole("region", { name: "Completed trip receipt" });
  await expect(completed.getByRole("heading")).toBeFocused();
  await expect(page.getByRole("button", { name: "Complete eligible arrival" })).toHaveCount(0);
  await expect(page.locator(".player-world-page-status")).toHaveText("Your trip is complete. Refresh World to check your current location.");
  state.result = () => ({ json: { ok: true, context: { ...state.missing,
    travel: { ...state.missing.travel, state: { ...state.missing.travel.state, currentLocationId: "loc_finish", revision: 3 } },
  } } });
  await page.getByRole("button", { name: "Refresh", exact: true }).press("Enter");
  await expect(page.getByRole("heading", { name: state.destinationName })).toBeVisible();
  await expect(destination).toBeDisabled();
  expect(await completed.evaluate((receipt) => receipt.scrollWidth - receipt.clientWidth)).toBeLessThanOrEqual(1);
  await expect(completed).toContainText(`${state.originName} → ${state.destinationName}`);
  await expect(completed).toContainText("Settled fare");
  await expect(completed).toContainText("ELD 1.25");
  await expect(completed.locator("time").last()).toHaveAttribute("datetime", completedAt);
  await expect(completed.locator("time").last()).toHaveText(/03:28:38.*UTC/u);
  await expect(dismiss).toBeVisible();
  await expect(destination).toBeDisabled();
  await completed.getByRole("heading").scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath("world-restored-completed-receipt.png"), animations: "disabled", scale: "css" });
  await completed.locator("time").last().scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath("world-restored-completed-receipt-facts.png"), animations: "disabled", scale: "css" });
  await dismiss.press("Enter");
  await expect(completed).toHaveCount(0);
  await expect(destination).toBeEnabled();
  await expect(destination).toBeFocused();
  await expect(destination.locator('option[value="loc_start"]')).toHaveText(`${state.originName} · Normal`);
  expect(await journal()).toEqual({});
  expect(state.writes.map(({ path }) => path)).toEqual(["/players/me/travel/quotes", "/players/me/travel", "/players/me/travel"]);
  expect(state.receiptReads).toHaveLength(4);
});

test("installed World clears a definitively rejected first departure without replaying it", async ({ page, baseURL }) => {
  const scopeRef = `trs_${"c".repeat(32)}`;
  const state = await openConnectedDepartureFixture(page, baseURL, { receiptScope: scopeRef });
  const destination = page.getByRole("combobox", { name: "Destination", exact: true });
  const quoteForm = page.locator('[data-world-form="travelExecute"]');
  state.executionResponse = { status: 409, json: { error: { code: "world_travel_unavailable" } } };
  await destination.selectOption("loc_finish");
  await page.getByRole("button", { name: "Calculate authoritative quote" }).press("Enter");
  await quoteForm.getByRole("button", { name: "Confirm travel" }).press("Enter");
  await expect(page.locator(".player-world-page-status")).toHaveText("World state changed. Refresh and review the current conditions.");
  await expect(destination).toBeEnabled();
  await expect(page.getByRole("button", { name: "Check your trip", exact: true })).toHaveCount(0);
  expect(await page.evaluate(key => sessionStorage.getItem(key), `econovaria.player.travel-recovery.v1.${scopeRef}`)).toBeNull();
  await page.reload();
  await expect(destination).toBeEnabled();
  expect(state.receiptReads).toHaveLength(0);
  expect(state.writes.map(({ path }) => path)).toEqual(["/players/me/travel/quotes", "/players/me/travel"]);
});

async function openWorldFixture(page, baseURL) {
  // Isolated real installer/renderer fixture, not the complete application bootstrap.
  // Deliberately inert, static fixture: never sanitize or embed application HTML.
  // Keep the production stylesheet cascade, but omit every bootstrap script.
  const shell = `<!doctype html>
<html lang="en"><head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>World quote review fixture</title>
  <link rel="stylesheet" href="./css/player-terminal-recovery-base.css" />
  <link rel="stylesheet" href="./css/player-terminal-recovery-core.css" />
  <link rel="stylesheet" href="./css/player-terminal-recovery-ux.css" />
  <link rel="stylesheet" href="./css/player-terminal-recovery-polish.css" />
  <link rel="stylesheet" href="./css/player-terminal-recovery-normalization.css" />
  <link rel="stylesheet" href="./css/player-terminal-tokens.css" />
  <link rel="stylesheet" href="./css/player-terminal-foundation.css" />
  <link rel="stylesheet" href="./css/player-terminal-recovery-shell-compat.css" />
  <link rel="stylesheet" href="./css/routes/player-terminal-shared-layout.css" />
  <link rel="stylesheet" href="./css/routes/player-terminal-shared-cards.css" />
  <link rel="stylesheet" href="./css/routes/player-terminal-shared-lists.css" />
  <link rel="stylesheet" href="./css/routes/player-terminal-shared-states.css" />
  <link rel="stylesheet" href="./css/routes/player-terminal-shared-details.css" />
  <link rel="stylesheet" href="./css/routes/player-terminal-shared-responsive.css" />
  <link rel="stylesheet" href="./css/routes/player-terminal-shared-overlays.css" />
  <link rel="stylesheet" href="./css/player-terminal-recovery-route-compat.css" />
  <link rel="stylesheet" href="./css/routes/player-terminal-dashboard.css" />
  <link rel="stylesheet" href="./css/player-terminal-skeletons.css" />
  <link rel="stylesheet" href="./css/player-terminal-skeleton-geometry.css" />
  <link rel="stylesheet" href="./css/player-terminal-recovery.css" />
  <link rel="stylesheet" href="./css/player-story-cutscene.css" />
  <link rel="stylesheet" href="./css/player-world-runtime.css" />
  <link rel="stylesheet" href="./css/player-terminal-interior-v2.css" />
  <link rel="stylesheet" href="./css/player-terminal-finance-v2.css" />
  <link rel="stylesheet" href="./css/player-terminal-communications-v2.css" />
  <link rel="stylesheet" href="./css/player-terminal-economy-items-v2.css" />
  <link rel="stylesheet" href="./css/player-terminal-operations-v2.css" />
  <link rel="stylesheet" href="./css/player-terminal-business-v2.css" />
  <link rel="stylesheet" href="./css/player-terminal-world-v2.css" />
  <link rel="stylesheet" href="./css/business-phase12-touch-targets.css" />
</head><body></body></html>`;
  await page.route(new URL("/", baseURL).href, route => route.fulfill({ contentType: "text/html", body: shell }));
  await page.goto("/");
  await expect(page.locator("script")).toHaveCount(0);
}

test("native World installer quote review and unchanged confirmation", async ({ page, baseURL }) => {
  await openWorldFixture(page, baseURL);
  await page.evaluate(async () => {
    const { installWorldRuntimeFlow } = await import("/src/features/world/world-runtime-flow.js");
    const { renderWorldPage } = await import("/src/pages/world-page.js");
    const { getWorldRouteViewState } = await import("/src/features/world/world-route-view-state.js");
    const { PreviewTransport } = await import("/src/api/preview-transport.js");
    const model = await new PreviewTransport({simulateWrites:true}).request({endpointKey:"worldRuntime",method:"GET"});
    model.travel={state:{status:"available",currentLocationId:"loc_start"},activeJourney:null};
    model.world={revision:7,locations:[{publicLocationId:"loc_start",availability:"normal"},{publicLocationId:"loc_finish",availability:"normal"}],routes:[{publicRouteId:"rte_test",status:"open",revision:3}]};
    const capabilities={routes:{world:true},actions:{travelQuote:true,travelExecute:true}};
    const mount=document.createElement("main");document.body.replaceChildren(mount);
    const state={status:"ready",route:"world",data:{worldRuntime:model,capabilities}};
    window.quoteFixtureCalls=[];
    const config={authenticated:true,csrfToken:"C".repeat(43),gameSessionId:"fixture-game",requestTimeoutMs:5000,writeCooldownMs:0,capabilities,allowedImageHosts:[],apiCall:async context=>{
      window.quoteFixtureCalls.push({key:context.endpointKey,payload:context.payload});
      if(context.method==="GET")return model;
      if(context.endpointKey==="travelQuote")return {quote:{publicQuoteId:"trq_"+"1".repeat(32),fromLocationId:"loc_start",toLocationId:"loc_finish",currencyCode:"ELD",totalCostMinor:125,totalDurationMinutes:12,routeStateRevision:7,status:"created",expiresAt:new Date(Date.now()+120000).toISOString(),legs:[{publicRouteId:"rte_test",fromLocationId:"loc_start",toLocationId:"loc_finish",mode:"land",costMinor:125,durationMinutes:12,routeRevision:3}]}};
      return {journey:{publicJourneyId:"trj_"+"2".repeat(32),status:"in_transit"}};
    }};
    const render=()=>{mount.innerHTML=renderWorldPage(model,{...getWorldRouteViewState(),capabilities});};
    window.quoteFixture=installWorldRuntimeFlow({mount,config,terminal:{getState:()=>state,subscribe:()=>()=>{},requestRender:render,refresh:async()=>{}}});render();
  });
  const destination = page.getByRole("combobox", {name:"Destination",exact:true});
  await expect(destination).toBeEnabled();
  await destination.selectOption("loc_finish");
  await page.locator('[data-world-form="travelQuote"] button[type="submit"]').click();
  const quote=page.locator('[data-world-form="travelExecute"]');
  await expect(quote).toContainText("Expires");
  await expect(quote.locator("ol li")).toContainText("Start → Finish");
  await expect(quote).not.toContainText(/revision|loc_/iu);
  await expect(quote.getByRole("button",{name:"Confirm travel"})).toBeEnabled();
  await page.setViewportSize({width:320,height:800});
  expect(await quote.evaluate(node=>node.scrollWidth<=node.clientWidth+1)).toBeTruthy();
  await quote.getByRole("button",{name:"Confirm travel"}).focus();await page.keyboard.press("Enter");
  await expect.poll(()=>page.evaluate(()=>window.quoteFixtureCalls.filter(c=>c.key==="travelExecute").length)).toBe(1);
  expect(await page.evaluate(()=>window.quoteFixtureCalls.find(c=>c.key==="travelExecute").payload)).toEqual({quoteId:"trq_"+"1".repeat(32)});
  await page.evaluate(()=>window.quoteFixture.destroy());
});

test("served World quote details and confirmation fit the travel panel", async ({ page, baseURL }, testInfo) => {
  test.skip(testInfo.project.name.includes("mobile"), "The exact viewport matrix runs in desktop browser projects.");
  const origin = new URL(baseURL).origin;
  await page.route("**/*", (route) => {
    const request = route.request();
    if (new URL(request.url()).origin !== origin || !["GET", "HEAD"].includes(request.method())) {
      return route.abort("blockedbyclient");
    }
    return route.continue();
  });
  await page.addInitScript(() => {
    window.ECONOVARIA_PLAYER_TERMINAL_CONFIG = {
      usePreviewData: true,
      simulatePreviewWrites: true,
      preserveProductSurface: true,
    };
  });

  for (const viewport of [
    { width: 320, height: 568 },
    { width: 390, height: 844 },
    { width: 1024, height: 540 },
    { width: 1440, height: 900 },
  ]) {
    await page.setViewportSize(viewport);
    await page.goto(`/?preview=1&layout=${viewport.width}#world`);
    const campaign = page.locator('section[aria-labelledby="world-campaign-title"]');
    const targeting = campaign.locator(".player-world-facts > div")
      .filter({ has: page.getByText("Location targeting", { exact: true }) });
    await expect(targeting.locator("dd")).toHaveText("No match shown");
    await expect(campaign.getByText("Local impact", { exact: true })).toHaveCount(0);
    await expect(campaign.getByLabel("Campaign history")).toContainText("Arrival orientation completed.");
    expect(await targeting.evaluate((item) => item.scrollWidth - item.clientWidth)).toBeLessThanOrEqual(1);

    const destination = page.getByRole("combobox", { name: "Destination", exact: true });
    await expect(destination).toBeEnabled();
    await destination.selectOption("loc_northreach_capital_v1");
    await destination.focus();
    await expect(destination).toBeFocused();
    await expect(destination).toHaveValue("loc_northreach_capital_v1");
    const destinationFit = await destination.evaluate((select) => {
      const label = select.closest("label");
      const panel = select.closest(".player-world-map-panel");
      const bounds = select.getBoundingClientRect();
      return {
        labelOverflow: label.scrollWidth - label.clientWidth,
        panelOverflow: panel.scrollWidth - panel.clientWidth,
        selectOverhang: bounds.right - label.getBoundingClientRect().right,
        selectHeight: bounds.height,
      };
    });
    expect(destinationFit.labelOverflow, `Destination label at ${viewport.width}px`).toBeLessThanOrEqual(1);
    expect(destinationFit.panelOverflow, `Travel panel before quote at ${viewport.width}px`).toBeLessThanOrEqual(1);
    expect(destinationFit.selectOverhang, `Destination select at ${viewport.width}px`).toBeLessThanOrEqual(1);
    expect(destinationFit.selectHeight, `Destination touch target at ${viewport.width}px`).toBeGreaterThanOrEqual(44);
    await expect.poll(() => destination.evaluate((select) => {
      const rect = select.getBoundingClientRect();
      const x = rect.left + rect.width / 2;
      return [rect.top + 3, rect.bottom - 3].every(y => select.contains(document.elementFromPoint(x, y)));
    })).toBe(true);
    const calculate = page.getByRole("button", { name: "Calculate authoritative quote", exact: true });
    if (viewport.width === 390) {
      await calculate.click();
    } else {
      await calculate.focus();
      await page.keyboard.press("Enter");
    }

    const quote = page.locator('[data-world-form="travelExecute"]');
    await expect(quote).toContainText("ELD 1.25");
    const confirm = quote.getByRole("button", { name: "Confirm travel", exact: true });
    await expect(confirm).toBeEnabled();
    const overflow = await quote.evaluate((form) => {
      const panel = form.closest(".player-world-map-panel");
      const facts = form.querySelector(".player-world-facts");
      const guidance = form.querySelector("p[role=status]");
      const text = document.createRange();
      text.selectNodeContents(guidance);
      return {
        pane: panel.scrollWidth - panel.clientWidth,
        quote: form.scrollWidth - form.clientWidth,
        facts: facts.scrollWidth - facts.clientWidth,
        guidance: Math.max(...Array.from(text.getClientRects(), line => line.right - panel.getBoundingClientRect().right)),
      };
    });
    expect(overflow.pane, `Travel panel with quote at ${viewport.width}px`).toBeLessThanOrEqual(1);
    expect(overflow.quote).toBeLessThanOrEqual(1);
    expect(overflow.facts).toBeLessThanOrEqual(1);
    expect(overflow.guidance).toBeLessThanOrEqual(0);

    await confirm.focus();
    await expect(confirm).toBeFocused();
    await expect.poll(() => confirm.evaluate((button) => {
      const rect = button.getBoundingClientRect();
      const x = rect.left + rect.width / 2;
      return [rect.top + 3, rect.bottom - 3].every(y => button.contains(document.elementFromPoint(x, y)));
    })).toBe(true);
  }
});

test("native World residency reconciles a lost write by read without resubmitting", async ({ page, baseURL }) => {
  await openWorldFixture(page, baseURL);
  await page.evaluate(async () => {
    const { installWorldRuntimeFlow } = await import("/src/features/world/world-runtime-flow.js");
    const { renderPlayerRoute } = await import("/src/core/route-renderer.js");
    const { PreviewTransport } = await import("/src/api/preview-transport.js");
    const model = await new PreviewTransport({ simulateWrites: true }).request({ endpointKey: "worldRuntime", method: "GET" });
    model.residency = {
      currentCountryId: "eldoran", currencyCode: "ELD", eligibleCountryIds: ["valerion", "meridian"],
      pendingCountryId: null, revision: 3,
    };
    const session = { playerId: "fixture-player", playerSessionId: "fixture-session", gameSessionId: "fixture-game" };
    const capabilities = { routes: { world: true }, actions: { residencyRequest: true } };
    const state = {
      status: "ready", route: "world",
      data: { worldRuntime: model, session, capabilities, resourceStatus: { worldRuntime: { state: "ready" } } },
    };
    const mount = document.createElement("main");
    document.body.replaceChildren(mount);
    window.residencyFixtureCalls = [];
    let reads = 0;
    const config = {
      authenticated: true, csrfToken: "C".repeat(43), gameSessionId: session.gameSessionId,
      requestTimeoutMs: 5000, writeCooldownMs: 0, capabilities, allowedImageHosts: [],
      async apiCall({ endpointKey, method, payload }) {
        const call = { endpointKey, method };
        if (payload != null) call.payload = payload;
        window.residencyFixtureCalls.push(call);
        if (endpointKey === "residencyRequest" && method === "POST") {
          throw Object.assign(new Error("Synthetic residency response lost"), { code: "NETWORK_ERROR", status: 0 });
        }
        if (endpointKey === "worldRuntime" && method === "GET") {
          reads += 1;
          if (reads === 1) return model;
          if (reads === 2) return { ...model, residency: { ...model.residency, revision: 4, pendingCountryId: "valerion" } };
        }
        throw new Error(`Unexpected fixture request: ${method} ${endpointKey}`);
      },
    };
    const render = () => {
      mount.innerHTML = renderPlayerRoute({ route: "world", data: state.data, ui: {}, config });
    };
    window.residencyFixture = installWorldRuntimeFlow({
      mount, config, terminal: { getState: () => state, subscribe: () => () => {}, requestRender: render, refresh: async () => {} },
    });
    render();
  });
  try {
    const residency = page.getByRole("region", { name: "Eldoran", exact: true });
    const destination = residency.getByRole("combobox", { name: "Eligible destination" });
    const submit = residency.getByRole("button", { name: "Request residency review", exact: true });
    const reconcile = residency.getByRole("button", { name: "Refresh residency", exact: true });
    const uncertainty = residency.getByText(/Residency request outcome unconfirmed/);
    const revision = residency.locator('input[name="expectedRevision"]');
    const calls = () => page.evaluate(() => window.residencyFixtureCalls);
    const post = { endpointKey: "residencyRequest", method: "POST", payload: { countryId: "valerion", expectedRevision: 3 } };
    const get = { endpointKey: "worldRuntime", method: "GET" };

    await expect(submit).toBeEnabled();
    await expect(revision).toHaveValue("3");
    await destination.selectOption("valerion");
    await submit.click();
    await expect(uncertainty).toBeVisible();
    await expect(submit).toBeDisabled();
    await expect(destination).toBeDisabled();
    expect(await calls()).toEqual([post]);

    await reconcile.click();
    await expect(page.locator(".player-world-page-status")).toHaveText("World refreshed.");
    await expect(uncertainty).toBeVisible();
    await expect(revision).toHaveValue("3");
    await expect(submit).toBeDisabled();
    await expect(destination).toBeDisabled();
    expect(await calls()).toEqual([post, get]);

    await reconcile.click();
    await expect(residency.getByText("Pending: Valerion", { exact: true })).toBeVisible();
    await expect(revision).toHaveValue("4");
    await expect(uncertainty).toHaveCount(0);
    await expect(reconcile).toHaveCount(0);
    await expect(residency.getByText(/request was confirmed|committed for review/i)).toHaveCount(0);
    await expect(submit).toBeDisabled();
    await expect(destination).toBeDisabled();
    expect(await calls()).toEqual([post, get, get]);
  } finally {
    await page.evaluate(() => window.residencyFixture.destroy());
  }
});
