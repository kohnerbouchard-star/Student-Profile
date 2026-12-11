import assert from "node:assert/strict";

import { PlayerApi } from "../src/api/player-api.js";
import { resolveCapabilities } from "../src/api/capabilities.js";
import { createStudentProfileApiCall } from "../src/integrations/student-profile-api-call.js";

const CSRF_TOKEN = "C".repeat(43);
const DEVICE_ID = "11111111-1111-4111-8111-111111111111";

const browserSafeSession = {
  ok: true,
  gameSession: {
    name: "Econovaria Class",
    status: "active",
  },
  player: {
    displayName: "Alex Rivera",
    rosterLabel: null,
    playerIdentifier: "CARD-200",
    status: "active",
    currencyCode: "SYN",
  },
  session: {
    status: "active",
    expiresAt: "2026-07-27T08:40:00.000Z",
    travelRecoveryScopeRef: `trs_${"a".repeat(32)}`,
  },
  balances: [
    {
      accountType: "checking",
      balance: 400,
      currencyCode: "ECO",
    },
    {
      accountType: "checking",
      balance: 1250,
      currencyCode: "SYN",
    },
  ],
  attendance: {
    status: "not_configured",
  },
  availableActions: [
    "dashboard.view",
    "ledger.view",
    "STORE_PURCHASE",
  ],
};

const capabilityManifest = {
  ok: true,
  schemaVersion: 1,
  manifestVersion: "2026-07-23.2",
  service: "classroom-api",
  capabilities: {
    routes: {
      profile: true,
      dashboard: false,
    },
    actions: {},
  },
  endpoints: [
    {
      key: "bootstrap",
      operations: [{ method: "GET", pathTemplate: "/players/me" }],
    },
    {
      key: "capabilities",
      operations: [{ method: "GET", pathTemplate: "/players/me/capabilities" }],
    },
  ],
};

const calls = [];
const apiCall = createStudentProfileApiCall({
  request: async (request) => {
    calls.push({ endpointKey: request.endpointKey, path: request.path });
    if (request.endpointKey === "session") return structuredClone(browserSafeSession);
    if (request.endpointKey === "capabilities") return structuredClone(capabilityManifest);
    throw new Error(`Unexpected endpoint ${request.endpointKey}`);
  },
});

const api = new PlayerApi({
  usePreviewData: false,
  authenticated: true,
  csrfToken: CSRF_TOKEN,
  publishableKey: "sb_publishable_browser_safe_fixture",
  deviceId: DEVICE_ID,
  requestTimeoutMs: 1000,
  writeCooldownMs: 0,
  apiCall,
});

const session = await api.request("session");

assert.equal(session.displayName, "Alex Rivera");
assert.equal(session.playerId, "CARD-200");
assert.equal(session.currencyCode, "SYN");
assert.equal(session.currencyResolved, true);
assert.equal(session.gameSessionId, "");
assert.equal(session.playerSessionId, "");
assert.equal(session.travelRecoveryScopeRef, browserSafeSession.session.travelRecoveryScopeRef);
assert.equal(session.capabilityManifestVersion, "2026-07-23.2");
assert.deepEqual(calls, [
  { endpointKey: "session", path: "/players/me" },
  { endpointKey: "capabilities", path: "/players/me/capabilities" },
]);
assert.doesNotMatch(
  JSON.stringify(session),
  /[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/i,
  "Browser-safe session state must not require or expose ownership UUIDs.",
);
assert.equal("playerSessionToken" in api.config, false);
assert.equal("accessToken" in api.config, false);

console.log("Browser-safe Player session resolved assigned currency across multi-currency Checking balances.");

const quoteId = `trq_${"b".repeat(32)}`;
const receiptCalls = [];
const recoveryApi = new PlayerApi({
  authenticated: true,
  usePreviewData: false,
  csrfToken: CSRF_TOKEN,
  publishableKey: "sb_publishable_browser_safe_fixture",
  deviceId: DEVICE_ID,
  apiCall: createStudentProfileApiCall({
    request: async (request) => {
      if (request.endpointKey === "session") return { ...browserSafeSession,
        session: { ...browserSafeSession.session, travelRecoveryScopeRef: DEVICE_ID } };
      if (request.endpointKey === "capabilities") return { ...capabilityManifest, endpoints: [
        ...capabilityManifest.endpoints,
        { key: "travelReceipt", operations: [{ method: "GET", pathTemplate: "/players/me/travel/receipts/:quoteId" }] },
      ] };
      receiptCalls.push({ method: request.method, path: request.path, payload: request.payload });
      return { receipt: null };
    },
  }),
});
const recoverySession = await recoveryApi.request("session");
assert.equal(recoverySession.travelRecoveryScopeRef, "");
const recoveryCapabilities = resolveCapabilities({ config: recoveryApi.config, session: recoverySession });
assert.equal(recoveryCapabilities.endpointKeys.travelReceipt, true);
assert.equal(recoveryCapabilities.actions.travelReceipt, undefined);
assert.deepEqual(await recoveryApi.request("travelReceipt", { params: { quoteId }, force: true }), { receipt: null });
await assert.rejects(recoveryApi.request("travelReceipt", { params: { quoteId: DEVICE_ID }, force: true }));
assert.deepEqual(receiptCalls, [{ method: "GET", path: `/players/me/travel/receipts/${quoteId}`, payload: undefined }]);
