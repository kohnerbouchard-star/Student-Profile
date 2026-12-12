import assert from "node:assert/strict";
import { resolvePlayerBackendRequest } from "../src/api/backend-routes.js";
import { normalizeWritePayload } from "../src/api/payload-normalizer.js";
import { validateStudentProfileCapabilityManifest } from "../src/integrations/student-profile-capability-manifest.js";
import { mergeStoryDeliveryQueue, readExactStoryStatus, storyResponseRestriction } from "../src/features/notifications/story-delivery-records.js";

class FakeCustomEvent extends Event {
  constructor(type, options = {}) {
    super(type, options);
    this.detail = options.detail;
  }
}

class FakeElement extends EventTarget {
  constructor() {
    super();
    this.id = "";
    this.dataset = {};
    this.button = null;
    this.statusButton = null;
    this.main = null;
  }
  closest(selector) {
    if (selector === "[data-player-story-action]") return this.button;
    if (selector === "[data-player-story-check-response]") return this.statusButton;
    if (selector === ".player-terminal-modal") return null;
    return null;
  }
  querySelector(selector) {
    return selector === "#player-main-content" ? this.main : null;
  }
}

globalThis.HTMLElement = FakeElement;
globalThis.CustomEvent = FakeCustomEvent;

const {
  installStoryDeliveryFlow,
  normalizeStoryDeliveryList,
  STORY_DELIVERY_RESPONSE_RECORDED,
} = await import("../src/features/notifications/story-delivery-flow.js");

const exactManifest = validateStudentProfileCapabilityManifest({
  schemaVersion: 1,
  manifestVersion: "2026-07-20.3",
  service: "classroom-api",
  capabilities: { routes: {}, actions: { storyDeliveryState: true } },
  endpoints: [
    { key: "storyDeliveries", operations: [{ method: "GET", pathTemplate: "/players/me/story-deliveries" }] },
    { key: "storyDeliveryState", operations: [{ method: "POST", pathTemplate: "/players/me/story-deliveries/:deliveryId/state" }] },
    { key: "storyDeliveryStatus", operations: [{ method: "GET", pathTemplate: "/players/me/story-deliveries/:deliveryId/state" }] },
  ],
});
assert.equal(exactManifest.capabilities.actions.storyDeliveryState, true);
assert.deepEqual(exactManifest.endpoints.find(({ key }) => key === "storyDeliveryStatus")?.operations,
  [{ method: "GET", pathTemplate: "/players/me/story-deliveries/:deliveryId/state" }]);
assert.equal(Object.hasOwn(exactManifest.capabilities.actions, "storyDeliveryStatus"), false);

const DELIVERY_A = "ndl_00000000000000000000000000000001";
const DELIVERY_B = "ndl_00000000000000000000000000000002";
const NOTIFICATION_A = "ntf_00000000000000000000000000000001";
const NOTIFICATION_B = "ntf_00000000000000000000000000000002";
const NOW = "2026-07-20T03:00:00.000Z";

assert.deepEqual(
  resolvePlayerBackendRequest({
    endpointKey: "storyDeliveries", method: "GET", path: "/story-deliveries", payload: undefined, params: {}, session: {},
  }),
  { endpointKey: "storyDeliveries", method: "GET", path: "/players/me/story-deliveries", payload: undefined, provisional: { method: "GET", path: "/story-deliveries", payload: undefined } },
);
const exactStateRequest = resolvePlayerBackendRequest({
  endpointKey: "storyDeliveryState",
  method: "POST",
  path: `/story-deliveries/${DELIVERY_A}/state`,
  params: { deliveryId: DELIVERY_A },
  payload: normalizeWritePayload("storyDeliveryState", { action: "ACKNOWLEDGED", playerUuid: "must-drop" }),
  session: {},
});
assert.equal(exactStateRequest.path, `/players/me/story-deliveries/${DELIVERY_A}/state`);
assert.deepEqual(exactStateRequest.payload, { action: "acknowledged" });
assert.throws(() => resolvePlayerBackendRequest({
  endpointKey: "storyDeliveryState", method: "POST", path: "/story-deliveries/bad/state", params: { deliveryId: "bad" }, payload: { action: "seen" }, session: {},
}));

