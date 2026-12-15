import assert from "node:assert/strict";
import test from "node:test";

import { createAdminApiClient } from "../admin/v2/src/api/admin-api-client.js";
import { getAdminNavigationRoute } from "../admin/v2/src/core/navigation-registry.js";
import {
  createPlayersController,
  normalizePlayersReadModel,
} from "../admin/v2/src/routes/players/PlayersController.js";

const GAME_ID = "10000000-0000-4000-8000-000000000001";
const PLAYER_ID = "40000000-0000-4000-8000-000000000004";
const IDEMPOTENCY = "admin.players.test.10000000-0000-4000-8000-000000000099.1";
const PRIVATE_UUID_PATTERN = /[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/i;

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "x-request-id": "players-test" },
  });
}

function roster(players) {
  return { data: { players, roster: players, totalPlayers: players.length } };
}

function playerRow(overrides = {}) {
  return {
    id: PLAYER_ID,
    playerId: PLAYER_ID,
    displayName: "Avery Student",
    rosterLabel: "Cohort A",
    status: "active",
    countryName: "Northreach",
    countryCode: "NRC",
    sessionStatus: "online",
    online: true,
    lastActiveAt: "2026-08-07T03:00:00.000Z",
    flagCount: 1,
    flagged: true,
    adminSettings: {
      displayName: "Avery — Admin label",
      status: "review",
      countryAssignment: "Northreach advisory",
      adminNote: "Follow up after simulation.",
    },
    ...overrides,
  };
}


test("Players remains native V2 without constraining later route migrations", () => {
  for (const routeId of ["overview", "store", "market", "players"]) {
    assert.equal(getAdminNavigationRoute(routeId)?.migration, "v2", `${routeId} is not native V2`);
  }
});

test("Story choice history uses an opaque player reference and a read-only page", async () => {
  const playerRef = `sch_${"a".repeat(64)}`;
  const cursor = "story_page-2";
  const result = { ok: true, choices: [], nextCursor: null };
  const calls = [];
  const api = createAdminApiClient({
    async fetchImpl(url, options) {
      calls.push({ url, method: options.method, body: options.body, headers: new Headers(options.headers) });
      return jsonResponse({ data: result });
    },
  });
  assert.deepEqual(await api.readPlayerStoryChronicle({ gameId: GAME_ID, playerRef, cursor }), result);
  assert.equal(calls[0].url, `/api/admin/games/${GAME_ID}/players/${playerRef}/story-chronicle?limit=12&cursor=${cursor}`);
  assert.equal(calls[0].method, "GET");
  assert.equal(calls[0].body, undefined);
  assert.equal(calls[0].headers.has("idempotency-key"), false);
  for (const invalid of [PLAYER_ID, "slot-1", `${playerRef}\n`]) {
    await assert.rejects(api.readPlayerStoryChronicle({ gameId: GAME_ID, playerRef: invalid }), { code: "INVALID_REQUEST" });
    assert.equal(normalizePlayersReadModel(roster([playerRow({ storyHistoryRef: invalid })])).players[0].storyHistoryRef, null);
  }
  await assert.rejects(api.readPlayerStoryChronicle({ gameId: GAME_ID, playerRef, cursor: "cursor?scope=elsewhere" }), { code: "INVALID_REQUEST" });
  assert.equal(calls.length, 1);
  assert.equal(normalizePlayersReadModel(roster([playerRow({ storyHistoryRef: playerRef })])).players[0].storyHistoryRef, playerRef);
  const malformed = createAdminApiClient({ fetchImpl: async () => jsonResponse({ data: { ...result, nextCursor: {} } }) });
  await assert.rejects(malformed.readPlayerStoryChronicle({ gameId: GAME_ID, playerRef }), { code: "INVALID_RESPONSE" });
});

