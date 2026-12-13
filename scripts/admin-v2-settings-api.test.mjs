import assert from "node:assert/strict";
import test from "node:test";

import { createSettingsApi } from "../admin/v2/src/routes/settings/SettingsApi.js";
import {
  createSettingsController,
  normalizeSettingsReadModel,
  validateSettingsDraft,
} from "../admin/v2/src/routes/settings/SettingsController.js";
import { getAdminNavigationRoute } from "../admin/v2/src/core/navigation-registry.js";

const GAME_ID = "10000000-0000-4000-8000-000000000001";
const PRIVATE_ID = "20000000-0000-4000-8000-000000000002";
const KEY = "admin.settings.save.30000000-0000-4000-8000-000000000003.1";

function jsonResponse(payload, init = {}) {
  return new Response(JSON.stringify(payload), {
    status: init.status || 200,
    headers: { "content-type": "application/json", ...(init.headers || {}) },
  });
}

function readPayload(overrides = {}) {
  return {
    data: {
      difficultyBasePreset: "moderate",
      priceMultiplier: 1,
      incomeMultiplier: 1.1,
      shockFrequency: 0.9,
      shockSeverity: 1.2,
      recoverySupport: 1,
      tradeMultiplier: 1,
      attendanceWindow: {
        timezone: "Asia/Seoul",
        presentRewardAmount: 5,
        lateRewardAmount: 2,
        currencyMode: "player_country",
        applyDifficultyIncomeModifier: true,
        currencyCode: "ECO",
        serverCredential: "never-render-this",
        ownerSessionId: PRIVATE_ID,
      },
      configLastSaved: "2026-08-07T07:30:00.000Z",
      internalOwnerId: PRIVATE_ID,
      ...overrides,
    },
  };
}

function validDraft() {
  return {
    difficultyPreset: "moderate",
    difficultyBase: {
      difficultyPreset: "moderate",
      priceMultiplier: 1,
      incomeMultiplier: 1.1,
      shockFrequency: 0.9,
      shockSeverity: 1.2,
      recoverySupport: 1,
      tradeMultiplier: 1,
    },
    priceMultiplier: 1,
    incomeMultiplier: 1.1,
    shockFrequency: 0.9,
    shockSeverity: 1.2,
    recoverySupport: 1,
    tradeMultiplier: 1,
    attendanceWindowBase: {
      preservedServerField: "keep",
      timezone: "Asia/Seoul",
      currencyMode: "player_country",
      applyDifficultyIncomeModifier: true,
      currencyCode: "ECO",
    },
    attendanceWindow: {
      presentRewardAmount: 5,
      lateRewardAmount: 2,
    },
  };
}

test("Settings is the native V2 route with settings.manage authority", () => {
  const route = getAdminNavigationRoute("settings");
  assert.equal(route.migration, "v2");
  assert.deepEqual(route.permission.allOf, ["settings.manage"]);
  assert.equal(route.legacyDestination, null);
});

test("Settings API uses exact authoritative read and idempotent PATCH contracts", async () => {
  const calls = [];
  const api = createSettingsApi({
    fetchImpl: async (url, init) => {
      calls.push({ url, init });
      if (init.method === "PATCH") {
        return jsonResponse({ ok: true, settings: { difficultyPreset: "moderate" } });
      }
      return jsonResponse(readPayload());
    },
    timeoutMs: 1_000,
  });

  await api.readSettings({ gameId: GAME_ID });
  const canonicalSettings = validateSettingsDraft(validDraft()).settings;
  await api.updateSettings({ gameId: GAME_ID, settings: canonicalSettings, idempotencyKey: KEY });

  assert.equal(calls[0].url, `/api/admin/games/${GAME_ID}/settings`);
  assert.equal(calls[0].init.method, "GET");
  assert.equal(calls[1].url, `/api/admin/games/${GAME_ID}/settings`);
  assert.equal(calls[1].init.method, "PATCH");
  assert.equal(calls[1].init.headers["Idempotency-Key"], KEY);
  assert.equal(calls[1].init.credentials, "include");
  assert.equal("Authorization" in calls[1].init.headers, false);
  const body = JSON.parse(calls[1].init.body);
  assert.deepEqual(Object.keys(body), ["settings"]);
  assert.equal(body.settings.attendanceWindow.preservedServerField, "keep");
  assert.equal(body.settings.difficultyBase, undefined);
  assert.equal(body.settings.attendanceWindowBase, undefined);
});

