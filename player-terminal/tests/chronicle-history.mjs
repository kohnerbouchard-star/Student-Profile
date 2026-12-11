import assert from "node:assert/strict";
import test from "node:test";
import { resolvePlayerBackendRequest } from "../src/api/backend-routes.js";
import { normalizeApiResponse } from "../src/api/response-normalizer.js";
import { appendChroniclePage } from "../src/features/chronicle/chronicle-read-model.js";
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
