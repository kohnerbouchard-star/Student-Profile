import assert from "node:assert/strict";
import { test } from "node:test";
import { createPlayerTerminal } from "../src/app.js";
import { abortPlayerApiSessionRequests } from "../src/api/player-api.js";
import { previewData } from "../src/data/preview-data.js";
import { normalizeTerminalBootstrap } from "../src/api/read-model.js";
import { createStudentProfileApiCall } from "../src/integrations/student-profile-api-call.js";
import { TICKER, listedBusiness } from "./fixtures/business-market-fixture.mjs";
import { renderStorePage } from "../src/pages/store-page.js";
import { normalizeInventoryRead } from "../src/api/store-inventory-read-model.js";

// Exercise the public terminal with real API, session handoff, store, coordinator
// and renderers. Only the DOM/event boundary and read transport are synthetic.
class Element extends EventTarget {
  innerHTML = "";
  childNodes = [];
  disabled = false;
  dataset = {};
  attributes = new Map();
  classList = { add() {}, remove() {} };
  setAttribute(key, value) { this.attributes.set(key, value); }
  getAttribute(key) { return this.attributes.get(key) ?? null; }
  removeAttribute(key) { this.attributes.delete(key); }
  querySelector() { return null; }
  querySelectorAll() { return []; }
  append(...nodes) { this.childNodes.push(...nodes); }
  replaceChildren(...nodes) { this.childNodes = nodes; }
  matches() { return false; }
  remove() {}
}
const tick = () => new Promise(setImmediate);
function deferred() {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
async function until(predicate) {
  for (let i = 0; i < 100; i++) { if (predicate()) return; await tick(); }
  assert.fail("Terminal lifecycle did not settle within 100 event-loop turns");
}
function fixture(t, { connected = true, freshness, legacy = false, route = "inventory", readValue = (_context, value) => value, config: overrides = {} } = {}) {
  const keys = ["HTMLElement", "HTMLButtonElement", "document", "location", "addEventListener", "removeEventListener", "dispatchEvent", "CustomEvent", "requestAnimationFrame", "cancelAnimationFrame", "setInterval", "clearInterval", "ECONOVARIA_PLAYER_SESSION", "Econovaria"];
  const saved = new Map(keys.map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  const events = new EventTarget(), frames = new Map(), holds = new Map(), allHolds = new Set(), calls = [], invalid = [], required = [], host = [];
  let frameId = 0, version = 0, destroyed = false;
  Object.assign(globalThis, {
    HTMLElement: Element, HTMLButtonElement: Element, document: { title: "", activeElement: null, createElement: () => new Element() },
    location: { hash: `#${route}`, search: "", hostname: "localhost" },
    addEventListener: events.addEventListener.bind(events), removeEventListener: events.removeEventListener.bind(events), dispatchEvent: events.dispatchEvent.bind(events),
    CustomEvent: class extends Event { constructor(name, options) { super(name); this.detail = options.detail; } },
    requestAnimationFrame(callback) { frames.set(++frameId, callback); return frameId; }, cancelAnimationFrame(id) { frames.delete(id); },
    setInterval() { return 0; }, clearInterval() {}, ECONOVARIA_PLAYER_SESSION: undefined, Econovaria: undefined,
  });
  const config = {
    usePreviewData: false, authenticated: connected, csrfToken: connected ? "C".repeat(43) : "", gameSessionId: connected ? "fixture-game" : "",
    requestTimeoutMs: 5000, writeCooldownMs: 0, allowedImageHosts: [], capabilities: { routes: { [route]: true, ...(route === "news" ? { market: true } : {}) }, actions: { marketWatchlist: true } },
    resourceFreshnessMs: { inventory: 60000 }, sessionReadyEvent: "fixture:ready", sessionRequiredEvent: "fixture:required", sessionInvalidEvent: "fixture:invalid",
    onSessionInvalid: (detail) => invalid.push(detail), onSessionRequired: (detail) => required.push(detail),
    apiCall: async (context) => {
      calls.push({ key: context.endpointKey, method: context.method, game: context.session.gameSessionId });
      const value = structuredClone(previewData[context.endpointKey]);
      if (value && !Array.isArray(value)) value.marker = version;
      const hold = holds.get(context.endpointKey)?.shift();
      if (hold) { hold.started.resolve(); await hold.promise; if (hold.error) throw hold.error; }
      return context.method === "POST" ? { ok: true } : readValue(context, value);
    }, ...overrides,
  };
  for (const name of [config.sessionRequiredEvent, config.sessionInvalidEvent]) events.addEventListener(name, (event) => host.push({ name, detail: event.detail }));
  const mount = new Element();
  const terminal = createPlayerTerminal({ mount, config, ...(legacy ? { freshness: null } : freshness ? { freshness } : {}) });
  const destroy = () => { if (!destroyed) { terminal.destroy(); destroyed = true; } };
  t.after(() => {
    destroy(); abortPlayerApiSessionRequests(config);
    for (const hold of allHolds) hold.resolve();
    for (const [key, descriptor] of saved) { if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete globalThis[key]; }
  });
  return { terminal, config, mount, calls, invalid, required, host, frames, events, destroy,
    version(next) { version = next; },
    hold(key, error) { const hold = { ...deferred(), started: deferred(), error }; allHolds.add(hold); const queue = holds.get(key) || []; queue.push(hold); holds.set(key, queue); return hold; },
    ready: () => until(() => terminal.getState().status === "ready" && terminal.getState().routeLoading[route] === false),
  };
}
const handoff = (gameSessionId = "next-game") => ({ authenticated: true, csrfToken: "D".repeat(43), gameSessionId });
const unauthorized = () => Object.assign(new Error("fixture session expired"), { status: 401, code: "SESSION_INVALID", requestId: "fixture-request" });

test("missing session waits, announces the host requirement and performs no reads", async (t) => {
  const f = fixture(t, { connected: false });
  await until(() => f.terminal.getState().status === "waiting");
  assert.deepEqual(f.calls, []);
  assert.deepEqual(f.required, [{ reason: "missing_player_session", terminal: "player" }]);
  assert.deepEqual(f.host, [{ name: "fixture:required", detail: f.required[0] }]);
  assert.match(f.mount.innerHTML, /AWAITING EXISTING PLAYER SESSION/);
});

test("invalid handoff rejects without reads; valid handoff connects and refresh reloads", async (t) => {
  const f = fixture(t, { connected: false }); await until(() => f.required.length === 1);
  await assert.rejects(f.terminal.connectSession({ playerSessionToken: "unsupported" }), TypeError);
  assert.deepEqual(f.calls, []);
  await f.terminal.connectSession(handoff()); await f.ready();
  assert.equal(f.config.gameSessionId, "next-game");
  assert.ok(f.calls.every((call) => call.game === "next-game"));
  f.version(2); await f.terminal.refresh();
  assert.equal(f.terminal.getState().data.session.marker, 2);
  assert.equal(f.terminal.getState().error, null);
});

test("session-ready event adopts a valid session through the public host boundary", async (t) => {
  const f = fixture(t, { connected: false }); await until(() => f.required.length === 1);
  f.events.dispatchEvent(new CustomEvent("fixture:ready", { detail: handoff() })); await f.ready();
  assert.equal(f.terminal.getState().status, "ready"); assert.equal(f.config.csrfToken, "D".repeat(43));
});

test("post-render subscribers observe direct shell replacements and unsubscribe", async (t) => {
  const f = fixture(t, { connected: false });
  await until(() => f.terminal.getState().status === "waiting");
  const states = [];
  const unsubscribe = f.terminal.subscribeShellRender(() => states.push({
    status: f.terminal.getState().status, html: f.mount.innerHTML,
  }));
  f.mount.innerHTML = "unpainted";
  f.terminal.requestRender();
  assert.equal(states.length, 1);
  assert.equal(states[0].status, "waiting");
  assert.match(states[0].html, /AWAITING EXISTING PLAYER SESSION/);
  await f.terminal.connectSession(handoff());
  await f.ready();
  const beforeDirect = states.length;
  f.mount.innerHTML = "unpainted";
  f.terminal.requestRender();
  assert.equal(states.length, beforeDirect + 1);
  assert.equal(states.at(-1).status, "ready");
  assert.match(states.at(-1).html, /data-player-notification-drawer/);
  unsubscribe();
  f.terminal.requestRender();
  assert.equal(states.length, beforeDirect + 1);
});

for (const legacy of [false, true]) {
  test(`resource refresh normalizes keys and merges data/status (${legacy ? "null" : "default"} freshness)`, async (t) => {
    const f = fixture(t, { legacy }); await f.ready();
    const before = f.terminal.getState().data, count = f.calls.length;
    for (const keys of [undefined, "inventory", [null, "", 1]]) assert.deepEqual(await f.terminal.refreshResources(keys), { data: {}, errors: {}, resourceStatus: {} });
    assert.equal(f.calls.length, count);
    f.version(3);
    const result = await f.terminal.refreshResources(["inventory", "inventory", "", null]);
    assert.deepEqual(f.calls.slice(count).map((call) => call.key), ["inventory"]);
    const data = f.terminal.getState().data;
    assert.equal(data.inventory.marker, 3); assert.equal(result.data.inventory.marker, 3);
    assert.strictEqual(data.session, before.session); assert.notStrictEqual(data, before);
    assert.equal(data.resourceStatus.inventory.state, "ready");
    assert.deepEqual(data.resourceStatus.session, before.resourceStatus.session);
    if (!legacy) assert.equal(f.terminal.freshness.isPending("inventory"), false);
  });
}

test("non-auth resource error remains a returned batch and leaves invalidation pending", async (t) => {
  const f = fixture(t); await f.ready();
  const hold = f.hold("inventory", { status: 409, code: "FIXTURE_CONFLICT" });
  const pending = f.terminal.refreshResources(["inventory"]); await hold.started.promise; hold.resolve();
  const result = await pending;
  assert.equal(result.errors.inventory.status, 409); assert.equal(f.terminal.getState().status, "ready");
  assert.equal(f.terminal.freshness.isPending("inventory"), true); assert.deepEqual(f.invalid, []);
});

for (const operation of ["bootstrap", "resource", "route"]) {
  test(`current ${operation} 401 announces invalid session and clears active UI`, async (t) => {
    const f = fixture(t); await f.ready(); f.terminal.openModal({ type: "connection" });
    const hold = f.hold(operation === "bootstrap" ? "session" : "inventory", unauthorized());
    let pending;
    if (operation === "bootstrap") pending = f.terminal.refresh();
    else if (operation === "resource") pending = assert.rejects(f.terminal.refreshResources(["inventory"]), (error) => error.status === 401);
    else { f.terminal.freshness.invalidate(["inventory"]); f.events.dispatchEvent(new Event("hashchange")); }
    await hold.started.promise; hold.resolve(); if (pending) await pending;
    await until(() => f.terminal.getState().status === "waiting");
    assert.equal(f.invalid.length, 1);
    assert.match(f.invalid[0].requestId, /^ptr_/);
    assert.deepEqual(f.invalid, [{ reason: "invalid_player_session", status: 401, code: "SESSION_INVALID", requestId: f.invalid[0].requestId }]);
    assert.deepEqual(f.host, [{ name: "fixture:invalid", detail: f.invalid[0] }]);
    assert.equal(f.terminal.getState().modal, null); assert.deepEqual(f.terminal.getState().routeLoading, {});
  });
}

test("latest session-provider resolution wins without applying an older handoff", async (t) => {
  const first = deferred(), second = deferred(); let calls = 0;
  const f = fixture(t, { connected: false, config: { sessionProvider: () => (++calls === 1 ? first.promise : second.promise) } });
  const refresh = f.terminal.refresh(); second.resolve(handoff("new-game")); await refresh;
  const state = f.terminal.getState(), markup = f.mount.innerHTML;
  first.resolve(handoff("old-game")); await tick();
  assert.strictEqual(f.terminal.getState(), state); assert.equal(f.mount.innerHTML, markup);
  assert.equal(f.config.gameSessionId, "new-game"); assert.ok(f.calls.every((call) => call.game === "new-game"));
});

for (const failure of [false, true]) {
  test(`session replacement prevents late ${failure ? "401 callbacks" : "bootstrap publication"}`, async (t) => {
    const f = fixture(t); await f.ready();
    const hold = f.hold("session", failure ? unauthorized() : null);
    f.version(1); const old = f.terminal.refresh(); await hold.started.promise;
    f.version(2); await f.terminal.connectSession(handoff());
    const state = f.terminal.getState(), markup = f.mount.innerHTML;
    hold.resolve(); await old;
    assert.strictEqual(f.terminal.getState(), state); assert.equal(f.mount.innerHTML, markup);
    assert.equal(state.data.session.marker, 2); assert.deepEqual(f.invalid, []);
  });
}

for (const operation of ["bootstrap", "resource"]) for (const failure of [false, true]) {
  test(`destroy fences held ${operation} ${failure ? "401" : "success"} and later public loads`, async (t) => {
    const f = fixture(t); await f.ready();
    const hold = f.hold(operation === "bootstrap" ? "session" : "inventory", failure ? unauthorized() : null);
    const pending = operation === "bootstrap" ? f.terminal.refresh() : f.terminal.refreshResources(["inventory"]);
    // Attach the rejection observer before releasing retired work.
    const settled = pending.then(() => null, (error) => error);
    await hold.started.promise; f.destroy(); const state = f.terminal.getState(), count = f.calls.length;
    hold.resolve(); const error = await settled;
    if (operation === "resource") assert.equal(error.code, "REQUEST_ABORTED");
    assert.strictEqual(f.terminal.getState(), state); assert.equal(f.mount.innerHTML, ""); assert.deepEqual(f.invalid, []); assert.equal(f.frames.size, 0);
    await f.terminal.refresh(); await f.terminal.connectSession(handoff()); await f.terminal.refreshResources(["inventory"]);
    assert.equal(f.calls.length, count);
  });
}

for (const failure of [false, true]) {
  test(`new resource refresh wins over an older ${failure ? "401" : "value"}`, async (t) => {
    const f = fixture(t); await f.ready(); f.version(1);
    const hold = f.hold("inventory", failure ? unauthorized() : null);
    const old = f.terminal.refreshResources(["inventory"]).then(() => null, (error) => error);
    await hold.started.promise; f.version(2); await f.terminal.refreshResources(["inventory"]);
    const state = f.terminal.getState(), markup = f.mount.innerHTML;
    hold.resolve(); const error = await old;
    assert.equal(error.code, "REQUEST_SUPERSEDED");
    assert.strictEqual(f.terminal.getState(), state); assert.equal(f.mount.innerHTML, markup);
    assert.equal(state.data.inventory.marker, 2); assert.equal(f.terminal.freshness.isPending("inventory"), false);
    assert.deepEqual(f.invalid, []);
  });
}

test("route loading keeps the shell ready and a current route error stays section-local", async (t) => {
  const f = fixture(t); await f.ready();
  const before = f.terminal.getState().data;
  const hold = f.hold("inventory", { status: 409, code: "FIXTURE_CONFLICT" });
  f.terminal.freshness.invalidate(["inventory"]); f.events.dispatchEvent(new Event("hashchange"));
  await hold.started.promise;
  assert.equal(f.terminal.getState().status, "ready"); assert.equal(f.terminal.getState().routeLoading.inventory, true);
  hold.resolve(); await until(() => f.terminal.getState().routeLoading.inventory === false);
  assert.equal(f.terminal.getState().status, "ready"); assert.equal(f.terminal.getState().routeErrors.inventory.cause.status, 409);
  assert.strictEqual(f.terminal.getState().data, before); assert.match(f.mount.innerHTML, /SECTION UNAVAILABLE/); assert.deepEqual(f.invalid, []);
});

test("linked Store withholds its prior listing after two supersessions and retries fresh", async (t) => {
  const itemKey = "market-lens";
  const f = fixture(t, {
    config: { capabilities: { routes: { inventory: true, store: true } } },
    readValue({ endpointKey }, value) {
      if (endpointKey === "session") return { ...value, capabilityEndpointKeys: ["dashboard", "inventory", "store"] };
      if (endpointKey === "inventory") return { ...value, items: [{ ...value.items[0], id: itemKey,
        canonicalItemKey: itemKey, sourceStoreItemKey: itemKey }] };
      if (endpointKey === "store") return { ...value, listingCoverage: { ambiguousKeys: [], partial: false },
        items: [{ ...value.items[0], name: value.marker ? "Refreshed listing" : "Prior listing" }] };
      return value;
    },
  });
  const click = (selector, dataset = {}) => {
    const button = new Element();
    button.dataset = dataset;
    button.closest = (candidate) => candidate === selector ? button : null;
    const event = new Event("click", { cancelable: true });
    Object.defineProperty(event, "target", { value: button });
    f.mount.dispatchEvent(event);
  };
  await f.ready();
  await f.terminal.refreshResources(["store"]);
  const previous = f.terminal.getState().data.store;
  f.terminal.openModal({ type: "inventoryInspection", itemId: itemKey });
  click("[data-player-inventory-store-lookup]");
  await until(() => f.mount.innerHTML.includes("View Prior listing in Store"));

  const first = f.hold("store"), second = f.hold("store");
  f.version(1);
  click("[data-player-inventory-store-item]", { playerInventoryStoreItem: itemKey });
  assert.equal(globalThis.location.hash, "store");
  globalThis.location.hash = "#store";
  f.events.dispatchEvent(new Event("hashchange"));
  const storeReads = () => f.calls.filter(({ key }) => key === "store").length;
  for (const [index, hold] of [first, second].entries()) {
    await until(() => storeReads() === index + 3);
    f.terminal.freshness.invalidate(["store"]);
    hold.resolve();
  }
  await until(() => !f.terminal.getState().routeLoading.store);
  assert.strictEqual(f.terminal.getState().data.store, previous);
  assert.match(f.mount.innerHTML, /Retry Store listing/);
  assert.doesNotMatch(f.mount.innerHTML, /Prior listing|Refreshed listing/);

  click("[data-player-action]", { playerAction: "retry-route" });
  await until(() => f.mount.innerHTML.includes("Refreshed listing"));
  assert.doesNotMatch(f.mount.innerHTML, /Prior listing|Retry Store listing/);
  assert.equal(storeReads(), 5);
  assert.ok(f.calls.every(({ method }) => method === "GET"));
});

test("current bootstrap non-auth failure enters the connection error state", async (t) => {
  const f = fixture(t); await f.ready();
  const hold = f.hold("session", { status: 409, code: "FIXTURE_CONFLICT" });
  const pending = f.terminal.refresh(); await hold.started.promise; hold.resolve(); await pending;
  assert.equal(f.terminal.getState().status, "error"); assert.equal(f.terminal.getState().error.status, 409);
  assert.match(f.mount.innerHTML, /player-terminal-error-shell/); assert.deepEqual(f.invalid, []);
});

function clickWatchlist(f) {
  const button = new Element(), original = { textContent: "Watch asset" }, requests = [];
  button.childNodes = [original]; button.dataset = { playerMarketWatchlist: "nova", watchlisted: "false" };
  button.closest = (selector) => selector === "[data-player-market-watchlist]" || selector === "button, a, summary, input, select, textarea" ? button : null;
  f.mount.addEventListener("econovaria:player-api-request", (event) => requests.push(event.detail));
  const event = new Event("click", { cancelable: true });
  Object.defineProperty(event, "target", { value: button }); f.mount.dispatchEvent(event);
  return { button, original, requests };
}
function assertRestored({ button, original }) {
  assert.equal(button.disabled, false); assert.equal(button.attributes.has("aria-busy"), false);
  assert.deepEqual(button.childNodes, [original]); assert.strictEqual(button.childNodes[0], original);
}

test("public click emits normalized request, refreshes after mutation and restores completed control on retirement", async (t) => {
  const f = fixture(t); await f.ready(); const count = f.calls.length;
  const hold = f.hold("marketWatchlist"), click = clickWatchlist(f);
  await hold.started.promise;
  assert.equal(click.button.disabled, true); assert.equal(click.button.attributes.get("aria-busy"), "true");
  assert.equal(click.button.childNodes.at(-1).textContent, "Processing");
  assert.deepEqual(click.requests, [{ endpointKey: "marketWatchlist", method: "POST", path: "/market/watchlist/nova", payload: { enabled: true, gameSessionId: previewData.session.gameSessionId }, params: { assetId: "nova" } }]);
  hold.resolve(); await until(() => f.mount.childNodes.length > 0);
  assert.deepEqual(f.calls.slice(count).map(({ key, method }) => [key, method]), [["marketWatchlist", "POST"], ["market", "GET"]]);
  assert.equal(click.button.childNodes.at(-1).textContent, "Completed"); assert.equal(click.button.disabled, false);
  assert.equal(f.mount.childNodes.at(-1).textContent, "Action completed and current information refreshed.");
  f.destroy(); assertRestored(click);
});

for (const retirement of ["destroy", "session"]) for (const failure of [false, true]) {
  test(`${retirement} restores pending mutation control and suppresses late ${failure ? "401" : "success"} effects`, async (t) => {
    const f = fixture(t); await f.ready();
    const hold = f.hold("marketWatchlist", failure ? unauthorized() : null), click = clickWatchlist(f);
    await hold.started.promise; assert.equal(click.button.disabled, true);
    if (retirement === "destroy") f.destroy(); else await f.terminal.connectSession(handoff());
    assertRestored(click);
    const state = f.terminal.getState(), markup = f.mount.innerHTML, count = f.calls.length;
    hold.resolve(); await tick(); await tick();
    assertRestored(click); assert.strictEqual(f.terminal.getState(), state); assert.equal(f.mount.innerHTML, markup);
    assert.equal(f.calls.length, count, "Retired write must not begin follow-up resource reads.");
    assert.deepEqual(f.mount.childNodes, [], "Retired write must not append a success/error toast.");
    assert.deepEqual(f.invalid, []);
  });
}

function clickLogout(f) {
  const button = new Element(); button.dataset.playerAction = "logout";
  button.closest = (selector) => selector === "[data-player-action]" || selector === "button, a, summary, input, select, textarea" ? button : null;
  const event = new Event("click", { cancelable: true });
  Object.defineProperty(event, "target", { value: button }); f.mount.dispatchEvent(event);
}

for (const legacy of [false, true]) {
  test(`logout announces callback before host event and preserves detail (${legacy ? "null" : "default"} freshness)`, async (t) => {
    const order = [], f = fixture(t, { legacy, config: {
      logoutRequestedEvent: "fixture:logout",
      onLogoutRequested: (detail) => order.push({ source: "callback", detail }),
    } });
    await f.ready();
    f.events.addEventListener("fixture:logout", (event) => order.push({ source: "event", detail: event.detail }));
    const state = f.terminal.getState(), ticket = f.terminal.freshness?.capture();
    clickLogout(f); await tick();
    const detail = { reason: "player_requested", terminal: "player", gameSessionId: "fixture-game", playerSessionId: undefined };
    assert.deepEqual(order, [{ source: "callback", detail }, { source: "event", detail }]);
    assert.strictEqual(order[0].detail, order[1].detail, "Callback and host event receive the same detail object.");
    assert.strictEqual(f.terminal.getState(), state, "Logout requests host action rather than destroying or replacing the terminal state.");
    if (!legacy) { assert.equal(f.terminal.freshness.isCurrent(ticket), false); assert.equal(f.frames.size, 0); }
    await f.terminal.connectSession(handoff()); await f.ready();
    assert.equal(f.config.gameSessionId, "next-game", "Logout retirement must not mark the terminal destroyed.");
  });
}

test("logout retires pending read and mutation controls before notifying the host", async (t) => {
  let callbackState;
  const f = fixture(t, { config: { logoutRequestedEvent: "fixture:logout", onLogoutRequested: () => {
    callbackState = { disabled: click.button.disabled, nodes: [...click.button.childNodes], frames: f.frames.size };
  } } });
  await f.ready();
  const write = f.hold("marketWatchlist"), click = clickWatchlist(f); await write.started.promise;
  const read = f.hold("inventory"), pending = f.terminal.refreshResources(["inventory"]).then(() => null, (error) => error);
  await read.started.promise;
  clickLogout(f); await tick(); assertRestored(click);
  assert.deepEqual(callbackState, { disabled: false, nodes: [click.original], frames: 0 });
  const state = f.terminal.getState(), markup = f.mount.innerHTML, count = f.calls.length;
  write.resolve(); read.resolve(); const error = await pending; await tick();
  assert.equal(error.code, "REQUEST_ABORTED"); assert.strictEqual(f.terminal.getState(), state);
  assert.equal(f.mount.innerHTML, markup); assert.equal(f.calls.length, count); assert.deepEqual(f.mount.childNodes, []); assert.deepEqual(f.invalid, []);
  await f.terminal.connectSession(handoff()); await f.ready();
  assert.equal(f.terminal.getState().status, "ready");
});

test("logout restores completed mutation controls whose cleanup effect is still deferred", async (t) => {
  const f = fixture(t, { config: { logoutRequestedEvent: "fixture:logout" } }); await f.ready();
  const write = f.hold("marketWatchlist"), click = clickWatchlist(f); await write.started.promise;
  write.resolve(); await until(() => f.mount.childNodes.length > 0);
  assert.equal(click.button.childNodes.at(-1).textContent, "Completed");
  clickLogout(f); await tick(); assertRestored(click); assert.equal(f.frames.size, 0);
  await f.terminal.connectSession(handoff()); await f.ready();
  assert.equal(f.terminal.getState().status, "ready");
});

test("mounted News retains declared topics while independently hiding failed Market and Countries context", async (t) => {
  let marketAvailable = false;
  let countriesAvailable = false;
  let marketStatus = "open";
  const f = fixture(t, {
    route: "news",
    readValue({ endpointKey }, value) {
      if (endpointKey === "dashboard") {
        return normalizeTerminalBootstrap({}, { gameSession: { marketStatus }, me: {}, public: {} }).dashboard;
      }
      if (endpointKey === "news") {
        return {
          ...value, items: [{
            ...value.items[0], countryIds: ["eldoran", "outside"], assetIds: ["nova"],
            assetSymbols: ["AURX", "OUTSIDE"],
          }],
        };
      }
      if ((endpointKey === "market" && !marketAvailable) || (endpointKey === "countries" && !countriesAvailable)) {
        throw Object.assign(new Error("Optional context unavailable"), { status: 429 });
      }
      return value;
    },
  });
  await f.ready();
  const markup = () => f.mount.innerHTML;
  const counts = () => f.calls.filter(({ key }) => key === "news").length;

  assert.match(markup(), /Celestial shipping lanes stabilize/);
  assert.match(markup(), /MARKET STATUS<\/small><strong>Unavailable/);
  assert.match(markup(), /ELDORAN · Country details unavailable/);
  assert.match(markup(), /AURX · Market details unavailable/);
  assert.doesNotMatch(markup(), /data-player-market-link=|data-player-country=|None listed/);

  marketAvailable = true;
  await f.terminal.refreshResources(["market"]);
  assert.match(markup(), /MARKET STATUS<\/small><strong>OPEN/);
  assert.match(markup(), /Last reported by Dashboard/);
  assert.match(markup(), /data-player-market-link="aurx"/);
  assert.doesNotMatch(markup(), /data-player-market-link="nova"/);
  assert.match(markup(), /OUTSIDE · Not in the loaded Market page/);
  assert.match(markup(), /ELDORAN · Country details unavailable/);

  countriesAvailable = true;
  await f.terminal.refreshResources(["countries"]);
  assert.match(markup(), /data-player-country="eldoran"/);
  assert.match(markup(), /OUTSIDE · Country details aren’t available here/);

  marketAvailable = false;
  await f.terminal.refreshResources(["market"]);
  assert.ok(f.terminal.getState().data.market.assets.length > 0);
  assert.match(markup(), /MARKET STATUS<\/small><strong>Unavailable/);
  assert.match(markup(), /AURX · Market details unavailable/);
  assert.doesNotMatch(markup(), /data-player-market-link=|-0\.61%/);
  assert.match(markup(), /data-player-country="eldoran"/);

  marketStatus = "closed";
  marketAvailable = true;
  await f.terminal.refreshResources(["dashboard", "market"]);
  assert.match(markup(), /MARKET STATUS<\/small><strong>CLOSED/);
  assert.match(markup(), /data-player-market-link="aurx"/);
  assert.equal(counts(), 1);
  assert.ok(f.calls.every(({ method }) => method === "GET"));
});

const marketManifest = {
  ok: true, schemaVersion: 1, manifestVersion: "fixture-v1", service: "classroom-api",
  capabilities: { routes: { dashboard: true, market: true }, actions: { marketOrder: true } },
  endpoints: [
    ["dashboard", "/players/me/game/dashboard", "GET"],
    ["market", "/players/me/stocks/assets", "GET"],
    ["marketAsset", "/players/me/stocks/assets/:ticker", "GET"],
    ["marketOrder", "/players/me/stocks/orders", "POST"],
  ].map(([key, pathTemplate, method]) => ({ key, operations: [{ method, pathTemplate }] })),
};
const marketFixtureSnapshot = (marketStatus) => ({
  gameSession: { marketStatus }, me: { stocks: { holdings: [{ stockAssetId: TICKER, quantity: 4 }] } },
  public: { market: { stocks: [listedBusiness()] } },
});

for (const first of ["market", "dashboard"]) test(`mounted Market status follows Dashboard after ${first} completes first`, async (t) => {
  let active = "open", unavailable = false;
  const holds = new Map();
  const reads = [];
  const adapter = createStudentProfileApiCall({ request: async (request) => {
    reads.push(request);
    const hold = holds.get(request.endpointKey);
    if (hold) {
      hold.started.resolve();
      await hold.promise;
    }
    switch (request.endpointKey) {
      case "session": return { playerId: "fixture-player", displayName: "Fixture Player", gameSessionId: "fixture-game", countryCurrencyCode: "NRC" };
      case "capabilities": return marketManifest;
      case "dashboard":
        if (unavailable) throw Object.assign(new Error("Dashboard unavailable"), { status: 429 });
        return marketFixtureSnapshot(active);
      case "market": return { assets: [listedBusiness()], tickIndex: 1 };
      default: throw Error(`Unexpected request ${request.endpointKey}`);
    }
  }});
  const f = fixture(t, {
    route: "market",
    config: { apiCall: adapter, deviceId: "00000000-0000-4000-8000-000000000001" },
  });
  await f.ready();
  const markup = () => f.mount.innerHTML;
  assert.match(markup(), /OPEN/);

  for (const expected of ["CLOSED", "OPEN"]) {
    active = expected.toLowerCase();
    for (const key of ["dashboard", "market"]) holds.set(key, { ...deferred(), started: deferred() });
    const after = f.terminal.refreshResources(["dashboard", "market"]);
    await Promise.all([...holds.values()].map((hold) => hold.started.promise));
    holds.get(first).resolve();
    await tick(); // The first adapter completes its projection before the second body replies.
    holds.get(first === "market" ? "dashboard" : "market").resolve();
    await after;
    holds.clear();
    assert.equal(f.terminal.getState().data.dashboard.reportedMarketStatus, expected);
    if (first === "market") assert.notEqual(f.terminal.getState().data.market.status, expected);
    assert.match(markup(), new RegExp(`data-player-market-session-status="${expected}"`));
  }

  active = "closed";
  await f.terminal.refreshResources(["dashboard"]);
  assert.match(markup(), /data-player-market-session-status="CLOSED"/);
  assert.match(markup(), /The market is closed/);

  unavailable = true;
  await f.terminal.refreshResources(["dashboard"]);
  assert.match(markup(), /We couldn’t check if the market is open/);
  assert.doesNotMatch(markup(), /data-player-market-session-status="(?:OPEN|CLOSED)"/);
  assert.equal(f.terminal.getState().data.dashboard.reportedMarketStatus, "CLOSED");
  assert.equal(f.terminal.getState().data.market.assets.length, 1);
  assert.deepEqual(reads.map((request) => request.endpointKey).sort(),
    ["capabilities", "session", "market", "dashboard", "dashboard", "market", "dashboard", "market", "dashboard", "dashboard"].sort());
});

test("mounted Store distinguishes cold and warm Inventory errors, confirmed zero and recovery", async (t) => {
  let owned = null;
  const f = fixture(t, {
    route: "store",
    readValue({ endpointKey }, value) {
      if (endpointKey !== "inventory") return value;
      if (owned === null) throw Object.assign(new Error("Inventory unavailable"), { status: 429 });
      return { ...value, items: owned ? [{ ...value.items[0], quantity: owned }] : [] };
    },
  });
  await f.ready();
  const model = () => f.terminal.getState().data;
  const ownedText = () => f.mount.innerHTML.match(/TOTAL STOCK 13 · 3 SELLERS · OWNED ([^<]+)/)?.[1];
  const offers = () => f.mount.innerHTML.match(/<button[^>]*data-player-purchase="market-lens".*?<\/button>/g);

  assert.equal(model().resourceStatus.inventory.state, "unavailable");
  assert.deepEqual(model().inventory.items, []);
  assert.equal(ownedText(), "UNAVAILABLE");
  const initialOffers = offers();
  assert.equal(initialOffers?.length, 3);
  assert.ok(initialOffers.every((html) => /aria-label="Purchase Market Lens/.test(html) && !/\sdisabled[\s>]/.test(html)));

  owned = 0;
  await f.terminal.refreshResources(["inventory"]);
  assert.equal(model().resourceStatus.inventory.state, "ready");
  assert.equal(ownedText(), "0");

  owned = 3;
  await f.terminal.refreshResources(["inventory"]);
  const confirmed = model().inventory;
  assert.equal(ownedText(), "3");

  owned = null;
  await f.terminal.refreshResources(["inventory"]);
  assert.strictEqual(model().inventory, confirmed);
  assert.equal(model().resourceStatus.inventory.state, "unavailable");
  assert.equal(ownedText(), "UNAVAILABLE");

  owned = 4;
  await f.terminal.refreshResources(["inventory"]);
  assert.equal(ownedText(), "4");
  assert.deepEqual(offers(), initialOffers);

  owned = null;
  await f.terminal.connectSession(handoff("another-store-game"));
  assert.equal(model().resourceStatus.inventory.state, "unavailable");
  assert.deepEqual(model().inventory.items, []);
  assert.equal(ownedText(), "UNAVAILABLE");
  assert.deepEqual(offers(), initialOffers);
  assert.equal(f.calls.filter(({ key }) => key === "inventory").length, 6);
  assert.ok(f.calls.every(({ method }) => method === "GET"));
});

test("mounted Store with unsupported Inventory stays browsable without an owned number or a request", async (t) => {
  const f = fixture(t, {
    route: "store",
    readValue({ endpointKey }, value) {
      return endpointKey === "session"
        ? { ...value, capabilityEndpointKeys: ["dashboard", "store", "bankingFx"] }
        : value;
    },
  });
  await f.ready();
  assert.equal(f.terminal.getState().data.resourceStatus.inventory.code, "CAPABILITY_UNAVAILABLE");
  assert.doesNotMatch(f.mount.innerHTML, /TOTAL STOCK 13 · 3 SELLERS · OWNED 0/);
  assert.match(f.mount.innerHTML, /TOTAL STOCK 13 · 3 SELLERS · OWNED UNAVAILABLE/);
  assert.ok(f.calls.every(({ key }) => key !== "inventory"));
});

test("Store retains statusless preview and does not render unknown or malformed holdings as a zero", () => {
  assert.match(renderStorePage(previewData, {}), /TOTAL STOCK 13 · 3 SELLERS · OWNED 1/);
  for (const data of [
    { ...previewData, resourceStatus: {} },
    { ...previewData, resourceStatus: { inventory: { state: "loading" } } },
    { ...previewData, inventory: {}, resourceStatus: { inventory: { state: "ready" } } },
    { ...previewData, inventory: { items: [{ storeItemId: "market-lens", quantity: "" }] }, resourceStatus: { inventory: { state: "ready" } } },
  ]) {
    assert.match(renderStorePage(data, {}), /TOTAL STOCK 13 · 3 SELLERS · OWNED UNAVAILABLE/);
  }
});

test("mounted Store uses canonical Inventory keys without turning a normalized default into owned zero", async (t) => {
  const publicKey = "market-lens-canonical";
  let amount = undefined;
  const f = fixture(t, {
    route: "store",
    readValue({ endpointKey }, value) {
      if (endpointKey === "store") return { ...value, items: value.items.map((item) =>
        item.id === "market-lens" ? { ...item, canonicalItemKey: publicKey } : item) };
      if (endpointKey !== "inventory") return value;
      if (amount === "missing collection") return normalizeInventoryRead({});
      if (amount === "missing key") return normalizeInventoryRead({ items: [{ quantityOwned: 4 }] });
      return normalizeInventoryRead({ items: [{ id: publicKey, storeItemId: publicKey, quantityOwned: amount }] });
    },
  });
  await f.ready();
  const owned = () => f.mount.innerHTML.match(/TOTAL STOCK 13 · 3 SELLERS · OWNED ([^<]+)/)?.[1];
  const buttons = () => f.mount.innerHTML.match(/<button[^>]*data-player-purchase="market-lens".*?<\/button>/g);
  const originalButtons = buttons();
  assert.equal(f.terminal.getState().data.resourceStatus.inventory.state, "ready");
  assert.equal(f.terminal.getState().data.inventory.items[0].quantity, 0);
  assert.equal(owned(), "UNAVAILABLE");
  amount = 0;
  await f.terminal.refreshResources(["inventory"]);
  assert.equal(owned(), "0");
  amount = 6;
  await f.terminal.refreshResources(["inventory"]);
  assert.equal(owned(), "6");
  amount = "missing collection";
  await f.terminal.refreshResources(["inventory"]);
  assert.deepEqual(f.terminal.getState().data.inventory.items, []);
  assert.equal(owned(), "UNAVAILABLE");
  amount = "missing key";
  await f.terminal.refreshResources(["inventory"]);
  assert.equal(owned(), "UNAVAILABLE");
  assert.equal(originalButtons.length, 3);
  assert.deepEqual(buttons(), originalButtons);
  assert.ok(f.calls.every(({ method }) => method === "GET"));
});
