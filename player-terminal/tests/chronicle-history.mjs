import assert from "node:assert/strict";
import test from "node:test";
import { resolvePlayerBackendRequest } from "../src/api/backend-routes.js";
import { normalizeApiResponse } from "../src/api/response-normalizer.js";
import { appendChroniclePage, readPendingStoryChoices } from "../src/features/chronicle/chronicle-read-model.js";
import { normalizePlayerContracts } from "../src/features/contracts/contract-read-model.js";
import { originalStoryPresentation, storyContractKey } from "./fixtures/story-presentation.mjs";

const instant = "2026-12-11T00:25:34.123456Z";
const choice = {
  decisionKey: originalStoryPresentation.decisionKey,
  contractKey: storyContractKey,
  optionKey: "multilateral",
  version: 1,
  decidedAt: instant,
  explanation: "The original explanation remains recorded.",
  presentation: originalStoryPresentation,
  reviewState: "approved",
  feedback: null,
  rewardIssuedAt: null,
  trustAdjustmentRecorded: true,
};
const page = (choices, nextCursor = null) => normalizeApiResponse("storyChronicle", { ok: true, choices, nextCursor });
const delivery = {
  deliveryId: `ndl_${"a".repeat(32)}`, title: "Harbour briefing", summary: "Storm preparations were announced.",
  deliveredAt: instant, seenAt: "2026-12-11T00:25:34.123457Z", acknowledgedAt: null,
  dismissedAt: null, requiresAcknowledgement: true, awaitingAcknowledgement: true,
};
const deliveryPage = (deliveries, nextCursor = null, filter) => normalizeApiResponse("storyChronicle",
  { ok: true, deliveries, nextCursor }, { intent: { section: "deliveries", filter } });

test("Chronicle transport sends only cursor and limit", () => {
  const route = resolvePlayerBackendRequest({ endpointKey: "storyChronicle",
    payload: { limit: 12, cursor: "opaque_cursor", gameSessionId: "forbidden", playerId: "forbidden" },
  });
  assert.equal(route.method, "GET");
  assert.equal(route.path, "/players/me/story-chronicle?limit=12&cursor=opaque_cursor");
  assert.equal(route.payload, undefined);
});

test("Chronicle preserves the stored choice and its exact instant", () => {
  const normalized = page([{ ...choice, privateMetadata: "unprojected" }]).choices[0];
  assert.deepEqual(normalized, choice);
  const omitted = page([{ ...choice, presentation: { ...originalStoryPresentation, decisionKey: "unexpected_decision" } }]);
  assert.equal(omitted.choices[0].presentation, null);
  assert.equal(omitted.choices[0].optionKey, choice.optionKey);
  assert.equal(omitted.choices[0].explanation, choice.explanation);
  assert.throws(() => page([{ ...choice, decidedAt: "2026-12-11T00:25:34Z" }]), { code: "INVALID_RESPONSE" });
});

test("Chronicle page continuation retains different versions and rejects cycles", () => {
  const first = page([choice], "pageB");
  const duplicate = { ...choice, explanation: "Unverified duplicate." };
  const older = { ...choice, version: 2, decidedAt: "2026-12-11T00:25:34.123455Z" };
  const merged = appendChroniclePage(first, page([duplicate, older], "pageC"));
  assert.deepEqual(merged.choices, [choice, older]);
  assert.throws(() => appendChroniclePage(merged, page([choice], "pageB")), { code: "INVALID_RESPONSE" });
  assert.throws(() => page([choice, choice]), { code: "INVALID_RESPONSE" });
  assert.throws(() => page([], "pageC"), { code: "INVALID_RESPONSE" });
});

