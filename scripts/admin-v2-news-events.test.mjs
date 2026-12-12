import assert from "node:assert/strict";
import test from "node:test";
import "./admin-v2-news-events-route.test.mjs";

import { createNewsEventsApi } from "../admin/v2/src/routes/news-events/NewsEventsApi.js";
import {
  createNewsEventsController,
  normalizeNewsEventsReadModel,
} from "../admin/v2/src/routes/news-events/NewsEventsController.js";
import { isAdminErrorEnvelope } from "../admin/v2/src/core/error-envelope.js";
import { createNewsEventsRecovery } from "../admin/v2/src/routes/news-events/NewsEventsRecovery.js";
import { createNewsEventsRecoveryJournal } from "../admin/v2/src/routes/news-events/NewsEventsRecoveryJournal.js";

const GAME_ID = "10000000-0000-4000-8000-000000000001";
const PRIVATE_UUID = "20000000-0000-4000-8000-000000000002";
const FAILED_EFFECT_ID = "cec_0123456789abcdef0123456789abcdef";
const COMPLETED_EFFECT_ID = "cec_11111111111111111111111111111111";
const RAW_DIAGNOSTIC = "SELECT * FROM private.campaign_effect_commands USING service_role";

function jsonResponse(payload, init = {}) {
  return new Response(JSON.stringify(payload), {
    status: init.status || 200,
    headers: {
      "content-type": "application/json; charset=utf-8",
      ...(init.headers || {}),
    },
  });
}

function fulfilled(data) {
  return Object.freeze({ status: "fulfilled", value: Object.freeze({ data }) });
}

function rejected(reason) {
  return Object.freeze({ status: "rejected", reason });
}

function campaign(overrides = {}) {
  return {
    public_id: "cmp_0123456789abcdef0123456789abcdef",
    status: "active",
    current_phase: "shortage",
    revision: 9,
    event_sequence: 14,
    scheduled_at: "2026-08-08T03:00:00.000Z",
    updated_at: "2026-08-07T03:00:00.000Z",
    ...overrides,
  };
}

function historyEvent(overrides = {}) {
  return {
    public_id: "evt_shortage_014",
    event_key: "shortage.logistics.disruption",
    trigger_key: "scheduled.shortage.014",
    from_phase: "rivalry",
    to_phase: "shortage",
    sequence: 14,
    actor_type: "system",
    reason: "항만 혼잡과 공급 제약으로 물류 비용이 증가했습니다. 관리자 화면의 긴 한국어 이벤트 사유를 검증합니다.",
    occurred_at: "2026-08-07T02:30:00.000Z",
    created_at: "2026-08-07T02:30:00.000Z",
    ...overrides,
  };
}

function newsEffect(status, id, overrides = {}) {
  const timestamps = {
    pending: { created_at: "2026-08-07T02:00:00.000Z" },
    processing: { created_at: "2026-08-07T01:50:00.000Z", claimed_at: "2026-08-07T02:40:00.000Z" },
    completed: { created_at: "2026-08-07T01:00:00.000Z", claimed_at: "2026-08-07T01:01:00.000Z", completed_at: "2026-08-07T01:02:00.000Z" },
    failed: { created_at: "2026-08-07T00:30:00.000Z", claimed_at: "2026-08-07T00:31:00.000Z" },
  }[status];
  return {
    public_id: id,
    idempotency_key: `campaign:${status}:news`,
    effect_kind: "publish_news",
    payload: {
      newsDefinitionId: `news.${status}.regional_update`,
      audience: status === "processing" ? "affected_locations" : "all_players",
    },
    status,
    attempt_count: status === "failed" ? 3 : 1,
    last_error_code: status === "failed" ? "campaign_news_delivery_failed" : null,
    ...timestamps,
    updated_at: "2026-08-07T02:45:00.000Z",
    ...overrides,
  };
}

function nonNewsEffect() {
  return {
    public_id: "cec_22222222222222222222222222222222",
    effect_kind: "apply_market_shock",
    payload: { marketShockDefinitionId: "market.shortage", magnitudeBasisPoints: -400 },
    status: "completed",
    attempt_count: 1,
    completed_at: "2026-08-07T01:05:00.000Z",
  };
}

