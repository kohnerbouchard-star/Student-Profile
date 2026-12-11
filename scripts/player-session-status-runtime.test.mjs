import assert from "node:assert/strict";
import { createRequire, registerHooks } from "node:module";
import test, { after } from "node:test";
import {
  createWebPlayerSessionPayload,
  sealWebPlayerSession,
  WEB_PLAYER_SESSION_COOKIE,
} from "../backend/src/security/webPlayerSession.ts";

// Execute the production handler and crypto; only the unused remote SDK is stubbed.
const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "https://esm.sh/@supabase/supabase-js@2.108.2") {
      return { url: "data:text/javascript,export function createClient(){throw new Error('Unexpected SDK call')}", shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
});
const originalDeno = globalThis.Deno;
const originalFetch = globalThis.fetch;
const require = createRequire(import.meta.url);
const servePlayerProxy = require("../api/player-proxy.js");
const key = new Uint8Array(32).fill(17);
const env = {
  SUPABASE_URL: "https://upstream.example.test",
  SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test",
  SUPABASE_SECRET_KEY: "synthetic-test-only",
  ECONOVARIA_PLAYER_SESSION_ENCRYPTION_KEY: Buffer.from(key).toString("base64url"),
};
let handler;
globalThis.Deno = { env: { get: (name) => env[name] }, serve: (value) => { handler = value; } };
await import("../backend/supabase/functions/player-web-session-api/runtime.ts");
const { handlePlayerStorePublicRequest } = await import("../backend/src/domains/store/api/playerStorePublicHttpHandler.ts");
const { readPlayerStorePublicRoutePath } = await import("../backend/src/domains/store/api/playerStorePublicRoutePaths.ts");
const { EXACT_BUSINESS_AMOUNTS_ACCEPT, EXACT_STORE_RECEIPT_ACCEPT } = await import("../backend/src/domains/store/api/playerStoreReceiptMedia.ts");
const {
  createPlayerStoreHandlerDependencies, OFFER_RECEIPT_KEY, QUOTE_KEY, validOfferQuoteBody,
} = await import("../backend/src/domains/store/api/playerStorePublicHttpHandlerTestSupport.ts");
hooks.deregister();
after(() => { globalThis.Deno = originalDeno; globalThis.fetch = originalFetch; });

const player = { displayName: "Synthetic Player", rosterLabel: null, playerIdentifier: "synthetic-player", status: "active" };
const gameSession = { name: "Synthetic Game", status: "active" };
const expiresAt = new Date(Date.now() + 3600_000).toISOString();
const payload = createWebPlayerSessionPayload({ sessionToken: "synthetic-session-token", sessionExpiresAt: expiresAt,
  csrfToken: "A".repeat(43), player, gameSession });
const envelope = await sealWebPlayerSession(payload, key);
const bootstrap = { ok: true, player, gameSession, session: { status: "active", expiresAt }, balances: [], availableActions: [] };

function request({ cookie = envelope, clientIp = "203.0.113.3", route = "/status", method = "GET", body, accept, csrfToken } = {}) {
  const headers = new Headers({ origin: "http://localhost:4173", apikey: "sb_publishable_test", "content-type": "application/json" });
  if (cookie) headers.set("cookie", `${WEB_PLAYER_SESSION_COOKIE}=${cookie}`);
  if (clientIp) headers.set("x-real-ip", clientIp);
  if (accept) headers.set("accept", accept);
  if (csrfToken) headers.set("x-econovaria-csrf-token", csrfToken);
  return new Request(`https://edge.example.test/functions/v1/player-web-session-api${route}`, { method, headers, body });
}
function jsonResponse(status, body, headers = {}) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });
}
async function run(upstream, options) {
  const calls = [];
  globalThis.fetch = async (input, init) => {
    const req = input instanceof Request ? input : new Request(input, init);
    calls.push(req);
    return typeof upstream === "function" ? upstream(req) : upstream;
  };
  const response = await handler(request(options));
  return { response, calls };
}

