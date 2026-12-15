import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

import { PlayerApi } from "../src/api/player-api.js";
import { createResourceFreshnessCoordinator } from "../src/api/resource-freshness-coordinator.js";
import { ApiRequestError, collectSafeApiDiagnostic } from "../src/api/errors.js";
import {
  MARKET_SETTLEMENT_EVENT,
  buildPlayerRecoveryPresentation,
  classifyPlayerRecovery,
  isAmbiguousWriteOutcome,
  isSessionInvalidRecovery
} from "../src/recovery/player-recovery-contract.js";
import {
  installPlayerRecoveryController,
  installPlayerRecoveryInstrumentation,
  PLAYER_OPERATION_EVENT
} from "../src/recovery/player-recovery-controller.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CSRF_TOKEN = "C".repeat(43);
const DEVICE_ID = "11111111-1111-4111-8111-111111111111";

assert.equal(classifyPlayerRecovery({ code: "OFFLINE" }, { online: false }), "offline");
assert.equal(classifyPlayerRecovery({ code: "REQUEST_TIMEOUT" }), "timeout");
assert.equal(classifyPlayerRecovery({ status: 429, retryAfterMs: 2500 }), "rate_limited");
assert.equal(classifyPlayerRecovery({ status: 409, code: "STALE_STATE" }), "conflict");
assert.equal(classifyPlayerRecovery({ status: 401, code: "SESSION_INVALID" }), "session_invalid");
assert.equal(classifyPlayerRecovery({}, { committed: true }), "confirmed_stale");
assert.equal(isSessionInvalidRecovery({ status: 401 }), true);

assert.equal(
  isAmbiguousWriteOutcome({ code: "NETWORK_ERROR" }, { idempotentWrite: true }),
  true,
  "A retry-safe write with no transport result must be represented as an unconfirmed outcome."
);
assert.equal(
  isAmbiguousWriteOutcome({ code: "NETWORK_ERROR" }, { idempotentWrite: false }),
  false,
  "A non-idempotent write must not be advertised as safely retryable."
);
assert.equal(
  isAmbiguousWriteOutcome({ status: 429, code: "RATE_LIMITED" }, { idempotentWrite: true }),
  false,
  "A bounded rate-limit response is not an ambiguous execution result."
);

const ambiguous = buildPlayerRecoveryPresentation(
  { code: "NETWORK_ERROR" },
  { diagnostics: false, idempotentWrite: true, operationLabel: "the Store purchase", scope: "write" }
);
assert.equal(ambiguous.kind, "ambiguous_write");
assert.equal(ambiguous.action, "check_result");
assert.match(ambiguous.detail, /will not resend/i);

const limited = buildPlayerRecoveryPresentation(
  { status: 429, code: "RATE_LIMITED", retryAfterMs: 2500 },
  { diagnostics: false, idempotentWrite: true, scope: "write" }
);
assert.equal(limited.kind, "rate_limited");
assert.equal(limited.retryAfterMs, 2500);
assert.equal(limited.action, "refresh");
assert.equal(limited.actionLabel, "Refresh current information");

const committed = buildPlayerRecoveryPresentation({}, {
  committed: true,
  diagnostics: false,
  operationLabel: "The market order",
  scope: "write"
});
assert.equal(committed.kind, "confirmed_stale");
assert.equal(committed.action, "refresh");
assert.match(committed.detail, /completed successfully/i);
assert.match(committed.detail, /stale/i);

const contractCause = new ApiRequestError("Capability contract rejected.", {
  code: "CAPABILITY_CONTRACT_MISMATCH",
  endpointKey: "capabilities",
  requestId: "ptr_contract_safe",
  detail: {
    groupName: "routes",
    key: "dashboard",
    endpointKey: "dashboard",
    method: "PATCH",
    pathTemplate: "/players/me/game/dashboard",
    accessToken: "must-not-render"
  }
});
const routeWrapper = new ApiRequestError("This section could not be loaded.", {
  code: "ROUTE_DATA_UNAVAILABLE",
  endpointKey: "dashboard",
  cause: contractCause
});
const diagnostic = collectSafeApiDiagnostic(routeWrapper);
assert.equal(diagnostic.code, "CAPABILITY_CONTRACT_MISMATCH");
assert.equal(diagnostic.endpointKey, "capabilities");
assert.equal(diagnostic.detail.key, "dashboard");
assert.equal(diagnostic.detail.accessToken, undefined);

