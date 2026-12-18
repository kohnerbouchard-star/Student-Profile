import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { chromium } from "playwright";
import {
  ADMIN_V2_FIXTURE_CSRF,
  ADMIN_V2_FIXTURE_GAME_ID,
  ADMIN_V2_FIXTURE_LONG_GAME_NAME,
  createAdminV2FixtureSession,
  startAdminV2FixtureServer,
} from "./admin-v2-browser-fixture-server.mjs";

const output = resolve(process.env.ADMIN_V2_EVIDENCE_DIR || mkdtempSync(join(tmpdir(), "admin-world-")));
const base = `/functions/v1/web-session-api/proxy/games/${ADMIN_V2_FIXTURE_GAME_ID}/world/`;
const routeId = "rte_classroom_shipping";
const campaignId = `cmp_${"a".repeat(32)}`;
const first = "북항 InternationalClassroomShippingGatewayAndExchangeResearchTerminal";
const second = "남항 MultilingualSustainableHarborAndTradeMarket";
const now = "2026-08-07T00:00:00.000Z";
const geography = {
  runtime: { pack_id: "world-browser-fixture", pack_version: "1.0.0", revision: 19, initialized_at: now, updated_at: now },
  locations: [
    { public_location_id: "loc_north", display_name: first, country_id: "north_reach", location_kind: "port", availability: "available", revision: 2 },
    { public_location_id: "loc_south", display_name: second, country_id: "south_reach", location_kind: "port", availability: "available", revision: 3 },
  ],
  routes: [{
    public_route_id: routeId, from_location_id: "loc_north", to_location_id: "loc_south", mode: "sea",
    status: "open", base_cost_minor: 12500, base_duration_minutes: 180, cost_multiplier_basis_points: 12500,
  }],
};

async function mount(browser, fixture, viewport, mode = "ready") {
  const context = await browser.newContext({ viewport, colorScheme: "dark", reducedMotion: "reduce" });
  const liveGeography = structuredClone(geography);
  const mutations = [];
  const errors = [];
  const scopedReads = [];
  let failCampaign = mode === "partial";
  await context.addCookies([{ name: "admin-v2-scenario", value: "ready", url: fixture.origin }]);
  await context.addInitScript((session) => {
    sessionStorage.setItem("econovaria.admin.auth.v1", JSON.stringify(session));
    localStorage.setItem("econovaria.device.v1", "a0000000-0000-4000-8000-00000000000a");
  }, createAdminV2FixtureSession("ready"));
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  page.on("pageerror", (error) => errors.push(error.message));
  await page.route(`${fixture.origin}${base}**`, async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const resource = url.pathname.slice(base.length);
    const headers = await request.allHeaders();
    assert.equal(headers.authorization, undefined);
    if (request.method() === "POST") {
      assert.equal(resource, "routes/state");
      assert.equal(headers["x-econovaria-csrf-token"], ADMIN_V2_FIXTURE_CSRF);
      const data = request.postDataJSON();
      assert.deepEqual(data, {
        costMultiplierBasisPoints: 10000, durationMultiplierBasisPoints: 10000, expectedRevision: 19,
        reason: "war", requestId: data.requestId, routeIds: [routeId], status: "closed",
      });
      assert.match(data.requestId, /^admin\.world\.route\.closed\./u);
      assert.equal(headers["idempotency-key"], data.requestId);
      mutations.push(data);
      liveGeography.routes[0].status = "closed";
      liveGeography.routes[0].cost_multiplier_basis_points = 10000;
      liveGeography.runtime.revision++;
      return route.fulfill({ json: { data: { outcome: "applied" } } });
    }

    assert.equal(request.method(), "GET");
    scopedReads.push(resource);
    const empty = mode !== "ready";
    switch (resource) {
      case "geography": return route.fulfill({ json: { data: empty ? { runtime: null, locations: [], routes: [] } : liveGeography } });
      case "campaign":
        return failCampaign
          ? route.fulfill({ status: 503, json: { error: { code: "SERVICE_UNAVAILABLE", retryable: true } } })
          : route.fulfill({ json: { data: {
            campaigns: empty ? [] : [{ public_id: campaignId, status: "active", current_phase: "shortage", revision: 7, scheduled_at: now }],
            scheduler: { active: empty ? 0 : 1, paused: 0, due: 0, emergencyDisabled: 0 },
          } } });
      case "campaign/history":
        return route.fulfill({ json: { data: { history: [] } } });
      case "campaign/effects":
        return empty ? route.fulfill({ json: { data: { effects: [], summary: { pending: 0, processing: 0, completed: 0, failed: 0 } } } }) : route.continue();
      case "travel":
        return route.fulfill({ json: { data: { states: [], journeys: empty ? [] : [{
          public_id: "jrn_shipping", status: "completed", from_location_id: "loc_north", to_location_id: "loc_south",
          currency_code: "NRC", total_cost_minor: 12500, total_duration_minutes: 180, arrival_at: now,
        }] } } });
      case "residency":
        return route.fulfill({ json: { data: { residency: empty ? [] : [{
          current_country_id: "north_reach", currency_code: "NRC", eligible_country_ids: ["south_reach"],
          pending_country_id: null, revision: 8, updated_at: now,
        }] } } });
      default: return route.continue();
    }
  });
  await page.goto(`${fixture.origin}/admin/v2.html?game=${ADMIN_V2_FIXTURE_GAME_ID}#world-management`);
  await page.getByText(`Selected class · ${ADMIN_V2_FIXTURE_LONG_GAME_NAME}`, { exact: true }).waitFor();
  return { context, page, mutations, errors, scopedReads, allowCampaign: () => { failCampaign = false; } };
}