test("Story delivery history selects its own read projection, filter and cursor", async () => {
  const playerRef = `sch_${"a".repeat(64)}`;
  const deliveries = { ok: true, deliveries: [], nextCursor: null };
  const calls = [];
  const api = createAdminApiClient({
    async fetchImpl(url, options) {
      calls.push([`${options.method} ${url}`, options.body]);
      return jsonResponse({ data: deliveries });
    },
  });
  const scope = { gameId: GAME_ID, playerRef, section: "deliveries" };
  assert.deepEqual(await api.readPlayerStoryChronicle(scope), deliveries);
  await api.readPlayerStoryChronicle({ ...scope, filter: "required", cursor: "delivery_page-2" });
  const base = `GET /api/admin/games/${GAME_ID}/players/${playerRef}/story-chronicle?limit=12&section=deliveries`;
  assert.deepEqual(calls, [[base, undefined], [`${base}&filter=required&cursor=delivery_page-2`, undefined]]);
  await assert.rejects(api.readPlayerStoryChronicle({ ...scope, section: "choices", filter: "required" }), { code: "INVALID_REQUEST" });
  await assert.rejects(api.readPlayerStoryChronicle({ ...scope, filter: "read" }), { code: "INVALID_REQUEST" });
  await assert.rejects(api.readPlayerStoryChronicle({ ...scope, section: "choices" }), { code: "INVALID_RESPONSE" });
});

test("Posted Story cash uses the selected delivery and its own read-only cursor", async () => {
  const playerRef = `sch_${"a".repeat(64)}`;
  const delivery = `ndl_${"b".repeat(32)}`;
  const row = {
    receiptId: `schc_${"c".repeat(32)}`, signedAmount: "-0.0001",
    currencyCode: "NRC", postedAt: "2026-08-07T05:01:02.000001Z",
  };
  const calls = [];
  const api = createAdminApiClient({
    async fetchImpl(url, options) {
      calls.push([url, options.method, options.body]);
      return jsonResponse({ data: { ok: true, cash: [row], nextCursor: null } });
    },
  });
  const scope = { gameId: GAME_ID, playerRef, section: "cash", delivery, cursor: "older_cash" };
  assert.deepEqual((await api.readPlayerStoryChronicle(scope)).cash, [row]);
  assert.deepEqual(calls, [[
    `/api/admin/games/${GAME_ID}/players/${playerRef}/story-chronicle?limit=12&section=cash&delivery=${delivery}&cursor=older_cash`,
    "GET", undefined,
  ]]);
  for (const invalid of [undefined, PLAYER_ID, `${delivery}\n`]) {
    await assert.rejects(api.readPlayerStoryChronicle({ ...scope, delivery: invalid }), { code: "INVALID_REQUEST" });
  }
  await assert.rejects(api.readPlayerStoryChronicle({ ...scope, section: "deliveries" }), { code: "INVALID_REQUEST" });
  assert.equal(calls.length, 1);
});

test("Story route effects read only the selected delivery and its own page", async () => {
  const playerRef = `sch_${"a".repeat(64)}`;
  const delivery = `ndl_${"b".repeat(32)}`;
  const row = {
    receiptId: `wrc_${"c".repeat(32)}`, routeId: "rte_city_harbor", fromLocationId: "loc_city", toLocationId: "loc_harbor",
    fromLocationName: "City", toLocationName: "항구", appliedStatus: "restricted", reason: "shortage",
    costMultiplierBasisPoints: 12345, durationMultiplierBasisPoints: 15001,
    appliedAt: "2026-08-07T05:01:02.000001Z", effectState: "superseded",
  };
  const result = { ok: true, routes: [row], nextCursor: null };
  const calls = [];
  const api = createAdminApiClient({
    async fetchImpl(url, options) {
      calls.push([url, options.method, options.body, new Headers(options.headers).has("idempotency-key")]);
      return jsonResponse({ data: result });
    },
  });
  const scope = { gameId: GAME_ID, playerRef, section: "routes", delivery, cursor: "older_routes" };
  assert.deepEqual(await api.readPlayerStoryChronicle(scope), result);
  for (const invalid of [
    { delivery: undefined }, { delivery: PLAYER_ID }, { delivery: `${delivery}\n` },
    { cursor: "cursor?section=cash" }, { filter: "required" }, { section: "deliveries" },
  ]) {
    await assert.rejects(api.readPlayerStoryChronicle({ ...scope, ...invalid }), { code: "INVALID_REQUEST" });
  }
  assert.deepEqual(calls, [[
    `/api/admin/games/${GAME_ID}/players/${playerRef}/story-chronicle?limit=12&section=routes&delivery=${delivery}&cursor=older_routes`,
    "GET", undefined, false,
  ]]);
  const wrongSection = createAdminApiClient({
    fetchImpl: async () => jsonResponse({ data: { ok: true, cash: [], nextCursor: null } }),
  });
  await assert.rejects(wrongSection.readPlayerStoryChronicle(scope), { code: "INVALID_RESPONSE" });
});

