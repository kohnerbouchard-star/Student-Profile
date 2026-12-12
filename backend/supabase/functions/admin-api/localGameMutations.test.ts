import { handleLocalAdminGameMutation } from "./localGameMutations.ts";
import { createAdminRequestApplicationContext } from "./adminRequestApplicationContext.ts";

declare const Deno: {
  test(name: string, run: () => void | Promise<void>): void;
};

const GAME_ID = "00000000-0000-4000-8000-000000000101";
const STAFF_ID = "00000000-0000-4000-8000-000000000201";

Deno.test("every affected ordinary route family terminates in the local dispatcher", async () => {
  const cases = [
    ["POST", "/players", {}],
    ["POST", "/attendance/scans", {}],
    ["POST", "/attendance/corrections", {}],
    ["POST", "/store/items", {}],
    ["POST", "/contracts", {}],
    ["PATCH", "/settings", {}],
    ["POST", "/join-code/reset", { browserSelectedCode: "FORGED" }],
  ] as const;
  let rpcCalls = 0;
  let fetchCalls = 0;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = () => {
    fetchCalls += 1;
    return Promise.resolve(new Response(null, { status: 500 }));
  };

  try {
    for (const [method, suffix, body] of cases) {
      const result = await handleLocalAdminGameMutation(
        {
          rpc<T>() {
            rpcCalls += 1;
            return Promise.resolve({ data: null as T | null, error: null });
          },
        } as never,
        {
          request: new Request(
            `https://example.test/games/${GAME_ID}${suffix}`,
            {
              method,
              headers: {
                "content-type": "application/json",
                "idempotency-key": `local-dispatch-${method.toLowerCase()}-${
                  suffix.replace(/[^a-z]+/gi, "-")
                }`,
              },
              body: JSON.stringify(body),
            },
          ),
          applicationContext: adminContext(),
          suffix,
          gameSession: {
            id: GAME_ID,
            name: "Local Handler Test",
            status: "active",
          },
        },
      );

      assertEquals(result.handled, true);
      if (result.handled) assertEquals(result.status, 400);
    }
  } finally {
    globalThis.fetch = originalFetch;
  }

  assertEquals(rpcCalls, 0);
  assertEquals(fetchCalls, 0);
});

Deno.test("Admin Game Sessions mutation identity stays separate from request context", async () => {
  const applicationContext = adminContext();
  const calls: Array<{
    readonly name: string;
    readonly args: Record<string, unknown>;
  }> = [];
  const service = {
    rpc<T>(name: string, args: Record<string, unknown>) {
      calls.push({ name, args });
      return Promise.resolve({
        data: [{
          response_status: 200,
          response_body: {
            joinCode: {
              game_join_code: "ECO-ROTATED-043",
              game_join_code_status: "active",
              updated_at: "2026-08-18T03:00:00.000Z",
            },
          },
          was_replayed: false,
        }] as T,
        error: null,
      });
    },
  };
  const result = await handleLocalAdminGameMutation(service as never, {
    request: new Request(
      `https://example.test/games/${GAME_ID}/join-code/reset`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "idempotency-key": "admin-join-reset-001",
          "x-request-id": "mutation-request-001",
        },
        body: JSON.stringify({}),
      },
    ),
    applicationContext,
    suffix: "/join-code/reset",
    gameSession: {
      id: GAME_ID,
      name: "Local Handler Test",
      status: "active",
    },
  });

  assertEquals(result.handled, true);
  assertEquals(calls[0]?.name, "admin_rotate_game_join_code_v1");
  assertEquals(calls[0]?.args.p_game_session_id, GAME_ID);
  assertEquals(calls[0]?.args.p_staff_user_id, STAFF_ID);
  assertEquals(calls[0]?.args.p_idempotency_key, "admin-join-reset-001");
  assertEquals(calls[0]?.args.p_request_id, "mutation-request-001");
  assertEquals(
    calls[0]?.args.p_request_id === applicationContext.requestId,
    false,
  );
  assertEquals(JSON.stringify(result).includes(STAFF_ID), false);
  assertEquals(
    JSON.stringify(result).includes(applicationContext.requestId),
    false,
  );
});