async function assertFits(page, selector, label) {
  const sizes = await page.locator(selector).evaluateAll((nodes) => nodes.map((node) => ({
    tag: node.tagName, width: node.clientWidth, scroll: node.scrollWidth,
  })));
  assert.ok(sizes.length, label);
  assert.deepEqual(sizes.filter(({ width, scroll }) => scroll > width + 1), [], label);
}

async function assertReachable(control) {
  await control.click({ trial: true });
  const target = await control.evaluate((node) => {
    const bounds = node.getBoundingClientRect();
    const hit = document.elementFromPoint(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
    return { reachable: node.contains(hit), bounds: bounds.toJSON(), hit: hit?.className, viewport: innerWidth, textSize: getComputedStyle(document.documentElement).fontSize };
  });
  assert.equal(target.reachable, true, JSON.stringify(target));
}

mkdirSync(output, { recursive: true });
const fixture = await startAdminV2FixtureServer({ repositoryRoot: process.cwd() });
const browser = await chromium.launch({ headless: true });
try {
  const runtime = await mount(browser, fixture, { width: 1440, height: 900 });
  const { page, mutations } = runtime;
  const world = page.locator(".admin-world-route");
  const routes = world.getByRole("table", { name: "World routes", exact: true });
  await routes.waitFor();
  assert.equal(new Set(runtime.scopedReads).size, 7);
  assert.equal(await routes.locator("tbody tr").first().locator("th, td").count(), 7);
  assert.match(await routes.innerText(), /12,500/u);
  assert.match(await routes.innerText(), /180 min/u);
  assert.match(await routes.innerText(), /125%/u);
  assert.equal(await world.getByText("You can view residency here, but you can’t change it.").count(), 1);
  assert.equal(await world.locator("#world-effects [data-world-action='effect-recover']").count(), 1);

  for (const width of [360, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    for (const zoom of [100, 200]) {
      await page.evaluate((text) => { document.documentElement.style.fontSize = `${text}%`; }, zoom);
      await assertFits(page, "html, .admin-world-route, .admin-world-route__table .admin-data-table__scroll, .admin-world-route__table td", `World at ${width}px / ${zoom}%`);
      const geographyLink = world.getByRole("link", { name: "Geography", exact: true });
      await geographyLink.press("Enter");
      assert.equal(new URL(page.url()).hash, "#world-management");
      assert.equal(await page.evaluate(() => document.activeElement.closest("section")?.id), "world-geography");
      await assertReachable(routes.getByRole("button", { name: "Close", exact: true }));
      if (zoom === 100 && [360, 1440].includes(width)) {
        await routes.screenshot({ path: join(output, `${width}-world-routes.png`), scale: "css", animations: "disabled" });
      }
      if (width === 390 && zoom === 200) {
        await routes.getByRole("button", { name: "Close", exact: true }).press("Enter");
        const dialog = page.getByRole("alertdialog", { name: "Close World route", exact: true });
        await dialog.waitFor();
        assert.equal(await page.evaluate(() => document.activeElement.textContent.trim()), "Cancel");
        assert.ok((await dialog.innerText()).includes(ADMIN_V2_FIXTURE_LONG_GAME_NAME));
        const apply = dialog.getByRole("button", { name: "Apply change", exact: true });
        await assertReachable(apply);
        const reviewBody = dialog.locator(".admin-dialog__body");
        await reviewBody.focus();
        await reviewBody.press("End");
        await page.waitForFunction(() => {
          const body = document.querySelector(".admin-world-review .admin-dialog__body");
          const detail = body?.querySelector(".admin-confirm-dialog__detail");
          return detail && detail.getBoundingClientRect().bottom <= body.getBoundingClientRect().bottom + 1;
        });
        await assertReachable(apply);
        await assertFits(page, ".admin-dialog__body, .admin-confirm-dialog__message, .admin-confirm-dialog__actions", "World review at 390px / 200%");
        await page.screenshot({ path: join(output, "390-world-route-review.png"), scale: "css", animations: "disabled" });
        assert.deepEqual(mutations, []);
        await page.keyboard.press("Escape");
        await dialog.waitFor({ state: "hidden" });
        assert.equal(await page.evaluate(() => document.activeElement.dataset.worldAction), "route-close");
      }
    }
  }

  await page.evaluate(() => { document.documentElement.style.fontSize = ""; });
  const emergency = world.getByRole("button", { name: "Emergency disable", exact: true });
  await emergency.press("Enter");
  const campaignDialog = page.getByRole("alertdialog", { name: "Emergency disable campaign" });
  await campaignDialog.getByText("Disable this class’s campaign?", { exact: true }).waitFor();
  assert.ok((await campaignDialog.innerText()).includes(ADMIN_V2_FIXTURE_LONG_GAME_NAME));
  await page.keyboard.press("Escape");
  await campaignDialog.waitFor({ state: "hidden" });
  assert.deepEqual(mutations, []);
  await routes.getByRole("button", { name: "Close", exact: true }).press("Enter");
  await page.getByRole("alertdialog", { name: "Close World route" }).getByRole("button", { name: "Apply change", exact: true }).press("Enter");
  await routes.getByRole("button", { name: "Reopen", exact: true }).waitFor();
  assert.equal(mutations.length, 1);
  const revision = world.getByText("World revision", { exact: true }).locator("..").locator("dd");
  assert.equal(await revision.textContent(), "20");
  assert.deepEqual(runtime.errors, []);
  await runtime.context.close();

  const partial = await mount(browser, fixture, { width: 390, height: 900 }, "partial");
  await partial.page.getByRole("heading", { name: "Current campaign unavailable", exact: true }).waitFor();
  assert.equal(await partial.page.getByRole("heading", { name: "World isn’t set up for this class", exact: true }).count(), 0);
  await partial.page.getByRole("heading", { name: "No world settings saved", exact: true }).waitFor();
  assert.equal(await partial.page.getByRole("button", { name: "Emergency disable", exact: true }).count(), 0);
  partial.allowCampaign();
  await partial.page.getByRole("button", { name: "Refresh World Management", exact: true }).press("Enter");
  await partial.page.getByRole("heading", { name: "World isn’t set up for this class", exact: true }).waitFor();
  assert.deepEqual(partial.mutations, []);
  assert.deepEqual(partial.errors, []);
  await partial.context.close();

  console.log("Admin World mounted: eight responsive checks, keyboard section links and reviews, one route close, and failed-to-empty refresh passed.");
} finally {
  await browser.close();
  await fixture.close();
}