function batch({ campaigns = [campaign()], history = [historyEvent()], effects = null, failures = {} } = {}) {
  const rows = effects || [
    newsEffect("pending", "cec_33333333333333333333333333333333"),
    newsEffect("processing", "cec_44444444444444444444444444444444"),
    newsEffect("completed", COMPLETED_EFFECT_ID),
    newsEffect("failed", FAILED_EFFECT_ID),
    nonNewsEffect(),
  ];
  return Object.freeze({
    requestVersion: 1,
    current: true,
    panels: Object.freeze({
      campaign: failures.campaign ? rejected(failures.campaign) : fulfilled({ campaigns, scheduler: {} }),
      history: failures.history ? rejected(failures.history) : fulfilled({ history }),
      effects: failures.effects ? rejected(failures.effects) : fulfilled({
        effects: rows,
        summary: { pending: 1, processing: 1, completed: 2, failed: 1 },
      }),
    }),
  });
}

test("News & Events API uses only authoritative campaign read contracts", async () => {
  const calls = [];
  const api = createNewsEventsApi({
    fetchImpl: async (url, init) => {
      calls.push({ url, init });
      if (url.endsWith("/world/campaign")) {
        return jsonResponse({ data: { campaigns: [campaign()], scheduler: {} } });
      }
      if (url.includes("/history")) return jsonResponse({ data: { history: [historyEvent()] } });
      return jsonResponse({ data: { effects: [newsEffect("completed", COMPLETED_EFFECT_ID)], summary: {} } });
    },
    timeoutMs: 1_000,
  });

  const result = await api.readNewsEvents({ gameId: GAME_ID });

  assert.equal(result.current, true);
  assert.deepEqual(calls.map(({ url }) => url), [
    `/api/admin/games/${GAME_ID}/world/campaign`,
    `/api/admin/games/${GAME_ID}/world/campaign/history?limit=250`,
    `/api/admin/games/${GAME_ID}/world/campaign/effects?status=all&limit=250`,
  ]);
  calls.forEach(({ init }) => {
    assert.equal(init.method, "GET");
    assert.equal(init.credentials, "include");
    assert.equal(init.cache, "no-store");
    assert.equal(init.redirect, "error");
    assert.equal("body" in init, false);
  });
  assert.equal(api.createNews, undefined);
  assert.equal(api.updateNews, undefined);
  assert.equal(api.scheduleNews, undefined);
  assert.equal(api.triggerWorldEvent, undefined);
});

const storedPublication = Object.freeze({
  effectId: COMPLETED_EFFECT_ID,
  state: "recorded",
  bulletinRef: `mnb_${"a".repeat(64)}`,
  headline: "항만 운송 안내",
  explanation: "First paragraph.\n\n기존에 발행된 공지를 확인합니다.",
  postedAt: "2026-12-11T03:02:01.432109Z",
  playerAvailable: false,
});

test("News publication reads its exact scoped effect and distinguishes recorded from unavailable", async () => {
  const calls = [];
  let publication = storedPublication;
  const api = createNewsEventsApi({
    fetchImpl: async (url, init) => {
      calls.push({ url, init });
      return jsonResponse({ data: { ok: true, publication } });
    },
  });
  const args = { gameId: GAME_ID, effectId: COMPLETED_EFFECT_ID };
  const { effectId, ...result } = storedPublication;
  assert.deepEqual(await api.readNewsPublication(args), result);
  publication = { effectId, state: "unavailable", ignoredPrivateData: RAW_DIAGNOSTIC };
  assert.deepEqual(await api.readNewsPublication(args), { state: "unavailable" });
  for (const { url, init } of calls) {
    assert.equal(url, `/api/admin/games/${GAME_ID}/world/campaign/effects/${COMPLETED_EFFECT_ID}/publication`);
    assert.equal(init.method, "GET");
    assert.equal(init.credentials, "include");
    assert.equal(init.cache, "no-store");
    assert.equal(init.redirect, "error");
    assert.equal("body" in init, false);
  }
  await assert.rejects(api.readNewsPublication({ ...args, effectId: PRIVATE_UUID }), TypeError);
  assert.equal(calls.length, 2);
});

