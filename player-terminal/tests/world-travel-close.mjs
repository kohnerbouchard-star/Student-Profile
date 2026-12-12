import assert from "node:assert/strict";
import { test } from "node:test";
import { resolvePlayerBackendRequest } from "../src/api/backend-routes.js";
import { isEndpointEnabled } from "../src/api/capabilities.js";
import { normalizeWritePayload } from "../src/api/payload-normalizer.js";
import { createTravelReceiptRecovery } from "../src/features/world/travel-receipt-recovery.js";
import { validateStudentProfileCapabilityManifest } from "../src/integrations/student-profile-capability-manifest.js";

const quoteId = `trq_${"a".repeat(32)}`;
const originalScope = `trs_${"b".repeat(32)}`;
const secondScope = `trs_${"c".repeat(32)}`;
const quote = { publicQuoteId: quoteId, expiresAt: "2026-12-10T00:00:00Z", fromLocationId: "loc_start", toLocationId: "loc_finish",
  currencyCode: "ELD", totalCostMinor: 125, totalDurationMinutes: 12 };
const expired = { ok: true, quoteId, outcome: "expired", journey: null };
const journey = { ...quote, publicJourneyId: `trj_${"d".repeat(32)}`, status: "in_transit",
  departedAt: "2026-12-10T00:00:00Z", arrivalAt: "2026-12-10T00:12:00Z", completedAt: null };

test("World close capability requires the exact POST path and forwards only the quote parameter", () => {
  const pathTemplate = "/players/me/travel/quotes/:quoteId/close-expired";
  const raw = {
    schemaVersion: 1, manifestVersion: "test", service: "classroom-api",
    capabilities: { routes: { world: true }, actions: { travelQuoteClose: true } },
    endpoints: [{ key: "travelQuoteClose", operations: [{ method: "POST", pathTemplate }] }],
  };
  const manifest = validateStudentProfileCapabilityManifest(raw);
  assert.equal(isEndpointEnabled(manifest.capabilities, "travelQuoteClose"), true);
  const request = { endpointKey: "travelQuoteClose", method: "POST", path: "/unused-path",
    params: { quoteId }, payload: { gameSessionId: "browser-owned-scope", quoteId: "wrong-id" } };
  assert.deepEqual(normalizeWritePayload("travelQuoteClose", request.payload), {});
  const wire = resolvePlayerBackendRequest(request);
  assert.equal(wire.method, "POST");
  assert.equal(wire.path, pathTemplate.replace(":quoteId", quoteId));
  assert.equal(wire.payload, undefined);
  assert.throws(() => resolvePlayerBackendRequest({ ...request, params: { quoteId: "00000000-0000-4000-8000-00000000001" } }));
  assert.throws(() => resolvePlayerBackendRequest({ ...request, params: {} }));
});

test("World close accepts only exact expiry or a matching validated committed journey", async (t) => {
  const prior = Object.getOwnPropertyDescriptor(globalThis, "sessionStorage"), values = new Map();
  Object.defineProperty(globalThis, "sessionStorage", { configurable: true, value: {
    getItem: key => values.get(key), setItem: (key, value) => values.set(key, value), removeItem: key => values.delete(key),
  } });
  t.after(() => prior ? Object.defineProperty(globalThis, "sessionStorage", prior) : delete globalThis.sessionStorage);

  const calls = [];
  let result = expired;
  let release;
  const api = {
    async request(endpoint, options) { calls.push({ endpoint, ...options }); return { receipt: null }; },
    async execute(endpoint, payload, params, { signal }) {
      calls.push({ endpoint, payload, params, signal });
      return { result: await result };
    },
  };
  const receipts = createTravelReceiptRecovery(api);
  receipts.bind(originalScope, true);
  receipts.remember(quoteId);
  assert.equal(await receipts.close(quote), null);
  assert.equal(calls.length, 0);

  receipts.bind(originalScope, true, true);
  assert.equal(receipts.view().close.offered, false);
  assert.equal(receipts.view(quote).close.offered, true);
  assert.equal(receipts.blocksReplay(quote), true);
  for (const badResult of [
    { ...expired, ok: false }, { ...expired, quoteId: `trq_${"f".repeat(32)}` },
    { ...expired, journey }, { ...expired, outcome: "unresolved" },
    { ...expired, outcome: "committed", journey: { ...journey, toLocationId: "loc_other" } },
  ]) {
    result = badResult;
    assert.equal(await receipts.close(quote), null);
    assert.equal(receipts.held(), true);
    assert.equal(receipts.closed(), false);
  }

  result = new Promise(resolve => { release = resolve; });
  const retired = receipts.close(quote);
  const request = calls.at(-1);
  assert.equal(await receipts.close(quote), null);
  assert.equal(await receipts.check(), false);
  assert.equal(calls.at(-1), request);
  receipts.bind(secondScope, true, true);
  assert.equal(request.signal.aborted, true);
  release(expired);
  assert.equal(await retired, null);
  assert.equal(receipts.closed(), false);
  assert.equal(receipts.held(), false);
  assert.deepEqual([...values.values()], [quoteId]);
  receipts.bind(originalScope, true, true);
  assert.equal(await receipts.check(), false);
  assert.equal(receipts.view().close.offered, true);

  result = { ...expired, outcome: "committed", journey };
  assert.equal(await receipts.close(quote), "committed");
  assert.equal(receipts.view().receipt.publicJourneyId, journey.publicJourneyId);
  assert.equal(receipts.view().close.offered, false);
  assert.equal(receipts.held(), true);
  assert.equal(await receipts.close(quote), null);
  assert.equal(receipts.dismiss(), false);

  const reloaded = createTravelReceiptRecovery(api);
  reloaded.bind(originalScope, true, true);
  assert.equal(await reloaded.check(), false);
  result = expired;
  assert.equal(await reloaded.close(), "expired");
  assert.equal(reloaded.held(), false);
  assert.equal(reloaded.closed(), true);
  assert.equal(values.size, 0);
  assert.equal(calls.every(({ params }) => params.quoteId === quoteId), true);
});