test("Settings model exposes only supported presentation fields and no private IDs", () => {
  const model = normalizeSettingsReadModel(readPayload());
  assert.equal(model.difficultyPreset, "moderate");
  assert.equal(model.attendanceWindow.timezone, "Asia/Seoul");
  assert.equal(model.attendanceWindow.currencyMode, "player_country");
  assert.equal(JSON.stringify(model).includes(PRIVATE_ID), false);
  assert.equal(JSON.stringify(model).includes("never-render-this"), false);
  assert.equal(/secret|service_role|environment|credential/i.test(JSON.stringify(model)), false);
});

test("Settings model bounds long presentation values while preserving safe Unicode", () => {
  const model = normalizeSettingsReadModel(readPayload({
    configLastSaved: "x".repeat(500),
    attendanceWindow: {
      timezone: "Asia/Seoul",
      presentRewardAmount: 5,
      lateRewardAmount: 2,
      currencyMode: "player_country",
      applyDifficultyIncomeModifier: true,
      currencyCode: "ECO",
      safeNote: "설정".repeat(40),
      oversizedNote: "x".repeat(600),
    },
  }));
  assert.equal(model.configLastSaved.length, 80);
  assert.match(model.attendanceWindow.safeNote, /설정/);
  assert.equal(model.attendanceWindow.oversizedNote, undefined);
});

test("Settings validation enforces authoritative modifier and attendance boundaries", () => {
  const valid = validateSettingsDraft(validDraft());
  assert.equal(valid.ok, true);
  assert.equal(valid.settings.attendanceWindow.preservedServerField, "keep");
  assert.equal(valid.settings.attendanceWindow.currencyMode, "player_country");
  assert.equal(valid.settings.attendanceWindow.applyDifficultyIncomeModifier, true);
  assert.equal(valid.settings.difficultyPreset, undefined);
  assert.equal(valid.settings.priceMultiplier, undefined);

  const presetChange = validateSettingsDraft({ ...validDraft(), difficultyPreset: "hard" });
  assert.equal(presetChange.settings.difficultyPreset, "hard");
  assert.equal(presetChange.settings.priceMultiplier, undefined);

  const customChange = validateSettingsDraft({ ...validDraft(), priceMultiplier: 1.25 });
  assert.equal(customChange.settings.difficultyPreset, undefined);
  assert.equal(customChange.settings.priceMultiplier, 1.25);
  assert.equal(customChange.settings.incomeMultiplier, 1.1);

  const invalidPreset = validateSettingsDraft({ ...validDraft(), difficultyPreset: "invented-preset" });
  assert.equal(invalidPreset.ok, false);
  assert.equal(invalidPreset.errors.some(({ field }) => field === "difficultyPreset"), true);

  const invalid = validateSettingsDraft({
    ...validDraft(),
    priceMultiplier: 2.1,
    shockSeverity: 0.49,
    attendanceWindow: {
      ...validDraft().attendanceWindow,
      presentRewardAmount: -1,
      lateRewardAmount: 1000.01,
    },
  });
  assert.equal(invalid.ok, false);
  assert.deepEqual(new Set(invalid.errors.map(({ field }) => field)), new Set([
    "priceMultiplier",
    "shockSeverity",
    "presentRewardAmount",
    "lateRewardAmount",
  ]));
});

test("Settings re-arms its first load and ignores the retired response", async () => {
  const retired = Promise.withResolvers();
  const requests = [];
  const api = createSettingsApi({
    fetchImpl: (_url, { signal }) => {
      requests.push(signal);
      return requests.length === 1 ? retired.promise : jsonResponse(readPayload({ priceMultiplier: 1.2 }));
    },
  });
  const controller = createSettingsController({
    api, selectedGameId: GAME_ID, hasPermission: (permission) => permission === "settings.manage",
  });

  const firstLoad = controller.load();
  controller.deactivate();
  assert.ok(requests[0].aborted);
  const returnEntry = controller.getState();
  const reopened = returnEntry.requestVersion === 0 ? await controller.load() : null;
  retired.resolve(jsonResponse(readPayload({ priceMultiplier: 1.5 })));
  await firstLoad;
  assert.equal(returnEntry.requestVersion, 0);
  assert.equal(requests.length, 2);
  assert.equal(reopened.status, "ready");
  assert.equal(controller.getState(), reopened);
  controller.destroy();
});