test("Chronicle delivery intent keeps view and filter with its independent cursor", () => {
  const route = resolvePlayerBackendRequest({ endpointKey: "storyChronicle",
    payload: { section: "deliveries", filter: "required", cursor: "delivery_page", playerId: "ignored" },
  });
  assert.equal(route.method, "GET");
  assert.equal(route.path, "/players/me/story-chronicle?section=deliveries&filter=required&cursor=delivery_page");
  assert.equal(route.payload, undefined);
  assert.throws(() => normalizeApiResponse("storyChronicle", { ok: true, deliveries: [delivery], nextCursor: null }), { code: "INVALID_RESPONSE" });
  const pending = deliveryPage([delivery], "older_deliveries", "required");
  assert.throws(() => appendChroniclePage(pending, page([choice])), { code: "INVALID_RESPONSE" });
  assert.deepEqual(appendChroniclePage(pending, deliveryPage([])), { deliveries: [delivery], nextCursor: null, consumedCursors: ["older_deliveries"] });
});

test("Delivery history preserves exact receipt timestamps and rejects unconfirmed required acknowledgements", () => {
  const received = { ...delivery, awaitingAcknowledgement: false,
    acknowledgedAt: "2026-12-11T00:25:34.123458Z", dismissedAt: "2026-12-11T00:25:34.123459Z" };
  assert.deepEqual(deliveryPage([{ ...received, linkedEffect: "unprojected" }]).deliveries, [received]);
  assert.throws(() => deliveryPage([received], null, "required"), { code: "INVALID_RESPONSE" });
  assert.throws(() => deliveryPage([{ ...received, awaitingAcknowledgement: true }]), { code: "INVALID_RESPONSE" });
  assert.throws(() => deliveryPage([{ ...delivery, seenAt: "2026-12-11T00:25:34.123Z" }]), { code: "INVALID_RESPONSE" });
});

test("Story cash keeps its delivery and cursor in a scoped GET", () => {
  const route = resolvePlayerBackendRequest({ endpointKey: "storyChronicle",
    payload: { section: "cash", delivery: delivery.deliveryId, cursor: "cash_page", playerId: "ignored", gameSessionId: "ignored" },
  });
  assert.equal(route.method, "GET");
  assert.equal(route.path, `/players/me/story-chronicle?section=cash&delivery=${delivery.deliveryId}&cursor=cash_page`);
  assert.equal(route.payload, undefined);
  assert.throws(() => resolvePlayerBackendRequest({ endpointKey: "storyChronicle",
    payload: { section: "cash", delivery: "invalid_delivery_reference" },
  }), { name: "ApiRequestError", message: "delivery is invalid for storyChronicle." });
});

test("Story cash keeps ledger precision, rejects invalid rows and pages by receipt identity", () => {
  const positive = { receiptId: `schc_${"e".repeat(32)}`, signedAmount: "99999999999999.9999", currencyCode: "ECO", postedAt: instant };
  const negative = { ...positive, receiptId: `schc_${"f".repeat(32)}`, signedAmount: "-0.0001", currencyCode: "WORLDCOIN10" };
  const cashPage = (cash, nextCursor = null) => normalizeApiResponse("storyChronicle",
    { ok: true, cash, nextCursor }, { intent: { section: "cash", delivery: delivery.deliveryId } });
  const first = cashPage([{ ...positive, ledgerId: "unprojected" }], "older_cash");
  const combined = appendChroniclePage(first, cashPage([positive, negative]));
  assert.deepEqual(first.cash, [positive]);
  assert.deepEqual(combined.cash, [positive, negative]);
  assert.throws(() => appendChroniclePage(first, cashPage([negative], "older_cash")), { code: "INVALID_RESPONSE" });
  assert.throws(() => appendChroniclePage(first, deliveryPage([delivery])), { code: "INVALID_RESPONSE" });
  assert.throws(() => cashPage([positive, positive]), { code: "INVALID_RESPONSE" });
  for (const change of [
    { signedAmount: 25 }, { signedAmount: "0.0000" }, { signedAmount: "1.00001" }, { signedAmount: "100000000000000" },
    { currencyCode: "<ECO>" }, { postedAt: "2026-02-30T00:25:34.123456Z" }, { postedAt: "2026-12-11T00:25:34.123Z" },
    { receiptId: "schc_other" },
  ]) {
    assert.throws(() => cashPage([{ ...positive, ...change }]), { code: "INVALID_RESPONSE" });
  }
});