const exactStatusRequest = resolvePlayerBackendRequest({
  endpointKey: "storyDeliveryStatus", method: "GET", path: `/story-deliveries/${DELIVERY_A}/state`,
  params: { deliveryId: DELIVERY_A }, payload: { action: "acknowledged" }, session: {},
});
assert.equal(exactStatusRequest.method, "GET");
assert.equal(exactStatusRequest.path, `/players/me/story-deliveries/${DELIVERY_A}/state`);
assert.equal(exactStatusRequest.payload, undefined);
assert.throws(() => resolvePlayerBackendRequest({
  endpointKey: "storyDeliveryStatus", method: "GET", path: "/story-deliveries/bad/state", params: { deliveryId: "bad" }, session: {},
}), /deliveryId is invalid for storyDeliveryStatus/);

const normalized = normalizeStoryDeliveryList({
  items: [{
    deliveryId: DELIVERY_A,
    notificationId: NOTIFICATION_A,
    category: "../../admin",
    title: " Briefing ",
    summary: "Update",
    priority: "not-a-priority",
    displayMode: "modal_immediate",
    publishedAt: NOW,
    deliveredAt: NOW,
    seenAt: null,
    acknowledgedAt: null,
    requiresAcknowledgement: true,
    content: {
      videoAssetKey: "cutscene-1",
      posterAssetKey: "poster-1",
      tone: "briefing",
      act: 1,
      sequence: 2,
      rawPayload: { playerUuid: "00000000-0000-4000-8000-000000000021" },
    },
    playerUuid: "00000000-0000-4000-8000-000000000021",
  }],
});
assert.equal(normalized.length, 1);
assert.equal(normalized[0].category, "story");
assert.equal(normalized[0].priority, "normal");
assert.equal("playerUuid" in normalized[0], false);
assert.equal("rawPayload" in normalized[0].content, false);
assert.throws(() => normalizeStoryDeliveryList({ items: "not-an-array" }));
assert.equal(normalizeStoryDeliveryList({ items: [{ deliveryId: "bad" }] }).length, 0);

const exactTarget = { deliveryId: DELIVERY_A, notificationId: NOTIFICATION_A };
const exactDelivery = { ...exactTarget, eligibility: "expired", acknowledgedAt: NOW, dismissedAt: null, seenAt: NOW };
assert.deepEqual(readExactStoryStatus({ ok: true, delivery: exactDelivery }, exactTarget),
  { response: "acknowledged", eligibility: "expired", seenAt: NOW });
assert.equal(readExactStoryStatus({ ok: true, delivery: { ...exactDelivery, notificationId: NOTIFICATION_B } }, exactTarget), null);
assert.equal(readExactStoryStatus({ ok: true, delivery: { ...exactDelivery, dismissedAt: NOW } }, exactTarget), null);
assert.equal(readExactStoryStatus({ ok: true, delivery: { ...exactDelivery, dismissedAt: "bad" } }, exactTarget), null);
assert.equal(storyResponseRestriction(409, "player_story_delivery_prerequisite_pending"), "prerequisite_pending");
assert.equal(storyResponseRestriction(404, "player_story_delivery_expired"), "");

function item({ deliveryId, notificationId, required }) {
  return {
    deliveryId,
    notificationId,
    category: "story",
    title: required ? "Required briefing" : "Optional briefing",
    summary: "Conditions changed.",
    priority: "major",
    displayMode: "modal_on_next_login",
    publishedAt: NOW,
    deliveredAt: NOW,
    seenAt: null,
    acknowledgedAt: null,
    requiresAcknowledgement: required,
    content: { videoAssetKey: "cutscene-1", posterAssetKey: null, tone: "briefing", act: 1, sequence: 1 },
  };
}

