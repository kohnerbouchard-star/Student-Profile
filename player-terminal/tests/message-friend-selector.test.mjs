import assert from "node:assert/strict";
import test from "node:test";
import { resolveMessagingBackendRequest } from "../src/api/messaging-backend-routes.js";
import { renderMessagesPage } from "../src/pages/messages-page.js";

test("friend lookup keeps name out of the request URL and drops browser-supplied scope", () => {
  assert.deepEqual(resolveMessagingBackendRequest({
    endpointKey: "messageFriends", payload: { operation: "search", prefix: " Lee ", gameId: "ignore" },
  }), { method: "POST", path: "/players/me/messages/friends", payload: { operation: "search", prefix: "Lee" } });
});
test("friend command keeps observed revision and declines UUIDs, empty searches and bad revisions", () => {
  for (const payload of [
    { operation: "remove", recipientPlayerId: "00000000-0000-4000-8000-000000000021", revision: 2 },
    { operation: "accept", recipientPlayerId: "A-01", revision: -1 },
    { operation: "search", prefix: "a" },
  ]) assert.throws(() => resolveMessagingBackendRequest({ endpointKey: "messageFriends", payload }));
  const action = resolveMessagingBackendRequest({ endpointKey: "messageFriends", payload: { operation: "accept", recipientPlayerId: "A-01", revision: 2 } });
  assert.equal(action.payload.revision, 2);
});
test("first-time inbox shows the friend picker and never asks students to type an ID", () => {
  const html = renderMessagesPage({}, {});
  assert.match(html, /FIND A CLASSMATE/);
  assert.match(html, /<select name="recipientPlayerId" data-player-friend-recipient required disabled/);
  assert.match(html, /data-player-friend-create disabled/);
  assert.doesNotMatch(html, /RECIPIENT PLAYER ID/);
});

test("the normal Player adapter forwards the public recipient, never client ownership", async () => {
  const { PlayerApi } = await import("../src/api/player-api.js");
  const { createStudentProfileApiCall } = await import("../src/integrations/student-profile-api-call.js");
  const requests = [];
  const api = new PlayerApi({
    usePreviewData: false,
    authenticated: true,
    csrfToken: "C".repeat(43),
    publishableKey: "sb_publishable_messaging_fixture",
    deviceId: "11111111-1111-4111-8111-111111111111",
    requestTimeoutMs: 1000,
    writeCooldownMs: 250,
    apiCall: createStudentProfileApiCall({ request: async (request) => {
      requests.push(request);
      return { ok: true, data: { updated: true, people: [], canRequest: true } };
    } }),
  });
  const intent = { operation: "remove", recipientPlayerId: "CLASS-02", revision: 2 };
  const response = await api.execute("messageFriends", intent);
  assert.equal(response.result.updated, true);
  assert.deepEqual(response.invalidatedResources, []);
  assert.ok(response.idempotencyKey);
  assert.equal(requests[0].path, "/players/me/messages/friends");
  assert.deepEqual(requests[0].payload, intent);
  assert.equal(requests[0].headers["x-econovaria-csrf-token"], "C".repeat(43));
});
