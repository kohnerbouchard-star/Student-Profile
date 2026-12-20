import { parseStaffAttendanceScanRequestBody } from "../api/attendanceHttpHelpers.ts";
import type { EdgeSupabaseClient } from "../../../platform/supabase/edgeStaffSession.ts";
import {
  recordAttendanceForAuthorizedStaff,
  recordAttendanceScanForAuthorizedStaff,
} from "./recordAttendanceForAuthorizedStaff.ts";
import {
  assertAdminMutationError,
  assertEquals,
  FakeRpcClient,
  GAME_ID,
  identity,
  LOOKUP_DIGEST,
  PLAYER_ID,
  STAFF_ID,
} from "./recordAttendanceForAuthorizedStaff.test.fixtures.support.ts";
declare const Deno: {
  test(name: string, run: () => void | Promise<void>): void;
};

Deno.test("receipt check stays read-only until the original receipt appears, including after rollover", async () => {
  const attendance = {
    attendance_id: "00000000-0000-4000-8000-000000000401",
    attendance_status: "present",
    attendance_date: "2026-08-05",
    clocked_in_at: "2026-08-05T09:00:00.000Z",
    was_created: true,
    ledger_entry_id: "00000000-0000-4000-8000-000000000501",
    reward_amount: 2,
    currency_code: "ECO",
  };
  const context = {
    timezone: "UTC",
    player: {
      id: PLAYER_ID,
      displayName: "Avery Stone",
      rosterLabel: "A-1",
      playerIdentifier: "RFID:04A1B2C3",
      status: "active",
    },
    reward: {
      configuredBaseAmount: 2,
      effectiveAmount: 2,
      baseCurrencyCode: "ECO",
      currencyCode: "ECO",
      currencyMode: "fixed",
      countryCode: null,
      incomeModifier: 1,
      exchangeRateIndex: 1,
    },
  };
  let originalCommitted = false;
  const client = new FakeRpcClient((name) => {
    if (name !== "admin_read_mutation_replay_v1") {
      throw new Error("recovery performed a new mutation RPC");
    }
    if (!originalCommitted) return [{ has_replay: false, response_status: null, response_body: null }];
    return [{
      has_replay: true,
      response_status: 200,
      response_body: { attendance, context },
    }];
  });
  const failRead = () => Promise.reject(new Error("mutable read must not run"));
  const checkReceipt = () => recordAttendanceScanForAuthorizedStaff(
    {
      gameSessionId: GAME_ID,
      staffUserId: STAFF_ID,
      body: { playerId: "SECRET-4826", deviceTimezone: "UTC", expectedAttendanceDate: "2026-08-05", recoverOnly: true },
      identity: identity("scan-attendance-key-0002"),
    },
    client as unknown as EdgeSupabaseClient,
    {
      deriveCredentialLookupDigest: () => Promise.resolve(LOOKUP_DIGEST),
      now: () => new Date("2026-08-06T01:00:00.000Z"),
      readPlayer: failRead,
      readAttendanceWindow: failRead,
    },
  );

  await assertAdminMutationError(checkReceipt, "attendance_scan_receipt_unconfirmed", 409);
  originalCommitted = true;
  const result = await checkReceipt();
  assertEquals(client.calls.length, 2);
  assertEquals(client.calls[0]?.args, client.calls[1]?.args);
  assertEquals(result.replayed, true);
  assertEquals(result.player.id, PLAYER_ID);
  assertEquals(result.attendance.attendance_date, "2026-08-05");
  assertEquals(result.attendance.reward_amount, 2);
  assertEquals(client.calls[0]?.args.p_request_payload, {
    operation: "scan", scanValueLookupDigest: LOOKUP_DIGEST, deviceTimezone: "UTC",
    expectedAttendanceDate: "2026-08-05",
  });
});