test("class route effects keep delivery scope, exact applied values, and receipt identity", () => {
  const route = resolvePlayerBackendRequest({ endpointKey: "storyChronicle",
    payload: { section: "routes", delivery: delivery.deliveryId, cursor: "older_route", gameSessionId: "excluded" },
  });
  assert.equal(route.method, "GET");
  assert.equal(route.path, `/players/me/story-chronicle?section=routes&delivery=${delivery.deliveryId}&cursor=older_route`);
  assert.equal(route.payload, undefined);
  const receipt = { receiptId: `wrc_${"e".repeat(32)}`, routeId: "rte_harbour_pass", fromLocationId: "loc_harbour",
    toLocationId: "loc_pass", fromLocationName: "Harbour Landing", toLocationName: null, appliedStatus: "restricted",
    reason: "shortage", costMultiplierBasisPoints: 12501, durationMultiplierBasisPoints: 1000, appliedAt: instant, effectState: "current" };
  const routePage = (routes, nextCursor = null) => normalizeApiResponse("storyChronicle",
    { ok: true, routes, nextCursor }, { intent: { section: "routes", delivery: delivery.deliveryId } });
  const first = routePage([{ ...receipt, worldRevision: "unprojected" }], "older_route");
  const second = { ...receipt, receiptId: `wrc_${"c".repeat(32)}`, effectState: "unknown" };
  assert.deepEqual(first.routes, [receipt]);
  assert.deepEqual(appendChroniclePage(first, routePage([second])).routes, [receipt, second]);
  assert.throws(() => appendChroniclePage(first, routePage([second], "older_route")), { code: "INVALID_RESPONSE" });
  assert.throws(() => routePage([receipt, receipt]), { code: "INVALID_RESPONSE" });
  for (const change of [
    { routeId: "malformed" }, { fromLocationId: "missing_prefix" }, { toLocationId: receipt.fromLocationId }, { appliedStatus: "indeterminate" },
    { reason: "other" }, { costMultiplierBasisPoints: 999 }, { durationMultiplierBasisPoints: 50001 },
    { effectState: "scheduled" }, { appliedAt: "2026-12-11T00:25:34.123Z" }, { fromLocationName: false },
  ]) {
    assert.throws(() => routePage([{ ...receipt, ...change }]), { code: "INVALID_RESPONSE" });
  }
  assert.equal(routePage([{ ...receipt, fromLocationName: "4750d739-442d-4fd6-a10b-e25d92e30754" }]).routes[0].fromLocationName, null);
});

test("pending Story choices use accepted unsent progress and distinguish missing presentation", () => {
  const story = { contractKey: storyContractKey, title: "The signed recommendation", status: "active", storyPresentation: originalStoryPresentation };
  const pending = { contractKey: storyContractKey, status: "in_progress", submittedAt: null, evidencePayload: {} };
  const read = (contract, progress = []) => readPendingStoryChoices(normalizePlayerContracts({ contracts: [contract], progress }));
  assert.deepEqual(read(story, [pending]), {
    pendingChoices: [{ contractKey: storyContractKey, title: story.title }], unavailablePresentation: false,
  });
  const storyContractRef = `scl_${"e".repeat(64)}`;
  assert.deepEqual(read({ ...story, storyContractRef }, [pending]), {
    pendingChoices: [{ contractKey: storyContractKey, title: story.title, storyContractRef }], unavailablePresentation: false,
  });
  assert.deepEqual(read(story), { pendingChoices: [], unavailablePresentation: false });
  assert.deepEqual(read(story, [{ ...pending, submittedAt: instant, evidencePayload: { storyDecision: { optionKey: "multilateral", rationale: "The response is already saved." } } }]),
    { pendingChoices: [], unavailablePresentation: false });
  assert.deepEqual(read(story, [{ ...pending, status: "submitted" }]), { pendingChoices: [], unavailablePresentation: false });
  assert.deepEqual(read({ ...story, storyPresentation: null }, [pending]), { pendingChoices: [], unavailablePresentation: true });
});