const localDiagnostic = buildPlayerRecoveryPresentation(routeWrapper, {
  diagnostics: true,
  scope: "read"
});
assert.match(localDiagnostic.detail, /CAPABILITY_CONTRACT_MISMATCH/);
assert.match(localDiagnostic.detail, /Endpoint capabilities/);
assert.match(localDiagnostic.detail, /Key dashboard/);
assert.match(localDiagnostic.detail, /Method PATCH/);
assert.doesNotMatch(localDiagnostic.detail, /must-not-render|accessToken/i);

const productionRedacted = buildPlayerRecoveryPresentation(routeWrapper, {
  diagnostics: false,
  scope: "read"
});
assert.doesNotMatch(productionRedacted.detail, /CAPABILITY_CONTRACT_MISMATCH|ptr_contract_safe|PATCH/);

class FakeCustomEvent {
  constructor(type, options = {}) {
    this.type = type;
    this.detail = options.detail;
  }
}

function createRuntime() {
  const listeners = new Map();
  return {
    CustomEvent: FakeCustomEvent,
    addEventListener(type, listener) {
      const values = listeners.get(type) || new Set();
      values.add(listener);
      listeners.set(type, values);
    },
    removeEventListener(type, listener) {
      listeners.get(type)?.delete(listener);
    },
    dispatchEvent(event) {
      for (const listener of listeners.get(event.type) || []) listener(event);
      return true;
    }
  };
}