Deno.test("an absent reviewed scan cannot post or evaluate reward after the server scanner day changes", async () => {
  const client = new FakeRpcClient((name) => {
    if (name !== "admin_read_mutation_replay_v1") {
      throw new Error("changed scanner day performed a write RPC");
    }
    return [{ has_replay: false, response_status: null, response_body: null }];
  });
  await assertAdminMutationError(
    () => recordAttendanceScanForAuthorizedStaff({
      gameSessionId: GAME_ID,
      staffUserId: STAFF_ID,
      body: { playerId: "SYNTHETIC-CARD", deviceTimezone: "America/Los_Angeles", expectedAttendanceDate: "2026-08-05" },
      identity: identity("scan-attendance-key-0003"),
    }, client as unknown as EdgeSupabaseClient, {
      now: () => new Date("2026-08-07T05:30:00.000Z"),
      deriveCredentialLookupDigest: () => Promise.resolve(LOOKUP_DIGEST),
      readPlayer: () => Promise.resolve({
        id: PLAYER_ID, status: "active", display_name: "Fixture Student", roster_label: null, player_identifier: null,
      }),
      readAttendanceWindow: () => Promise.resolve({ timezone: "Asia/Seoul" }),
      resolveRewardPolicy: () => Promise.reject(new Error("changed scanner day evaluated a reward")),
    }),
    "attendance_scan_day_changed",
    409,
  );
  assertEquals(client.calls.length, 1);
  assertEquals(client.calls[0]?.args.p_game_session_id, GAME_ID);
  assertEquals(client.calls[0]?.args.p_staff_user_id, STAFF_ID);
});

Deno.test("scanner date guard accepts omitted dates and canonical leap-day values", () => {
  assertEquals(parseStaffAttendanceScanRequestBody({ playerId: "SYNTHETIC-CARD" }), {
    playerId: "SYNTHETIC-CARD", deviceTimezone: null,
  });
  assertEquals(parseStaffAttendanceScanRequestBody({
    playerId: "SYNTHETIC-CARD", expectedAttendanceDate: "2028-02-29",
  }).expectedAttendanceDate, "2028-02-29");
  const receiptCheck = parseStaffAttendanceScanRequestBody({
    originalPlayerId: "SYNTHETIC-CARD", recoverOnly: true,
  });
  assertEquals(receiptCheck.playerId, "SYNTHETIC-CARD");
  assertEquals(receiptCheck.deviceTimezone, null);
  assertEquals(receiptCheck.recoverOnly, true);
  for (const recoveryBody of [
    { playerId: "SYNTHETIC-CARD", recoverOnly: "true" },
    { originalPlayerId: "SYNTHETIC-CARD", recoverOnly: false },
    { originalPlayerId: "SYNTHETIC-CARD", recoverOnly: true, playerId: "OTHER-CARD" },
    { originalPlayerId: "SYNTHETIC-CARD", recoverOnly: true, accessCode: null },
    { data: { originalPlayerId: "SYNTHETIC-CARD", recoverOnly: true, scanValue: "OTHER-CARD" } },
  ]) {
    let invalidRecoveryMode: unknown;
    try {
      parseStaffAttendanceScanRequestBody(recoveryBody);
    } catch (error) {
      invalidRecoveryMode = (error as { code?: string }).code;
    }
    assertEquals(invalidRecoveryMode, "invalid_scan_recovery_mode");
  }
  for (const expectedAttendanceDate of [null, 20280229, "2026-02-29", "2028-02-29T01:00:00Z", ""]) {
    let code: unknown;
    try {
      parseStaffAttendanceScanRequestBody({ playerId: "SYNTHETIC-CARD", expectedAttendanceDate });
    } catch (error) {
      code = (error as { code?: string }).code;
    }
    assertEquals(code, "invalid_attendance_date");
  }
});

Deno.test("attendance database failures never produce a success result", async () => {
  const client = new FakeRpcClient(() => null, {
    message: "database write failed with internal details",
  });

  await assertAdminMutationError(
    () =>
      recordAttendanceForAuthorizedStaff({
        gameSessionId: GAME_ID,
        staffUserId: STAFF_ID,
        operation: "manual",
        playerId: PLAYER_ID,
        attendanceDate: "2026-08-05",
        status: "absent",
        clockedInAt: null,
        note: null,
        rewardAmount: null,
        currencyCode: null,
        responseContext: { corrected: true },
        requestPayload: { operation: "manual", playerId: PLAYER_ID },
        identity: identity("manual-attendance-key-0002"),
      }, client),
    "attendance_write_failed",
    500,
  );
});