Deno.test("a genuinely distinct write remains available to later routers", async () => {
  const result = await handleLocalAdminGameMutation({} as never, {
    request: new Request(
      `https://example.test/games/${GAME_ID}/contracts/contract-1/progress/progress-1/review`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "approve" }),
      },
    ),
    applicationContext: adminContext(),
    suffix: "/contracts/contract-1/progress/progress-1/review",
    gameSession: { id: GAME_ID, name: "Local Handler Test", status: "active" },
  });

  assertEquals(result, { handled: false });
});

const SCAN_RECEIPT_REF = "asr_0123456789abcdef0123456789abcdef";
const SCAN_RECEIPT = {
  player: { displayName: "Synthetic Player · 학생" },
  attendance: {
    status: "present",
    attendanceDate: "2026-12-12",
    timezone: "UTC",
    clockedInAt: "2026-12-12T13:32:37.540429Z",
    wasCreated: true,
  },
  reward: { amount: 12.34, currencyCode: "ECO" },
};

function scanReceiptContext(
  body: Record<string, unknown>,
  headers: Record<string, string> = { "Idempotency-Key": SCAN_RECEIPT_REF },
  suffix = "/attendance/scan",
) {
  return {
    request: new Request(`https://example.test/games/${GAME_ID}${suffix}`, {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(body),
    }),
    applicationContext: adminContext(),
    gameSession: { id: GAME_ID, name: "Local Handler Test", status: "active" },
    suffix,
  };
}

Deno.test("Attendance receipt-only POST picks one trusted-scope reader and preserves exact clock", async () => {
  const calls: { name: string; args: Record<string, unknown> }[] = [];
  const service = {
    rpc(name: string, args: Record<string, unknown>) {
      calls.push({ name, args });
      return Promise.resolve({
        error: null,
        data: {
          ...SCAN_RECEIPT,
          player: {
            ...SCAN_RECEIPT.player,
            playerIdentifier: "removed-synthetic-card",
          },
          attendance: {
            ...SCAN_RECEIPT.attendance,
            id: "private-attendance-record",
          },
          reward: {
            ...SCAN_RECEIPT.reward,
            ledgerEntryId: "private-ledger-entry",
          },
          context: { requestFingerprint: "private-request-fingerprint" },
        },
      });
    },
  };

  const response = await handleLocalAdminGameMutation(
    service as never,
    scanReceiptContext({ scanReceiptRef: SCAN_RECEIPT_REF }),
  );
  assertEquals(response, {
    handled: true,
    status: 200,
    body: { ok: true, receipt: SCAN_RECEIPT },
  });
  assertEquals(calls, [{
    name: "admin_read_attendance_scan_receipt_v1",
    args: {
      p_game_session_id: GAME_ID,
      p_staff_user_id: STAFF_ID,
      p_scan_receipt_ref: SCAN_RECEIPT_REF,
    },
  }]);
});

