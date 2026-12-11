import { requiredAdminPermission } from "./adminSecurityGuard.ts";
import { bankingLedgerCorrectionKey } from "./bankingCorrectionOperations.ts";
import { handlePersonalBankingAdminOperation } from "./bankingOperations.ts";
import {
  assert, assertEquals, request, service,
  GAME_ID, STAFF_ID, PLAYER_ID, OTHER_GAME_ID, OTHER_PLAYER_ID, EXACT_BALANCE,
} from "./bankingOperationsTestSupport.ts";

const CORRECTION_KEY = `bcr_${"1".repeat(32)}`;
const CORRECTION_LEDGER_ID = "00000000-0000-4000-8000-000000000020";
const CORRECTION_POSTED_AT = "2026-12-11T14:48:02.122082+09:00";
const receiptPath = (player = PLAYER_ID, key = CORRECTION_KEY) =>
  `/banking/players/${player}/ledger-adjustments/${key}`;
const correctionKeyRow = {
  game_session_id: GAME_ID, player_id: PLAYER_ID,
  route_key: "admin.banking.ledger_adjustment", idempotency_key: CORRECTION_KEY,
  status: "COMPLETED", result_type: "ledger_entry", result_id: CORRECTION_LEDGER_ID,
  response_body: { createdAt: "should use the exact ledger row" },
};
const postedCorrection = {
  id: CORRECTION_LEDGER_ID, game_session_id: GAME_ID, player_id: PLAYER_ID,
  created_by_type: "staff_user", created_by_id: STAFF_ID,
  source_domain: "banking", source_action: "staff_player_balance_adjustment",
  account_type: "checking", currency_code: "HWC",
  amount: "-9999999999999999.123456789012345678", created_at: CORRECTION_POSTED_AT,
};
function correctionRead(
  mock: ReturnType<typeof service>,
  overrides: { suffix?: string; gameId?: string; staffUserId?: string } = {},
) {
  const suffix = overrides.suffix ?? receiptPath(), gameId = overrides.gameId ?? GAME_ID;
  return handlePersonalBankingAdminOperation(mock, {
    request: request("GET", `/games/${gameId}${suffix}`),
    gameId, staffUserId: overrides.staffUserId ?? STAFF_ID, suffix,
  });
}

Deno.test("Banking receipt reads the exact posted line without writing or disclosing scope IDs", async () => {
  const mock = service([postedCorrection], [correctionKeyRow]);
  const result = await correctionRead(mock);
  assertEquals(result, { handled: true, status: 200, body: { data: {
    status: "confirmed", accountType: "checking", currencyCode: "HWC",
    amountDecimal: postedCorrection.amount, postedAt: CORRECTION_POSTED_AT,
  } } });
  assertEquals(mock.rpcCalls, []);
  assertEquals(mock.queries.map(({ table, query }) => [table, query.filters]), [
    ["mutation_idempotency_keys", [
      ["game_session_id", GAME_ID], ["player_id", PLAYER_ID],
      ["route_key", correctionKeyRow.route_key], ["idempotency_key", CORRECTION_KEY],
    ]],
    ["ledger_entries", [
      ["id", CORRECTION_LEDGER_ID], ["game_session_id", GAME_ID], ["player_id", PLAYER_ID],
      ["created_by_type", "staff_user"], ["created_by_id", STAFF_ID],
      ["source_domain", "banking"], ["source_action", postedCorrection.source_action],
    ]],
  ]);
});

