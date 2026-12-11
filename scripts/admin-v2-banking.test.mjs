import assert from "node:assert/strict";
import test from "node:test";
import "./admin-v2-banking-route.test.mjs";

import { createBankingApiClient } from "../admin/v2/src/routes/banking/BankingApi.js";
import { createBankingCorrectionJournal } from "../admin/v2/src/routes/banking/BankingCorrectionJournal.js";
import { ledgerAmountSortValue, ledgerPostedAt } from "../admin/v2/src/routes/banking/BankingLedgerValues.js";
import { createBankingRestoredCorrections } from "../admin/v2/src/routes/banking/BankingRestoredCorrections.js";
import { correctionBalanceDetail, displayLedgerAmount, displayPostedBalance } from "../admin/v2/src/routes/banking/BankingViewHelpers.js";
import {
  createBankingController,
  normalizeBankingHistory,
  normalizeBankingReadModel,
} from "../admin/v2/src/routes/banking/BankingController.js";

const GAME_ID = "10000000-0000-4000-8000-000000000001";
const PLAYER_ID = "20000000-0000-4000-8000-000000000002";
const OTHER_ID = "30000000-0000-4000-8000-000000000003";

function jsonResponse(payload, init = {}) {
  return new Response(JSON.stringify(payload), {
    status: init.status || 200,
    headers: {
      "content-type": "application/json; charset=utf-8",
      ...(init.headers || {}),
    },
  });
}

function adjustmentReceipt({ amount, accountType, currencyCode }, outcome = "applied") {
  return { data: {
    adjusted: true, outcome, amount, accountType, currencyCode,
    ledger: { outcome, accountType, currencyCode, balance: 5, createdAt: "2026-12-11T08:00:00.345678+09:00" },
  } };
}

test("Banking journal restores opaque markers only for the same staff and class", async () => {
  const stored = new Map();
  const storage = () => ({
    getItem: (key) => stored.get(key) ?? null,
    setItem: (key, value) => stored.set(key, value),
    removeItem: (key) => stored.delete(key),
  });
  const options = { staffId: OTHER_ID, gameId: GAME_ID, storage };
  const target = { playerId: PLAYER_ID, accountKey: "checking:HWC" };
  const roster = [{ resourceId: PLAYER_ID, accounts: [{ key: target.accountKey }] }];
  const marker = await createBankingCorrectionJournal(options).record(target);
  assert.match(marker, /^bcr2_[0-9a-f]{32}$/);
  assert.equal(stored.size, 1);
  const [key, value] = [...stored][0];
  const [entry] = JSON.parse(value);
  assert.deepEqual(Object.keys(entry), ["marker", "tag"]);
  assert.match(entry.tag, /^[0-9a-f]{64}$/);
  for (const raw of [OTHER_ID, GAME_ID, PLAYER_ID, target.accountKey]) assert.equal((key + value).includes(raw), false);
  const reloaded = createBankingCorrectionJournal(options);
  assert.deepEqual(await reloaded.restore(roster), [{ marker, target }]);
  assert.deepEqual(await reloaded.restore([]), [{ marker, target: null }]);
  assert.deepEqual(await reloaded.restore([...roster, ...roster]), [{ marker, target: null }]);
  assert.deepEqual(await createBankingCorrectionJournal({ ...options, staffId: PLAYER_ID }).restore(roster), []);
  assert.deepEqual(await createBankingCorrectionJournal({ ...options, gameId: PLAYER_ID }).restore(roster), []);
  await assert.rejects(reloaded.record(target));
  const legacyMarker = marker.replace(/^bcr2_/u, "bcr_");
  stored.set(key, JSON.stringify([{ ...entry, marker: legacyMarker }]));
  assert.deepEqual(await reloaded.restore(roster), [{ marker: legacyMarker, target }]);
  reloaded.retire(legacyMarker);
  reloaded.retire(marker);
  assert.equal(stored.size, 0);
  assert.deepEqual(await reloaded.restore(roster), []);
  const blockedStorage = createBankingCorrectionJournal({ ...options, storage: () => ({
    getItem: () => null, setItem() {},
  }) });
  await assert.rejects(blockedStorage.record(target), /marker was not saved/);
});

test("Banking restored correction adapter uses exact read-only scope and requires matching receipt terms", async () => {
  const requests = [];
  let data = { status: "unconfirmed", reason: "private detail" };
  const api = createBankingApiClient({
    fetchImpl: async (path, options) => {
      requests.push({ path, options });
      return jsonResponse({ data });
    },
  });
  const marker = "bcr_0123456789abcdef0123456789abcdef";
  const args = { gameId: GAME_ID, playerId: PLAYER_ID, marker, accountType: "checking", currencyCode: "HWC" };
  assert.deepEqual(await api.readBankingCorrection(args), { status: "unconfirmed" });
  data = {
    status: "confirmed", accountType: "checking", currencyCode: "HWC",
    amountDecimal: "-0.010000000000000000", postedAt: "2026-12-11T08:00:00.345678+09:00",
  };
  assert.deepEqual(await api.readBankingCorrection(args), {
    status: "confirmed", amountDecimal: data.amountDecimal, postedAt: "2026-12-10T23:00:00.345678Z",
  });
  await assert.rejects(api.readBankingCorrection({ ...args, currencyCode: "LOC" }), { code: "INVALID_RESPONSE" });
  data.amountDecimal = 0.01;
  await assert.rejects(api.readBankingCorrection(args), { code: "INVALID_RESPONSE" });
  await assert.rejects(api.readBankingCorrection({ ...args, marker: PLAYER_ID }), { code: "INVALID_REQUEST" });
  assert.equal(requests.length, 4);
  for (const { path, options } of requests) {
    assert.ok(path.endsWith(`/games/${GAME_ID}/banking/players/${PLAYER_ID}/ledger-adjustments/${marker}`));
    assert.equal(options.method, "GET");
    assert.equal(Object.hasOwn(options, "body"), false);
    assert.equal(Object.hasOwn(options.headers, "Idempotency-Key"), false);
  }
});