Deno.test("Attendance receipt marker requires its raw JSON shape and canonical header", async () => {
  const key = { "Idempotency-Key": SCAN_RECEIPT_REF };
  const cases = [
    scanReceiptContext({ scanReceiptRef: SCAN_RECEIPT_REF }, {
      "x-idempotency-key": SCAN_RECEIPT_REF,
    }),
    scanReceiptContext({ scanReceiptRef: SCAN_RECEIPT_REF }, {}),
    scanReceiptContext({ scanReceiptRef: SCAN_RECEIPT_REF }, {
      ...key,
      "x-idempotency-key": "wrong-receipt-key",
    }),
    scanReceiptContext({ scanReceiptRef: SCAN_RECEIPT_REF }, {
      "Idempotency-Key": "different-receipt-key",
    }),
    scanReceiptContext({
      scanReceiptRef: SCAN_RECEIPT_REF.replace("asr_", "ASR_"),
    }, key),
    scanReceiptContext({ scanReceiptRef: SCAN_RECEIPT_REF + " " }, key),
    scanReceiptContext({ scanReceiptRef: null }, key),
    scanReceiptContext({
      scanReceiptRef: SCAN_RECEIPT_REF,
      playerId: "synthetic-card",
    }, key),
    scanReceiptContext({
      scanReceiptRef: SCAN_RECEIPT_REF,
      originalPlayerId: "synthetic-card",
      recoverOnly: true,
    }, key),
    scanReceiptContext(
      { scanReceiptRef: SCAN_RECEIPT_REF, gameId: GAME_ID },
      key,
    ),
    scanReceiptContext({
      scanReceiptRef: SCAN_RECEIPT_REF,
      adminOperation: "scan",
    }, key),
    scanReceiptContext({ scanReceiptRef: SCAN_RECEIPT_REF }, {
      ...key,
      "content-type": "text/plain",
    }),
    scanReceiptContext({
      playerId: "synthetic-card",
      data: { scanReceiptRef: SCAN_RECEIPT_REF },
    }, key),
    scanReceiptContext(
      { scanReceiptRef: SCAN_RECEIPT_REF },
      key,
      "/attendance/scans",
    ),
  ];
  for (const context of cases) {
    const response = await handleLocalAdminGameMutation({
      rpc() {
        throw new Error("Malformed lookup must not read or write any receipt");
      },
    } as never, context);
    assertEquals(response.handled && response.status, 400);
  }
});

Deno.test("Attendance receipt-only pending and upstream failure never route to scan writer", async () => {
  const cases = [
    {
      data: null,
      error: null,
      status: 409,
      code: "attendance_scan_receipt_unconfirmed",
      retryable: false,
    },
    {
      data: null,
      error: { message: "private-error-detail" },
      status: 503,
      code: "attendance_scan_receipt_unavailable",
      retryable: true,
    },
    {
      data: {
        ...SCAN_RECEIPT,
        attendance: { ...SCAN_RECEIPT.attendance, clockedInAt: null },
      },
      error: null,
      status: 503,
      code: "attendance_scan_receipt_unavailable",
      retryable: true,
    },
    {
      data: [SCAN_RECEIPT],
      error: null,
      status: 503,
      code: "attendance_scan_receipt_unavailable",
      retryable: true,
    },
  ];
  for (const { data, error, status, code, retryable } of cases) {
    const reads: string[] = [];
    const response = await handleLocalAdminGameMutation({
      rpc(name: string) {
        reads.push(name);
        return Promise.resolve({ data, error });
      },
    } as never, scanReceiptContext({ scanReceiptRef: SCAN_RECEIPT_REF }));
    assertEquals(reads, ["admin_read_attendance_scan_receipt_v1"]);
    assertEquals(response.handled && response.status, status);
    if (response.handled) {
      const error = response.body.error as Record<string, unknown>;
      assertEquals(error.code, code);
      assertEquals(error.retryable, retryable);
      assertEquals(
        JSON.stringify(response.body).includes("private-error-detail"),
        false,
      );
    }
  }
});

Deno.test("Attendance receipt-only duplicate preserves an existing excused row without a clock or reward", async () => {
  const receipt = {
    ...SCAN_RECEIPT,
    attendance: {
      ...SCAN_RECEIPT.attendance,
      status: "excused",
      clockedInAt: null,
      wasCreated: false,
    },
    reward: { ...SCAN_RECEIPT.reward, amount: 0 },
  };
  const response = await handleLocalAdminGameMutation({
    rpc() {
      return Promise.resolve({ data: receipt, error: null });
    },
  } as never, scanReceiptContext({ scanReceiptRef: SCAN_RECEIPT_REF }));
  assertEquals(response, {
    handled: true,
    status: 200,
    body: { ok: true, receipt },
  });
});