Deno.test("Banking receipt withholds missing, uncommitted, malformed and out-of-scope results", async () => {
  const cases = [
    { keys: [], ledger: [postedCorrection] },
    { keys: [{ ...correctionKeyRow, status: "STARTED" }], ledger: [postedCorrection] },
    { keys: [{ ...correctionKeyRow, result_type: "other" }], ledger: [postedCorrection] },
    { keys: [{ ...correctionKeyRow, route_key: "different.ledger.adjustment" }], ledger: [postedCorrection] },
    { keys: [correctionKeyRow], ledger: [{ ...postedCorrection, source_action: "savings_transfer" }] },
    { keys: [correctionKeyRow], ledger: [{ ...postedCorrection, player_id: OTHER_PLAYER_ID }] },
    { keys: [correctionKeyRow], ledger: [{ ...postedCorrection, game_session_id: OTHER_GAME_ID }] },
    { keys: [correctionKeyRow], ledger: [{ ...postedCorrection, amount: "0.000000000000000000" }] },
    { keys: [correctionKeyRow], ledger: [{ ...postedCorrection, created_at: "" }] },
    { keys: [correctionKeyRow], ledger: [postedCorrection], scope: { suffix: receiptPath(OTHER_PLAYER_ID) } },
    { keys: [correctionKeyRow], ledger: [postedCorrection], scope: { gameId: OTHER_GAME_ID } },
    { keys: [correctionKeyRow], ledger: [postedCorrection], scope: { staffUserId: OTHER_PLAYER_ID } },
  ];
  for (const { keys, ledger, scope } of cases) {
    const mock = service(ledger, keys);
    assertEquals(await correctionRead(mock, scope), {
      handled: true, status: 200, body: { data: { status: "unconfirmed" } },
    });
    assertEquals(mock.rpcCalls, []);
  }
});

Deno.test("Banking receipt rejects bad route identifiers before querying", async () => {
  for (const suffix of [receiptPath("private"), receiptPath(PLAYER_ID, "not-a-correction")]) {
    const mock = service([postedCorrection], [correctionKeyRow]);
    const result = await correctionRead(mock, { suffix });
    assertEquals(result.status, 400);
    assertEquals(mock.queries, []);
    assertEquals(mock.rpcCalls, []);
  }
});

Deno.test("personal Banking routes preserve economy.adjust without weakening Players", () => {
  assertEquals(
    requiredAdminPermission("GET", `/games/${GAME_ID}/banking/players`),
    "economy.adjust",
  );
  assertEquals(requiredAdminPermission("GET", `/games/${GAME_ID}${receiptPath()}`), "economy.adjust");
  assertEquals(requiredAdminPermission("POST", `/games/${GAME_ID}${receiptPath()}/cancel`), "economy.adjust");
  assertEquals(
    requiredAdminPermission("GET", `/games/${GAME_ID}/players`),
    "players.manage",
  );
  assertEquals(
    requiredAdminPermission(
      "POST",
      `/games/${GAME_ID}/banking/players/${PLAYER_ID}/ledger-adjustments`,
    ),
    "economy.adjust",
  );
});

Deno.test("Banking roster exposes only canonical personal account rows", async () => {
  const mock = service();
  const result = await handlePersonalBankingAdminOperation(mock, {
    request: request("GET", `/games/${GAME_ID}/banking/players`),
    gameId: GAME_ID,
    staffUserId: STAFF_ID,
    suffix: "/banking/players",
  });

  assertEquals(result.handled, true);
  assertEquals(result.status, 200);
  const players = result.body.data.players as Record<string, any>[];
  assertEquals(players.length, 1);
  assertEquals(players[0].displayName, "Banking Player");
  assertEquals(players[0].countryName, "Hanmin");
  assertEquals(
    players[0].balances.map((row: Record<string, any>) => row.accountType),
    ["checking", "savings", "savings"],
  );
  const balanceQuery = mock.queries.find(({ table }) => table === "account_balances")?.query;
  assert(balanceQuery, "Banking roster must read its existing account balance owner.");
  assertEquals(balanceQuery.filters, [["game_session_id", GAME_ID]]);
  assertEquals(
    balanceQuery.columns,
    "player_id,account_type,balance,posted_balance_decimal:balance::text,currency_code,updated_at",
  );
  assertEquals(players[0].balances, [
    { accountType: "checking", balance: Number(EXACT_BALANCE), postedBalanceDecimal: EXACT_BALANCE, currencyCode: "HWC", updatedAt: "2026-08-08T01:00:00.000Z" },
    { accountType: "savings", balance: 0, postedBalanceDecimal: "0.000000000000000000", currencyCode: "HWC", updatedAt: "2026-08-08T01:00:00.000Z" },
    { accountType: "savings", balance: null, postedBalanceDecimal: null, currencyCode: "ECO", updatedAt: null },
  ]);
  assert(!JSON.stringify(players).includes("stockPositions"), "Banking roster leaked unrelated Player admin data.");
  assert(!JSON.stringify(players).includes("adminSettings"), "Banking roster leaked Player admin settings.");
});