test("Settings keeps the last confirmed view when a canceled refresh rejects", async () => {
  const retired = Promise.withResolvers();
  let requests = 0;
  const api = createSettingsApi({
    fetchImpl: () => ++requests === 1 ? jsonResponse(readPayload()) : retired.promise,
  });
  const controller = createSettingsController({
    api, selectedGameId: GAME_ID, hasPermission: (permission) => permission === "settings.manage",
  });
  const confirmed = await controller.load();
  const refresh = controller.load();
  controller.deactivate();
  retired.resolve(jsonResponse({}, { status: 503 }));
  await refresh;
  assert.equal(controller.getState().status, "ready");
  assert.equal(controller.getState().data, confirmed.data);
  assert.equal(controller.getState().updatedAt, confirmed.updatedAt);
  controller.destroy();
});

test("Settings controller fails closed on permission and retains idempotency across retryable failure", async () => {
  let allowed = false;
  let readCount = 0;
  const keys = [];
  let mutationCount = 0;
  const api = {
    async readSettings() { readCount += 1; return readPayload(); },
    cancelSettingsRequest() {},
    async updateSettings(input) {
      keys.push(input.idempotencyKey);
      mutationCount += 1;
      if (mutationCount === 1) {
        const error = new Error("retryable");
        error.code = "SERVICE_UNAVAILABLE";
        error.status = 503;
        error.retryable = true;
        throw error;
      }
      return { ok: true, settings: { difficultyPreset: "moderate" } };
    },
  };
  const controller = createSettingsController({
    api,
    selectedGameId: GAME_ID,
    hasPermission: () => allowed,
    onChange() {},
    notify() {},
    cryptoObject: { randomUUID: () => "30000000-0000-4000-8000-000000000003" },
  });

  await controller.load();
  assert.equal(readCount, 0);
  const denied = await controller.save(validDraft());
  assert.equal(denied.ok, false);

  allowed = true;
  await controller.load();
  assert.equal(controller.getState().status, "ready");
  const first = await controller.save(validDraft());
  const second = await controller.save(validDraft());
  assert.equal(first.ok, false);
  assert.equal(second.ok, true);
  assert.equal(keys[0], keys[1]);
  controller.destroy();
});

test("Settings controller preserves last confirmed values as stale when refresh fails", async () => {
  let fail = false;
  const api = {
    async readSettings() {
      if (fail) {
        const error = new Error("upstream");
        error.code = "SERVICE_UNAVAILABLE";
        error.status = 503;
        error.retryable = true;
        throw error;
      }
      return readPayload();
    },
    cancelSettingsRequest() {},
    async updateSettings() { return { ok: true, settings: {} }; },
  };
  const controller = createSettingsController({
    api,
    selectedGameId: GAME_ID,
    hasPermission: () => true,
  });
  await controller.load();
  fail = true;
  await controller.load();
  assert.equal(controller.getState().status, "stale");
  assert.equal(controller.getState().data.difficultyPreset, "moderate");
  const blocked = await controller.save(validDraft());
  assert.equal(blocked.ok, false);
  assert.equal(blocked.error.code, "CONFLICT");
  controller.destroy();
});