test("Banking cancellation requires a v2 marker and a matching scoped terminal receipt", async () => {
  const requests = [];
  let data = { status: "cancelled", accountType: "checking", currencyCode: "HWC" };
  const api = createBankingApiClient({
    fetchImpl: async (path, options) => {
      requests.push({ path, options });
      return jsonResponse({ data });
    },
  });
  const marker = "bcr2_0123456789abcdef0123456789abcdef";
  const args = { gameId: GAME_ID, playerId: PLAYER_ID, marker, accountType: "checking", currencyCode: "HWC" };
  await assert.rejects(api.cancelBankingCorrection({ ...args, marker: marker.replace(/^bcr2_/u, "bcr_") }), { code: "INVALID_REQUEST" });
  assert.deepEqual(await api.cancelBankingCorrection(args), { status: "cancelled" });
  const [{ path, options }] = requests;
  assert.ok(path.endsWith(`/games/${GAME_ID}/banking/players/${PLAYER_ID}/ledger-adjustments/${marker}/cancel`));
  assert.equal(options.method, "POST");
  assert.equal(options.headers["Idempotency-Key"], marker);
  assert.deepEqual(JSON.parse(options.body), { accountType: "checking", currencyCode: "HWC" });
  assert.deepEqual(await api.readBankingCorrection(args), { status: "cancelled" });
  await assert.rejects(api.readBankingCorrection({ ...args, marker: marker.replace(/^bcr2_/u, "bcr_") }), { code: "INVALID_RESPONSE" });
  await assert.rejects(api.cancelBankingCorrection({ ...args, accountType: "savings" }), { code: "INVALID_RESPONSE" });
  data = { status: "unconfirmed" };
  assert.deepEqual(await api.cancelBankingCorrection(args), { status: "unconfirmed" });
  data = { status: "confirmed", accountType: "checking", currencyCode: "HWC", amountDecimal: "-0.01", postedAt: "2026-12-11T08:00:00.345678+09:00" };
  assert.deepEqual(await api.cancelBankingCorrection(args), {
    status: "confirmed", amountDecimal: "-0.01", postedAt: "2026-12-10T23:00:00.345678Z",
  });
});

test("Banking keeps legacy restored corrections available for status checks without offering cancellation", async () => {
  const target = { playerId: PLAYER_ID, accountKey: "checking:HWC" };
  const marker = "bcr_0123456789abcdef0123456789abcdef";
  const recovery = createBankingRestoredCorrections({
    journal: { restore: async () => [{ marker, target }] },
    canRead: () => true,
    resolveTarget: () => ({ player: { displayName: "Synthetic student" }, account: { accountType: "checking", currencyCode: "HWC" } }),
  });
  await recovery.restore([], () => true);
  const [[, record]] = recovery.entries();
  assert.equal(typeof record.onCheck, "function");
  assert.equal(record.onCancel, null);
  assert.equal(recovery.blocked(target), true);
});

function player({
  id = PLAYER_ID,
  displayName = "김민준 학생",
  status = "active",
  balances = [],
} = {}) {
  return {
    id,
    displayName,
    rosterLabel: "Y10-A-01",
    countryName: "Hanmin",
    status,
    balances,
  };
}

test("Banking accepts only Checking and Savings and preserves authoritative local currencies", () => {
  const model = normalizeBankingReadModel({
    data: {
      players: [
        player({
          balances: [
            { accountType: "cash", balance: 900, currencyCode: "HWC", updatedAt: "2026-08-07T01:00:00Z" },
            { accountType: "checking", balance: 0, currencyCode: "HWC", updatedAt: "2026-08-07T02:00:00Z" },
            { accountType: "savings", balance: 1_250.5, currencyCode: "HWC" },
            { accountType: "credit", balance: 99_999, currencyCode: "ECO" },
          ],
        }),
        player({
          id: OTHER_ID,
          displayName: "박서연 학생",
          balances: [
            { accountType: "checking", balance: 150_000, currencyCode: "KRW" },
            { accountType: "savings", balance: 300_000, currencyCode: "KRW" },
          ],
        }),
      ],
    },
  });

  assert.equal(model.isEmpty, false);
  assert.deepEqual(model.currencies, ["HWC", "KRW"]);
  assert.equal(model.players[0].displayName, "김민준 학생");
  assert.equal(model.players[0].checking[0].balance, 0, "non-canonical account rows must not replace Checking");
  assert.equal(model.players[0].savings[0].balance, 1_250.5);
  assert.deepEqual(model.players[0].accounts.map((account) => account.accountType), ["checking", "savings"]);
  assert.equal(model.players[0].accounts.some((account) => account.currencyCode === "ECO"), false);
  assert.equal(model.players[1].checking[0].currencyCode, "KRW");
  assert.equal(model.players[1].savings[0].currencyCode, "KRW");
  assert.equal(model.summary.checkingAccountCount, 2);
  assert.equal(model.summary.savingsAccountCount, 2);
  assert.equal(Object.hasOwn(model.summary, "totalBalance"), false, "multi-currency balances must not be cross-summed");
});

test("Banking preserves zero balances, Unicode names, and large rosters", () => {
  const players = Array.from({ length: 1_500 }, (_unused, index) => ({
    id: `${String(index + 1).padStart(8, "0")}-0000-4000-8000-000000000001`,
    displayName: index === 0
      ? "아주 긴 한국어 플레이어 이름 가나다라마바 사아자차카타파하"
      : `Player ${index + 1}`,
    status: "active",
    balances: [
      { accountType: "checking", balance: index, currencyCode: "LOC" },
      { accountType: "savings", balance: 0, currencyCode: "LOC" },
    ],
  }));
  const model = normalizeBankingReadModel({ data: { players } });

  assert.equal(model.players.length, 1_500);
  assert.equal(model.players[0].checking[0].balance, 0);
  assert.equal(model.players[0].savings[0].balance, 0);
  assert.match(model.players[0].displayName, /한국어/);
  assert.equal(model.summary.checkingAccountCount, 1_500);
  assert.equal(model.summary.savingsAccountCount, 1_500);
});

