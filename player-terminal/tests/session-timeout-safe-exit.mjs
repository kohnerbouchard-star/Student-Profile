import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import {
  installPlayerSessionSafeExit,
  resolvePlayerLoginUrl
} from "../src/session-timeout-safe-exit.js";

const MAX_BROWSER_TIMEOUT_MS = 2_147_483_647;

class FakeCustomEvent {
  constructor(type, options = {}) {
    this.type = type;
    this.detail = options.detail;
  }
}

function createHarness(sessionExpiresAt) {
  const replaced = [];
  const listeners = new Map();
  const documentListeners = new Map();
  const timers = new Map();
  let timerId = 0;

  const mount = {
    inert: false,
    attributes: new Map(),
    innerHTML: "PLAYER DATA",
    ownerDocument: { createElement: () => ({ setAttribute(name, value) { this[name] = value; } }) },
    after(notice) { this.notice = notice; },
    replaceChildren() { this.innerHTML = ""; },
    setAttribute(name, value) {
      this.attributes.set(name, value);
    }
  };
  const config = {
    playerSessionToken: "player-token",
    playerSessionId: "session-id",
    gameSessionId: "game-id",
    accessToken: "access-token",
    sessionInvalidEvent: "econovaria:player-session-invalid",
    sessionReadyEvent: "econovaria:player-session-ready",
    sessionExitDelayMs: 0,
    sessionExpirySkewMs: 0,
    sessionExpiryWatchIntervalMs: 1000
  };
  const terminal = {
    retired: 0,
    prepareForSessionExit() { this.retired++; },
    getState() {
      return { data: { session: { sessionExpiresAt } } };
    }
  };
  const runtime = {
    location: {
      href: "https://example.test/player-terminal/index.html#inventory",
      replace(value) {
        replaced.push(value);
      }
    },
    document: {
      title: "Player Terminal",
      visibilityState: "visible",
      addEventListener(name, handler) {
        documentListeners.set(name, handler);
      },
      removeEventListener(name) {
        documentListeners.delete(name);
      }
    },
    CustomEvent: FakeCustomEvent,
    Econovaria: { playerSession: { token: "host-token" } },
    ECONOVARIA_PLAYER_SESSION: { token: "global-token" },
    addEventListener(name, handler) {
      listeners.set(name, handler);
    },
    removeEventListener(name) {
      listeners.delete(name);
    },
    dispatchEvent(event) {
      listeners.get(event.type)?.(event);
      return true;
    },
    setTimeout(handler, timeout = 0) {
      timerId += 1;
      timers.set(timerId, { handler, timeout });
      return timerId;
    },
    clearTimeout(id) {
      timers.delete(id);
    },
    setInterval() {
      timerId += 1;
      return timerId;
    },
    clearInterval() {}
  };

  function runRedirectTimers() {
    for (const [id, timer] of [...timers]) {
      if (timer.timeout !== 0) continue;
      timers.delete(id);
      timer.handler();
    }
  }

  return {
    config,
    documentListeners,
    listeners,
    mount,
    pendingTimeoutDelays() {
      return [...timers.values()].map((timer) => timer.timeout);
    },
    replaced,
    runRedirectTimers,
    runtime,
    terminal
  };
}

{
  const harness = createHarness(new Date(Date.now() + 60_000).toISOString());
  assert.equal(
    resolvePlayerLoginUrl(harness.config, harness.runtime.location),
    "https://example.test/?mode=player&reason=session-expired"
  );

  const controller = installPlayerSessionSafeExit(harness);
  assert.equal(harness.listeners.has("econovaria:player-session-invalid"), true);
  assert.equal(harness.documentListeners.has("visibilitychange"), true);

  harness.runtime.dispatchEvent(new FakeCustomEvent("econovaria:player-session-invalid", {
    detail: { status: 401, code: "PLAYER_SESSION_EXPIRED" }
  }));
  harness.runRedirectTimers();

  assert.equal(harness.mount.inert, true);
  assert.equal(harness.mount.attributes.get("data-player-session-exiting"), "true");
  assert.equal(harness.mount.hidden, true);
  assert.equal(harness.mount.innerHTML, "");
  assert.equal(harness.mount.notice.role, "alert");
  assert.match(harness.mount.notice.innerHTML, /Returning to sign in/);
  assert.match(harness.mount.notice.innerHTML, /check any recent actions before repeating them/);
  assert.doesNotMatch(harness.mount.notice.innerHTML, /were not sent/);
  assert.equal(harness.config.authenticated, false);
  assert.equal(harness.config.csrfToken, "");
  assert.equal(harness.config.sessionExpiresAt, "");
  assert.equal(harness.config.playerSessionToken, "");
  assert.equal(harness.config.playerSessionId, "");
  assert.equal(harness.config.gameSessionId, "");
  assert.equal(harness.config.accessToken, "");
  assert.equal(harness.runtime.ECONOVARIA_PLAYER_SESSION, null);
  assert.equal(harness.runtime.Econovaria.playerSession, null);
  assert.deepEqual(harness.replaced, ["https://example.test/?mode=player&reason=session-expired"]);
  assert.equal(controller.exit({}), false, "safe exit must be idempotent");
  assert.equal(harness.terminal.retired, 1);

  controller.destroy();
  assert.equal(harness.listeners.has("econovaria:player-session-invalid"), false);
}

{
  const fixedExpiry = new Date(Date.now() + 10).toISOString();
  const harness = createHarness(fixedExpiry);
  const controller = installPlayerSessionSafeExit(harness);

  await delay(25);
  controller.check();
  harness.runRedirectTimers();

  assert.equal(
    harness.mount.attributes.get("data-player-session-exiting"),
    "true",
    "a resumed terminal must exit even when the original timer ID is still pending"
  );
  assert.deepEqual(harness.replaced, ["https://example.test/?mode=player&reason=session-expired"]);
  controller.destroy();
}

{
  const harness = createHarness(new Date(Date.now() + 60_000).toISOString());
  const controller = installPlayerSessionSafeExit(harness);
  harness.terminal.getState = () => ({ status: "loading", data: null });
  harness.runtime.dispatchEvent(new FakeCustomEvent(harness.config.sessionReadyEvent));
  harness.runRedirectTimers();
  assert.deepEqual(harness.pendingTimeoutDelays(), [], "a retired deadline cannot expire a replacement session");
  assert.equal(harness.terminal.retired, 0);
  const next = new Date(Date.now() + 120_000).toISOString();
  harness.terminal.getState = () => ({ data: { session: { expiresAt: next } } });
  controller.check();
  assert.ok(harness.pendingTimeoutDelays().some(delay => delay > 100_000));
  controller.destroy();
}

{
  const farFutureExpiry = new Date(Date.now() + MAX_BROWSER_TIMEOUT_MS + 60_000).toISOString();
  const harness = createHarness(farFutureExpiry);
  const controller = installPlayerSessionSafeExit(harness);

  controller.check();
  const unsafeDelay = harness.pendingTimeoutDelays().find((timeout) => timeout > MAX_BROWSER_TIMEOUT_MS);
  assert.equal(
    unsafeDelay,
    undefined,
    "far-future authoritative expiries must never be scheduled with an overflowing browser timeout"
  );
  assert.equal(harness.mount.attributes.has("data-player-session-exiting"), false);
  assert.deepEqual(harness.replaced, []);

  controller.destroy();
}

console.log("Player session timeout safe-exit checks passed.");