Deno.test("Banking history is canonical and strips ledger/source ownership identifiers", async () => {
  const mock = service();
  const result = await handlePersonalBankingAdminOperation(mock, {
    request: request(
      "GET",
      `/games/${GAME_ID}/banking/players/${PLAYER_ID}/history-audit`,
    ),
    gameId: GAME_ID,
    staffUserId: STAFF_ID,
    suffix: `/banking/players/${PLAYER_ID}/history-audit`,
  });

  assertEquals(result.status, 200);
  assertEquals(result.body.data.ledgerEntries, [{
    accountType: "checking",
    amount: -10,
    amountDecimal: "-10.000000000000000000",
    currencyCode: "HWC",
    entryType: "debit",
    sourceDomain: "banking",
    sourceAction: "savings_transfer",
    createdAt: "2026-08-08T02:00:00.000Z",
  }]);
  const serialized = JSON.stringify(result.body.data);
  assert(!serialized.includes(PLAYER_ID), "Banking history leaked the Player ownership UUID.");
  assert(!serialized.includes("00000000-0000-4000-8000-000000000010"), "Banking history leaked a ledger UUID.");
  assert(!serialized.includes("00000000-0000-4000-8000-000000000011"), "Banking history leaked a source UUID.");
});

Deno.test("Banking history carries exact signed decimals from the indexed scoped read", async () => {
  const larger = "99999999999999999999.012345678901234569";
  const adjacent = "99999999999999999999.012345678901234568";
  const tinyDebit = "-0.000000000000000001";
  const reportedZero = "0.000000000000000000";
  const fixtureEntry = (sequence: number, amount: string, other = {}) => ({
    game_session_id: GAME_ID,
    player_id: PLAYER_ID,
    account_type: "checking",
    amount,
    currency_code: "HWC",
    entry_type: "credit",
    source_domain: "banking",
    source_action: "recorded_fixture",
    created_at: `2026-08-08T02:00:${String(sequence).padStart(2, "0")}.123456Z`,
    ...other,
  });
  const mock = service([
    fixtureEntry(6, adjacent),
    fixtureEntry(7, larger),
    fixtureEntry(5, tinyDebit, { entry_type: "debit" }),
    fixtureEntry(4, reportedZero),
    fixtureEntry(3, "12.50", { amount_decimal: null }),
    fixtureEntry(2, "24.25", { amount_decimal: undefined }),
    fixtureEntry(1, "13.25", { amount_decimal: "1.325e1" }),
    fixtureEntry(20, "19.50", { game_session_id: OTHER_GAME_ID }),
    fixtureEntry(21, "17.75", { player_id: OTHER_PLAYER_ID }),
  ]);
  const suffix = `/banking/players/${PLAYER_ID}/history-audit`;
  const result = await handlePersonalBankingAdminOperation(mock, {
    request: request("GET", `/games/${GAME_ID}${suffix}`),
    gameId: GAME_ID,
    staffUserId: STAFF_ID,
    suffix,
  });

  assertEquals(result.status, 200);
  const rows = result.body.data.ledgerEntries as Record<string, unknown>[];
  assertEquals(rows.map((row) => row.amountDecimal), [
    larger, adjacent, tinyDebit, reportedZero, null, null, null,
  ]);
  assertEquals(rows.map((row) => row.amount), [
    Number(larger), Number(adjacent), Number(tinyDebit), 0, 12.5, 24.25, 13.25,
  ]);
  assertEquals(rows[0].amount, rows[1].amount);
  assertEquals(rows[0].createdAt, "2026-08-08T02:00:07.123456Z");
  assertEquals(rows.map((row) => row.currencyCode), Array(7).fill("HWC"));
  assertEquals(rows[2].entryType, "debit");
  assertEquals(mock.rpcCalls, []);
  assertEquals(mock.queries.map(({ table, query }) => ({ table, filters: query.filters })), [
    { table: "players", filters: [["game_session_id", GAME_ID], ["id", PLAYER_ID]] },
    { table: "ledger_entries", filters: [["game_session_id", GAME_ID], ["player_id", PLAYER_ID]] },
  ]);
  const ledgerQuery = mock.queries[1].query;
  assertEquals(
    ledgerQuery.columns,
    "account_type,amount,amount_decimal:amount::text,currency_code,entry_type,source_domain,source_action,created_at",
  );
  assertEquals(ledgerQuery.limitCount, 250);
});