{
  const runtime = createRuntime();
  const events = [];
  const calls = [];
  runtime.addEventListener(PLAYER_OPERATION_EVENT, (event) => events.push(event.detail));
  const original = PlayerApi.prototype.execute;
  const instrumentation = installPlayerRecoveryInstrumentation({ runtime });
  let attempt = 0;
  let arrivalCode = "WORLD_TRAVEL_ARRIVAL_NOT_DUE";
  let marketIssue;
  const api = new PlayerApi({
    usePreviewData: false,
    authenticated: true,
    csrfToken: CSRF_TOKEN,
    publishableKey: "sb_publishable_recovery_fixture",
    deviceId: DEVICE_ID,
    requestTimeoutMs: 1000,
    writeCooldownMs: 0,
    apiCall: async (context) => {
      calls.push({ endpointKey: context.endpointKey, idempotencyKey: context.idempotencyKey });
      if (context.endpointKey === "travelComplete") throw new ApiRequestError("", { status: 409, code: arrivalCode });
      if (context.endpointKey === "arrivalClass") throw new ApiRequestError("", { code: "NETWORK_ERROR" });
      if (context.endpointKey === "marketOrder") throw new ApiRequestError("", marketIssue);
      attempt += 1;
      if (attempt === 1) {
        throw new ApiRequestError("Network unavailable", {
          code: "NETWORK_ERROR",
          endpointKey: context.endpointKey
        });
      }
      return {
        ok: true,
        receipt: {
          receiptKey: "receipt_22222222222222222222222222222222",
          quoteKey: "quote_11111111111111111111111111111111",
          itemKey: "field_permit",
          itemName: "Field Permit",
          quantity: 1,
          finalUnitPrice: 50,
          finalTotalPrice: 50,
          currencyCode: "NRC",
          inventoryQuantityOwned: 1,
          completedAt: "2026-07-20T03:00:00.000Z",
          alreadyCompleted: false
        }
      };
    }
  });
  const payload = {
    quoteKey: "quote_11111111111111111111111111111111",
    clientSubmittedAt: "2026-07-20T03:00:00.000Z"
  };

  await assert.rejects(api.execute("storePurchase", payload), (error) => error.code === "NETWORK_ERROR");
  await api.execute("storePurchase", payload);

  assert.deepEqual(events.map((event) => event.phase), ["started", "failed", "started", "succeeded"]);
  assert.equal(events[1].endpointKey, "storePurchase");
  assert.equal(events[1].idempotentWrite, true);
  assert.deepEqual(events[1].error, { status: 0, code: "NETWORK_ERROR", retryAfterMs: 0 });
  assert.equal("payload" in events[1], false, "Recovery events must not expose request payloads.");
  assert.equal("retryTargetSelector" in events[1], false, "Recovery events must not advertise a mutating DOM control.");
  assert.equal(calls[0].idempotencyKey, calls[1].idempotencyKey, "The retry must retain the original idempotency key.");
  assert.equal("playerSessionToken" in api.config, false);

  const journey = { journeyId: `trj_${"a".repeat(32)}` };
  await assert.rejects(api.execute("travelComplete", journey, journey), { code: arrivalCode });
  assert.equal(events.at(-1).inlineRecovery, true);
  arrivalCode = "STALE_STATE";
  await assert.rejects(api.execute("travelComplete", journey, journey), { code: arrivalCode });
  assert.equal(events.at(-1).inlineRecovery, false);

  const questionnaire = { answers: Array.from({ length: 6 }, (_, index) => ({ questionId: `question-${index}`, optionId: "first" })) };
  await assert.rejects(api.execute("arrivalClass", questionnaire, {}, { inlineRecovery: true }), { code: "NETWORK_ERROR" });
  assert.equal(events.at(-1).inlineRecovery, true);
  await assert.rejects(api.execute("arrivalClass", questionnaire), { code: "NETWORK_ERROR" });
  assert.equal(events.at(-1).inlineRecovery, false);

  const confirmation = { action: "settle_buy_quote", quoteKey: `sbq_${"a".repeat(32)}` };
  for (const code of ["STALE_STOCK_PRICE", "STALE_STOCK_TICK"]) {
    marketIssue = { code, status: 409 };
    await assert.rejects(api.execute("marketOrder", confirmation, {}, { marketPriceReview: () => true }), { code });
    assert.equal(events.at(-1).marketPriceReview, true);
    assert.equal(events.at(-1).inlineRecovery, true);

    await assert.rejects(api.execute("marketOrder", confirmation, {}, { marketPriceReview: () => false }), { code });
    assert.equal(events.at(-1).marketPriceReview, true);
    assert.equal(events.at(-1).inlineRecovery, false);
    await assert.rejects(api.execute("marketOrder", confirmation, {}, {
      inlineRecovery: true, marketPriceReview: () => false
    }), { code });
    assert.equal(events.at(-1).marketPriceReview, true);
    assert.equal(events.at(-1).inlineRecovery, true, "A retired settlement cannot warn another terminal via a global operation.");

    await assert.rejects(api.execute("marketOrder", confirmation), { code });
    assert.equal(events.at(-1).marketPriceReview, undefined);
    assert.equal(events.at(-1).inlineRecovery, false);
    await assert.rejects(api.execute("marketOrder", confirmation, {}, { inlineRecovery: true }), { code });
    assert.equal(events.at(-1).inlineRecovery, true, "A refused retry cannot resolve the first attempt.");
    await assert.rejects(api.execute("marketOrder", { action: "create_buy_quote" }, {}, { inlineRecovery: true }), { code });
    assert.equal(events.at(-1).inlineRecovery, false, "A new quote is not a settlement.");
  }
  for (const issue of [{ code: "STALE_STOCK_PRICE", status: 503 }, { code: "STOCK_MARKET_IDEMPOTENCY_CONFLICT", status: 409 }]) {
    marketIssue = issue;
    await assert.rejects(api.execute("marketOrder", confirmation, {}, { marketPriceReview: () => true }), issue);
    assert.equal(events.at(-1).marketPriceReview, undefined);
    assert.equal(events.at(-1).inlineRecovery, false);
  }

  instrumentation.destroy();
  assert.equal(PlayerApi.prototype.execute, original, "Recovery instrumentation must restore the original API method when destroyed.");
}