test("Banking keeps optional exact posted amounts and distinguishes malformed data from zero", () => {
  const postedBalanceDecimal = "999999999999999.012345678901234568";
  const model = normalizeBankingReadModel({ data: { players: [player({ balances: [
    { accountType: "checking", currencyCode: "HWC", balance: Number(postedBalanceDecimal), postedBalanceDecimal },
    { accountType: "savings", currencyCode: "HWC", balance: 0, postedBalanceDecimal: "0.000000000000000000" },
    { accountType: "checking", currencyCode: "USD", balance: 0, postedBalanceDecimal: "malformed" },
    { accountType: "savings", currencyCode: "USD", balance: 12.5 },
    { accountType: "savings", currencyCode: "EUR", balance: 9, postedBalanceDecimal: "-9007199254740993.50" },
  ] })] } });
  const { checking, savings } = model.players[0];
  assert.equal(checking[0].balance, Number(postedBalanceDecimal));
  assert.equal(checking[0].postedBalanceDecimal, postedBalanceDecimal);
  assert.equal(displayPostedBalance(checking[0]), "999,999,999,999,999.012345678901234568 HWC");
  assert.equal(displayPostedBalance(checking[1]), "USD · Unavailable");
  assert.equal(displayPostedBalance(savings[0]), "−9,007,199,254,740,993.5 EUR");
  assert.equal(displayPostedBalance(savings[1]), "0 HWC");
  assert.equal(displayPostedBalance(savings[2]), "12.5 USD");
  assert.equal(correctionBalanceDetail(checking[0], 0.01), "Current posted balance 999,999,999,999,999.012345678901234568 HWC");
  assert.equal(correctionBalanceDetail(checking[1], 0.01), "");
  assert.equal(correctionBalanceDetail(savings[0], 0.01), "−9,007,199,254,740,993.5 EUR → −9,007,199,254,740,993.49 EUR");
  assert.equal(correctionBalanceDetail(savings[1], -0.01), "0 HWC → −0.01 HWC");
});

test("Banking handles zero-player and unprovisioned-account datasets", () => {
  const empty = normalizeBankingReadModel({ data: { players: [] } });
  assert.equal(empty.isEmpty, true);
  assert.equal(empty.summary.playerCount, 0);

  const unprovisioned = normalizeBankingReadModel({ data: { players: [player()] } });
  assert.equal(unprovisioned.isEmpty, false);
  assert.deepEqual(unprovisioned.players[0].accounts, []);
  assert.equal(unprovisioned.summary.playersWithAccounts, 0);
});

test("Banking suppresses UUID-shaped display text while retaining internal request identity", () => {
  const model = normalizeBankingReadModel({
    data: {
      players: [player({ displayName: `Student ${OTHER_ID}` })],
    },
  });
  assert.equal(model.players[0].displayName, "Unnamed player");
  assert.equal(model.players[0].resourceId, PLAYER_ID, "resource identity remains internal for BFF requests");
  assert.doesNotMatch(model.players[0].rowKey, /[0-9a-f]{8}-[0-9a-f]{4}/i);
});

test("Banking history presents posted Checking/Savings transfers without inventing a transfer mutation", () => {
  const history = normalizeBankingHistory({
    data: {
      ledgerEntries: [
        {
          id: OTHER_ID,
          player_id: PLAYER_ID,
          account_type: "checking",
          amount: -25,
          currency_code: "HWC",
          entry_type: "debit",
          source_domain: "banking",
          source_action: "savings_transfer",
          source_id: OTHER_ID,
          created_at: "2026-08-07T03:00:00Z",
        },
        {
          account_type: "savings",
          amount: 25,
          currency_code: "HWC",
          entry_type: "credit",
          source_domain: "banking",
          source_action: "savings_transfer",
          created_at: "2026-08-07T03:00:00Z",
        },
        {
          account_type: "checking",
          amount: 10,
          currency_code: "HWC",
          entry_type: "credit",
          source_domain: "players",
          source_action: "staff_player_balance_adjustment",
          created_at: "2026-08-07T04:00:00Z",
        },
        {
          account_type: "cash",
          amount: 999,
          currency_code: "HWC",
          entry_type: "credit",
          source_domain: "legacy",
          source_action: "legacy_balance",
        },
        {
          account_type: "loan",
          amount: -100,
          currency_code: "HWC",
          entry_type: "debit",
          source_domain: "loans",
          source_action: "repayment",
        },
      ],
    },
  });

  assert.equal(history.entries.length, 3);
  assert.deepEqual(history.entries.map((entry) => entry.accountType), ["checking", "savings", "checking"]);
  assert.equal(history.entries[0].description, "Account transfer");
  assert.equal(history.entries[1].description, "Account transfer");
  assert.equal(history.entries[2].description, "Administrative adjustment");
  assert.equal(JSON.stringify(history).includes(PLAYER_ID), false);
  assert.equal(JSON.stringify(history).includes(OTHER_ID), false);
});

