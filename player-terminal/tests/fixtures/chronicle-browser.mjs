import { readFile } from "node:fs/promises";
import { expect } from "@playwright/test";

const failure = { status: 500, json: { error: { code: "fixture_unavailable" } } };

export async function openChronicleFixture(page, baseURL, {
  routeName = "chronicle", noChronicle = false, contracts = [], respond, story = null, market = null, submit = null,
}) {
  const player = { playerIdentifier: "CARD-42", displayName: "Fixture student", currencyCode: "ECO", status: "active" };
  const gameSession = { name: "Chronicle fixture", status: "active" };
  const expiresAt = "2099-08-28T03:00:00.000Z";
  const fixtureCookie = "v1.chronicle-fixture.http-only-envelope";
  const observed = { history: [], requests: [], contracts: 0, methods: [], paths: [], storyWrites: [], storyStatusReads: [], submissions: [] };
  await page.route("**/*", route => new URL(route.request().url()).origin === baseURL ? route.continue() : route.abort());
  await page.context().addCookies([{
    name: "econovaria_player_session", value: fixtureCookie, url: baseURL, httpOnly: true, sameSite: "Strict",
  }]);
  await page.addInitScript(session => {
    sessionStorage.setItem("econovaria.player.auth.v1", JSON.stringify(session));
  }, { authenticated: true, sessionExpiresAt: expiresAt, absoluteExpiresAt: expiresAt,
    csrfToken: "C".repeat(43), player, gameSession, storedAt: expiresAt });
  const runtimeConfig = await readFile(new URL("../../../frontend/src/core/runtime-config.js", import.meta.url), "utf8");
  await page.route("**/frontend/src/core/runtime-config.js", route => route.fulfill({ contentType: "application/javascript", body: runtimeConfig }));
  await page.route("**/runtime-config.env.js", route => route.fulfill({
    contentType: "application/javascript",
    body: `window.__ECONOVARIA_RUNTIME_CONFIG__ = ${JSON.stringify({
      environment: "development", projectRef: "localdevelopment0000", supabaseUrl: baseURL,
      supabasePublishableKey: "sb_publishable_player_chronicle_fixture",
    })};`,
  }));
  await page.route("**/functions/v1/player-web-session-api/proxy/**", async route => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.split("/proxy")[1];
    observed.methods.push(request.method());
    observed.paths.push(path);
    if (path === "/players/me") return route.fulfill({ json: {
      ok: true, player, gameSession, session: { status: "active", expiresAt }, balances: [],
    } });
    if (path === "/players/me/capabilities") return route.fulfill({ json: {
      ok: true, schemaVersion: 1, manifestVersion: "chronicle-fixture", service: "classroom-api", servingService: "player-api",
      capabilities: { routes: { dashboard: true, profile: true, contracts: true, ...(!noChronicle && { chronicle: true }), ...(market && { market: true }) },
        actions: { ...(story && { storyDeliveryState: true }), ...(submit && { contractSubmit: true }) } },
      endpoints: [
        { key: "bootstrap", operations: [{ method: "GET", pathTemplate: "/players/me" }] },
        { key: "dashboard", operations: [{ method: "GET", pathTemplate: "/players/me/game/dashboard" }] },
        { key: "contracts", operations: [{ method: "GET", pathTemplate: "/players/me/contracts" }] },
        ...(!noChronicle ? [{ key: "storyChronicle", operations: [{ method: "GET", pathTemplate: "/players/me/story-chronicle" }] }] : []),
        ...(market ? [
          { key: "market", operations: [{ method: "GET", pathTemplate: "/players/me/stocks/assets" }] },
          { key: "marketAsset", operations: [{ method: "GET", pathTemplate: "/players/me/stocks/assets/:assetId" }] },
        ] : []),
        ...(submit ? [{ key: "contractSubmit", operations: [{ method: "POST", pathTemplate: "/players/me/contracts/:contractKey/submit" }] }] : []),
        ...(story ? [
          { key: "storyDeliveries", operations: [{ method: "GET", pathTemplate: "/players/me/story-deliveries" }] },
          { key: "storyDeliveryState", operations: [{ method: "POST", pathTemplate: "/players/me/story-deliveries/:deliveryId/state" }] },
          ...(story.status ? [{ key: "storyDeliveryStatus", operations: [{ method: "GET", pathTemplate: "/players/me/story-deliveries/:deliveryId/state" }] }] : []),
        ] : []),
      ],
    } });
    if (path === "/players/me/game/dashboard") return route.fulfill({ json: { gameSession, me: player,
      public: market ? { market: { stocks: market.assets, news: [] } } : {},
    } });
    if (market && path === "/players/me/stocks/assets") {
      expect(request.method()).toBe("GET");
      return route.fulfill({ json: { ok: true, availability: "available", tickIndex: 42, assets: market.assets,
        pagination: { limit: 100, offset: 0, returned: market.assets.length, hasMore: false, nextOffset: null },
      } });
    }
    if (market && path.startsWith("/players/me/stocks/assets/")) {
      expect(request.method()).toBe("GET");
      const asset = market.assets.find(({ ticker }) => path === `/players/me/stocks/assets/${ticker}`);
      expect(asset).toBeDefined();
      if (market.respond) return route.fulfill(await market.respond(asset, url));
      return route.fulfill({ json: { ok: true, availability: "available", asset, tickIndex: 42, history: market.history } });
    }
    if (path === "/players/me/contracts") {
      observed.contracts++;
      expect(request.method()).toBe("GET");
      expect([...url.searchParams]).toEqual([]);
      const response = typeof contracts === "function" ? contracts() : contracts[observed.contracts - 1] || failure;
      return route.fulfill(await response).catch(() => {});
    }
    if (submit && path === `/players/me/contracts/${submit.contractKey}/submit`) {
      expect(request.method()).toBe("POST");
      expect([...url.searchParams]).toEqual([]);
      const headers = await request.allHeaders();
      expect(headers["x-econovaria-csrf-token"]).toBe("C".repeat(43));
      expect(headers["x-player-session-token"]).toBeUndefined();
      const payload = request.postDataJSON();
      observed.submissions.push(payload);
      return route.fulfill(await submit.respond(payload));
    }
    if (story && path === "/players/me/story-deliveries") {
      return route.fulfill({ json: { ok: true, items: await story.list() } });
    }
    if (story && path === `/players/me/story-deliveries/${story.deliveryId}/state`) {
      if (story.status && request.method() === "GET") {
        expect(request.postData()).toBeNull();
        expect(url.search).toBe("");
        observed.storyStatusReads.push(story.deliveryId);
        return route.fulfill(await story.status(observed.storyStatusReads.length));
      }
      expect(request.method()).toBe("POST");
      expect((await request.allHeaders())["x-econovaria-csrf-token"]).toBe("C".repeat(43));
      const body = request.postDataJSON();
      observed.storyWrites.push(body);
      return route.fulfill(story.respond ? await story.respond(body) : { json: story.confirm(body) });
    }
    if (path === "/players/me/story-chronicle") {
      const headers = await request.allHeaders();
      expect(headers.authorization).toBeUndefined();
      expect(headers["x-player-session-token"]).toBeUndefined();
      // WebKit can send HttpOnly cookies without exposing them to interception.
      const sessionCookie = (await page.context().cookies(url.href)).find((cookie) => cookie.name === "econovaria_player_session");
      expect(sessionCookie).toMatchObject({ value: fixtureCookie, httpOnly: true, sameSite: "Strict" });
      if (page.context().browser()?.browserType().name() !== "webkit") {
        expect(headers.cookie).toContain("econovaria_player_session=");
      }
      const cursor = url.searchParams.get("cursor");
      const section = url.searchParams.get("section");
      const filter = url.searchParams.get("filter");
      const delivery = url.searchParams.get("delivery");
      expect([...url.searchParams.keys()]).toEqual([
        ...(section ? ["section"] : []), ...(filter ? ["filter"] : []), ...(delivery ? ["delivery"] : []), ...(cursor ? ["cursor"] : []),
      ]);
      const query = { section, filter, cursor, ...(delivery ? { delivery } : {}) };
      observed.history.push(cursor);
      observed.requests.push(query);
      const response = await respond(cursor, observed.history.length, query);
      // A late response can complete after the real fetch aborts on route exit.
      return route.fulfill(response).catch(() => {});
    }
    return route.fulfill({ status: 404, json: {} });
  });
  await page.goto(`/?api=1#${routeName}`);
  return observed;
}