// Drive the recovery notice through its actual event and click handlers with a
// current mutation button in the DOM. Refreshing must not invoke that button.
{
  const runtime = createRuntime();
  let writes = 0;
  let reads = 0;
  let notice;
  let onClick;
  const selector = "[data-player-purchase]";
  const changedPurchase = { click() { writes += 1; }, getAttribute: () => null };
  class Element {
    children = [];
    attrs = new Map();
    dataset = {};
    disabled = false;
    append(...children) { this.children.push(...children); }
    setAttribute(key, value) { this.attrs.set(key, value); }
    getAttribute(key) { return this.attrs.get(key); }
    replaceChildren() { this.children = []; }
    remove() { if (notice === this) notice = null; }
  }
  const mount = new Element();
  mount.append = (region) => { notice = region; };
  mount.querySelectorAll = () => [];
  mount.querySelector = (query) => {
    if (query === "[data-player-recovery-region]") return notice;
    if (query === selector) return changedPurchase;
    return null;
  };
  const local = createRuntime();
  mount.addEventListener = (type, fn) => {
    if (type === "click") onClick = fn;
    local.addEventListener(type, fn);
  };
  mount.removeEventListener = local.removeEventListener;
  const freshness = createResourceFreshnessCoordinator();
  runtime.HTMLElement = Element;
  runtime.document = { createElement: () => new Element() };
  const controller = installPlayerRecoveryController({
    mount,
    runtime,
    terminal: { freshness, getState: () => ({}), refresh: async () => { reads += 1; } }
  });
  try {
    runtime.dispatchEvent(new FakeCustomEvent(PLAYER_OPERATION_EVENT, {
      detail: {
        phase: "failed", endpointKey: "storePurchase", idempotentWrite: true,
        retryTargetSelector: selector, error: { code: "NETWORK_ERROR" }
      }
    }));
    await Promise.resolve();
    const rendered = notice;
    const button = notice.children.find((node) => node.dataset.playerRecoveryAction);
    assert.equal(button.textContent, "Refresh and check result");
    onClick({ target: { closest: () => button }, preventDefault() {} });
    await Promise.resolve();
    await Promise.resolve();
    assert.equal(reads, 1);
    assert.equal(writes, 0);
    assert.equal(notice, rendered, "Reading current data must not imply the original write succeeded or failed.");
    assert.equal(notice.dataset.recoveryKind, "ambiguous_write");
    const trade = async (review, outcome) => {
      local.dispatchEvent(new FakeCustomEvent(MARKET_SETTLEMENT_EVENT, { detail: { review, outcome } }));
      await Promise.resolve();
    };
    const store = async (phase) => {
      runtime.dispatchEvent(new FakeCustomEvent(PLAYER_OPERATION_EVENT, {
        detail: { phase, endpointKey: "storePurchase", error: { status: 409 } }
      }));
      await Promise.resolve();
    };
    const first = Symbol();
    await trade(first, "unconfirmed");
    assert.equal(notice, rendered, "A trade must not erase a pending Store warning.");
    await store("succeeded");
    const title = () => notice.children[0].children[1].textContent;
    assert.equal(title(), "Trade unconfirmed");
    await store("failed");
    assert.equal(notice.dataset.recoveryKind, "conflict");
    await store("succeeded");
    await trade(Symbol(), "confirmed");
    assert.equal(title(), "Trade unconfirmed");
    await trade(first, "confirmed");
    assert.equal(notice, null);
    const second = Symbol();
    await trade(first, "unconfirmed");
    await trade(second, "unconfirmed");
    await trade(second, "confirmed");
    assert.equal(title(), "Trade unconfirmed");
    freshness.reset();
    await store("succeeded");
    assert.equal(notice, null, "A new session must not inherit the previous trade.");
  } finally {
    controller.destroy();
  }
}

const [mainSource, bootstrapSource, indexSource, controllerSource, cssSource] = await Promise.all([
  readFile(path.join(root, "src/main.js"), "utf8"),
  readFile(path.join(root, "src/recovery/player-recovery-bootstrap.js"), "utf8"),
  readFile(path.join(root, "index.html"), "utf8"),
  readFile(path.join(root, "src/recovery/player-recovery-controller.js"), "utf8"),
  readFile(path.join(root, "css/player-terminal-recovery.css"), "utf8")
]);

assert.doesNotMatch(mainSource, /PlayerRecovery/, "Recovery must remain isolated from the shared Player main integration file.");
assert.match(bootstrapSource, /installPlayerRecoveryInstrumentation/);
assert.match(bootstrapSource, /installPlayerRecoveryController/);
assert.match(indexSource, /player-terminal-recovery\.css/);
assert.match(indexSource, /player-recovery-bootstrap\.js/);
assert.match(controllerSource, /MutationObserver/);
assert.match(controllerSource, /addEventListener\?\.\("offline"/);
assert.match(controllerSource, /data-player-recovery-region/);
assert.match(controllerSource, /aria-live/);
assert.match(controllerSource, /economic actions are paused/i);
assert.match(cssSource, /player-terminal-recovery-notice/);
assert.match(cssSource, /@media \(max-width: 640px\)/);
assert.doesNotMatch(controllerSource, /playerSessionToken|accessCode|ownershipUuid/i, "Recovery UI code must not expose credentials or ownership UUIDs.");

console.log("Player recovery states passed: bounded classification, safe nested loopback diagnostics, production redaction, ambiguous idempotent retry semantics, rate-limit timing, committed-success preservation, cookie-session runtime instrumentation, offline gating, accessibility, and privacy contracts are valid.");