test("linked Story choices require the delivery and exact scoped Contract reference", () => {
  const route = resolvePlayerBackendRequest({ endpointKey: "storyChronicle",
    payload: { section: "linked", delivery: delivery.deliveryId, filter: "ignored", limit: 50, cursor: "ignored", playerId: "ignored" },
  });
  assert.equal(route.method, "GET");
  assert.equal(route.path, `/players/me/story-chronicle?section=linked&delivery=${delivery.deliveryId}`);
  assert.equal(route.payload, undefined);
  const ref = `scl_${"a".repeat(64)}`;
  const linked = { contractKey: storyContractKey, title: "Recorded Meridian choice", storyContractRef: ref,
    state: "pending", choice: null, deadlineAt: instant, expiresAt: null };
  const page = (rows, nextCursor = null) => normalizeApiResponse("storyChronicle", { ok: true, linked: rows, nextCursor }, { intent: { section: "linked" } });
  const saved = { ...linked, state: "saved", choice };
  assert.deepEqual(page([linked]).linked, [linked]);
  assert.deepEqual(page([saved]).linked, [saved]);
  assert.throws(() => page([saved], "opaqueCursor"), { code: "INVALID_RESPONSE" });
  assert.throws(() => page([saved, linked]), { code: "INVALID_RESPONSE" });
  for (const changes of [
    { storyContractRef: "scl_other" }, { deadlineAt: "tomorrow" }, { choice },
    { contractKey: "ordinary_contract", state: "pending" }, { state: "saved" },
    { state: "saved", choice: { ...choice, contractKey: "another_saved_contract" } },
  ]) {
    assert.throws(() => page([{ ...linked, ...changes }]), { code: "INVALID_RESPONSE" });
  }
  const contract = { contractKey: storyContractKey, title: linked.title, status: "active", storyPresentation: originalStoryPresentation };
  const progress = [{ contractKey: storyContractKey, status: "in_progress", submittedAt: null, evidencePayload: {} }];
  assert.equal(normalizePlayerContracts({ contracts: [{ ...contract, storyContractRef: ref }], progress }).items[0].storyContractRef, ref);
  assert.equal(normalizePlayerContracts({ contracts: [{ ...contract, storyContractRef: "invalid" }], progress }).items[0].storyContractRef, undefined);
});

test("Story FX fixing history carries only the delivery and continuation in a scoped read", () => {
  const request = (payload) => resolvePlayerBackendRequest({ endpointKey: "storyChronicle", payload });
  const route = request({ section: "fx", delivery: delivery.deliveryId, limit: 12, cursor: "older_fx",
    filter: "required", playerId: "ignored", gameSessionId: "ignored" });
  assert.equal(route.method, "GET");
  assert.equal(route.path, `/players/me/story-chronicle?section=fx&delivery=${delivery.deliveryId}&limit=12&cursor=older_fx`);
  assert.equal(route.payload, undefined);
  assert.throws(() => request({ section: "fx" }), { message: "delivery is required for storyChronicle." });
  assert.throws(() => request({ section: "fx", delivery: "ndl_malformed" }), { message: "delivery is invalid for storyChronicle." });
});