test("Pending Story choices use one bounded read for the opaque selected Player", async () => {
  const playerRef = `sch_${"a".repeat(64)}`;
  const result = {
    ok: true,
    pending: [{
      contractKey: "contract.meridian.compare-financing-governance.v1", title: "Compare financing and governance",
      deadlineAt: "2026-08-07T05:01:02.000001Z", expiresAt: null,
    }],
    nextCursor: null,
  };
  const calls = [];
  const api = createAdminApiClient({
    async fetchImpl(url, options) {
      calls.push([url, options.method, options.body, new Headers(options.headers).has("idempotency-key")]);
      return jsonResponse({ data: result });
    },
  });
  const scope = { gameId: GAME_ID, playerRef, section: "pending" };
  assert.deepEqual(await api.readPlayerStoryChronicle({ ...scope, filter: "all", cursor: null }), result);
  for (const invalid of [
    { playerRef: PLAYER_ID }, { delivery: `ndl_${"1".repeat(32)}` },
    { cursor: "next" }, { filter: "required" },
  ]) {
    await assert.rejects(api.readPlayerStoryChronicle({ ...scope, ...invalid }), { code: "INVALID_REQUEST" });
  }
  assert.deepEqual(calls, [[`/api/admin/games/${GAME_ID}/players/${playerRef}/story-chronicle?section=pending`, "GET", undefined, false]]);
  for (const invalid of [
    { ...result, nextCursor: "next" },
    { ...result, pending: Array(3).fill(result.pending[0]) },
    { ok: true, choices: [], nextCursor: null },
  ]) {
    const badResponse = createAdminApiClient({ fetchImpl: async () => jsonResponse({ data: invalid }) });
    await assert.rejects(badResponse.readPlayerStoryChronicle(scope), { code: "INVALID_RESPONSE" });
  }
});