test("Banking API uses only the economy.adjust-authorized personal Banking contracts", async () => {
  const calls = [];
  const api = createBankingApiClient({
    fetchImpl: async (url, options = {}) => {
      calls.push({ url, options });
      if (url.endsWith("/banking/players")) return jsonResponse({ data: { players: [] } });
      if (url.endsWith("/history-audit")) return jsonResponse({ data: { ledgerEntries: [] } });
      return jsonResponse(adjustmentReceipt(JSON.parse(options.body)));
    },
    timeoutMs: 1_000,
  });

  await api.readBanking({ gameId: GAME_ID });
  await api.readBankingHistory({ gameId: GAME_ID, playerId: PLAYER_ID });
  await api.adjustBankingBalance({
    gameId: GAME_ID,
    playerId: PLAYER_ID,
    accountType: "savings",
    currencyCode: "HWC",
    amount: -10.5,
    reason: "Correction",
    idempotencyKey: "admin.banking.test.12345678",
  });

  assert.deepEqual(calls.map((call) => call.url), [
    `/api/admin/games/${GAME_ID}/banking/players`,
    `/api/admin/games/${GAME_ID}/banking/players/${PLAYER_ID}/history-audit`,
    `/api/admin/games/${GAME_ID}/banking/players/${PLAYER_ID}/ledger-adjustments`,
  ]);
  assert.equal(calls.every((call) => call.url.includes("/banking/players")), true);
  assert.equal(calls[0].options.method, "GET");
  assert.equal(calls[1].options.method, "GET");
  assert.equal(calls[2].options.method, "POST");
  assert.equal("Authorization" in calls[2].options.headers, false);
  const body = JSON.parse(calls[2].options.body);
  assert.deepEqual(body, {
    amount: -10.5,
    reason: "Correction",
    accountType: "savings",
    currencyCode: "HWC",
    idempotencyKey: "admin.banking.test.12345678",
  });
  assert.equal(JSON.stringify(body).includes('"ECO"'), false);
});

test("Banking API rejects adjustments without an authoritative currency", async () => {
  let called = false;
  const api = createBankingApiClient({
    fetchImpl: async () => {
      called = true;
      return jsonResponse({ data: { adjusted: true } });
    },
  });
  await assert.rejects(
    api.adjustBankingBalance({
      gameId: GAME_ID,
      playerId: PLAYER_ID,
      accountType: "checking",
      amount: 5,
      reason: "Correction",
      idempotencyKey: "admin.banking.test.abcdefgh",
    }),
    (error) => error?.code === "VALIDATION_FAILED",
  );
  assert.equal(called, false);
});

test("Banking API treats malformed or mismatched success as unconfirmed", async () => {
  const args = {
    gameId: GAME_ID, playerId: PLAYER_ID, accountType: "checking", currencyCode: "HWC",
    amount: 5, reason: "Correction", idempotencyKey: "admin.banking.fixture.1234",
  };
  let reply;
  const api = createBankingApiClient({ fetchImpl: async () => reply });
  for (const change of [
    { outcome: "pending" }, { currencyCode: "ALT" }, { accountType: "savings" }, { amount: 7 },
    { ledger: {} }, { ledger: { ...adjustmentReceipt(args).data.ledger, createdAt: "not a time" } },
  ]) {
    reply = jsonResponse({ data: { ...adjustmentReceipt(args).data, ...change } });
    await assert.rejects(api.adjustBankingBalance(args), { code: "INVALID_RESPONSE", retryable: true });
  }
  reply = jsonResponse({ code: "ledger_adjustment_in_progress" }, { status: 409 });
  await assert.rejects(api.adjustBankingBalance(args), { code: "CONFLICT", unconfirmed: true });
  reply = jsonResponse(adjustmentReceipt(args, "replayed"));
  assert.equal((await api.adjustBankingBalance(args)).data.outcome, "replayed");
});

test("Banking controller posts adjustments only to an existing active account and retains stale data", async () => {
  let failRefresh = false;
  let adjustment = null;
  const api = {
    readBanking: async () => {
      if (failRefresh) throw { status: 503, code: "SERVICE_UNAVAILABLE" };
      return {
        data: {
          players: [player({
            balances: [{ accountType: "checking", balance: 0, currencyCode: "HWC" }],
          })],
        },
      };
    },
    readBankingHistory: async () => ({ data: { ledgerEntries: [] } }),
    adjustBankingBalance: async (input) => {
      adjustment = input;
      return { data: { adjusted: true } };
    },
    cancelBankingRequest: () => false,
    cancelBankingHistoryRequest: () => false,
  };
  const controller = createBankingController({
    api,
    selectedGameId: GAME_ID,
    hasPermission: (permission) => permission === "economy.adjust",
    cryptoObject: { randomUUID: () => OTHER_ID },
  });

  await controller.load();
  const firstState = controller.getState();
  assert.equal(firstState.status, "ready");
  const currentPlayer = firstState.data.players[0];
  const result = await controller.adjustBalance(currentPlayer, currentPlayer.checking[0], {
    amount: 5,
    reason: "Manual correction",
  });
  assert.equal(result.ok, true);
  assert.equal(adjustment.accountType, "checking");
  assert.equal(adjustment.currencyCode, "HWC");
  assert.equal(adjustment.amount, 5);
  assert.match(adjustment.idempotencyKey, /^admin\.banking\.adjust\./);

  failRefresh = true;
  await controller.load();
  assert.equal(controller.getState().status, "stale");
  assert.equal(controller.getState().data, firstState.data);
  controller.destroy();
});

test("Banking controller fails closed when economy.adjust is absent", async () => {
  let readCalled = false;
  const api = {
    readBanking: async () => {
      readCalled = true;
      return { data: { players: [] } };
    },
    readBankingHistory: async () => ({ data: { ledgerEntries: [] } }),
    adjustBankingBalance: async () => ({ data: { adjusted: true } }),
    cancelBankingRequest: () => false,
    cancelBankingHistoryRequest: () => false,
  };
  const controller = createBankingController({
    api,
    selectedGameId: GAME_ID,
    hasPermission: () => false,
  });

  await controller.load();
  assert.equal(readCalled, false);
  const denied = await controller.adjustBalance(
    { resourceId: PLAYER_ID, status: "active", accounts: [] },
    {},
    { amount: 5, reason: "Correction" },
  );
  assert.equal(denied.ok, false);
  assert.equal(denied.error.code, "PERMISSION_DENIED");
  controller.destroy();
});