for (const status of [429, 500, 502, 503, 504, 546]) {
  test(`status preserves the cookie on upstream ${status} and forwards safe retry guidance`, async () => {
    const { response, calls } = await run(jsonResponse(status, { secret: "must-not-leak" }, { "retry-after": "30", "set-cookie": "upstream=unsafe" }));
    assert.equal(response.status, status);
    assert.equal(response.headers.get("set-cookie"), null);
    assert.equal(response.headers.get("retry-after"), "30");
    assert.match(response.headers.get("cache-control"), /no-store/);
    const body = await response.json();
    assert.equal(body.error.retryable, true);
    assert.ok(!JSON.stringify(body).includes("must-not-leak"));
    assert.equal(calls.length, 1);
    assert.equal(calls[0].headers.get("x-player-session-token"), payload.sessionToken);
  });
}
for (const status of [400, 403, 404, 409, 302]) {
  test(`status does not invalidate a session on non-authentication upstream ${status}`, async () => {
    const { response } = await run(jsonResponse(status, { error: "private diagnostic" }));
    assert.equal(response.status, status >= 400 ? status : 502);
    assert.equal(response.headers.get("set-cookie"), null);
    assert.ok(!(await response.text()).includes("private diagnostic"));
  });
}
for (const [name, upstream] of [
  ["network rejection", () => { throw new TypeError("network unavailable"); }],
  ["malformed JSON", () => new Response("not-json", { status: 200 })],
  ["incomplete bootstrap", () => jsonResponse(200, { ok: true })],
  ["oversized body", () => new Response("x".repeat(1_048_577), { status: 200 })],
  ["body stream rejection", () => new Response(new ReadableStream({ start(controller) { controller.error(new Error("stream unavailable")); } }), { status: 200 })],
]) {
  test(`status preserves the cookie and returns 502 after ${name}`, async () => {
    const { response } = await run(upstream);
    assert.equal(response.status, 502);
    assert.equal(response.headers.get("set-cookie"), null);
    assert.equal((await response.json()).error.retryable, true);
  });
}

test("status only clears the cookie after confirmed upstream 401", async () => {
  const { response } = await run(jsonResponse(401, { private: "never returned" }));
  assert.equal(response.status, 401);
  assert.match(response.headers.get("set-cookie"), /Max-Age=0/);
  assert.equal((await response.json()).error.code, "player_session_invalid");
});
for (const cookie of ["", "malformed"]) {
  test(`status rejects ${cookie || "missing"} local session without upstream work`, async () => {
    const { response, calls } = await run(() => assert.fail("Invalid local session must not reach upstream"), { cookie });
    assert.equal(response.status, 401);
    assert.match(response.headers.get("set-cookie"), /Max-Age=0/);
    assert.equal(calls.length, 0);
  });
}
test("status preserves the cookie when trusted network metadata is missing", async () => {
  const { response, calls } = await run(() => assert.fail("Untrusted request must not reach upstream"), { clientIp: "" });
  assert.equal(response.status, 400);
  assert.equal(response.headers.get("set-cookie"), null);
  assert.equal(calls.length, 0);
});
test("successful status preserves public projection and does not rotate the cookie", async () => {
  const { response } = await run(jsonResponse(200, bootstrap));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("set-cookie"), null);
  const body = await response.json();
  assert.equal(body.ok, true);
  assert.deepEqual(body.player, player);
  assert.ok(!JSON.stringify(body).includes(payload.sessionToken));
});
for (const retryAfter of ["not-a-date", "-1", "999999999999999999999"]) {
  test(`status rejects unsafe retry-after ${retryAfter}`, async () => {
    const { response } = await run(jsonResponse(503, {}, { "retry-after": retryAfter }));
    assert.equal(response.status, 503);
    assert.equal(response.headers.get("retry-after"), null);
  });
}
test("a bootstrap failure during login still revokes its newly issued token", async () => {
  const { response, calls } = await run((req) => {
    if (req.url.endsWith("/players/login")) return jsonResponse(200, { ok: true, player, gameSession, session: { token: payload.sessionToken, expiresAt } });
    if (req.url.endsWith("/players/me")) return jsonResponse(503, {});
    if (req.url.endsWith("/players/logout")) return jsonResponse(200, { ok: true });
    assert.fail(`Unexpected upstream: ${req.url}`);
  }, { route: "/login", method: "POST", body: JSON.stringify({ gameCode: "test", playerIdentifier: "synthetic", accessCode: "test" }) });
  assert.equal(response.status, 502);
  assert.equal(response.headers.get("set-cookie"), null);
  assert.equal(calls.length, 3);
});

