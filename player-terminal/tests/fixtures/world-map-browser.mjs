import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

export async function openWorldMapFixture(page, baseURL, { countries, travelUnavailable = false, sourceRoot = null, arrivalModel, arrivalReply, startRoute = "world" } = {}) {
  const player = { playerIdentifier: "WORLD-PLAYER", displayName: "Travel fixture", currencyCode: "ELD", status: "active" };
  const gameSession = { name: "Travel test class", status: "active" };
  const expiresAt = "2099-08-28T03:00:00.000Z";
  const csrfToken = "W".repeat(43);
  const origin = "loc_start", destination = "loc_finish";
  const originName = "엘도란 국제 수송 터미널 · Eldoran International Transport Terminal";
  const destinationName = "노스리치 기후연구 환승항 · NorthreachClimateResearchTransferPortForClassroomTrading";
  const quoteId = `trq_${"1".repeat(32)}`;
  const quote = { publicQuoteId: quoteId, fromLocationId: origin, toLocationId: destination, currencyCode: "ELD",
    totalCostMinor: 125, totalDurationMinutes: 12, routeStateRevision: 7, status: "created",
    expiresAt: new Date(Date.now() + 120000).toISOString(),
    legs: [{ publicRouteId: "rte_test", fromLocationId: origin, toLocationId: destination, mode: "land", costMinor: 125, durationMinutes: 12, routeRevision: 3 }],
  };
  const runtime = {
    campaign: null, arrival: arrivalModel ?? { required: false }, residency: null,
    travel: { state: { status: "available", currentLocationId: origin, activeJourneyId: null, arrivalAt: null, revision: 1 }, activeJourney: null },
    world: { revision: 7, locations: [{ publicLocationId: origin, name: originName, availability: "normal" }, { publicLocationId: destination, name: destinationName, availability: "normal" }], routes: [{ publicRouteId: "rte_test", status: "open", revision: 3 }] },
  };
  const state = { reads: 0, writes: [], arrivalWrites: [], destinationName, setArrival: arrival => { runtime.arrival = arrival; } };
  const endpoints = {
    dashboard: "/players/me/game/dashboard",
    countries: "/players/me/world/countries",
    bootstrap: "/players/me",
    worldRuntime: "/players/me/world-runtime",
    ...(arrivalModel ? { arrivalClass: "/players/me/arrival-class" } : {}),
    travelQuote: "/players/me/travel/quotes",
    travelExecute: "/players/me/travel",
  };
  await page.route("**/*", route => new URL(route.request().url()).origin === baseURL ? route.continue() : route.abort());
  await page.context().addCookies([{ name: "econovaria_player_session", value: "v1.world-travel-fixture.http-only", url: baseURL, httpOnly: true, sameSite: "Strict" }]);
  await page.addInitScript(session => sessionStorage.setItem("econovaria.player.auth.v1", JSON.stringify(session)), {
    authenticated: true, player, gameSession, csrfToken, sessionExpiresAt: expiresAt, absoluteExpiresAt: expiresAt, storedAt: expiresAt,
  });
  const runtimeConfigFile = sourceRoot
    ? new URL("frontend/src/core/runtime-config.js", pathToFileURL(sourceRoot + "/"))
    : new URL("../../../frontend/src/core/runtime-config.js", import.meta.url);
  const runtimeConfig = await readFile(runtimeConfigFile, "utf8");
  await page.route("**/frontend/src/core/runtime-config.js", route => route.fulfill({ contentType: "application/javascript", body: runtimeConfig }));
  await page.route("**/runtime-config.env.js", route => route.fulfill({ contentType: "application/javascript", body: `window.__ECONOVARIA_RUNTIME_CONFIG__ = ${JSON.stringify({
    environment: "development", projectRef: "localdevelopment0000", supabaseUrl: baseURL, supabasePublishableKey: "sb_publishable_player_world_fixture",
  })};` }));
  await page.route("**/functions/v1/player-web-session-api/proxy/**", async route => {
    const request = route.request();
    const path = new URL(request.url()).pathname.split("/proxy")[1];
    const respond = json => route.fulfill({ json });
    if (path === endpoints.bootstrap) return respond({ ok: true, player, gameSession, session: { status: "active", expiresAt }, balances: [] });
    if (path === "/players/me/capabilities") return respond({
      ok: true, schemaVersion: 1, manifestVersion: "world-map-fixture", service: "classroom-api", servingService: "player-api",
      capabilities: { routes: { dashboard: true, world: true }, actions: { travelQuote: true, travelExecute: true, arrivalClassSubmit: Boolean(arrivalModel) } },
      endpoints: Object.entries(endpoints).map(([key, pathTemplate]) => ({
        key, operations: [{ method: key.startsWith("travel") || key === "arrivalClass" ? "POST" : "GET", pathTemplate }],
      })),
    });
    if (path === endpoints.dashboard) return respond({ gameSession, me: player, public: {} });
    if (path === endpoints.countries) return respond({ ok: true, items: countries });
    if (path === endpoints.worldRuntime && request.method() === "GET") {
      state.reads += 1;
      return travelUnavailable
        ? route.fulfill({ status: 503, json: { error: { code: "world_unavailable" } } })
        : respond({ ok: true, context: runtime });
    }
    if (path === endpoints.arrivalClass && request.method() === "POST") {
      state.arrivalWrites.push({ payload: request.postDataJSON(), idempotencyKey: request.headers()["idempotency-key"] });
      const reply = await arrivalReply(state);
      return reply ? route.fulfill(reply) : route.abort("connectionreset");
    }
    if (request.method() === "POST") state.writes.push({ path, payload: request.postDataJSON() });
    if (path === endpoints.travelQuote && request.method() === "POST") return respond({ quote });
    return route.fulfill({ status: 404, json: {} });
  });
  await page.goto(baseURL + (sourceRoot ? "/player-terminal/index.html" : "/") + `?api=1#${startRoute}`);
  return state;
}