test("News publication rejects mismatched and malformed readback and exposes only safe service errors", async () => {
  let response;
  const api = createNewsEventsApi({ fetchImpl: async () => response });
  const args = { gameId: GAME_ID, effectId: COMPLETED_EFFECT_ID };
  for (const invalid of [
    { effectId: FAILED_EFFECT_ID },
    { bulletinRef: PRIVATE_UUID },
    { state: "published" },
    { postedAt: "2026-12-11T03:02:01Z" },
    { playerAvailable: 1 },
    { headline: "공".repeat(301) },
    { explanation: " " },
    { explanation: "한".repeat(4_001) },
  ]) {
    response = jsonResponse({ data: { ok: true, publication: { ...storedPublication, ...invalid } } });
    await assert.rejects(api.readNewsPublication(args), { code: "INVALID_RESPONSE", retryable: true });
  }
  response = jsonResponse({ code: "campaign_publication_unavailable", message: RAW_DIAGNOSTIC, retryable: true }, { status: 503 });
  await assert.rejects(api.readNewsPublication(args), (error) =>
    error.code === "SERVICE_UNAVAILABLE" && error.retryable && !JSON.stringify(error).includes(RAW_DIAGNOSTIC));
});

test("News publication read follows its own abort without affecting the monitor", async () => {
  const calls = [];
  const aborter = new AbortController();
  const api = createNewsEventsApi({
    fetchImpl: (url, { signal }) => {
      calls.push({ url, signal });
      if (url.endsWith("/publication")) {
        return new Promise((_resolve, reject) => signal.addEventListener("abort", () => reject(signal.reason), { once: true }));
      }
      const data = url.includes("/effects") ? { effects: [], summary: {} }
        : url.includes("/history") ? { history: [] } : { campaigns: [] };
      return Promise.resolve(jsonResponse({ data }));
    },
  });
  const drawerRead = api.readNewsPublication({ gameId: GAME_ID, effectId: COMPLETED_EFFECT_ID, signal: aborter.signal });
  const monitorRead = api.readNewsEvents({ gameId: GAME_ID });
  aborter.abort();
  await assert.rejects(drawerRead, { code: "REQUEST_ABORTED" });
  assert.equal((await monitorRead).current, true);
  assert.deepEqual(calls.map(({ signal }) => signal.aborted), [true, false, false, false]);
});

test("News & Events read model covers past events and active/upcoming/past/failed publications", () => {
  const { model } = normalizeNewsEventsReadModel(batch(), Date.parse("2026-08-07T03:00:00.000Z"));

  assert.equal(model.events.length, 1);
  assert.equal(model.events[0].eventKey, "shortage.logistics.disruption");
  assert.match(model.events[0].reason, /공급 제약/);
  assert.equal(model.news.length, 4);
  assert.deepEqual(model.news.map((item) => item.lifecycle), ["upcoming", "active", "past", "failed"]);
  assert.equal(model.summary.eventCount, 1);
  assert.equal(model.summary.newsPublicationCount, 4);
  assert.equal(model.summary.activeCount, 1);
  assert.equal(model.summary.upcomingCount, 2, "pending publication plus scheduled campaign checkpoint");
  assert.equal(model.summary.failedCount, 1);
  assert.equal(model.news.some((item) => item.newsDefinitionId === "market.shortage"), false);
});

test("News & Events read model handles zero records without inventing lifecycle data", () => {
  const { model } = normalizeNewsEventsReadModel(batch({ campaigns: [], history: [], effects: [] }));
  assert.equal(model.isEmpty, true);
  assert.deepEqual(model.events, []);
  assert.deepEqual(model.news, []);
  assert.deepEqual(model.summary, { eventCount: 0, newsPublicationCount: 0, activeCount: 0, upcomingCount: 0, failedCount: 0 });
});

test("News & Events counts require their owning feeds to load", () => {
  const missing = new Error("Feed unavailable");
  const now = Date.parse("2026-08-07T03:00:00.000Z");
  for (const [failures, expected] of [
    [{ effects: missing }, [1, null, null, null, null]],
    [{ history: missing }, [null, 4, 1, 2, 1]],
    [{ campaign: missing }, [1, 4, 1, null, 1]],
    [{ effects: missing, history: missing }, [null, null, null, null, null]],
  ]) {
    const { model } = normalizeNewsEventsReadModel(batch({ failures }), now);
    assert.deepEqual(Object.values(model.summary), expected);
    assert.equal(model.isEmpty, false);
  }

  const emptyPartial = normalizeNewsEventsReadModel(batch({ campaigns: [], history: [], failures: { effects: missing } }), now).model;
  assert.equal(emptyPartial.summary.eventCount, 0);
  assert.equal(emptyPartial.summary.newsPublicationCount, null);
  assert.equal(emptyPartial.isEmpty, false);
});

