import assert from "node:assert/strict";
import { resolvePlayerBackendRequest } from "../src/api/backend-routes.js";
import { isEndpointEnabled } from "../src/api/capabilities.js";
import { normalizeWritePayload } from "../src/api/payload-normalizer.js";
import { normalizeApiResponse } from "../src/api/response-normalizer.js";
import { resourcesForRoute, WRITE_INVALIDATIONS } from "../src/api/resource-plan.js";
import { PreviewTransport } from "../src/api/preview-transport.js";
import { createResourceSupport } from "../src/api/resource-support.js";
import { formatPlayerUtcDateTime } from "../src/core/date-time.js";
import { formatCurrency } from "../src/core/format.js";
import { renderWorldPage } from "../src/pages/world-page.js";
import { validateStudentProfileCapabilityManifest } from "../src/integrations/student-profile-capability-manifest.js";

const manifest = validateStudentProfileCapabilityManifest({
  schemaVersion: 1,
  manifestVersion: "2026-07-22.2",
  service: "classroom-api",
  capabilities: {
    routes: { world: true },
    actions: {
      arrivalClassSubmit: true,
      travelQuote: true,
      travelExecute: true,
      travelComplete: true,
      residencyRequest: true,
    },
  },
  endpoints: [
    { key: "worldRuntime", operations: [{ method: "GET", pathTemplate: "/players/me/world-runtime" }] },
    { key: "arrivalClass", operations: [{ method: "POST", pathTemplate: "/players/me/arrival-class" }] },
    { key: "travelQuote", operations: [{ method: "POST", pathTemplate: "/players/me/travel/quotes" }] },
    { key: "travelExecute", operations: [{ method: "POST", pathTemplate: "/players/me/travel" }] },
    { key: "travelComplete", operations: [{ method: "POST", pathTemplate: "/players/me/travel/:journeyId/complete" }] },
    { key: "residencyRequest", operations: [{ method: "POST", pathTemplate: "/players/me/residency" }] },
  ],
});
assert.equal(manifest.capabilities.routes.world, true);
assert.equal(isEndpointEnabled(manifest.capabilities, "arrivalClass"), true);
assert.equal(isEndpointEnabled({ actions: { arrivalClassSubmit: false } }, "arrivalClass"), false);
assert.equal(createResourceSupport({ session: { capabilityEndpointKeys: manifest.endpoints.map((item) => item.key) } }).worldRuntime, true);
assert.deepEqual(resourcesForRoute("world"), {
  required: ["countries"],
  optional: ["worldRuntime", "storyDeliveries"],
});

assert.deepEqual(resolvePlayerBackendRequest({
  endpointKey: "worldRuntime", method: "GET", path: "/world-runtime", params: {}, payload: undefined, session: {},
}), {
  endpointKey: "worldRuntime", method: "GET", path: "/players/me/world-runtime", payload: undefined,
  provisional: { method: "GET", path: "/world-runtime", payload: undefined },
});

const answers = Array.from({ length: 6 }, (_, index) => ({ questionId: `preference-${index + 1}`, optionId: `analyze-${index + 1}` }));
assert.deepEqual(normalizeWritePayload("arrivalClass", { answers }), { answers });
assert.deepEqual(normalizeWritePayload("travelQuote", {
  toLocationId: "loc_valerion_capital_v1",
  allowedModes: ["land", "sea", "land"],
}), { toLocationId: "loc_valerion_capital_v1", allowedModes: ["land", "sea"] });
assert.deepEqual(normalizeWritePayload("travelExecute", {
  quoteId: "trq_00000000000000000000000000000001",
}), { quoteId: "trq_00000000000000000000000000000001" });
assert.deepEqual(normalizeWritePayload("travelComplete", {
  journeyId: "trj_00000000000000000000000000000001",
}), { journeyId: "trj_00000000000000000000000000000001" });
assert.deepEqual(normalizeWritePayload("residencyRequest", {
  countryId: "valerion", expectedRevision: 0,
}), { countryId: "valerion", expectedRevision: 0 });
assert.throws(() => normalizeWritePayload("travelQuote", { toLocationId: "bad", allowedModes: ["teleport"] }));
assert.throws(() => normalizeWritePayload("travelExecute", { quoteId: "00000000-0000-4000-8000-000000000001" }));