const earlierRaw = item({ deliveryId: DELIVERY_A, notificationId: NOTIFICATION_A, required: true });
const laterRaw = item({ deliveryId: DELIVERY_B, notificationId: NOTIFICATION_B, required: false });
const earlier = { ...earlierRaw, displayMode: "modal_immediate" };
const later = { ...laterRaw, displayMode: "modal_immediate", content: { ...laterRaw.content, sequence: 2 } };
const nextLogin = { ...earlierRaw, deliveryId: "ndl_00000000000000000000000000000003" };
const readDeliveries = (...items) => normalizeStoryDeliveryList({ items });
const retired = new Set();
let eligible = mergeStoryDeliveryQueue([], readDeliveries(nextLogin, later, earlier, earlier), retired, false);
assert.deepEqual(eligible.map(({ deliveryId }) => deliveryId), [DELIVERY_A, DELIVERY_B]);
eligible = mergeStoryDeliveryQueue(eligible, readDeliveries({ ...earlier, acknowledgedAt: NOW }), retired, false);
assert.deepEqual(eligible.map(({ deliveryId }) => deliveryId), [DELIVERY_B]);
assert.deepEqual(mergeStoryDeliveryQueue(eligible, readDeliveries(earlier), retired, false), eligible);
assert.equal(mergeStoryDeliveryQueue([], readDeliveries(nextLogin), new Set(), true).length, 1);

const deadline = "2026-11-30T02:03:04.123456+09:00";
assert.equal(readDeliveries({ ...earlier, respondBy: deadline })[0].respondBy, deadline);
assert.equal(readDeliveries({ ...earlier, respondBy: "2026-11-31T02:03:04.123456Z" })[0].respondBy, null);

const numberedBriefing = (sequence) => ({
  ...earlier,
  deliveryId: `ndl_${sequence.toString(16).padStart(32, "0")}`,
  notificationId: `ntf_${sequence.toString(16).padStart(32, "0")}`,
  content: { ...earlier.content, sequence },
});
const admittedBatch = readDeliveries(...Array.from({ length: 10 }, (_, index) => numberedBriefing(index + 21)));
const recentBatch = readDeliveries(...Array.from({ length: 10 }, (_, index) => numberedBriefing(index + 11)));
const backlogRetired = new Set();
assert.deepEqual(mergeStoryDeliveryQueue(admittedBatch, recentBatch, backlogRetired, false), admittedBatch);
const overlap = { ...admittedBatch[0], seenAt: NOW, requiresAcknowledgement: false, title: "Untrusted changed title" };
const confirmedSeen = mergeStoryDeliveryQueue(admittedBatch, readDeliveries(overlap), backlogRetired, false)[0];
assert.deepEqual(confirmedSeen, { ...admittedBatch[0], seenAt: NOW });
const next = mergeStoryDeliveryQueue([confirmedSeen, ...admittedBatch.slice(1)],
  readDeliveries({ ...admittedBatch[0], acknowledgedAt: NOW }, ...recentBatch.slice(0, 9)), backlogRetired, false);
assert.deepEqual(next, [recentBatch[0], ...admittedBatch.slice(1)]);
assert.ok(backlogRetired.has(admittedBatch[0].deliveryId));
assert.deepEqual(mergeStoryDeliveryQueue(next, readDeliveries(admittedBatch[0]), backlogRetired, false), next);

function terminalHarness() {
  const subscribers = new Set();
  const state = {
    status: "ready",
    data: {
      capabilities: { actions: { storyDeliveryState: true } },
      session: { playerId: "BROWSER-PLAYER-ALPHA", gameSessionId: "" },
    },
    modal: null,
  };
  const opens = [];
  const toasts = [];
  return {
    state,
    opens,
    toasts,
    getState: () => state,
    subscribe(callback) { subscribers.add(callback); return () => subscribers.delete(callback); },
    notify() { subscribers.forEach((callback) => callback(state)); },
    openModal(modal, opener = null) { state.modal = modal; opens.push({ modal, opener }); },
    closeModal() { state.modal = null; },
    showToast(message, tone) { toasts.push({ message, tone }); },
  };
}

function runtimeHarness(activeElement) {
  const runtime = new EventTarget();
  runtime.CustomEvent = FakeCustomEvent;
  runtime.document = { activeElement };
  return runtime;
}

function waitFor(predicate, message) {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    const timer = setInterval(() => {
      if (predicate()) { clearInterval(timer); resolve(); }
      else if (Date.now() - started > 1500) { clearInterval(timer); reject(new Error(message)); }
    }, 5);
  });
}