test("Settings retains verified save values across failed readback and retires them on a valid class read", async () => {
  for (const replayed of [false, true]) {
    const readback = Promise.withResolvers();
    const failed = Promise.withResolvers();
    const before = readPayload({
      attendanceWindow: { timezone: "Asia/Seoul", presentRewardAmount: replayed ? 12 : 5, lateRewardAmount: 3, lateCutoff: "09:15" },
      configLastSaved: replayed ? "2026-08-07T07:36:00.000Z" : "2026-08-07T07:30:00.123456Z",
    });
    const receivedAt = "2026-08-07T16:30:00.123457+09:00";
    const receipt = {
      ok: true, replayed,
      settings: {
        difficultyPreset: "moderate", updatedAt: receivedAt,
        attendanceWindow: { presentRewardAmount: 8, lateCutoff: "", lateRewardAmount: null, ownerSessionId: PRIVATE_ID },
      },
      difficultyPolicy: { difficulty_preset: "custom", price_modifier: "1.35", income_modifier: "", updated_at: "2026-08-07T07:30:00.123456Z" },
    };
    const notifications = [];
    const requests = [];
    const api = createSettingsApi({ fetchImpl: async (_url, { method }) => {
      requests.push(method);
      if (method === "PATCH") return jsonResponse(receipt);
      if (requests.length === 1) return jsonResponse(before);
      if (requests.length === 3) return readback.promise;
      if (requests.length === 4) return jsonResponse({ data: {} });
      return jsonResponse(readPayload({
        attendanceWindow: { timezone: "UTC", presentRewardAmount: 9, lateRewardAmount: 4 },
        configLastSaved: "2026-08-07T07:30:00.123456Z",
      }));
    } });
    const controller = createSettingsController({
      api, selectedGameId: GAME_ID, hasPermission: () => true,
      notify: (notice) => notifications.push(notice.title),
      onChange: (state) => { if (state.status === "stale") failed.resolve(); },
    });
    try {
      await controller.load();
      const draft = validDraft();
      draft.attendanceWindow.presentRewardAmount = 8;
      assert.equal((await controller.save(draft)).ok, true);
      assert.equal(controller.getState().status, "refreshing");
      assert.equal((await controller.save(draft)).error.code, "CONFLICT");
      readback.resolve(jsonResponse({ error: { code: "UPSTREAM_UNAVAILABLE" } }, { status: 503 }));
      await failed.promise;
      const stale = controller.getState();
      assert.equal(stale.status, "stale");
      assert.equal(stale.data.attendanceWindow.presentRewardAmount, replayed ? 12 : 8);
      assert.equal(stale.data.attendanceWindow.lateRewardAmount, 3);
      assert.equal(stale.data.attendanceWindow.lateCutoff, replayed ? "09:15" : "");
      assert.equal(stale.data.priceMultiplier, replayed ? 1 : 1.35);
      assert.equal(stale.data.incomeMultiplier, 1.1);
      assert.equal(stale.data.difficultyPreset, replayed ? "moderate" : "custom");
      assert.equal(stale.data.configLastSaved, replayed ? before.data.configLastSaved : receivedAt);
      assert.equal(JSON.stringify(stale.data).includes(PRIVATE_ID), false);
      assert.deepEqual(notifications, [replayed ? "Earlier settings save confirmed" : "Settings saved"]);
      const malformed = await controller.load();
      assert.equal(malformed.status, "stale");
      assert.equal(malformed.data, stale.data);
      assert.equal((await controller.save(draft)).error.code, "CONFLICT");
      const renewed = await controller.load();
      assert.equal(renewed.status, "ready");
      assert.equal(renewed.data.attendanceWindow.presentRewardAmount, 9);
      assert.equal(renewed.data.configLastSaved, replayed ? before.data.configLastSaved : receivedAt);
      assert.deepEqual(requests, ["GET", "PATCH", "GET", "GET", "GET"]);
    } finally {
      controller.destroy();
    }
  }
});

test("A held Settings readback cannot retire the acknowledged class values after navigation", async () => {
  const held = Promise.withResolvers();
  let reads = 0;
  const api = createSettingsApi({ fetchImpl: async (_url, { method }) => {
    if (method === "PATCH") return jsonResponse({
      ok: true, replayed: false,
      settings: { attendanceWindow: { presentRewardAmount: 8 }, updatedAt: "2026-08-07T07:35:00.123456Z" },
    });
    reads += 1;
    if (reads === 1) return jsonResponse(readPayload());
    if (reads === 2) return held.promise;
    return jsonResponse(readPayload({ attendanceWindow: { presentRewardAmount: 9 } }));
  } });
  const controller = createSettingsController({ api, selectedGameId: GAME_ID, hasPermission: () => true });
  try {
    await controller.load();
    assert.equal((await controller.save(validDraft())).ok, true);
    assert.equal(controller.getState().status, "refreshing");
    controller.deactivate();
    assert.equal(controller.getState().status, "stale");
    assert.equal(controller.getState().data.attendanceWindow.presentRewardAmount, 8);
    await controller.load();
    assert.equal(controller.getState().data.attendanceWindow.presentRewardAmount, 9);
    held.resolve(jsonResponse(readPayload({ attendanceWindow: { presentRewardAmount: 5 } })));
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(controller.getState().status, "ready");
    assert.equal(controller.getState().data.attendanceWindow.presentRewardAmount, 9);
  } finally {
    held.resolve(jsonResponse(readPayload()));
    controller.destroy();
  }
});