Deno.test("Banking history rejects an out-of-class player before opening the ledger", async () => {
  const mock = service();
  const suffix = `/banking/players/${PLAYER_ID}/history-audit`;
  const result = await handlePersonalBankingAdminOperation(mock, {
    request: request("GET", `/games/${OTHER_GAME_ID}${suffix}`),
    gameId: OTHER_GAME_ID,
    staffUserId: STAFF_ID,
    suffix,
  });

  assertEquals(result.status, 404);
  assertEquals(result.body.code, "player_not_found");
  assertEquals(mock.queries.map(({ table, query }) => ({ table, filters: query.filters })), [
    { table: "players", filters: [["game_session_id", OTHER_GAME_ID], ["id", PLAYER_ID]] },
  ]);
  assertEquals(mock.rpcCalls, []);
});

Deno.test("Banking adjustment uses canonical account, explicit currency, and Banking idempotency authority", async () => {
  const mock = service();
  const result = await handlePersonalBankingAdminOperation(mock, {
    request: request(
      "POST",
      `/games/${GAME_ID}/banking/players/${PLAYER_ID}/ledger-adjustments`,
      {
        accountType: "savings",
        currencyCode: "HWC",
        amount: 10,
        reason: "Correct savings balance",
        idempotencyKey: "admin-banking-adjustment-0001",
      },
    ),
    gameId: GAME_ID,
    staffUserId: STAFF_ID,
    suffix: `/banking/players/${PLAYER_ID}/ledger-adjustments`,
  });

  assertEquals(result.status, 200);
  assertEquals(result.body.data.adjusted, true);
  assertEquals(mock.rpcCalls.length, 1);
  assertEquals(mock.rpcCalls[0].functionName, "record_idempotent_staff_ledger_adjustment_v1");
  assertEquals(mock.rpcCalls[0].args, {
    p_game_session_id: GAME_ID,
    p_player_id: PLAYER_ID,
    p_staff_user_id: STAFF_ID,
    p_route_key: "admin.banking.ledger_adjustment",
    p_idempotency_key: "admin-banking-adjustment-0001",
    p_account_type: "savings",
    p_amount: 10,
    p_currency_code: "HWC",
    p_entry_type: "credit",
    p_source_domain: "banking",
    p_source_action: "staff_player_balance_adjustment",
    p_source_id: null,
    p_audit_metadata: {
      note: "Correct savings balance",
      currencyMode: "player_country",
      resolvedCurrencyCode: "HWC",
    },
  });
  assert(!JSON.stringify(result.body).includes("ledger_entry_id"), "Banking mutation leaked a ledger UUID.");
  assert(!JSON.stringify(result.body).includes("account_balance_id"), "Banking mutation leaked an account-balance UUID.");
});

Deno.test("Banking adjustment rejects retired cash before persistence", async () => {
  const mock = service();
  const result = await handlePersonalBankingAdminOperation(mock, {
    request: request(
      "POST",
      `/games/${GAME_ID}/banking/players/${PLAYER_ID}/ledger-adjustments`,
      {
        accountType: "cash",
        currencyCode: "HWC",
        amount: 5,
        reason: "Unsupported cash accounts must be rejected",
        idempotencyKey: "admin-banking-adjustment-0002",
      },
    ),
    gameId: GAME_ID,
    staffUserId: STAFF_ID,
    suffix: `/banking/players/${PLAYER_ID}/ledger-adjustments`,
  });

  assertEquals(result.status, 400);
  assertEquals(result.body.code, "banking_account_type_invalid");
  assertEquals(mock.rpcCalls.length, 0);
});

Deno.test("Banking handler leaves unrelated Admin routes untouched", async () => {
  const mock = service();
  const result = await handlePersonalBankingAdminOperation(mock, {
    request: request("GET", `/games/${GAME_ID}/players`),
    gameId: GAME_ID,
    staffUserId: STAFF_ID,
    suffix: "/players",
  });
  assertEquals(result, { handled: false });
});

const CANCELLABLE_KEY = `bcr2_${"2".repeat(32)}`;
const CANCELLATION_ACCOUNT = { accountType: "checking", currencyCode: "HWC" };
const cancellationReadPath = receiptPath(PLAYER_ID, CANCELLABLE_KEY);