test("Story FX fixing history retains exact times, scope-safe fields and receipt identity", () => {
  const page = (fx, nextCursor = null) => normalizeApiResponse("storyChronicle", { ok: true, fx, nextCursor },
    { intent: { section: "fx", delivery: delivery.deliveryId } });
  const queued = { receiptId: `fxs_${"a".repeat(32)}`, authorizedAt: instant,
    eligibleAt: "2026-12-11T23:59:00.000009Z", currencyCodes: ["NRC", "YRC"], fixing: null };
  const fixing = { publicId: `fxf_${"b".repeat(32)}`, effectiveAt: "2026-12-11T23:59:00.000010Z",
    localDate: "2026-12-12", timeZone: "Asia/Seoul" };
  const included = { ...queued, fixing };
  const newer = { ...queued, receiptId: `fxs_${"c".repeat(32)}`, eligibleAt: "2026-12-12T23:59:00.000009Z",
    fixing: { ...fixing, publicId: `fxf_${"d".repeat(32)}`, effectiveAt: "2026-12-12T23:59:00.000010Z", localDate: "2026-12-13" } };
  assert.deepEqual(page([queued]).fx, [queued]);
  assert.deepEqual(page([{ ...included, adjustmentsBasisPoints: { NRC: 250 }, playerId: "unprojected",
    fixing: { ...fixing, privateFixingId: "unprojected", rates: [] } }]).fx, [included]);
  const first = page([newer], "older_fx");
  assert.deepEqual(appendChroniclePage(first, page([included, newer])).fx, [newer, included]);
  assert.throws(() => appendChroniclePage(first, page([included], "older_fx")), { code: "INVALID_RESPONSE" });
  assert.throws(() => page([queued, included]), { code: "INVALID_RESPONSE" });
  for (const changes of [
    { receiptId: "fxs_missing" }, { eligibleAt: "2026-12-11T23:59:00.000Z" },
    { currencyCodes: [] }, { currencyCodes: ["ECO", "NRC"] }, { currencyCodes: ["YRC", "NRC"] },
    { currencyCodes: ["NRC", "NRC"] }, { fixing: undefined },
    { fixing: { ...fixing, publicId: "fxf_missing" } }, { fixing: { ...fixing, timeZone: "Fake/Never" } },
    { fixing: { ...fixing, localDate: "2026-02-30" } },
    { fixing: { ...fixing, effectiveAt: "2026-12-11T23:59:00.000008Z" } },
    { authorizedAt: "2026-12-11T23:59:00.000011Z" },
  ]) {
    assert.throws(() => page([{ ...included, ...changes }]), { code: "INVALID_RESPONSE" });
  }
});

test("class location effect history keeps its own scoped GET and retains the exact recorded availability", () => {
  const request = (payload) => resolvePlayerBackendRequest({ endpointKey: "storyChronicle", payload });
  const route = request({ section: "locations", delivery: delivery.deliveryId, limit: 12, cursor: "older_locations",
    filter: "required", playerId: "ignored", gameSessionId: "ignored" });
  assert.equal(route.method, "GET");
  assert.equal(route.path, `/players/me/story-chronicle?section=locations&delivery=${delivery.deliveryId}&limit=12&cursor=older_locations`);
  assert.equal(route.payload, undefined);
  assert.throws(() => request({ section: "locations" }), { message: "delivery is required for storyChronicle." });
  assert.throws(() => request({ section: "locations", delivery: "ndl_malformed" }), { message: "delivery is invalid for storyChronicle." });

  const page = (locations, nextCursor = null) => normalizeApiResponse("storyChronicle", { ok: true, locations, nextCursor },
    { intent: { section: "locations", delivery: delivery.deliveryId } });
  const closed = { receiptId: `wlc_${"a".repeat(32)}`, locationId: "loc_northreach_pier", locationName: "Northreach Pier",
    appliedAvailability: "closed", appliedAt: instant, effectState: "current" };
  const superseded = { ...closed, effectState: "superseded" };
  const earlier = { ...closed, receiptId: `wlc_${"b".repeat(32)}`, locationName: null, appliedAvailability: "shortage",
    appliedAt: "2026-12-11T00:25:34.123455Z", effectState: "unknown" };
  assert.deepEqual(page([{ ...closed, currentAvailability: "normal", travelEligible: false, internalLocationId: "unprojected" }]).locations, [closed]);
  assert.deepEqual(page([superseded]).locations, [superseded]);
  const initial = page([superseded], "older_locations");
  assert.deepEqual(appendChroniclePage(initial, page([earlier, superseded])).locations, [superseded, earlier]);
  assert.throws(() => appendChroniclePage(initial, page([earlier], "older_locations")), { code: "INVALID_RESPONSE" });
  assert.throws(() => appendChroniclePage(initial, deliveryPage([delivery])), { code: "INVALID_RESPONSE" });
  assert.throws(() => page([closed, superseded]), { code: "INVALID_RESPONSE" });
  for (const changes of [
    { receiptId: "wrc_wrong_owner" }, { locationId: "unknown" }, { locationName: 61 }, { appliedAvailability: "restricted" },
    { appliedAt: "2026-12-11T00:25:34.123Z" }, { appliedAt: "2026-02-30T00:25:34.123456Z" }, { effectState: "scheduled" },
  ]) {
    assert.throws(() => page([{ ...closed, ...changes }]), { code: "INVALID_RESPONSE" });
  }
  for (const locationName of [null, " ", "loc_northreach_pier", " LOC_ANOTHER_PIER ", "4750d739-442d-4fd6-a10b-e25d92e30754", "long".repeat(46)]) {
    assert.equal(page([{ ...closed, locationName }]).locations[0].locationName, null);
  }
  for (const appliedAvailability of ["normal", "conflict"]) {
    assert.equal(page([{ ...closed, appliedAvailability }]).locations[0].appliedAvailability, appliedAvailability);
  }
});