test("Related Story choices read a bounded list for the exact opaque delivery and Player", async () => {
  const playerRef = `sch_${"a".repeat(64)}`;
  const delivery = `ndl_${"b".repeat(32)}`;
  const pending = {
    contractKey: "contract.meridian.compare-financing-governance.v1", title: "Compare financing and governance",
    storyContractRef: `scl_${"c".repeat(64)}`, state: "pending", deadlineAt: null, expiresAt: null, choice: null,
  };
  const saved = {
    ...pending,
    contractKey: "contract.meridian.belonging-long-term-status-decision.v1",
    storyContractRef: `scl_${"d".repeat(64)}`, state: "saved",
    choice: { contractKey: "contract.meridian.belonging-long-term-status-decision.v1", presentation: null },
  };
  const result = { ok: true, linked: [pending, saved], nextCursor: null };
  const calls = [];
  const api = createAdminApiClient({
    async fetchImpl(url, options) {
      calls.push([url, options.method, options.body, new Headers(options.headers).has("idempotency-key")]);
      return jsonResponse({ data: result });
    },
  });
  const scope = { gameId: GAME_ID, playerRef, section: "linked", delivery };
  assert.deepEqual(await api.readPlayerStoryChronicle({ ...scope, filter: "all" }), result);
  for (const invalid of [{ delivery: undefined }, { delivery: PLAYER_ID }, { cursor: "next" }, { filter: "required" }]) {
    await assert.rejects(api.readPlayerStoryChronicle({ ...scope, ...invalid }), { code: "INVALID_REQUEST" });
  }
  assert.deepEqual(calls, [[
    `/api/admin/games/${GAME_ID}/players/${playerRef}/story-chronicle?section=linked&delivery=${delivery}`, "GET", undefined, false,
  ]]);
  for (const invalid of [
    { ...result, nextCursor: "next" },
    { ...result, linked: [pending, saved, pending] },
    { ...result, linked: [{ ...pending, storyContractRef: PLAYER_ID }] },
    { ...result, linked: [{ ...pending, state: "saved" }] },
    { ...result, linked: [{ ...saved, choice: { ...saved.choice, contractKey: pending.contractKey } }] },
  ]) {
    const badResponse = createAdminApiClient({ fetchImpl: async () => jsonResponse({ data: invalid }) });
    await assert.rejects(badResponse.readPlayerStoryChronicle(scope), { code: "INVALID_RESPONSE" });
  }
});

test("Story FX receipts page only within the opaque selected Player and delivery", async () => {
  const playerRef = `sch_${"a".repeat(64)}`;
  const delivery = `ndl_${"b".repeat(32)}`;
  const queued = {
    receiptId: `fxs_${"c".repeat(32)}`, authorizedAt: "2026-12-10T08:02:03.000007Z", eligibleAt: "2026-12-10T08:02:03.000006Z",
    currencyCodes: ["DRV", "NRC"], fixing: null,
  };
  const included = {
    ...queued,
    receiptId: `fxs_${"d".repeat(32)}`,
    fixing: { publicId: `fxf_${"e".repeat(32)}`, effectiveAt: "2026-12-10T23:00:00.000000Z", localDate: "2026-12-11", timeZone: "Asia/Seoul" },
  };
  const result = { ok: true, fx: [queued, included], nextCursor: "older-fx" };
  const calls = [];
  const api = createAdminApiClient({
    async fetchImpl(url, options) {
      calls.push([url, options.method, options.body, new Headers(options.headers).has("idempotency-key")]);
      return jsonResponse({ data: result });
    },
  });
  const scope = { gameId: GAME_ID, playerRef, section: "fx", delivery, cursor: "older-fx" };
  assert.deepEqual(await api.readPlayerStoryChronicle({ ...scope, filter: "all" }), result);
  for (const invalid of [{ delivery: undefined }, { delivery: PLAYER_ID }, { cursor: "next?limit=99" }, { filter: "required" }]) {
    await assert.rejects(api.readPlayerStoryChronicle({ ...scope, ...invalid }), { code: "INVALID_REQUEST" });
  }
  assert.deepEqual(calls, [[
    `/api/admin/games/${GAME_ID}/players/${playerRef}/story-chronicle?limit=12&section=fx&delivery=${delivery}&cursor=older-fx`,
    "GET", undefined, false,
  ]]);
  for (const badRow of [
    { ...queued, receiptId: PLAYER_ID },
    { ...queued, authorizedAt: "2026-12-10T08:02:03Z" },
    { ...queued, currencyCodes: ["ECO", "NRC"] },
    { ...queued, currencyCodes: ["NRC", "DRV"] },
    { ...queued, fixing: undefined },
    { ...included, fixing: { ...included.fixing, publicId: PLAYER_ID } },
  ]) {
    const badResponse = createAdminApiClient({ fetchImpl: async () => jsonResponse({ data: { ...result, fx: [badRow] } }) });
    await assert.rejects(badResponse.readPlayerStoryChronicle(scope), { code: "INVALID_RESPONSE" });
  }
});