// Characterize the presentation fallbacks independently of the stricter API transport.
const bankingEnvelopes = [
  (record) => record,
  (record) => ({ value: record }),
  (record) => ({ data: record }),
  (record) => ({ data: { data: record } }),
  (record) => ({ payload: record }),
];
const ledgerRow = { accountType: "checking", amount: "-12.50", currencyCode: "HWC" };

test("Banking history keeps exact signed amounts, recorded precision, and unavailable values", () => {
  const readings = [
    { amountDecimal: "99999999999999.9999", amount: 100000000000000 },
    { amountDecimal: "99999999999999.9998", amount: 100000000000000 },
    { amountDecimal: "-0.0001", amount: 0 },
    { amountDecimal: "0.0000", amount: 0 },
    { amountDecimal: null, amount: 0 },
    { amountDecimal: "junk", amount: 1 },
    { amount: 1.25 },
    { amountDecimal: "0.1200", amount: null },
    { amountDecimal: "-0.0000", amount: null },
  ];
  const history = normalizeBankingHistory({ ledgerEntries: readings.map((row) => ({ ...ledgerRow, ...row })) });
  assert.equal(history.entries.length, readings.length);
  assert.equal(Object.hasOwn(history.entries[6], "amountDecimal"), false);
  assert.equal(history.entries[5].amountDecimal, null);
  assert.deepEqual(history.entries.map((row) => displayLedgerAmount(row)), [
    { direction: "credit", text: "+99,999,999,999,999.9999 HWC" },
    { direction: "credit", text: "+99,999,999,999,999.9998 HWC" },
    { direction: "debit", text: "−0.0001 HWC" },
    { direction: "neutral", text: "0.0000 HWC" },
    { direction: "neutral", text: "HWC · Unavailable" },
    { direction: "neutral", text: "HWC · Unavailable" },
    { direction: "credit", text: "+1.25 HWC" },
    { direction: "credit", text: "+0.1200 HWC" },
    { direction: "neutral", text: "0.0000 HWC" },
  ]);
});

test("Banking ledger amount sort keys group currencies and order adjacent signed decimals exactly", () => {
  const input = [
    { amountDecimal: "99999999999999999999.999999999999999999" },
    { amountDecimal: "-0.000000000000000009" },
    { amountDecimal: "-99999999999999999999.999999999999999998" },
    { amountDecimal: "99999999999999999999.999999999999999998" },
    { amountDecimal: "-99999999999999999999.999999999999999999" },
    { amountDecimal: "-0.000000000000000010" },
    { amountDecimal: "0.0000" },
    { amountDecimal: "1.1", currencyCode: "ALT" },
    { amountDecimal: null, amount: 99 },
    { amount: 1.25 },
    { amount: 1e20 },
    { amount: -1e20 },
  ].map((row, index) => ({ currencyCode: "HWC", ...row, index }));
  const key = (row) => ledgerAmountSortValue(row.amount, row);
  assert.deepEqual(input.sort((left, right) => key(left).localeCompare(key(right), undefined, { numeric: true, sensitivity: "base" }))
    .map(({ index }) => index), [7, 11, 4, 2, 5, 1, 6, 9, 3, 0, 10, 8]);
});

test("Banking ledger UTC projection retains stored microseconds and uses the recorded offset", () => {
  assert.equal(ledgerPostedAt("2026-11-11T11:04:32.654321+09:00"), "2026-11-11T02:04:32.654321Z");
  assert.equal(ledgerPostedAt("2026-11-11T02:04:32.654322Z"), "2026-11-11T02:04:32.654322Z");
  assert.equal(ledgerPostedAt("2026-11-11T02:04:32Z"), "2026-11-11T02:04:32.000000Z");
  assert.equal(ledgerPostedAt("2026-11-11T02:04:32"), "");
  assert.equal(ledgerPostedAt(""), "");
});

test("Banking preserves every supported row envelope and rejects malformed containers", () => {
  for (const wrap of bankingEnvelopes) {
    for (const key of ["players", "roster"]) {
      assert.equal(normalizeBankingReadModel(wrap({ [key]: [player()] })).players.length, 1);
      assert.equal(normalizeBankingReadModel(wrap({ [key]: [] })).isEmpty, true);
    }
    assert.equal(normalizeBankingHistory(wrap({ ledgerEntries: [ledgerRow] })).entries[0].amount, -12.5);
    assert.equal(normalizeBankingHistory(wrap({ ledgerEntries: [] })).isEmpty, true);
    for (const invalid of [null, false, 12, "rows", [], { players: null, roster: {}, ledgerEntries: "rows" }]) {
      for (const normalize of [normalizeBankingReadModel, normalizeBankingHistory]) {
        // Only a top-level player array is an accepted collection without a record.
        if (normalize === normalizeBankingReadModel && wrap === bankingEnvelopes[0] && Array.isArray(invalid)) continue;
        assert.throws(() => normalize(wrap(invalid)), (error) => error.code === "INVALID_RESPONSE" && error.retryable);
      }
    }
  }
  assert.equal(normalizeBankingReadModel([player()]).players.length, 1);
  assert.equal(normalizeBankingReadModel([]).isEmpty, true);
});

test("Banking keeps candidate precedence, per-candidate aliases, and first empty arrays", () => {
  for (let index = 0; index < bankingEnvelopes.length - 1; index += 1) {
    const earlier = bankingEnvelopes[index];
    const later = bankingEnvelopes[index + 1];
    // data and data.data share their outer record; merge that one nested pair.
    const combine = (first, second) => index === 2
      ? { data: { ...first.data, ...second.data } }
      : { ...first, ...second };
    assert.equal(normalizeBankingReadModel(combine(earlier({ roster: [] }), later({ players: [player()] }))).isEmpty, true);
    assert.equal(normalizeBankingHistory(combine(earlier({ ledgerEntries: [] }), later({ ledgerEntries: [ledgerRow] }))).isEmpty, true);
  }
  assert.equal(normalizeBankingReadModel({ players: [], roster: [player()] }).isEmpty, true);
  assert.equal(normalizeBankingReadModel({ players: null, roster: [player()] }).players.length, 1);
  assert.equal(normalizeBankingReadModel({ value: [], data: { players: [player()] } }).players.length, 1);
  assert.equal(normalizeBankingHistory({ value: [], data: { ledgerEntries: [ledgerRow] } }).entries.length, 1);
  assert.throws(() => normalizeBankingHistory({ players: [], roster: [] }), (error) => error.code === "INVALID_RESPONSE");
});