test("Market bulletins carry an exact public reference, scoped continuation and published wording", () => {
  const bulletin = {
    receiptId: `mnb_${"a".repeat(64)}`, headline: "Supply outlook · 교실 소식",
    explanation: "The class exchanged its first supply estimates.\nConfirmed in the morning bulletin.", postedAt: instant,
  };
  const cursor = Buffer.from(JSON.stringify([bulletin.postedAt, bulletin.receiptId, delivery.deliveryId])).toString("base64url");
  assert.equal(cursor.length, 188);
  const route = resolvePlayerBackendRequest({ endpointKey: "storyChronicle", payload: {
    section: "bulletins", delivery: delivery.deliveryId, cursor, limit: 12, filter: "required", playerId: "ignored",
  } });
  assert.equal(route.method, "GET");
  assert.equal(route.path, `/players/me/story-chronicle?section=bulletins&delivery=${delivery.deliveryId}&limit=12&cursor=${cursor}`);
  assert.equal(route.payload, undefined);
  assert.throws(() => resolvePlayerBackendRequest({ endpointKey: "storyChronicle", payload: { section: "bulletins" } }),
    { message: "delivery is required for storyChronicle." });

  const read = (bulletins, nextCursor = null) => normalizeApiResponse("storyChronicle",
    { ok: true, bulletins, nextCursor }, { intent: { section: "bulletins", delivery: delivery.deliveryId } });
  const next = { ...bulletin, receiptId: `mnb_${"b".repeat(64)}`, postedAt: "2026-12-11T00:25:34.123455Z" };
  const internalId = "00000000-0000-4000-8000-000000000701";
  const first = read([{ ...bulletin, shockId: internalId, sourceClaim: "unprojected" }], cursor);
  assert.deepEqual(first, { bulletins: [bulletin], nextCursor: cursor });
  assert.deepEqual(appendChroniclePage(first, read([bulletin, next])).bulletins, [bulletin, next]);
  assert.throws(() => appendChroniclePage(first, read([next], cursor)), { code: "INVALID_RESPONSE" });
  assert.throws(() => appendChroniclePage(first, deliveryPage([delivery])), { code: "INVALID_RESPONSE" });
  assert.throws(() => read([bulletin, bulletin]), { code: "INVALID_RESPONSE" });
  assert.throws(() => read([bulletin], "u".repeat(193)), { code: "INVALID_RESPONSE" });
  assert.throws(() => read([], cursor), { code: "INVALID_RESPONSE" });
  for (const changes of [
    { receiptId: internalId }, { receiptId: "mnb_malformed" }, { receiptId: `mnb_${"A".repeat(64)}` },
    { headline: "" }, { headline: `Private reference ${internalId}` }, { explanation: internalId },
    { postedAt: "2026-12-11T00:25:34.123Z" }, { postedAt: "2026-02-30T00:25:34.123456Z" },
  ]) {
    assert.throws(() => read([{ ...bulletin, ...changes }]), { code: "INVALID_RESPONSE" });
  }
});