test("Story location receipts page only within the opaque selected Player and delivery", async () => {
  const playerRef = `sch_${"a".repeat(64)}`;
  const delivery = `ndl_${"b".repeat(32)}`;
  const entry = {
    receiptId: `wlc_${"c".repeat(32)}`, locationId: "loc_meridian_market_1",
    locationName: "Meridian Market · 메리디언 시장", appliedAvailability: "shortage",
    appliedAt: "2026-12-10T08:02:03.000007Z", effectState: "superseded",
  };
  const unnamed = { ...entry, receiptId: `wlc_${"d".repeat(32)}`, locationName: null, effectState: "unknown" };
  const result = { ok: true, locations: [entry, unnamed], nextCursor: "older-locations" };
  const calls = [];
  const api = createAdminApiClient({
    async fetchImpl(url, options) {
      calls.push([url, options.method, options.body, new Headers(options.headers).has("idempotency-key")]);
      return jsonResponse({ data: result });
    },
  });
  const scope = { gameId: GAME_ID, playerRef, section: "locations", delivery, cursor: "older-locations" };
  assert.deepEqual(await api.readPlayerStoryChronicle(scope), result);
  for (const invalid of [{ playerRef: PLAYER_ID }, { delivery: undefined }, { delivery: PLAYER_ID }, { cursor: "next?limit=99" }, { filter: "required" }]) {
    await assert.rejects(api.readPlayerStoryChronicle({ ...scope, ...invalid }), { code: "INVALID_REQUEST" });
  }
  assert.deepEqual(calls, [[
    `/api/admin/games/${GAME_ID}/players/${playerRef}/story-chronicle?limit=12&section=locations&delivery=${delivery}&cursor=older-locations`,
    "GET", undefined, false,
  ]]);
  for (const badRow of [
    { ...entry, receiptId: PLAYER_ID },
    { ...entry, locationId: PLAYER_ID },
    { ...entry, locationName: 7 },
    { ...entry, appliedAvailability: "restricted" },
    { ...entry, appliedAt: "2026-12-10T08:02:03.000Z" },
    { ...entry, effectState: "expired" },
  ]) {
    const badResponse = createAdminApiClient({ fetchImpl: async () => jsonResponse({ data: { ...result, locations: [badRow] } }) });
    await assert.rejects(badResponse.readPlayerStoryChronicle(scope), { code: "INVALID_RESPONSE" });
  }
});

test("Story Market bulletins use scoped opaque receipt pages and validated public wording", async () => {
  const playerRef = `sch_${"a".repeat(64)}`;
  const delivery = `ndl_${"b".repeat(32)}`;
  const entry = {
    receiptId: `mnb_${"c".repeat(64)}`, headline: "Meridian Port Bulletin",
    explanation: "Port officials posted an updated cargo schedule.", postedAt: "2026-12-10T08:02:03.000007Z",
  };
  const cursor = "c".repeat(188);
  const result = { ok: true, bulletins: [entry], nextCursor: cursor };
  const calls = [];
  const api = createAdminApiClient({
    async fetchImpl(url, options) {
      calls.push([url, options.method, options.body, new Headers(options.headers).has("idempotency-key")]);
      return jsonResponse({ data: result });
    },
  });
  const scope = { gameId: GAME_ID, playerRef, section: "bulletins", delivery, cursor };
  assert.deepEqual(await api.readPlayerStoryChronicle(scope), result);
  for (const invalid of [{ playerRef: PLAYER_ID }, { delivery: undefined }, { delivery: PLAYER_ID }, { filter: "required" }]) {
    await assert.rejects(api.readPlayerStoryChronicle({ ...scope, ...invalid }), { code: "INVALID_REQUEST" });
  }
  assert.deepEqual(calls, [[
    `/api/admin/games/${GAME_ID}/players/${playerRef}/story-chronicle?limit=12&section=bulletins&delivery=${delivery}&cursor=${cursor}`,
    "GET", undefined, false,
  ]]);
  for (const badRow of [
    { ...entry, receiptId: PLAYER_ID },
    { ...entry, explanation: `Private reference ${PLAYER_ID}` },
    { ...entry, headline: " " },
    { ...entry, postedAt: "2026-12-10T08:02:03.000Z" },
  ]) {
    const invalidApi = createAdminApiClient({ fetchImpl: async () => jsonResponse({ data: { ...result, bulletins: [badRow] } }) });
    await assert.rejects(invalidApi.readPlayerStoryChronicle(scope), { code: "INVALID_RESPONSE" });
  }
});