Deno.test("Attendance abandon only confirms the recorded winner or its exact durable fence", async () => {
  const fence = { abandoned: true };
  const cases = [
    ["abandonScanReceiptRef", fence, fence],
    ["abandonScanReceiptRef", SCAN_RECEIPT, { receipt: SCAN_RECEIPT }],
    ["scanReceiptRef", fence, fence],
  ] as const;
  for (const [field, data, outcome] of cases) {
    const calls: { name: string; args: Record<string, unknown> }[] = [];
    const response = await handleLocalAdminGameMutation({
      rpc(name: string, args: Record<string, unknown>) {
        calls.push({ name, args });
        return Promise.resolve({ data, error: null });
      },
    } as never, scanReceiptContext({ [field]: SCAN_RECEIPT_REF }));
    assertEquals(response, {
      handled: true,
      status: 200,
      body: { ok: true, ...outcome },
    });
    assertEquals(calls, [{
      name: field === "abandonScanReceiptRef"
        ? "admin_abandon_attendance_scan_v1"
        : "admin_read_attendance_scan_receipt_v1",
      args: {
        p_game_session_id: GAME_ID,
        p_staff_user_id: STAFF_ID,
        p_scan_receipt_ref: SCAN_RECEIPT_REF,
      },
    }]);
  }
});

Deno.test("Attendance abandon refuses mixed credentials and keeps an unconfirmed or invalid response pending", async () => {
  for (
    const body of [
      {
        abandonScanReceiptRef: SCAN_RECEIPT_REF,
        scanReceiptRef: SCAN_RECEIPT_REF,
      },
      { abandonScanReceiptRef: SCAN_RECEIPT_REF, playerId: "synthetic-card" },
      {
        abandonScanReceiptRef: SCAN_RECEIPT_REF,
        recoverOnly: true,
        originalPlayerId: "synthetic-card",
      },
      {
        playerId: "synthetic-card",
        payload: { abandonScanReceiptRef: SCAN_RECEIPT_REF },
      },
      { abandonScanReceiptRef: "asr_abcd" },
    ]
  ) {
    const response = await handleLocalAdminGameMutation({
      rpc() {
        throw new Error("Malformed abandon must not invoke the database");
      },
    } as never, scanReceiptContext(body));
    assertEquals(response.handled && response.status, 400);
  }

  const unavailable = "attendance_scan_abandon_unavailable";
  const malformed = { abandoned: true, privateContext: "private" };
  const cases = [
    [null, null, 409, "attendance_scan_abandon_unconfirmed"],
    [malformed, null, 503, unavailable],
    [null, { message: "private database failure" }, 503, unavailable],
  ] as const;
  for (const [data, error, status, code] of cases) {
    const calls: string[] = [];
    const response = await handleLocalAdminGameMutation(
      {
        rpc(name: string) {
          calls.push(name);
          return Promise.resolve({ data, error });
        },
      } as never,
      scanReceiptContext({ abandonScanReceiptRef: SCAN_RECEIPT_REF }),
    );
    assertEquals(calls, ["admin_abandon_attendance_scan_v1"]);
    assertEquals(response.handled && response.status, status);
    if (response.handled) {
      const envelope = response.body.error as Record<string, unknown>;
      assertEquals(envelope.code, code);
      assertEquals(envelope.retryable, status === 503);
      assertEquals(JSON.stringify(response.body).includes("private"), false);
    }
  }
});

function adminContext() {
  return createAdminRequestApplicationContext({
    ownedGame: { id: GAME_ID },
    staffUserId: STAFF_ID,
    requestId: "server-admin-local-mutation-001",
    security: {
      ok: true,
      assuranceLevel: "aal2",
      permissions: [
        "attendance.manage",
        "contracts.manage",
        "game.update",
        "players.manage",
        "settings.manage",
        "store.manage",
      ],
      requiredPermission: "game.update",
    },
  });
}

function assertEquals(actual: unknown, expected: unknown): void {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(
      `Expected ${JSON.stringify(expected)}, received ${
        JSON.stringify(actual)
      }.`,
    );
  }
}