const mount = new FakeElement();
mount.main = new FakeElement();
mount.main.id = "player-main-content";
const terminal = terminalHarness();
const runtime = runtimeHarness(mount.main);
let confirmedResponses = 0;
runtime.addEventListener(STORY_DELIVERY_RESPONSE_RECORDED, () => { confirmedResponses++; });
const writes = [];
const api = {
  setSession() {},
  async request() {
    return { items: [
      item({ deliveryId: DELIVERY_A, notificationId: NOTIFICATION_A, required: true }),
      item({ deliveryId: DELIVERY_B, notificationId: NOTIFICATION_B, required: false }),
    ] };
  },
  async execute(_key, payload, params) {
    writes.push({ action: payload.action, deliveryId: params.deliveryId });
    return { result: {
      ok: true,
      action: payload.action,
      delivery: {
        deliveryId: params.deliveryId,
        notificationId: params.deliveryId === DELIVERY_A ? NOTIFICATION_A : NOTIFICATION_B,
        deliveredAt: NOW,
        seenAt: NOW,
        dismissedAt: payload.action === "dismissed" ? NOW : null,
        acknowledgedAt: payload.action === "acknowledged" ? NOW : null,
        requiresAcknowledgement: params.deliveryId === DELIVERY_A,
      },
    } };
  },
};
const config = {
  usePreviewData: false,
  authenticated: true,
  csrfToken: "a".repeat(43),
  sessionExpiresAt: "2026-07-20T04:00:00.000Z",
  sessionInvalidEvent: "test-session-invalid",
};
const controller = installStoryDeliveryFlow({ mount, terminal, config, api, runtime });
await waitFor(() => writes.some((entry) => entry.action === "seen" && entry.deliveryId === DELIVERY_A), "required delivery was not marked seen");
assert.equal(confirmedResponses, 0);
assert.equal(terminal.state.modal.delivery.deliveryId, DELIVERY_A);
assert.equal(terminal.opens[0].opener, mount.main);

mount.dispatchEvent(new FakeCustomEvent("econovaria:player-story-close-request", {
  detail: { deliveryId: DELIVERY_A, requiresAcknowledgement: true },
}));
assert.match(terminal.state.modal.error, /Acknowledge/);
assert.equal(writes.some((entry) => entry.action === "dismissed" && entry.deliveryId === DELIVERY_A), false);

mount.button = { dataset: { playerStoryAction: "acknowledged" } };
mount.dispatchEvent(new Event("click"));
await waitFor(() => writes.some((entry) => entry.action === "acknowledged" && entry.deliveryId === DELIVERY_A), "required delivery was not acknowledged");
await waitFor(() => writes.some((entry) => entry.action === "seen" && entry.deliveryId === DELIVERY_B), "optional delivery was not marked seen");
assert.equal(confirmedResponses, 1);
assert.equal(terminal.state.modal.delivery.deliveryId, DELIVERY_B);

mount.dispatchEvent(new FakeCustomEvent("econovaria:player-story-close-request", {
  detail: { deliveryId: DELIVERY_B, requiresAcknowledgement: false },
}));
await waitFor(() => writes.some((entry) => entry.action === "dismissed" && entry.deliveryId === DELIVERY_B), "optional delivery was not dismissed");
await waitFor(() => terminal.state.modal === null, "story modal did not close after committed dismissal");
assert.equal(confirmedResponses, 2);
controller.destroy();

const invalidMount = new FakeElement();
invalidMount.main = new FakeElement();
const invalidTerminal = terminalHarness();
const invalidRuntime = runtimeHarness(invalidMount.main);
let invalidDetail = null;
invalidRuntime.addEventListener("test-session-invalid", (event) => { invalidDetail = event.detail; });
installStoryDeliveryFlow({
  mount: invalidMount,
  terminal: invalidTerminal,
  config,
  runtime: invalidRuntime,
  api: {
    setSession() {},
    async request() { throw Object.assign(new Error("expired"), { status: 401, code: "player_session_expired" }); },
  },
});
await waitFor(() => invalidDetail !== null, "session expiry was not dispatched");
assert.equal(invalidDetail.code, "player_session_expired");
assert.equal(invalidTerminal.state.modal, null);