function cancelCorrection(
  mock: ReturnType<typeof service>,
  opts: { marker?: string; header?: string; body?: Record<string, string>; staff?: string } = {},
) {
  const marker = opts.marker ?? CANCELLABLE_KEY;
  const suffix = `${receiptPath(PLAYER_ID, marker)}/cancel`;
  return handlePersonalBankingAdminOperation(mock, {
    request: new Request(`https://example.test/games/${GAME_ID}${suffix}`, {
      method: "POST",
      headers: { "content-type": "application/json", "idempotency-key": opts.header ?? marker },
      body: JSON.stringify(opts.body ?? CANCELLATION_ACCOUNT),
    }),
    gameId: GAME_ID,
    staffUserId: opts.staff ?? STAFF_ID,
    suffix,
  });
}

Deno.test("Banking cancellation preserves actor and account scope and exposes its stored terminal outcome", async () => {
  const internalKey = await bankingLedgerCorrectionKey(CANCELLABLE_KEY, STAFF_ID);
  const mock = service([], [{
    ...correctionKeyRow,
    idempotency_key: internalKey,
    status: "FAILED", result_type: "banking_correction_cancelled_v1", result_id: null,
    response_body: { ...CANCELLATION_ACCOUNT, staffUserId: STAFF_ID },
  }]);
  const expected = {
    handled: true, status: 200, body: { data: { status: "cancelled", ...CANCELLATION_ACCOUNT } },
  };
  assertEquals(await cancelCorrection(mock), expected);
  assertEquals(mock.rpcCalls, [{
    functionName: "cancel_staff_banking_correction_v1",
    args: {
      p_game_session_id: GAME_ID, p_player_id: PLAYER_ID, p_staff_user_id: STAFF_ID,
      p_idempotency_key: internalKey, p_account_type: "checking", p_currency_code: "HWC",
    },
  }]);
  assert(/^bci_[0-9a-f]{64}$/u.test(internalKey), "The public correction reference must be mapped to the private writer key.");
  assertEquals(await correctionRead(mock, { suffix: cancellationReadPath }), expected);
  const unconfirmed = { handled: true, status: 200, body: { data: { status: "unconfirmed" } } };
  assertEquals(await correctionRead(mock, { suffix: cancellationReadPath, staffUserId: OTHER_PLAYER_ID }), unconfirmed);
  assertEquals(await cancelCorrection(mock, { body: { ...CANCELLATION_ACCOUNT, currencyCode: "LUM" } }), unconfirmed);
  assert(mock.queries.every(({ table }) => table === "mutation_idempotency_keys"), "A cancelled marker has no ledger line to load.");
});

Deno.test("Banking cancellation returns an earlier posted correction and rejects mismatched references", async () => {
  const internalKey = await bankingLedgerCorrectionKey(CANCELLABLE_KEY, STAFF_ID);
  const mock = service([postedCorrection], [{ ...correctionKeyRow, idempotency_key: internalKey }]);
  assertEquals((await cancelCorrection(mock)).body.data, {
    status: "confirmed", ...CANCELLATION_ACCOUNT, amountDecimal: postedCorrection.amount, postedAt: CORRECTION_POSTED_AT,
  });
  const invalid = service();
  for (const opts of [
    { marker: CORRECTION_KEY }, { header: CORRECTION_KEY }, { marker: internalKey },
    { body: { ...CANCELLATION_ACCOUNT, accountType: "cash" } },
  ]) assertEquals((await cancelCorrection(invalid, opts)).status, 400);
  assertEquals(invalid.rpcCalls, []);
  assertEquals(invalid.queries, []);

  const suffix = `/banking/players/${PLAYER_ID}/ledger-adjustments`;
  for (const key of [internalKey, CANCELLABLE_KEY]) {
    const writer = service();
    const result = await handlePersonalBankingAdminOperation(writer, {
      request: request("POST", `/games/${GAME_ID}${suffix}`, {
        ...CANCELLATION_ACCOUNT, amount: 5, reason: "Till reconciliation", idempotencyKey: key,
      }),
      suffix, gameId: GAME_ID, staffUserId: STAFF_ID,
    });
    if (key === internalKey) {
      assertEquals(result.status, 400);
      assertEquals(writer.rpcCalls, []);
    } else {
      assertEquals(result.status, 200);
      assertEquals(writer.rpcCalls[0].args.p_idempotency_key, internalKey);
    }
  }
});