const storeCommands = [
  { method: "POST", suffix: "/purchases", micros: "000123" },
  { method: "POST", suffix: "/offer-purchases", micros: "000456" },
  { method: "GET", suffix: `/receipts/${OFFER_RECEIPT_KEY}`, micros: "000456" },
];

async function storeUpstream(req) {
  const route = readPlayerStorePublicRoutePath(new URL(req.url).pathname);
  assert.ok(route);
  return await handlePlayerStorePublicRequest(req, route, createPlayerStoreHandlerDependencies());
}

async function runStoreThroughRelays(options) {
  const project = "https://abcdefghijklmnopqrst.supabase.co";
  const previousUrl = process.env.ECONOVARIA_SUPABASE_URL;
  const previousKey = process.env.ECONOVARIA_SUPABASE_PUBLISHABLE_KEY;
  process.env.ECONOVARIA_SUPABASE_URL = project;
  process.env.ECONOVARIA_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_test";
  const calls = [];
  globalThis.fetch = async (input, init) => {
    const req = input instanceof Request ? input : new Request(input, init);
    calls.push(req);
    if (req.url.startsWith(`${project}/functions/v1/player-web-session-api/`)) return await handler(req);
    assert.ok(req.url.startsWith(`${env.SUPABASE_URL}/functions/v1/player-api/`));
    return await storeUpstream(req);
  };
  const local = request(options);
  const path = options.route.slice("/proxy/".length);
  let body;
  const headers = new Headers();
  const response = {
    statusCode: 0,
    setHeader: (name, value) => headers.set(name, value),
    end: (value) => { body = value; },
  };
  try {
    await servePlayerProxy({
      method: local.method, url: `/api/player/${path}`, query: { path }, body: options.body,
      headers: { ...Object.fromEntries(local.headers), host: "localhost:4173" },
    }, response);
    return { response: new Response(body, { status: response.statusCode, headers }), calls };
  } finally {
    if (previousUrl === undefined) delete process.env.ECONOVARIA_SUPABASE_URL;
    else process.env.ECONOVARIA_SUPABASE_URL = previousUrl;
    if (previousKey === undefined) delete process.env.ECONOVARIA_SUPABASE_PUBLISHABLE_KEY;
    else process.env.ECONOVARIA_SUPABASE_PUBLISHABLE_KEY = previousKey;
  }
}

for (const { method, suffix, micros } of storeCommands) {
  test(`Store relays preserve legacy and opt-in receipt DTOs for ${method} ${suffix}`, async () => {
    const options = {
      method, route: `/proxy/players/me/store${suffix}`,
      csrfToken: payload.csrfToken,
      body: method === "POST" ? JSON.stringify({ quoteKey: QUOTE_KEY, idempotencyKey: "fixture.store.receipt" }) : undefined,
    };
    const legacy = await runStoreThroughRelays({ ...options, accept: "application/json" });
    const current = await runStoreThroughRelays({ ...options, accept: EXACT_STORE_RECEIPT_ACCEPT });
    assert.equal(legacy.response.status, 200);
    assert.equal(current.response.status, 200);
    assert.deepEqual(legacy.calls.map((req) => req.headers.get("accept")), [null, null]);
    assert.deepEqual(current.calls.map((req) => req.headers.get("accept")), [EXACT_STORE_RECEIPT_ACCEPT, EXACT_STORE_RECEIPT_ACCEPT]);
    assert.equal(current.calls[0].headers.get("x-player-session-token"), null);
    assert.equal(current.calls[1].headers.get("x-player-session-token"), payload.sessionToken);
    for (const response of [legacy.response, current.response]) {
      assert.match(response.headers.get("cache-control"), /private, no-store/u);
      assert.match(response.headers.get("vary"), /Accept/u);
    }
    const legacyBody = await legacy.response.json();
    const currentBody = await current.response.json();
    assert.equal(legacyBody.receipt.completedAt, "2026-07-19T02:01:01.000Z");
    assert.equal(Object.hasOwn(legacyBody.receipt, "completedAtExact"), false);
    assert.equal(currentBody.receipt.completedAtExact, `2026-07-19T02:01:01.${micros}Z`);
    assert.deepEqual(currentBody, { ...legacyBody, receipt: {
      ...legacyBody.receipt, completedAtExact: currentBody.receipt.completedAtExact,
    } });
  });
}

