import { expect } from "@playwright/test";
import { readFile } from "node:fs/promises";

export async function openConnectedDepartureFixture(page, baseURL, {
  arrivalResponse, arrivalModel,
  receiptScope = null, quoteClose = false, countries = null, travelUnavailable = false, residencyRequest = false, countryDetail = false,
} = {}) {
  const player = { playerIdentifier: "WORLD-PLAYER", displayName: "Travel fixture", currencyCode: "ELD", status: "active" };
  const gameSession = { name: "Travel test class", status: "active" };
  const expiresAt = "2099-08-28T03:00:00.000Z";
  const csrfToken = "W".repeat(43);
  const origin = "loc_start", destination = "loc_finish";
  const originName = "엘도란 국제 수송 터미널 · Eldoran International Transport Terminal";
  const destinationName = "노스리치 기후연구 환승항 · NorthreachClimateResearchTransferPortForClassroomTrading";
  const arrivalAt = "2090-02-05T12:12:20.123456+09:00";
  const quoteId = `trq_${"1".repeat(32)}`, journeyId = `trj_${"2".repeat(32)}`;
  const quote = { publicQuoteId: quoteId, fromLocationId: origin, toLocationId: destination, currencyCode: "ELD",
    totalCostMinor: 125, totalDurationMinutes: 12, routeStateRevision: 7, status: "created",
    expiresAt: new Date(Date.now() + 120000).toISOString(),
    legs: [{ publicRouteId: "rte_test", fromLocationId: origin, toLocationId: destination, mode: "land", costMinor: 125, durationMinutes: 12, routeRevision: 3 }],
  };
  const runtime = {
    campaign: null, arrival: arrivalModel || { required: false }, residency: null,
    travel: { state: { status: "available", currentLocationId: origin, activeJourneyId: null, arrivalAt: null, revision: 1 }, activeJourney: null },
    world: { revision: 7, locations: [{ publicLocationId: origin, name: originName, availability: "normal" }, { publicLocationId: destination, name: destinationName, availability: "normal" }], routes: [{ publicRouteId: "rte_test", status: "open", revision: 3 }] },
  };
  const active = (publicQuoteId) => ({ ...runtime, travel: {
    state: { status: "in_transit", currentLocationId: origin, activeJourneyId: journeyId, arrivalAt, revision: 2 },
    activeJourney: { publicJourneyId: journeyId, publicQuoteId, fromLocationId: origin, toLocationId: destination,
      currencyCode: "ELD", totalCostMinor: 125, totalDurationMinutes: 12, status: "in_transit", departedAt: "2090-02-05T03:00:00Z", arrivalAt, completedAt: null },
  } });
  const state = { reads: 0, writes: [], result: () => travelUnavailable
    ? { status: 503, json: { error: { code: "world_unavailable" } } }
    : { json: { ok: true, context: runtime } },
    missing: runtime, mismatch: active(`trq_${"3".repeat(32)}`), matched: active(quoteId), quoteId,
    quoteExpiry: quote.expiresAt, originName, destinationName, arrivalAt, receiptScope, receiptReads: [], countryDetailReads: [],
    countryDetailResponse: () => ({ status: 404, json: { error: { code: "player_world_country_not_found" } } }),
    receiptResponse: { json: { receipt: null } }, closeResponse: () => ({ json: { ok: true, quoteId, outcome: "unresolved", journey: null } }),
    executionResponse: { status: 503, json: { error: { code: "world_travel_departure_unconfirmed", retryable: true } } } };
  const paths = { dashboard: "/players/me/game/dashboard", countries: "/players/me/world/countries",
    bootstrap: "/players/me", worldRuntime: "/players/me/world-runtime", travelQuote: "/players/me/travel/quotes", travelExecute: "/players/me/travel",
    ...(arrivalModel ? { arrivalClass: "/players/me/arrival-class" } : {}),
    ...(countryDetail ? { country: "/players/me/world/countries/:countryId" } : {}),
    ...(receiptScope ? { travelReceipt: "/players/me/travel/receipts/:quoteId", travelComplete: "/players/me/travel/:journeyId/complete" } : {}),
    ...(residencyRequest ? { residencyRequest: "/players/me/residency" } : {}),
    ...(quoteClose ? { travelQuoteClose: "/players/me/travel/quotes/:quoteId/close-expired" } : {}), };
  await page.route("**/*", route => new URL(route.request().url()).origin === baseURL ? route.continue() : route.abort());
  await page.context().addCookies([{ name: "econovaria_player_session", value: "v1.world-travel-fixture.http-only", url: baseURL, httpOnly: true, sameSite: "Strict" }]);
  await page.addInitScript(session => sessionStorage.setItem("econovaria.player.auth.v1", JSON.stringify(session)), {
    authenticated: true, player, gameSession, csrfToken, sessionExpiresAt: expiresAt, absoluteExpiresAt: expiresAt, storedAt: expiresAt,
  });
  const runtimeConfig = await readFile(new URL("../../../frontend/src/core/runtime-config.js", import.meta.url), "utf8");
  await page.route("**/frontend/src/core/runtime-config.js", route => route.fulfill({ contentType: "application/javascript", body: runtimeConfig }));
  await page.route("**/runtime-config.env.js", route => route.fulfill({ contentType: "application/javascript", body: `window.__ECONOVARIA_RUNTIME_CONFIG__ = ${JSON.stringify({
    environment: "development", projectRef: "localdevelopment0000", supabaseUrl: baseURL, supabasePublishableKey: "sb_publishable_player_world_fixture",
  })};` }));
  await page.route("**/functions/v1/player-web-session-api/proxy/**", async route => {
    const request = route.request();
    const path = new URL(request.url()).pathname.split("/proxy")[1];
    const respond = json => route.fulfill({ json });
    if (path === paths.bootstrap) return respond({ ok: true, player, gameSession, session: { status: "active", expiresAt,
      ...(state.receiptScope ? { travelRecoveryScopeRef: state.receiptScope } : {}) }, balances: [] });
    if (path === "/players/me/capabilities") return respond({ ok: true, schemaVersion: 1, manifestVersion: "world-departure-fixture", service: "classroom-api", servingService: "player-api",
      capabilities: { routes: { dashboard: true, world: true }, actions: { travelQuote: true, travelExecute: true, travelComplete: Boolean(receiptScope), ...(arrivalModel ? { arrivalClassSubmit: true } : {}), ...(quoteClose ? { travelQuoteClose: true } : {}), ...(residencyRequest ? { residencyRequest: true } : {}) } },
      endpoints: Object.entries(paths).map(([key, pathTemplate]) => ({ key, operations: [{ method: ["arrivalClass", "travelQuote", "travelExecute", "travelComplete", "travelQuoteClose", "residencyRequest"].includes(key) ? "POST" : "GET", pathTemplate }] })),
    });
    if (path === paths.dashboard) return respond({ gameSession, me: player, public: {} });
    if (path === paths.countries) return respond({ ok: true, items: countries ?? [{ countryCode: "ELD", countryName: "Eldoran", activity: "active" }] });
    if (countryDetail && path.startsWith(paths.countries + "/")) {
      expect(request.method()).toBe("GET");
      expect(new URL(request.url()).search).toBe("");
      state.countryDetailReads.push(path);
      return route.fulfill(await state.countryDetailResponse()).catch(() => {});
    }
    if (path === paths.worldRuntime && request.method() === "GET") {
      state.reads++;
      return route.fulfill(await state.result()).catch(() => {});
    }
    if (receiptScope && path.startsWith("/players/me/travel/receipts/")) {
      expect(request.method()).toBe("GET");
      expect(path).toBe(paths.travelReceipt.replace(":quoteId", quoteId));
      expect(new URL(request.url()).search).toBe("");
      state.receiptReads.push(path);
      return route.fulfill(state.receiptResponse).catch(() => {});
    }
    if (request.method() === "POST") {
      const headers = await request.allHeaders();
      expect(headers["x-econovaria-csrf-token"]).toBe(csrfToken);
      state.writes.push({ path, payload: request.postDataJSON(), idempotencyKey: headers["idempotency-key"] });
      if (path === paths.arrivalClass) return route.fulfill(await arrivalResponse());
      if (path === paths.travelQuote) return respond({ quote });
      if (path === paths.travelExecute) return route.fulfill(state.executionResponse);
      if (quoteClose && path === paths.travelQuoteClose.replace(":quoteId", quoteId)) {
        expect(request.postData()).toBeNull();
        expect(new URL(request.url()).search).toBe("");
        for (const name of ["x-game-session-id", "x-player-id", "x-player-session-token"]) expect(headers[name]).toBeUndefined();
        return route.fulfill(await state.closeResponse()).catch(() => {});
      }
    }
    return route.fulfill({ status: 404, json: {} });
  });
  await page.goto("/?api=1#world");
  return state;
}