const pendingMount = new FakeElement();
pendingMount.main = new FakeElement();
const pendingTerminal = terminalHarness();
const pendingRuntime = runtimeHarness(pendingMount.main);
let pendingReads = 0;
let reconciledResponses = 0;
pendingRuntime.addEventListener(STORY_DELIVERY_RESPONSE_RECORDED, () => { reconciledResponses++; });
const pendingWrites = [];
const pendingController = installStoryDeliveryFlow({
  mount: pendingMount,
  terminal: pendingTerminal,
  config,
  runtime: pendingRuntime,
  api: {
    setSession() {},
    async request(key) {
      assert.equal(key, "storyDeliveries");
      pendingReads++;
      if (pendingReads === 1) return { items: [{
        ...item({ deliveryId: DELIVERY_A, notificationId: NOTIFICATION_A, required: true }), seenAt: NOW,
      }] };
      if (pendingReads === 2) return { items: [] };
      if (pendingReads === 3) throw Object.assign(new Error("not available"), { status: 503 });
      return { items: [{ ...item({ deliveryId: DELIVERY_A, notificationId: NOTIFICATION_A, required: true }), acknowledgedAt: NOW }] };
    },
    async execute(_key, { action }) {
      pendingWrites.push(action);
      throw Object.assign(new Error("unknown response"), { status: 503 });
    },
  },
});
await waitFor(() => pendingTerminal.state.modal, "pending recovery fixture Story did not open");
pendingMount.button = { dataset: { playerStoryAction: "acknowledged" } };
pendingMount.dispatchEvent(new Event("click"));
const statusReady = () => pendingTerminal.state.modal?.checkResponse && !pendingTerminal.state.modal.processing;
await waitFor(statusReady, "empty pending list incorrectly resolved the acknowledgement");
assert.match(pendingTerminal.state.modal.error, /couldn’t confirm/);
pendingMount.dispatchEvent(new Event("click"));
pendingMount.dispatchEvent(new FakeCustomEvent("econovaria:player-story-close-request", {
  detail: { deliveryId: DELIVERY_A, requiresAcknowledgement: true },
}));
assert.deepEqual(pendingWrites, ["acknowledged"]);
pendingMount.statusButton = {};
pendingMount.dispatchEvent(new Event("click"));
await waitFor(() => pendingReads === 3 && statusReady(), "failed recovery read did not return to read-only status check");
assert.deepEqual(pendingWrites, ["acknowledged"]);
assert.equal(pendingTerminal.state.modal.delivery.deliveryId, DELIVERY_A);
assert.equal(reconciledResponses, 0);
pendingMount.dispatchEvent(new Event("click"));
await waitFor(() => pendingTerminal.state.modal === null, "reconciled acknowledgement did not close Story");
assert.equal(reconciledResponses, 1);
assert.deepEqual(pendingWrites, ["acknowledged"]);
pendingController.destroy();

const handoffMount = new FakeElement();
const handoffTerminal = terminalHarness();
const heldList = Promise.withResolvers();
const signals = [];
const handoffController = installStoryDeliveryFlow({
  mount: handoffMount, terminal: handoffTerminal, config, runtime: runtimeHarness(handoffMount),
  api: { request(_key, { signal }) {
    signals.push(signal);
    return signals.length === 1 ? heldList.promise : Promise.resolve({ items: [{ ...later, seenAt: NOW }] });
  } },
});
await waitFor(() => signals.length === 1, "initial actor's list did not start");
handoffTerminal.state.data.session.playerId = "BROWSER-PLAYER-BETA";
handoffTerminal.notify();
await waitFor(() => handoffTerminal.state.modal?.delivery.deliveryId === DELIVERY_B, "new actor did not get their own list");
assert.equal(signals[0].aborted, true);
heldList.resolve({ items: [earlier] });
await heldList.promise;
assert.equal(handoffTerminal.state.modal.delivery.deliveryId, DELIVERY_B);
assert.equal(handoffTerminal.opens.length, 1);
handoffController.destroy();

const source = await import("node:fs").then((fs) => fs.readFileSync(new URL("../src/features/notifications/story-delivery-flow.js", import.meta.url), "utf8"));
assert.doesNotMatch(source, /innerHTML\s*=\s*JSON\.stringify/);
assert.doesNotMatch(source, /\bplayerUuid\b|\bgameId\b/);
assert.match(source, /api\.execute\("storyDeliveryState"/);
assert.match(source, /normalizeCommittedState/);
console.log("story delivery flow checks passed");