test("Players API uses only the same-origin Admin BFF paths and authoritative payload fields", async () => {
  const calls = [];
  const api = createAdminApiClient({
    fetchImpl: async (url, init) => {
      calls.push({ url, init, body: init.body ? JSON.parse(init.body) : null });
      if (init.method === "GET") return jsonResponse(roster([playerRow()]));
      if (url.endsWith("/settings")) {
        return jsonResponse({ data: { saved: true, settings: { displayName: "Admin label" } } });
      }
      if (url.endsWith("/access-code/reset")) {
        return jsonResponse({
          ok: true,
          player: { displayName: "Avery Student", rosterLabel: "Cohort A", playerIdentifier: "CARD-22", status: "active" },
          accessCode: { studentCode: null, status: "unchanged", createdAt: null, credentialVersion: null },
          sessionsRevoked: false,
        });
      }
      return jsonResponse({
        ok: true,
        player: { id: PLAYER_ID, displayName: "Created Student", rosterLabel: "Cohort B", playerIdentifier: "CARD-23", status: "active" },
        accessCode: { studentCode: "ABCD-23", status: "active", createdAt: "2026-08-07T03:00:00.000Z" },
      }, 201);
    },
  });

  await api.readPlayers({ gameId: GAME_ID });
  await api.createPlayer({
    gameId: GAME_ID,
    player: {
      displayName: "Created Student",
      rosterLabel: "Cohort B",
      playerIdentifier: "CARD-23",
      accessCode: "ABCD-23",
      unsupportedOwnerId: "must-not-leave-browser",
    },
    idempotencyKey: IDEMPOTENCY,
  });
  await api.updatePlayerSettings({
    gameId: GAME_ID,
    playerId: PLAYER_ID,
    settings: {
      displayName: "Admin label",
      status: "review",
      countryAssignment: "Northreach advisory",
      adminNote: "Needs follow up",
      playerId: "must-not-be-sent",
    },
    idempotencyKey: `${IDEMPOTENCY}.profile`,
  });
  await api.updatePlayerCredentials({
    gameId: GAME_ID,
    playerId: PLAYER_ID,
    credentials: {
      playerIdentifier: "CARD-22",
      internalUuid: "must-not-be-sent",
    },
    idempotencyKey: `${IDEMPOTENCY}.credentials`,
  });

  assert.equal(calls[0].url, `/api/admin/games/${GAME_ID}/players`);
  assert.equal(calls[0].init.method, "GET");
  assert.equal(calls[0].init.credentials, "include");

  assert.equal(calls[1].url, `/api/admin/games/${GAME_ID}/players`);
  assert.equal(calls[1].init.method, "POST");
  assert.deepEqual(calls[1].body, {
    displayName: "Created Student",
    rosterLabel: "Cohort B",
    playerIdentifier: "CARD-23",
    accessCode: "ABCD-23",
  });

  assert.equal(calls[2].url, `/api/admin/games/${GAME_ID}/players/${PLAYER_ID}/settings`);
  assert.equal(calls[2].init.method, "PATCH");
  assert.deepEqual(calls[2].body, {
    settings: {
      displayName: "Admin label",
      status: "review",
      countryAssignment: "Northreach advisory",
      adminNote: "Needs follow up",
    },
  });

  assert.equal(calls[3].url, `/api/admin/games/${GAME_ID}/players/${PLAYER_ID}/access-code/reset`);
  assert.equal(calls[3].init.method, "POST");
  assert.deepEqual(calls[3].body, { playerIdentifier: "CARD-22" });

  for (const call of calls) {
    const headers = new Headers(call.init.headers || {});
    assert.equal(headers.has("authorization"), false);
    if (call.init.method !== "GET") {
      assert.match(headers.get("idempotency-key") || "", /^admin\.players\./);
      assert.equal(headers.get("content-type"), "application/json");
    }
  }
});