test("Banking retains slice-before-filter limits and immutable sanitized projections", () => {
  const model = normalizeBankingReadModel({ players: [null, ...Array.from({ length: 2_001 }, () => player({
    displayName: PLAYER_ID,
    balances: [{ accountType: "checking", balance: "0", currencyCode: "hwc" }],
  }))] });
  assert.equal(model.players.length, 1_999);
  assert.equal(model.players.at(-1).rowKey, "banking-player-2000");
  assert.equal(model.players[0].displayName, "Unnamed player");
  assert.equal(model.players[0].resourceId, PLAYER_ID);
  assert.equal(model.players[0].checking[0].balance, 0);
  assert.equal(model.players[0].checking[0].currencyCode, "HWC");
  const history = normalizeBankingHistory({ ledgerEntries: [null, ...Array.from({ length: 251 }, () => ({
    ...ledgerRow, sourceAction: OTHER_ID, createdAt: PLAYER_ID,
  }))] });
  assert.equal(history.entries.length, 249);
  assert.equal(history.entries.at(-1).rowKey, "banking-entry-250");
  assert.equal(history.entries[0].description, "Ledger activity");
  assert.equal(history.entries[0].createdAt, "");
  assert.equal(JSON.stringify(history).includes(OTHER_ID), false);
  const assertFrozen = (value) => {
    if (!value || typeof value !== "object") return;
    assert.equal(Object.isFrozen(value), true);
    Object.values(value).forEach(assertFrozen);
  };
  assertFrozen(model);
  assertFrozen(history);
});

function bankingControllerFixture(overrides = {}, controllerOptions = {}) {
  return createBankingController({
    selectedGameId: GAME_ID,
    hasPermission: () => true,
    cryptoObject: { randomUUID: () => OTHER_ID },
    api: {
      readBanking: async () => ({ data: { players: [player({ balances: [ledgerRow] })] } }),
      readBankingHistory: async () => ({ data: { ledgerEntries: [] } }),
      adjustBankingBalance: async () => ({ data: { adjusted: true } }),
      cancelBankingRequest: () => true,
      cancelBankingHistoryRequest: () => true,
      ...overrides,
    },
    ...controllerOptions,
  });
}

test("Banking malformed reads retain safe error state and ignore reads after route disposal", async () => {
  const controller = bankingControllerFixture({ readBanking: async () => ({ data: { players: null } }) });
  await controller.load();
  assert.equal(controller.getState().status, "failed");
  assert.equal(controller.getState().error.code, "INVALID_RESPONSE");
  controller.destroy();
  let finish;
  const disposed = bankingControllerFixture({ readBanking: () => new Promise((resolve) => { finish = resolve; }) });
  const pending = disposed.load();
  disposed.destroy();
  const state = disposed.getState();
  finish({ data: { players: [player()] } });
  await pending;
  assert.equal(disposed.getState(), state);
});

for (const lateResult of ["success", "failure"]) {
  test(`Banking ignores a canceled first read's late ${lateResult} after route re-entry`, async () => {
    const requests = [];
    const api = createBankingApiClient({
      fetchImpl: (_url, { signal }) => new Promise((resolve) => {
        requests.push({ signal, resolve });
      }),
    });
    const controller = createBankingController({ api, selectedGameId: GAME_ID, hasPermission: () => true });
    try {
      const first = controller.load();
      controller.deactivate();
      assert.equal(requests[0].signal.aborted, true);
      assert.equal(controller.getState().requestVersion, 0, "route entry must start a replacement read");
      const replacement = controller.load();
      requests[1].resolve(jsonResponse({ data: { players: [player({ displayName: "Current classroom roster" })] } }));
      const current = await replacement;
      assert.equal(current.status, "ready");
      assert.equal(current.data.players[0].displayName, "Current classroom roster");

      requests[0].resolve(lateResult === "success"
        ? jsonResponse({ data: { players: [player({ displayName: "Retired classroom roster" })] } })
        : jsonResponse({ error: { code: "SERVICE_UNAVAILABLE" } }, { status: 503 }));
      await first;
      assert.equal(controller.getState(), current);
    } finally {
      controller.destroy();
    }
  });
}

test("Banking duplicate adjustment clicks do not retry an ambiguous failure", async () => {
  let reject;
  let calls = 0;
  const controller = bankingControllerFixture({
    readBanking: async () => ({ players: [player({ balances: [{ ...ledgerRow, balance: 10 }] })] }),
    adjustBankingBalance: () => {
      calls += 1;
      return new Promise((_resolve, rejectRequest) => { reject = rejectRequest; });
    },
  });
  await controller.load();
  const current = controller.getState().data.players[0];
  const input = { amount: 5, reason: "Correction" };
  const pending = controller.adjustBalance(current, current.accounts[0], input);
  const duplicate = await controller.adjustBalance(current, current.accounts[0], input);
  assert.equal(duplicate.busy, true);
  assert.equal(duplicate.error.code, "CONFLICT");
  reject({ status: 503, code: "SERVICE_UNAVAILABLE", message: `private ${OTHER_ID}` });
  const result = await pending;
  assert.equal(result.ok, false);
  assert.equal(result.unconfirmed, true);
  assert.equal(result.error.code, "SERVICE_UNAVAILABLE");
  assert.equal(JSON.stringify(result.error).includes(OTHER_ID), false);
  assert.equal(calls, 1);
  assert.equal(controller.getState().data.players[0].checking[0].balance, 10);
  controller.destroy();
});