test("News & Events read model strips UUID-bearing text and private identifiers", () => {
  const result = batch({
    campaigns: [campaign({ private_owner: PRIVATE_UUID })],
    history: [historyEvent({ reason: `Internal owner ${PRIVATE_UUID}` })],
    effects: [newsEffect("failed", FAILED_EFFECT_ID, { private_owner: PRIVATE_UUID })],
  });
  const { model } = normalizeNewsEventsReadModel(result);
  const serialized = JSON.stringify(model);

  assert.equal(model.events[0].reason, "");
  assert.equal(serialized.includes(GAME_ID), false);
  assert.equal(serialized.includes(PRIVATE_UUID), false);
  assert.equal(serialized.includes(FAILED_EFFECT_ID), false, "effect recovery id remains controller-private");
  assert.doesNotMatch(serialized, /[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/i);
});

test("News & Events settles safe panel failures without leaking backend details", async () => {
  const api = createNewsEventsApi({
    fetchImpl: async (url) => {
      if (url.includes("/history")) {
        return jsonResponse({ code: "admin_rate_limit_exceeded", message: RAW_DIAGNOSTIC, details: RAW_DIAGNOSTIC }, {
          status: 429,
          headers: { "retry-after": "8" },
        });
      }
      if (url.includes("/effects")) return new Response(RAW_DIAGNOSTIC, { status: 200, headers: { "content-type": "text/plain" } });
      return jsonResponse({ data: { campaigns: [campaign()], scheduler: {} } });
    },
    timeoutMs: 1_000,
  });

  const result = await api.readNewsEvents({ gameId: GAME_ID });
  assert.equal(result.panels.campaign.status, "fulfilled");
  assert.equal(result.panels.history.status, "rejected");
  assert.equal(result.panels.history.reason.code, "RATE_LIMITED");
  assert.equal(result.panels.history.reason.retryAfterSeconds, 8);
  assert.equal(result.panels.effects.status, "rejected");
  assert.equal(result.panels.effects.reason.code, "INVALID_RESPONSE");
  assert.equal(JSON.stringify(result).includes(RAW_DIAGNOSTIC), false);

  const { model } = normalizeNewsEventsReadModel(result);
  assert.equal(model.panels.history.status, "failed");
  assert.equal(model.panels.effects.status, "failed");
  assert.equal(JSON.stringify(model).includes(RAW_DIAGNOSTIC), false);
});

test("News & Events controller fails closed before protected reads", async () => {
  let reads = 0;
  const controller = createNewsEventsController({
    api: {
      async readNewsEvents() { reads += 1; return batch(); },
      async readNewsPublication() { throw new Error("should not run"); },
      async recoverNewsPublication() { throw new Error("should not run"); },
      cancelNewsEventsRequest() {},
    },
    selectedGameId: GAME_ID,
    hasPermission: () => false,
  });

  await controller.load();
  assert.equal(reads, 0);
  assert.equal(controller.getState().hasResolved, false);
  controller.destroy();
});

test("News & Events re-arms its first load after aborting the campaign reads", async (t) => {
  const requests = [];
  const publications = [];
  const api = createNewsEventsApi({
    fetchImpl: (url, { signal }) => {
      const request = Promise.withResolvers();
      requests.push({ url, signal, ...request });
      return request.promise;
    },
  });
  const controller = createNewsEventsController({
    api,
    selectedGameId: GAME_ID,
    hasPermission: (permission) => permission === "world.manage",
    onChange: (state) => publications.push(state),
  });
  t.after(() => {
    controller.destroy();
    requests.forEach(({ reject, signal }) => reject(signal.reason));
  });
  controller.setFilters({ query: "logistics" });

  const firstLoad = controller.load();
  const firstReads = requests.slice();
  const firstVersion = controller.getState().requestVersion;
  assert.equal(firstReads.length, 3);
  controller.deactivate();
  assert.ok(firstReads.every(({ signal }) => signal.aborted));
  assert.equal(controller.getState().status, "initial-loading");
  assert.equal(controller.getState().requestVersion, 0);
  assert.equal(controller.getFilters().query, "logistics");

  const replacementLoad = controller.load();
  assert.ok(controller.getState().requestVersion > firstVersion);
  const replacementReads = requests.slice(3);
  assert.deepEqual(replacementReads.map(({ url }) => url), firstReads.map(({ url }) => url));
  replacementReads[0].resolve(jsonResponse({ data: { campaigns: [campaign()], scheduler: {} } }));
  replacementReads[1].resolve(jsonResponse({ data: { history: [historyEvent()] } }));
  replacementReads[2].resolve(jsonResponse({ data: { effects: [], summary: {} } }));
  const replacementState = await replacementLoad;
  assert.equal(replacementState.status, "ready");
  assert.equal(replacementState.data.events.length, 1);
  const publicationCount = publications.length;

  firstReads.forEach(({ reject, signal }) => reject(signal.reason));
  await firstLoad;
  assert.equal(controller.getState(), replacementState);
  assert.equal(publications.length, publicationCount);
});

test("News & Events retains its resolved feed and filters when a refresh is cancelled", async (t) => {
  const refresh = Promise.withResolvers();
  const publications = [];
  let reads = 0;
  const controller = createNewsEventsController({
    api: {
      async readNewsEvents() { return ++reads === 1 ? batch() : refresh.promise; },
      async readNewsPublication() { throw new Error("should not run"); },
      async recoverNewsPublication() { throw new Error("should not run"); },
    },
    selectedGameId: GAME_ID,
    hasPermission: (permission) => permission === "world.manage",
    onChange: (state) => publications.push(state),
  });
  t.after(() => controller.destroy());
  controller.setFilters({ query: "logistics" });

  const ready = await controller.load();
  const pendingRefresh = controller.load();
  assert.equal(controller.getState().status, "refreshing");
  const publicationCount = publications.length;
  controller.deactivate();
  const retained = controller.getState();
  assert.equal(retained.status, "stale");
  assert.equal(retained.data, ready.data);
  assert.equal(retained.updatedAt, ready.updatedAt);
  assert.equal(controller.getFilters().query, "logistics");

  refresh.resolve(batch({ history: [] }));
  await pendingRefresh;
  assert.equal(controller.getState(), retained);
  assert.equal(publications.length, publicationCount);
});

test("News & Events recovery is limited to failed publish_news effects and sends the exact reviewed mutation", async () => {
  const calls = [];
  let readCount = 0;
  const api = {
    async readNewsEvents() {
      readCount += 1;
      return calls.length ? batch({ effects: [newsEffect("pending", FAILED_EFFECT_ID)] }) : batch();
    },
    async readNewsPublication() { throw new Error("should not run"); },
    async recoverNewsPublication(input) { calls.push(input); return { status: "pending", attemptCount: 3 }; },
    cancelNewsEventsRequest() {},
  };
  const notices = [];
  const controller = createNewsEventsController({
    api,
    selectedGameId: GAME_ID,
    hasPermission: (permission) => permission === "world.manage",
    notify: (notice) => notices.push(notice),
  });

  await controller.load();
  const completed = controller.getState().data.news.find((row) => row.status === "completed");
  const failed = controller.getState().data.news.find((row) => row.status === "failed");
  assert.equal((await controller.recover(completed.rowKey, "Reviewed and approved recovery.")).phase, "unavailable");
  assert.equal(calls.length, 0);
  assert.equal((await controller.recover(failed.rowKey, "Reviewed after delivery service recovery.")).phase, "confirmed");
  assert.equal(calls.length, 1);
  assert.equal(calls[0].gameId, GAME_ID);
  assert.equal(calls[0].effectId, FAILED_EFFECT_ID);
  assert.equal(calls[0].reason, "Reviewed after delivery service recovery.");
  assert.match(calls[0].requestId, /^[A-Za-z0-9][A-Za-z0-9._:-]{7,159}$/);
  assert.equal(readCount, 2, "successful recovery refreshes authoritative state");
  assert.equal(notices.some((notice) => notice.title === "Recovery queued"), true);
  controller.destroy();
});

test("News & Events checks the original failed attempt before each same-key resend", async () => {
  let row = { status: "failed", attemptCount: 3 };
  let failRead = false;
  const calls = [];
  const recovery = createNewsEventsRecovery({
    canOperate: () => true,
    effectFor: () => failRead ? null : row,
    refresh: async () => failRead ? null : row.status,
    async send(input) {
      calls.push(input);
      if (calls.length === 1) throw new TypeError("Lost acknowledgment");
      if (calls.length === 2) throw { recoveryRejected: true, status: 403 };
      if (calls.length === 3) failRead = true;
      return { status: "pending", attemptCount: row.attemptCount };
    },
    notify() {},
  });
  const reason = "Reviewed before sending this publication again.";
  const otherReason = "Different reason for a later confirmed failure.";
  assert.equal((await recovery.submit(FAILED_EFFECT_ID, reason)).phase, "unconfirmed");
  assert.equal((await recovery.submit(FAILED_EFFECT_ID, otherReason)).phase, "unconfirmed");
  assert.equal((await recovery.submit(FAILED_EFFECT_ID, otherReason, { resend: true })).resendAvailable, false);
  assert.equal(calls.length, 1);
  assert.equal((await recovery.check(FAILED_EFFECT_ID)).resendAvailable, true);
  assert.equal((await recovery.submit(FAILED_EFFECT_ID, otherReason, { resend: true })).phase, "unconfirmed");
  assert.deepEqual(calls[1], calls[0]);
  assert.equal((await recovery.submit(FAILED_EFFECT_ID, otherReason, { resend: true })).resendAvailable, false);
  assert.equal((await recovery.check(FAILED_EFFECT_ID)).resendAvailable, true);
  const confirmed = await recovery.submit(FAILED_EFFECT_ID, otherReason, { resend: true });
  assert.equal(confirmed.phase, "confirmed");
  assert.equal(confirmed.latestStatus, null);
  assert.deepEqual(calls[2], calls[0]);
  failRead = false;
  assert.equal((await recovery.submit(FAILED_EFFECT_ID, otherReason)).phase, "confirmed");
  assert.equal(calls.length, 3);
  row = { status: "failed", attemptCount: 4 };
  assert.equal((await recovery.submit(FAILED_EFFECT_ID, otherReason)).phase, "confirmed");
  assert.equal(calls.length, 4);
  assert.notEqual(calls[3].requestId, calls[0].requestId);
  assert.equal(calls[3].reason, otherReason);
});

test("News recovery verifies the exact receipt and distinguishes rejection from an unconfirmed response", async () => {
  let response;
  const api = createNewsEventsApi({ fetchImpl: async () => response });
  const terms = { gameId: GAME_ID, effectId: FAILED_EFFECT_ID, reason: "I reviewed the failed bulletin.", requestId: "news-recover:test:12345678", expectedAttemptCount: 3 };
  const receipt = { recovery_outcome: "recovered", command_id: FAILED_EFFECT_ID, command_status: "pending",
    attempt_count: 3, recovered_at: "2026-08-07T02:45:00+00:00" };
  for (const outcome of [[], { ...receipt, command_id: COMPLETED_EFFECT_ID }, { ...receipt, recovered_at: null }, { ...receipt, command_status: "completed" }]) {
    response = jsonResponse({ data: { outcome } });
    await assert.rejects(api.recoverNewsPublication(terms), { code: "INVALID_RESPONSE", recoveryRejected: false });
  }
  response = jsonResponse({ error: { code: "world_transition_invalid" } }, { status: 409 });
  await assert.rejects(api.recoverNewsPublication(terms), { code: "CONFLICT", recoveryRejected: false });
  response = jsonResponse({ error: { code: "world_admin_operation_failed" } }, { status: 400 });
  await assert.rejects(api.recoverNewsPublication(terms), { code: "INVALID_REQUEST", recoveryRejected: false });
  response = jsonResponse({ error: { code: "staff_mfa_required" } }, { status: 403 });
  await assert.rejects(api.recoverNewsPublication(terms), { code: "MFA_REQUIRED", recoveryRejected: true });
  response = jsonResponse({ error: { code: "UPSTREAM_UNAVAILABLE" } }, { status: 503 });
  await assert.rejects(api.recoverNewsPublication(terms), { code: "SERVICE_UNAVAILABLE", recoveryRejected: false });
  response = jsonResponse({ data: { outcome: receipt } });
  assert.deepEqual(await api.recoverNewsPublication(terms), { status: "pending", attemptCount: 3, recoveredAt: receipt.recovered_at });
  response = jsonResponse({ data: { outcome: { ...receipt, recovery_outcome: "replayed", command_status: "completed" } } });
  assert.deepEqual(await api.recoverNewsPublication(terms), { status: "completed", attemptCount: 3, recoveredAt: receipt.recovered_at });
});

test("News recovery receipt distinguishes exact absence and verifies the stored original attempt", async () => {
  let response;
  const calls = [];
  const api = createNewsEventsApi({ fetchImpl: async (path, init) => { calls.push({ path, init }); return response; } });
  const requestId = `nrr_${"4".repeat(32)}`;
  const terms = { gameId: GAME_ID, effectId: FAILED_EFFECT_ID, requestId, expectedAttemptCount: 0 };
  const receipt = { command_id: FAILED_EFFECT_ID, command_status: "completed", attempt_count: 1,
    recovered_attempt_count: 0, recovered_at: "2026-08-07T02:45:00.123456+00:00" };
  response = jsonResponse({ data: { receipt: null } });
  assert.equal(await api.readNewsRecoveryReceipt(terms), null);
  assert.equal(calls[0].path, `/api/admin/games/${GAME_ID}/world/campaign/effects/${FAILED_EFFECT_ID}/recover?requestId=${requestId}`);
  assert.equal(calls[0].init.method, "GET");
  assert.equal(calls[0].init.body, undefined);
  assert.equal(calls[0].init.headers["Idempotency-Key"], undefined);
  for (const stored of [undefined, { ...receipt, recovered_attempt_count: null }, { ...receipt, recovered_attempt_count: 1 },
    { ...receipt, command_id: COMPLETED_EFFECT_ID }, { ...receipt, attempt_count: -1 }]) {
    response = jsonResponse({ data: { receipt: stored } });
    await assert.rejects(api.readNewsRecoveryReceipt(terms), { code: "INVALID_RESPONSE" });
  }
  response = jsonResponse({ data: { receipt } });
  assert.deepEqual(await api.readNewsRecoveryReceipt(terms), { status: "completed", attemptCount: 1, recoveredAt: receipt.recovered_at });
});

test("News recovery journal restores only same-class/actor marker and requires an exact reason to resend", async () => {
  const values = new Map();
  const storage = () => ({ getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key) });
  const staffId = PRIVATE_UUID;
  const journal = (actor = staffId, game = GAME_ID) => createNewsEventsRecoveryJournal({ staffId: actor, gameId: game, storage });
  const started = [];
  const reason = "Reviewed this class publication · 재시도 검토";
  const row = { status: "failed", attemptCount: 0 };
  const coordinator = () => createNewsEventsRecovery({
    journal: journal(), canOperate: () => true, effectFor: () => row, refresh: async () => row.status,
    readReceipt: async () => null,
    send: async (input) => { started.push(input); throw new Error("Acknowledgment not returned"); }, notify() {},
  });
  const before = coordinator();
  await before.restore();
  assert.equal((await before.submit(FAILED_EFFECT_ID, reason)).phase, "unconfirmed");
  assert.equal(started[0].expectedAttemptCount, 0);
  const saved = JSON.stringify([...values]);
  assert.ok(saved.includes(started[0].requestId));
  assert.equal(saved.includes(reason), false);
  assert.equal(saved.includes(staffId), false);
  assert.equal(saved.includes(GAME_ID), false);
  assert.deepEqual(await journal(GAME_ID).restore(), []);
  assert.deepEqual(await journal(staffId, PRIVATE_UUID).restore(), []);

  const after = coordinator();
  await after.restore();
  assert.equal(after.state(FAILED_EFFECT_ID).reason, undefined);
  assert.equal((await after.submit(FAILED_EFFECT_ID, reason, { resend: true })).resendAvailable, false);
  assert.equal((await after.check(FAILED_EFFECT_ID)).resendAvailable, true);
  assert.equal((await after.submit(FAILED_EFFECT_ID, "A different review reason.", { resend: true })).reasonMismatch, true);
  assert.equal(started.length, 1);
  assert.equal((await after.submit(FAILED_EFFECT_ID, reason, { resend: true })).phase, "unconfirmed");
  assert.deepEqual(started[1], started[0]);
});

