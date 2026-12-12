import assert from "node:assert/strict";
import { loadAttendanceEnhanced } from "./readExtensions.ts";

const gameId = "10000000-0000-4000-8000-000000000001";
const playerId = "20000000-0000-4000-8000-000000000001";
const attendanceId = "30000000-0000-4000-8000-000000000001";
const boundary = new Date("2026-12-12T16:30:00.000Z");

function fixture(timezone?: string, settingsError?: Error) {
  const calls: Array<{ table: string; filters: Record<string, unknown> }> = [];
  const service = {
    from(table: string) {
      const filters: Record<string, unknown> = {};
      calls.push({ table, filters });
      const query = {
        select() {
          return query;
        },
        eq(key: string, value: unknown) {
          filters[key] = value;
          return query;
        },
        in(key: string, values: readonly string[]) {
          filters[key] = values;
          return query;
        },
        order() {
          return query;
        },
        maybeSingle() {
          if (table === "game_settings") {
            return Promise.resolve({
              data: timezone ? { attendance_window: { timezone } } : null,
              error: settingsError ?? null,
            });
          }
          assert.equal(table, "attendance_day_locks");
          return Promise.resolve({ data: null, error: null });
        },
        then(resolve: (value: unknown) => void) {
          if (table === "player_attendance_records") {
            resolve({
              data: [{
                id: attendanceId,
                player_id: playerId,
                attendance_date: filters.attendance_date,
                status: "present",
                clocked_in_at: boundary.toISOString(),
                source: "player_terminal",
              }],
              error: null,
            });
          } else {
            assert.equal(table, "ledger_entries");
            resolve({
              data: [
                { id: "ledger-reward", entry_type: "credit", amount: 12.34 },
                { id: "ledger-offset", entry_type: "debit", amount: -12.34 },
              ].filter((row) =>
                !filters.entry_type || row.entry_type === filters.entry_type
              ).map((row) => ({
                ...row,
                player_id: playerId,
                source_id: attendanceId,
                currency_code: "ECO",
                created_at: boundary.toISOString(),
              })),
              error: null,
            });
          }
        },
      };
      return query;
    },
  };
  return { service, calls };
}

const players = [{ id: playerId, displayName: "Synthetic Player" }];

Deno.test("Staff Attendance current read uses the configured class date for every query", async () => {
  for (
    const [zone, expectedZone, day] of [
      ["UTC", "UTC", "2026-12-12"],
      ["Asia/Seoul", "Asia/Seoul", "2026-12-13"],
      [undefined, "Asia/Seoul", "2026-12-13"],
    ] as const
  ) {
    const { service, calls } = fixture(zone);
    const result = await loadAttendanceEnhanced(
      service,
      gameId,
      players,
      undefined,
      boundary,
    );
    assert.equal(result.attendanceDate, day);
    assert.equal(result.timezone, expectedZone);
    assert.deepEqual(calls, [
      { table: "game_settings", filters: { game_session_id: gameId } },
      {
        table: "player_attendance_records",
        filters: { game_session_id: gameId, attendance_date: day },
      },
      {
        table: "ledger_entries",
        filters: {
          game_session_id: gameId,
          source_domain: "attendance",
          source_action: "player_clock_in_reward",
          entry_type: "credit",
          source_id: [attendanceId],
        },
      },
      {
        table: "player_attendance_records",
        filters: { game_session_id: gameId, attendance_date: day },
      },
      {
        table: "attendance_day_locks",
        filters: { game_session_id: gameId, attendance_date: day },
      },
    ]);
    assert.equal(result.attendanceRows[0].rewardAmount, 12.34);
    assert.equal(result.attendanceLedger.length, 1);
    assert.equal(result.attendanceLedger[0].attendanceDate, day);
    assert.equal(result.attendanceSummary.rewardsIssuedTotal, 12.34);
  }
});

Deno.test("Staff Attendance preserves an explicitly reviewed day", async () => {
  const { service, calls } = fixture("UTC");
  const day = "2026-12-10";
  const result = await loadAttendanceEnhanced(service, gameId, players, day);
  assert.equal(result.attendanceDate, day);
  assert.equal(result.attendanceRows[0].attendanceDate, day);
  assert.equal(calls.some(({ table }) => table === "game_settings"), false);
});

Deno.test("Staff Attendance fails before reading an unverified day", async () => {
  const error = new Error("Fixture settings unavailable");
  const { service, calls } = fixture("UTC", error);
  await assert.rejects(loadAttendanceEnhanced(service, gameId, players), error);
  assert.deepEqual(
    calls,
    [{ table: "game_settings", filters: { game_session_id: gameId } }],
  );
});