for (const [method, suffix, group, input] of [
  ["POST", "/offer-quotes", "quote", validOfferQuoteBody()],
  ["POST", "/offer-purchases", "receipt", { quoteKey: QUOTE_KEY, idempotencyKey: "fixture.store.receipt" }],
  ["GET", `/receipts/${OFFER_RECEIPT_KEY}`, "receipt"],
]) {
  test(`Business Store exact amounts cross both relays for ${method} ${suffix}`, async () => {
    const request = { method, route: `/proxy/players/me/store${suffix}`, csrfToken: payload.csrfToken,
      body: input ? JSON.stringify(input) : undefined };
    const legacy = await runStoreThroughRelays({ ...request, accept: "application/json" });
    const timeOnly = await runStoreThroughRelays({ ...request, accept: EXACT_STORE_RECEIPT_ACCEPT });
    const exact = await runStoreThroughRelays({ ...request, accept: EXACT_BUSINESS_AMOUNTS_ACCEPT });
    assert.deepEqual(exact.calls.map((upstream) => upstream.headers.get("accept")),
      [EXACT_BUSINESS_AMOUNTS_ACCEPT, EXACT_BUSINESS_AMOUNTS_ACCEPT]);
    assert.equal(exact.calls[0].headers.get("x-player-session-token"), null);
    assert.equal(exact.calls[1].headers.get("x-player-session-token"), payload.sessionToken);
    for (const response of [legacy.response, timeOnly.response, exact.response]) {
      assert.equal(response.status, 200);
      assert.match(response.headers.get("cache-control"), /private, no-store/u);
      assert.match(response.headers.get("vary"), /Accept/u);
    }
    const baseline = await legacy.response.json();
    const priorProfile = await timeOnly.response.json();
    const current = await exact.response.json();
    assert.equal(Object.hasOwn(baseline[group], "unitPriceExact"), false);
    assert.equal(Object.hasOwn(priorProfile[group], "unitPriceExact"), false);
    assert.deepEqual(current, { ...priorProfile, [group]: {
      ...priorProfile[group], unitPriceExact: "45.0000", totalPriceExact: "90.0000",
      ...(group === "receipt" ? { sellerProceedsExact: "90.0000" } : {}),
    } });
  });
}

test("Business Store exact amounts stay out of the System receipt route", async () => {
  const result = await runStoreThroughRelays({
    route: "/proxy/players/me/store/purchases", method: "POST", csrfToken: payload.csrfToken,
    body: JSON.stringify({ quoteKey: QUOTE_KEY, idempotencyKey: "fixture.store.receipt" }),
    accept: EXACT_BUSINESS_AMOUNTS_ACCEPT,
  });
  assert.equal(result.response.status, 200);
  assert.deepEqual(result.calls.map((upstream) => upstream.headers.get("accept")), [null, null]);
  assert.equal(Object.hasOwn((await result.response.json()).receipt, "totalPriceExact"), false);
});

test("Store BFF keeps exact-time negotiation out of history and unauthenticated mutation forwarding", async () => {
  const route = "/proxy/players/me/store/purchases";
  const history = await runStoreThroughRelays({ route, accept: EXACT_STORE_RECEIPT_ACCEPT });
  assert.equal(history.response.status, 200);
  assert.deepEqual(history.calls.map((req) => req.headers.get("accept")), [null, null]);
  assert.equal(history.response.headers.get("vary"), null);
  const refusedMedia = await runStoreThroughRelays({
    route: `/proxy/players/me/store/receipts/${OFFER_RECEIPT_KEY}`,
    accept: EXACT_STORE_RECEIPT_ACCEPT.replace("+json,", "+json;q=0,"),
  });
  assert.equal(refusedMedia.response.status, 200);
  assert.deepEqual(refusedMedia.calls.map((req) => req.headers.get("accept")), [null, null]);
  assert.equal(Object.hasOwn((await refusedMedia.response.json()).receipt, "completedAtExact"), false);
  const fundingBody = JSON.stringify({ quoteKey: QUOTE_KEY, idempotencyKey: "fixture.store.receipt" });
  for (const [cookie, csrfToken, status] of [["", payload.csrfToken, 401], [envelope, "bad", 403]]) {
    const denied = await runStoreThroughRelays({
      route, method: "POST", cookie, csrfToken, body: fundingBody, accept: EXACT_STORE_RECEIPT_ACCEPT,
    });
    assert.equal(denied.response.status, status);
    assert.equal(denied.calls.length, 1);
  }
});