test("Players normalization preserves long and Korean names while keeping private UUIDs out of presentation fields", () => {
  const rows = Array.from({ length: 42 }, (_, index) => playerRow({
    id: `40000000-0000-4000-8000-${String(index + 4).padStart(12, "0")}`,
    playerId: `40000000-0000-4000-8000-${String(index + 4).padStart(12, "0")}`,
    displayName: index === 0
      ? "김하늘 — 국제 경제 시뮬레이션 연구 프로젝트 참가자"
      : index === 1
        ? "Alexandria Montgomery-Rivera-Wojciechowski — Cooperative Economic Systems Fellowship Participant"
        : `Player ${index + 1}`,
    rosterLabel: `Cohort ${index + 1}`,
    sessionStatus: index % 3 === 0 ? "online" : index % 3 === 1 ? "recently_active" : "offline",
    adminSettings: index === 2
      ? { adminNote: `unsafe ${PLAYER_ID}` }
      : {},
  }));
  const model = normalizePlayersReadModel(roster(rows));
  assert.equal(model.players.length, 42);
  assert.match(model.players[0].displayName, /김하늘/);
  assert.match(model.players[1].displayName, /Montgomery-Rivera-Wojciechowski/);
  assert.equal(model.players[2].adminProfile.adminNote, "");
  for (const player of model.players) {
    const presentation = {
      rowKey: player.rowKey,
      displayName: player.displayName,
      rosterLabel: player.rosterLabel,
      status: player.status,
      countryName: player.countryName,
      countryCode: player.countryCode,
      sessionStatus: player.sessionStatus,
      adminProfile: player.adminProfile,
    };
    assert.doesNotMatch(JSON.stringify(presentation), PRIVATE_UUID_PATTERN);
    assert.match(player.rowKey, /^player-row-\d+$/);
  }
});

test("Players controller does not issue a protected roster request without players.manage", async () => {
  let reads = 0;
  const api = {
    readPlayers: async () => { reads += 1; return roster([]); },
    cancelPlayersRequest: () => false,
    createPlayer: async () => ({ ok: true }),
    updatePlayerSettings: async () => ({ data: { saved: true, settings: {} } }),
    updatePlayerCredentials: async () => ({ ok: true }),
  };
  const controller = createPlayersController({
    api,
    selectedGameId: GAME_ID,
    hasPermission: () => false,
  });
  const before = controller.getState();
  const after = await controller.load();
  assert.equal(reads, 0);
  assert.equal(after, before);
  assert.equal(after.requestVersion, 0);
  controller.destroy();
});