test("News recovery treats an unknown count differently from zero and stops before an unverifiable saved marker", async () => {
  const effects = [
    newsEffect("failed", FAILED_EFFECT_ID, { attempt_count: 0 }),
    newsEffect("failed", COMPLETED_EFFECT_ID, { attempt_count: "0" }),
  ];
  const model = normalizeNewsEventsReadModel(batch({ effects })).model;
  assert.deepEqual(model.news.map((item) => item.attemptCount), [0, null]);
  const requests = [];
  const reason = "Reviewed this class publication attempt.";
  const recovery = createNewsEventsRecovery({
    journal: {
      restore: async () => [],
      record: async () => { throw new Error("Browser refused session storage"); },
    },
    canOperate: () => true,
    effectFor: () => model.news[0],
    send: async (input) => requests.push(input),
  });
  await recovery.restore();
  assert.equal((await recovery.submit(FAILED_EFFECT_ID, reason)).phase, "storage-unavailable");
  assert.deepEqual(requests, []);
});

test("News recovery keeps an unresolved request on hold after the recorded worker attempt changes", async () => {
  let row = { status: "failed", attemptCount: 3 };
  const sends = [];
  const recovery = createNewsEventsRecovery({
    canOperate: () => true,
    effectFor: () => row,
    refresh: async () => row.status,
    send: async (terms) => { sends.push(terms); throw new TypeError("Lost acknowledgment"); },
  });
  const reason = "Reviewed the publication attempt for this class.";
  await recovery.submit(FAILED_EFFECT_ID, reason);
  row = { status: "failed", attemptCount: 4 };
  const checked = await recovery.check(FAILED_EFFECT_ID);
  assert.equal(checked.phase, "unconfirmed");
  assert.equal(checked.latestStatus, "failed");
  assert.equal(checked.failureChanged, true);
  const skipped = await recovery.submit(FAILED_EFFECT_ID, reason, { resend: true });
  assert.equal(skipped.resendAvailable, false);
  assert.equal(sends.length, 1);
});