test("Settings serializes all saves and blocks refresh or game switch until settlement", async () => {
  let finish;
  let reads = 0;
  let writes = 0;
  const controller = createSettingsController({
    selectedGameId: GAME_ID,
    hasPermission: () => true,
    cryptoObject: { randomUUID: () => "30000000-0000-4000-8000-000000000003" },
    api: {
      async readSettings() { reads += 1; return readPayload(); },
      updateSettings() { writes += 1; return new Promise((resolve) => { finish = resolve; }); },
    },
  });
  await controller.load();
  const saving = controller.save(validDraft());
  assert.equal(controller.isSaving(), true);
  assert.equal(controller.canDiscardChanges(), false);
  await controller.load();
  assert.equal(reads, 1);
  const duplicate = await controller.save(validDraft());
  const competing = await controller.save({ ...validDraft(), priceMultiplier: 1.5 });
  assert.equal(duplicate.busy, true);
  assert.equal(competing.busy, true);
  assert.equal(writes, 1);
  finish({ ok: true });
  assert.equal((await saving).ok, true);
  assert.equal(controller.isSaving(), false);
  assert.equal(reads, 2);
  assert.equal(controller.canDiscardChanges(), true);
  controller.destroy();
});

test("Settings does not publish a late save result after its controller is destroyed", async () => {
  for (const fail of [false, true]) {
    let finish;
    const notices = [];
    const controller = createSettingsController({
      selectedGameId: GAME_ID,
      hasPermission: () => true,
      notify: (notice) => notices.push(notice),
      cryptoObject: { randomUUID: () => "30000000-0000-4000-8000-000000000003" },
      api: {
        async readSettings() { return readPayload(); },
        updateSettings() { return new Promise((resolve, reject) => { finish = fail ? reject : resolve; }); },
      },
    });
    await controller.load();
    const saving = controller.save(validDraft());
    controller.destroy();
    finish(fail ? new Error("late failure") : { ok: true });
    await saving;
    assert.deepEqual(notices, []);
  }
});

test("Attendance timing changes preserve unrelated authoritative settings", () => {
  const draft = validDraft();
  draft.attendanceWindowBase.lateCutoff = "09:15";
  Object.assign(draft.attendanceWindow, { timezone: " America/New_York ", lateCutoff: "10:30" });
  const result = validateSettingsDraft(draft);
  assert.equal(result.ok, true);
  assert.equal(result.settings.attendanceWindow.timezone, "America/New_York");
  assert.equal(result.settings.attendanceWindow.lateCutoff, "10:30");
  assert.equal(result.settings.attendanceWindow.preservedServerField, "keep");
  assert.equal(draft.attendanceWindowBase.lateCutoff, "09:15");
});

test("Attendance timing validates server-compatible 24-hour boundaries and optional removal", () => {
  for (const lateCutoff of ["", "00:00", "0:00", "09:15", "23:59"]) {
    const draft = validDraft();
    Object.assign(draft.attendanceWindow, { timezone: "UTC", lateCutoff });
    const result = validateSettingsDraft(draft);
    assert.equal(result.ok, true, lateCutoff);
    assert.equal(result.settings.attendanceWindow.lateCutoff, lateCutoff);
  }
  for (const lateCutoff of ["24:00", "12:60", "9:5", "09:15:00", "noon"]) {
    const draft = validDraft();
    draft.attendanceWindow.lateCutoff = lateCutoff;
    assert.equal(validateSettingsDraft(draft).errors.some(({ field }) => field === "lateCutoff"), true, lateCutoff);
  }
});

test("Attendance timing rejects empty and invalid zones without falling back to device time", () => {
  for (const timezone of ["", "   ", "Not/A_Zone", "x".repeat(65)]) {
    const draft = validDraft();
    draft.attendanceWindow.timezone = timezone;
    assert.equal(validateSettingsDraft(draft).errors.some(({ field }) => field === "timezone"), true);
  }
  const draft = validDraft();
  draft.attendanceWindowBase.lateCutoff = "09:15";
  const result = validateSettingsDraft(draft);
  assert.equal(result.settings.attendanceWindow.timezone, "Asia/Seoul");
  assert.equal(result.settings.attendanceWindow.lateCutoff, "09:15");
});