const preview = new PreviewTransport({ simulateWrites: true });
const readPreviewWorld = (transport) => transport.request({ endpointKey: "worldRuntime", method: "GET" });
const initialWorld = await readPreviewWorld(preview);
const runtime = normalizeApiResponse("worldRuntime", initialWorld, {
  path: "/players/me/world-runtime", requestId: "world-read-1", config: {},
});
assert.equal(runtime.world.locations.length, 50);
assert.equal(runtime.arrival.required, true);
assert.doesNotMatch(JSON.stringify(runtime), /[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/i);

// A preview has its own seed, and modifying a read result cannot change it.
const pristineWorld = structuredClone(initialWorld);
const readOnlyPreview = new PreviewTransport();
assert.deepEqual(await readPreviewWorld(readOnlyPreview), pristineWorld);
initialWorld.arrival.questionnaire.questions[0].options[0].label = "Changed by caller";
initialWorld.world.routes[2].costMultiplierBasisPoints = 1;
initialWorld.campaign.history.length = 0;
assert.deepEqual(await readPreviewWorld(preview), pristineWorld);
await assert.rejects(readOnlyPreview.request({
  endpointKey: "arrivalClass", method: "POST", path: "/arrival-class", payload: { answers },
}), { name: "ApiConnectionPendingError", endpointKey: "arrivalClass" });

const arrivalResponse = await preview.request({ endpointKey: "arrivalClass", method: "POST", payload: { answers } });
assert.deepEqual(normalizeApiResponse("arrivalClass", arrivalResponse).arrival, arrivalResponse.arrival);
for (const invalid of [{ ok: true }, { ...arrivalResponse, ok: false }, { ok: true, arrival: { ...arrivalResponse.arrival, assignment: {} } }]) {
  assert.throws(() => normalizeApiResponse("arrivalClass", invalid), { code: "INVALID_RESPONSE" });
}
assert.deepEqual(WRITE_INVALIDATIONS.arrivalClass, ["worldRuntime", "dashboard", "banking", "progression"]);
const unconfirmedArrival = renderWorldPage(runtime, { arrivalRecovery: { status: "unconfirmed" }, capabilities: manifest.capabilities });
assert.match(unconfirmedArrival, /Check your Arrival Class/);
assert.doesNotMatch(unconfirmedArrival, /data-world-form="arrivalClass"|Retry original answers/);
const checkedArrival = renderWorldPage(runtime, { arrivalRecovery: { status: "unconfirmed", checkedAbsent: true, canRetry: true }, capabilities: manifest.capabilities });
assert.match(checkedArrival, /No Arrival Class is recorded yet/);
assert.match(checkedArrival, /Retry original answers/);
const quoteResponse = await preview.request({
  endpointKey: "travelQuote", method: "POST",
  payload: { toLocationId: "loc_valerion_capital_v1", allowedModes: ["land"] },
});
assert.match(quoteResponse.quote.publicQuoteId, /^trq_[0-9a-f]{32}$/);
const executeResponse = await preview.request({
  endpointKey: "travelExecute", method: "POST", payload: { quoteId: quoteResponse.quote.publicQuoteId },
});
assert.equal(executeResponse.journey.status, "in_transit");
assert.match(executeResponse.journey.publicJourneyId, /^trj_[0-9a-f]{32}$/);
await preview.request({ endpointKey: "travelComplete", method: "POST", payload: { journeyId: executeResponse.journey.publicJourneyId } });
await preview.request({ endpointKey: "residencyRequest", method: "POST", payload: { countryId: "valerion", expectedRevision: 0 } });
const completed = await preview.request({ endpointKey: "worldRuntime", method: "GET" });
assert.equal(completed.arrival.assignment.classId, "analyst");
assert.equal(completed.travel.state.currentLocationId, "loc_valerion_capital_v1");
assert.equal(completed.residency.pendingCountryId, "valerion");
assert.deepEqual(await readPreviewWorld(readOnlyPreview), pristineWorld);
assert.deepEqual(await readPreviewWorld(new PreviewTransport({ simulateWrites: true })), pristineWorld);

const html = renderWorldPage(completed, {
  state: "ready",
  capabilities: manifest.capabilities,
  quote: quoteResponse.quote,
  offline: false,
  stale: false,
});
for (const required of [
  "Campaign, geography, and travel",
  "ARRIVAL CLASS",
  "GEOGRAPHY & TRAVEL",
  "RESIDENCY",
  'data-world-form="travelQuote"',
  'data-world-form="residencyRequest"',
  'aria-live="polite"',
]) assert.match(html, new RegExp(required));
assert.match(html, new RegExp(formatCurrency(quoteResponse.quote.totalCostMinor / 100, quoteResponse.quote.currencyCode).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
assert.doesNotMatch(html, /playerUuid|gameSessionId|[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/i);

const destination = runtime.world.locations.find((location) =>
  location.publicLocationId !== runtime.travel.state.currentLocationId && location.availability === "normal");
const travelDraft = { destination: destination.publicLocationId, modes: [], locations: true, routes: false };
const draftView = { capabilities: manifest.capabilities, travelDraft };
const retained = renderWorldPage(runtime, draftView);
assert.ok(retained.includes(`value="${destination.publicLocationId}" selected`));
assert.doesNotMatch(retained, /name="allowedModes"[^>]* checked/);
assert.match(retained, /data-world-disclosure="locations" open>/);
assert.match(retained, /data-world-disclosure="routes">/);
const partialModes = renderWorldPage(runtime, { ...draftView, travelDraft: { ...travelDraft, modes: ["sea"] } });
assert.deepEqual([...partialModes.matchAll(/name="allowedModes" value="([^"]+)" checked/g)].map((match) => match[1]), ["sea"]);
const closedDestination = { ...runtime, world: { ...runtime.world, locations: runtime.world.locations.map((location) =>
  location === destination ? { ...location, availability: "closed" } : location) } };
assert.ok(!renderWorldPage(closedDestination, draftView).includes(`value="${destination.publicLocationId}"`));
const mapOnly = { countryMap: { countries: [{ id: "eldoran", name: "Eldoran" }] } };
assert.match(renderWorldPage(null, { ...mapOnly, state: "unavailable" }), /data-player-country="eldoran"/);
assert.doesNotMatch(renderWorldPage(null, { countryMap: { countries: [] } }), /data-player-country="/);

const campaignTargeting = (currentLocationAffected) => renderWorldPage({
  ...completed,
  campaign: { ...completed.campaign, currentLocationAffected },
}, { state: "ready", capabilities: manifest.capabilities });
assert.match(campaignTargeting(true), /<dt>Location targeting<\/dt><dd>Current location listed<\/dd>/);
assert.match(campaignTargeting(false), /<dt>Location targeting<\/dt><dd>No match shown<\/dd>/);
assert.match(campaignTargeting(undefined), /<dt>Location targeting<\/dt><dd>Unavailable<\/dd>/);
assert.doesNotMatch(campaignTargeting(true), /Local impact|>Affected</);
assert.doesNotMatch(campaignTargeting(false), />Not affected</);

const recordedOccurrence = "2026-12-01T08:10:11.123456+09:00";
const recordedFallback = "2026-11-30T22:33:44.654321-05:00";
const suppliedCreation = "2026-12-01T08:10:12.000000+09:00";
const campaignHtml = (campaign) => renderWorldPage({ ...completed, campaign }, { capabilities: manifest.capabilities });
const campaignHistoryHtml = campaignHtml({
  status: "completed", phase: "continued_conflict", outcome: "continued_conflict", sequence: 61,
  history: [
    { eventKey: "campaign.arrival.v1", summaryDefinitionId: "news.internal.v1", phase: "opportunity", sequence: 51,
      occurredAt: recordedOccurrence, createdAt: suppliedCreation, summary: "Opening the <regional market>" },
    { eventKey: "campaign.emergency.v1", toPhase: "open_conflict", sequence: 56, occurredAt: "2026-11-31T04:56:00+09:00",
      createdAt: recordedFallback, reason: "Private operator reason" },
    null,
    { eventKey: "campaign.new.v1", phase: "unrecognized_phase", sequence: 61, occurredAt: "unknown", createdAt: "missing" },
  ],
});
assert.match(campaignHistoryHtml, /<dt>Latest update<\/dt><dd>#61<\/dd>/u);
assert.match(campaignHistoryHtml, /<dt>Outcome<\/dt><dd>Continued conflict<\/dd>/u);
assert.match(campaignHistoryHtml, /Opportunity phase[\s\S]+Update 51[\s\S]+Open conflict phase[\s\S]+Update 56[\s\S]+Campaign update[\s\S]+Update 61/u);
assert.ok(campaignHistoryHtml.includes(`Occurred <time datetime="${recordedOccurrence}">${formatPlayerUtcDateTime(recordedOccurrence, { seconds: true })}</time>`));
assert.ok(campaignHistoryHtml.includes(`Recorded <time datetime="${recordedFallback}">${formatPlayerUtcDateTime(recordedFallback, { seconds: true })}</time>`));
assert.ok(!campaignHistoryHtml.includes(suppliedCreation));
assert.match(campaignHistoryHtml, /Opening the &lt;regional market&gt;/u);
assert.match(campaignHistoryHtml, /Time unavailable[\s\S]+Some campaign updates aren’t available/u);
assert.doesNotMatch(campaignHistoryHtml, /campaign\.arrival|news\.internal|Private operator reason|unrecognized_phase|2026-11-31/u);

const malformedHistory = campaignHtml({ phase: "unrecognized_phase", status: "unknown_status", history: [null] });
assert.match(malformedHistory, /Phase unavailable[\s\S]+Status unavailable/u);
assert.match(malformedHistory, /<dt>Latest update<\/dt><dd>Unavailable<\/dd>/u);
assert.match(malformedHistory, /Campaign history isn’t available[\s\S]+data-world-form="travelQuote"/u);
assert.doesNotMatch(malformedHistory, /No campaign updates recorded yet|unrecognized_phase|unknown_status/u);
assert.match(campaignHtml({ phase: "arrival", status: "emergency_disabled", sequence: 0, history: [] }), /Disabled[\s\S]+None yet[\s\S]+No campaign updates recorded yet/u);
assert.match(campaignHtml(null), /Campaign details aren’t available/u);

const fallbackHtml = renderWorldPage({
  runtimeAvailable: false,
  countries: [{
    id: "val",
    name: "Valerion",
    capital: "Novaris",
    currencyCode: "VAL",
    condition: "Expansion",
  }],
}, {
  state: "ready",
  message: "Travel isn’t available.",
  capabilities: manifest.capabilities,
});
assert.match(fallbackHtml, /Countries and world conditions/);
assert.match(fallbackHtml, /COUNTRY DIRECTORY/);
assert.match(fallbackHtml, /Valerion/);
assert.match(fallbackHtml, /Travel isn’t available/);
assert.match(fallbackHtml, /Country data only/);
assert.doesNotMatch(fallbackHtml, /data-world-form=/);
assert.doesNotMatch(fallbackHtml, /WORLD UNAVAILABLE/);

assert.match(renderWorldPage(null, { state: "loading" }), /aria-busy="true"/);
assert.match(renderWorldPage(null, { state: "unavailable", message: "Offline" }), /role="alert"/);

const controllerSource = await import("node:fs").then((fs) => fs.readFileSync(new URL("../src/features/world/world-runtime-flow.js", import.meta.url), "utf8"));
assert.doesNotMatch(controllerSource, /@ts-nocheck|\bas any\b|playerUuid|gameSessionId/);
assert.match(controllerSource, /message = `\$\{successMessage\} We couldn’t refresh World/);
assert.match(controllerSource, /Number\(normalized\.status\) === 401/);
assert.match(controllerSource, /Number\(normalized\.status\) === 404/);
assert.match(controllerSource, /countryDirectoryWorldModel/);
assert.match(controllerSource, /isEndpointEnabled\(currentCapabilities\(\), endpointKey\)/);

console.log("World runtime Player publication checks passed");

await import("./world-reviewed-quote.mjs");
await import("./world-travel-close.mjs");