test("News recovery settlement updates an exact reopened drawer without letting a retired origin refresh or toast", async () => {
  const held = Promise.withResolvers();
  const refreshes = [], notices = [], subscribed = [];
  let current = true;
  const recovery = createNewsEventsRecovery({
    canOperate: () => true,
    effectFor: () => ({ status: "failed", attemptCount: 3 }),
    refresh: async (target) => refreshes.push(target),
    send: () => held.promise,
    notify: (notice) => notices.push(notice),
  });
  const pending = recovery.submit(FAILED_EFFECT_ID, "Reviewed the publication attempt for this class.", { originIsCurrent: () => current });
  current = false;
  const close = recovery.subscribe(FAILED_EFFECT_ID, ({ phase }) => subscribed.push(phase));
  held.resolve({ status: "pending", attemptCount: 3 });
  assert.equal((await pending).phase, "confirmed");
  assert.deepEqual(subscribed, ["confirmed"]);
  assert.deepEqual(refreshes, []);
  assert.deepEqual(notices, []);
  close();
});

test("News & Events API recovery posts only guarded terms and surfaces safe errors", async () => {
  const calls = [];
  const requestId = "news-recover:test:12345678";
  const api = createNewsEventsApi({
    fetchImpl: async (url, init) => {
      calls.push({ url, init });
      return jsonResponse({ code: "UPSTREAM_UNAVAILABLE", message: RAW_DIAGNOSTIC }, { status: 503 });
    },
  });

  await assert.rejects(
    api.recoverNewsPublication({
      gameId: GAME_ID,
      effectId: FAILED_EFFECT_ID,
      reason: "Reviewed recovery after worker outage.",
      requestId,
      expectedAttemptCount: 0,
    }),
    (error) => {
      assert.equal(isAdminErrorEnvelope(error), true);
      assert.equal(error.code, "SERVICE_UNAVAILABLE");
      assert.equal(JSON.stringify(error).includes(RAW_DIAGNOSTIC), false);
      return true;
    },
  );

  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, `/api/admin/games/${GAME_ID}/world/campaign/effects/${FAILED_EFFECT_ID}/recover`);
  assert.equal(calls[0].init.method, "POST");
  assert.equal(calls[0].init.headers["Idempotency-Key"], requestId);
  assert.deepEqual(JSON.parse(calls[0].init.body), {
    reason: "Reviewed recovery after worker outage.",
    requestId,
    expectedAttemptCount: 0,
  });
});