test("Banking keeps an immutable uncertain correction through roster reorder and denied retry", async (t) => {
  const balance = { accountType: "checking", balance: 10, currencyCode: "HWC" };
  const original = player({ balances: [balance] });
  const other = player({ id: OTHER_ID, displayName: "Another Student", balances: [balance] });
  let roster = [original, other];
  let allowed = true;
  const sent = [];
  const responses = [
    { status: 500, code: "ledger_adjustment_failed" },
    { status: 403, code: "MFA_REQUIRED" },
    { status: 409, code: "ledger_idempotency_conflict" },
  ];
  const controller = bankingControllerFixture({
    readBanking: async () => ({ players: roster }),
    adjustBankingBalance: async (command) => {
      sent.push(command);
      if (responses.length) throw responses.shift();
      return adjustmentReceipt(command, "replayed");
    },
  }, { hasPermission: () => allowed });
  t.after(() => controller.destroy());
  await controller.load();
  let selected = controller.getState().data.players[0];
  const target = { playerId: PLAYER_ID, accountKey: "checking:HWC" };
  assert.equal((await controller.adjustBalance(selected, selected.checking[0], { amount: 5, reason: "Original reason" })).unconfirmed, true);
  roster = [other, original];
  await controller.load();
  selected = controller.getState().data.players[1];
  assert.equal((await controller.adjustBalance(selected, selected.checking[0], { amount: 7, reason: "Changed terms" })).unconfirmed, true);
  assert.equal(sent.length, 1);
  roster = [other];
  await controller.load();
  assert.equal(controller.retryCorrection(target), undefined);
  roster = [other, original];
  await controller.load();
  allowed = false;
  assert.equal(controller.retryCorrection(target), undefined);
  allowed = true;
  for (const code of ["MFA_REQUIRED", "CONFLICT"]) {
    const blocked = await controller.retryCorrection(target);
    assert.equal(blocked.unconfirmed, true);
    assert.equal(blocked.error.code, code);
  }
  const replay = await controller.retryCorrection(target);
  assert.equal(replay.result.data.outcome, "replayed");
  assert.equal(sent.length, 4);
  assert.ok(Object.isFrozen(sent[0]));
  assert.ok(sent.every((command) => command === sent[0]));
  assert.equal(sent[0].playerId, PLAYER_ID);
  assert.equal(sent[0].currencyCode, "HWC");
  assert.equal(sent[0].reason, "Original reason");
  assert.equal(controller.retryCorrection(target), undefined);
});

test("Banking retires a held correction with its authenticated class mount", async (t) => {
  let loseAcknowledgement;
  const notifications = [];
  const controller = bankingControllerFixture({
    readBanking: async () => ({ data: { players: [player({ balances: [{ ...ledgerRow, balance: 10 }] })] } }),
    adjustBankingBalance: () => new Promise((_resolve, reject) => { loseAcknowledgement = reject; }),
  }, { notify: (notification) => notifications.push(notification) });
  await controller.load();
  const selected = controller.getState().data.players[0];
  const account = selected.checking[0];
  assert.ok(account);
  const target = { playerId: selected.resourceId, accountKey: account.key };
  const submitted = controller.adjustBalance(selected, account, { amount: 5, reason: "Class correction" });
  controller.destroy();
  loseAcknowledgement({ status: 503, code: "ledger_adjustment_failed" });
  assert.equal((await submitted).unconfirmed, true);
  assert.deepEqual(notifications, []);
  assert.equal(controller.retryCorrection(target), undefined);

  const switched = bankingControllerFixture({}, { selectedGameId: OTHER_ID });
  t.after(() => switched.destroy());
  await switched.load();
  assert.equal(switched.retryCorrection(target), undefined);
});

test("Banking authoritative initial rejection leaves the account eligible for a fresh reviewed correction", async (t) => {
  const sent = [];
  const controller = bankingControllerFixture({
    readBanking: async () => ({ players: [player({ balances: [{ ...ledgerRow, balance: 10 }] })] }),
    adjustBankingBalance: async (command) => {
      sent.push(command);
      if (sent.length === 1) throw { status: 422, code: "VALIDATION_FAILED" };
      return adjustmentReceipt(command);
    },
  });
  t.after(() => controller.destroy());
  await controller.load();
  const selected = controller.getState().data.players[0];
  const rejected = await controller.adjustBalance(selected, selected.checking[0], { amount: 2, reason: "First request" });
  assert.equal(rejected.unconfirmed, false);
  assert.equal(controller.retryCorrection({ playerId: PLAYER_ID, accountKey: "checking:HWC" }), undefined);
  assert.equal((await controller.adjustBalance(selected, selected.checking[0], { amount: 3, reason: "New review" })).ok, true);
  assert.notEqual(sent[0].idempotencyKey, sent[1].idempotencyKey);
});