for (const action of ["create", "credentials"]) {
  test(`Players ${action} protects retry inputs and retires unsent changes`, async () => {
    const keys = [], buffers = [];
    let allowed = true;
    const unavailable = async ({ idempotencyKey, credentials, player }) => {
      keys.push({ key: idempotencyKey, code: (credentials ?? player).accessCode });
      throw { code: "UPSTREAM_UNAVAILABLE", status: 503, retryable: true };
    };
    const controller = createPlayersController({
      api: { readPlayers: async () => roster([]), createPlayer: unavailable, updatePlayerSettings: async () => ({}), updatePlayerCredentials: unavailable },
      selectedGameId: GAME_ID, hasPermission: () => allowed,
      cryptoObject: {
        randomUUID: () => crypto.randomUUID(),
        subtle: {
          generateKey: (...args) => crypto.subtle.generateKey(...args),
          sign: (algorithm, key, bytes) => {
            assert.equal(key.extractable, false);
            buffers.push(bytes);
            return crypto.subtle.sign(algorithm, key, bytes);
          },
        },
      },
    });
    const player = { resourceId: PLAYER_ID };
    const send = input => action === "create" ? controller.createPlayer(input) : controller.updateCredentials(player, input);
    const input = { playerIdentifier: "DEMO", accessCode: "ONE" };
    const first = send(input);
    input.accessCode = "TWO";
    assert.equal((await send(input)).busy, true);
    assert.equal((await first).error.retryable, true);
    await send({ accessCode: "ONE", playerIdentifier: "DEMO" });
    await send(input);
    assert.deepEqual(keys.map(item => item.code), ["ONE", "ONE", "TWO"]);
    assert.equal(keys[0].key, keys[1].key);
    assert.notEqual(keys[1].key, keys[2].key);
    assert.ok(keys.every(item => !/ONE|TWO|DEMO/.test(item.key)));
    for (const retire of [() => controller.deactivate(), () => { allowed = false; }, () => controller.destroy()]) {
      allowed = true;
      const pending = send(input);
      retire();
      assert.equal((await pending).ok, false);
    }
    assert.equal(keys.length, 3);
    assert.equal(buffers.length, 6);
    assert.ok(buffers.every(buffer => buffer.every(byte => byte === 0)));
  });
}

test("Players controller reaches empty, ready, refreshing, stale, and safe failed states", async () => {
  const reads = [
    roster([]),
    roster([playerRow()]),
    new Promise((resolve) => setTimeout(() => resolve(roster([playerRow()])), 20)),
    () => Promise.reject(Object.assign(new Error("SELECT * FROM private.players"), { status: 503, code: "UPSTREAM_UNAVAILABLE", retryable: true })),
  ];
  const api = {
    readPlayers: async () => {
      const next = reads.shift();
      return typeof next === "function" ? next() : next;
    },
    cancelPlayersRequest: () => false,
    createPlayer: async () => ({ ok: true }),
    updatePlayerSettings: async () => ({ data: { saved: true, settings: {} } }),
    updatePlayerCredentials: async () => ({ ok: true }),
  };
  const controller = createPlayersController({
    api,
    selectedGameId: GAME_ID,
    hasPermission: () => true,
  });

  await controller.load();
  assert.equal(controller.getState().status, "empty");
  await controller.load();
  assert.equal(controller.getState().status, "ready");
  const pending = controller.load();
  assert.equal(controller.getState().status, "refreshing");
  await pending;
  assert.equal(controller.getState().status, "ready");
  await controller.load();
  assert.equal(controller.getState().status, "stale");
  assert.doesNotMatch(controller.getState().error.userMessage, /SELECT \* FROM/i);
  controller.destroy();
});

test("Returning to Players cannot replace the confirmed roster with a retired response", async () => {
  const retired = Promise.withResolvers();
  const signals = [];
  const api = createAdminApiClient({ fetchImpl(_url, { signal }) {
    signals.push(signal);
    return signals.length === 1 ? retired.promise : jsonResponse(roster([playerRow()]));
  } });
  const controller = createPlayersController({
    api, selectedGameId: GAME_ID, hasPermission: (permission) => permission === "players.manage",
  });

  const firstRead = controller.load();
  controller.deactivate();
  assert.equal(controller.getState().requestVersion, 0);
  const confirmed = await controller.load();
  assert.equal(confirmed.status, "ready");
  retired.resolve(jsonResponse(roster([])));
  await firstRead;
  assert.deepEqual(signals.map((signal) => signal.aborted), [true, false]);
  assert.ok(controller.getState() === confirmed, "The retired response changed the confirmed Players snapshot");
  controller.destroy();
});