test("Banking controller keeps the read-model facade and leaf ownership boundary", async () => {
  const leaf = await import("../admin/v2/src/routes/banking/BankingReadModel.js");
  assert.equal(normalizeBankingReadModel, leaf.normalizeBankingReadModel);
  assert.equal(normalizeBankingHistory, leaf.normalizeBankingHistory);
  const { readFile } = await import("node:fs/promises");
  const source = await readFile(new URL("../admin/v2/src/routes/banking/BankingReadModel.js", import.meta.url), "utf8");
  assert.doesNotMatch(source, /BankingController|BankingRoute|data-state|fetch\(|document\.|window\./);
  const controller = await readFile(new URL("../admin/v2/src/routes/banking/BankingController.js", import.meta.url), "utf8");
  assert.doesNotMatch(controller, /function normalizeBankingReadModel|function normalizeBankingHistory|function normalizeAccounts/);
});


test("Banking controller filter callback retains non-ECO, all, and invalid currency handling", async () => {
  const { readFile } = await import("node:fs/promises");
  const controllerUrl = new URL("../admin/v2/src/routes/banking/BankingController.js", import.meta.url);
  // Replace only the DOM route seam; execute the actual controller and its real imports.
  const routeStub = "data:text/javascript," + encodeURIComponent("export function BankingRoute(options) { return options; }");
  const source = (await readFile(controllerUrl, "utf8")).replace(/from "(\.[^"]+)"/g,
    (_match, specifier) => `from ${JSON.stringify(specifier === "./BankingRoute.js" ? routeStub : new URL(specifier, controllerUrl).href)}`);
  const { createBankingController: createController } = await import("data:text/javascript," + encodeURIComponent(source));
  const api = { readBanking() { throw new Error("Unexpected read"); }, readBankingHistory() { throw new Error("Unexpected history read"); }, adjustBankingBalance() { throw new Error("Unexpected write"); } };
  const controller = createController({ api, selectedGameId: GAME_ID });
  const view = controller.render();
  for (const [currency, expected] of [[" KRW ", "krw"], ["HWC", "hwc"], ["all", "all"], ["ALL", "all"], ["bad!", "all"], ["", "all"], ["1USD", "all"]]) {
    view.onFiltersChange({ currency });
    assert.equal(controller.getFilters().currency, expected);
    assert.equal(Object.isFrozen(controller.getFilters()), true);
  }
  view.onFiltersChange({ currency: "KRW", query: "  teacher" });
  view.onFiltersChange({ query: " next" });
  assert.deepEqual(controller.getFilters(), { query: "next", currency: "krw" });
  controller.destroy();
});

test("Banking binds a pending account inspection and retained history to the exact player through roster reorder", async () => {
  const checking = { accountType: "checking", balance: 2, currencyCode: "HWC" };
  const first = player({ balances: [checking] });
  const second = player({ id: OTHER_ID, displayName: first.displayName, balances: [checking] });
  let roster = [first, second];
  let cancellationCount = 0;
  const requests = [];
  const response = Promise.withResolvers();
  const controller = createBankingController({
    selectedGameId: GAME_ID,
    hasPermission: (permission) => permission === "economy.adjust",
    api: {
      readBanking: async () => ({ data: { players: roster } }),
      readBankingHistory: (input) => { requests.push(input); return response.promise; },
      cancelBankingHistoryRequest: () => { cancellationCount += 1; },
      adjustBankingBalance: async () => assert.fail("Inspection must stay read-only"),
    },
  });
  await controller.load();
  const row = controller.getState().data.players[0];
  const pending = controller.selectPlayer(row, row.accounts[0]);
  roster = [second, { ...first, balances: [{ ...checking, balance: 5 }] }];
  await controller.load();

  assert.equal(controller.getSelectedPlayer().resourceId, PLAYER_ID);
  assert.equal(controller.getSelectedPlayer().rowKey, "banking-player-2");
  assert.equal(controller.getSelectedPlayer().accounts[0].balance, 5);
  assert.equal(controller.getHistoryState().status, "initial-loading");
  const matching = { accountType: "checking", currencyCode: "HWC", amount: 3, sourceAction: "posted_target_activity" };
  response.resolve({ data: { ledgerEntries: [
    { ...matching, accountType: "savings", sourceAction: "other_account" },
    { ...matching, currencyCode: "ALT", sourceAction: "other_currency" },
    matching,
  ] } });
  await pending;
  assert.deepEqual(requests, [{ gameId: GAME_ID, playerId: PLAYER_ID }]);
  assert.deepEqual(controller.getHistoryState().data.entries.map(({ sourceAction }) => sourceAction), ["posted_target_activity"]);

  roster = [second, player({ balances: [{ ...checking, currencyCode: "ALT" }] })];
  await controller.load();
  assert.equal(controller.getSelectedPlayer(), null, "Missing exact currency retires the inspector");
  assert.equal(controller.getHistoryState().data, null);
  assert.ok(cancellationCount > 0);
  controller.destroy();
});

test("Banking refuses duplicate player matches and retires a stale account response after a new selection", async () => {
  const checking = { accountType: "checking", balance: 2, currencyCode: "HWC" };
  const savings = { ...checking, accountType: "savings" };
  const first = player({ balances: [checking, savings] });
  let roster = [first, { ...first }];
  const requests = [];
  const responses = [Promise.withResolvers(), Promise.withResolvers()];
  const controller = createBankingController({
    selectedGameId: GAME_ID,
    hasPermission: (permission) => permission === "economy.adjust",
    api: {
      readBanking: async () => ({ data: { players: roster } }),
      readBankingHistory: (input) => responses[requests.push(input) - 1].promise,
      adjustBankingBalance: async () => assert.fail("Inspection must stay read-only"),
    },
  });
  await controller.load();
  let row = controller.getState().data.players[0];
  await controller.selectPlayer(row, row.accounts[0]);
  assert.equal(controller.getSelectedPlayer(), null);
  assert.deepEqual(requests, []);

  roster = [first];
  await controller.load();
  row = controller.getState().data.players[0];
  const before = controller.selectPlayer(row, row.checking[0]);
  const after = controller.selectPlayer(row, row.savings[0]);
  responses[1].resolve({ data: { ledgerEntries: [{ ...savings, amount: 5, sourceAction: "selected_savings" }] } });
  await after;
  responses[0].resolve({ data: { ledgerEntries: [{ ...checking, amount: 3, sourceAction: "retired_checking" }] } });
  await before;
  assert.deepEqual(requests, [{ gameId: GAME_ID, playerId: PLAYER_ID }, { gameId: GAME_ID, playerId: PLAYER_ID }]);
  assert.deepEqual(controller.getHistoryState().data.entries.map(({ sourceAction }) => sourceAction), ["selected_savings"]);
  controller.deactivate();
  assert.equal(controller.getSelectedPlayer().resourceId, PLAYER_ID);
  assert.deepEqual(controller.getHistoryState().data.entries.map(({ sourceAction }) => sourceAction), ["selected_savings"]);
  controller.destroy();
});
