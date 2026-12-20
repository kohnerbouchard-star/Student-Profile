import assert from "node:assert/strict";
import { loadAttendanceEnhanced } from "./readExtensions.ts";

type Row = Record<string, unknown>;

function attendanceService(tables: Record<string, Row[]>) {
  return {
    from(table: string) {
      assert.ok(Object.hasOwn(tables, table), `Unexpected table: ${table}`);
      let rows = tables[table];
      const query = {
        select() {
          return query;
        },
        eq(key: string, value: unknown) {
          rows = rows.filter((row) => row[key] === value);
          return query;
        },
        in(key: string, values: unknown[]) {
          rows = rows.filter((row) => values.includes(row[key]));
          return query;
        },
        order() {
          return query;
        },
        maybeSingle() {
          return { data: rows[0] ?? null, error: null };
        },
        then(resolve: (result: { data: Row[]; error: null }) => void) {
          resolve({ data: rows, error: null });
        },
      };
      return query;
    },
  };
}

Deno.test("Admin Today reads each class date and its exact attendance rewards", async () => {
  const player = { id: "synthetic-player", displayName: "Synthetic Player" };
  const record = (gameId: string, id: string, date: string) => ({
    id,
    game_session_id: gameId,
    attendance_date: date,
    player_id: player.id,
    status: "present",
  });
  const reward = (
    gameId: string,
    id: string,
    sourceId: string,
    action: string,
    amount: number,
  ) => ({
    id,
    game_session_id: gameId,
    player_id: player.id,
    source_id: sourceId,
    source_domain: "attendance",
    entry_type: "credit",
    source_action: action,
    created_at: "2026-12-16T04:00:00Z",
    amount,
    currency_code: "ECO",
  });
  const service = attendanceService({
    game_settings: [
      {
        game_session_id: "west-class",
        attendance_window: { timezone: "America/Los_Angeles" },
      },
      {
        game_session_id: "east-class",
        attendance_window: { timezone: "Asia/Seoul" },
      },
    ],
    player_attendance_records: [
      record("west-class", "west-record", "2026-12-15"),
      record("west-class", "west-next-day", "2026-12-16"),
      record("east-class", "east-record", "2026-12-16"),
    ],
    ledger_entries: [
      reward(
        "west-class",
        "staff-reward",
        "west-record",
        "staff_scan_reward",
        7,
      ),
      {
        ...reward(
          "west-class",
          "balancing-debit",
          "west-record",
          "staff_scan_reward",
          -7,
        ),
        player_id: null,
        entry_type: "debit",
      },
      reward(
        "west-class",
        "wrong-day",
        "west-next-day",
        "staff_scan_reward",
        19,
      ),
      reward(
        "west-class",
        "manual-adjustment",
        "west-record",
        "staff_reward_adjustment",
        9,
      ),
      reward(
        "east-class",
        "other-class",
        "west-record",
        "staff_scan_reward",
        4,
      ),
      reward(
        "east-class",
        "player-reward",
        "east-record",
        "player_clock_in_reward",
        11,
      ),
    ],
    attendance_day_locks: [
      {
        game_session_id: "west-class",
        attendance_date: "2026-12-16",
        status: "locked",
      },
      {
        game_session_id: "east-class",
        attendance_date: "2026-12-16",
        status: "locked",
      },
    ],
  });
  const now = new Date("2026-12-16T04:00:00Z");
  const west = await loadAttendanceEnhanced(
    service,
    "west-class",
    [player],
    undefined,
    now,
  );
  const east = await loadAttendanceEnhanced(
    service,
    "east-class",
    [player],
    undefined,
    now,
  );
  assert.equal(west.attendanceDate, "2026-12-15");
  assert.equal(west.timezone, "America/Los_Angeles");
  assert.equal(west.attendanceLocked, false);
  assert.equal(west.attendance[0].rewardAmount, 7);
  assert.equal(west.rewardsIssuedToday, 1);
  assert.equal(west.rewardsIssuedTodayAmount, 7);
  assert.deepEqual(west.attendanceRewards.map((item: Row) => item.id), [
    "staff-reward",
  ]);
  assert.equal(east.attendanceDate, "2026-12-16");
  assert.equal(east.timezone, "Asia/Seoul");
  assert.equal(east.attendanceLocked, true);
  assert.equal(east.attendance[0].rewardAmount, 11);
  assert.deepEqual(east.attendanceRewards.map((item: Row) => item.id), [
    "player-reward",
  ]);
});

Deno.test("Admin Today follows class midnight in both daylight and standard time", async () => {
  const service = attendanceService({
    game_settings: [{
      game_session_id: "west-class",
      attendance_window: { timezone: "America/Los_Angeles" },
    }],
    player_attendance_records: [],
    attendance_day_locks: [],
  });
  for (
    const [instant, expected] of [
      ["2026-03-08T07:59:59Z", "2026-03-07"],
      ["2026-03-08T08:00:00Z", "2026-03-08"],
      ["2026-03-09T06:59:59Z", "2026-03-08"],
      ["2026-03-09T07:00:00Z", "2026-03-09"],
    ]
  ) {
    const result = await loadAttendanceEnhanced(
      service,
      "west-class",
      [],
      undefined,
      new Date(instant),
    );
    assert.equal(result.attendanceDate, expected, instant);
  }
  const explicit = await loadAttendanceEnhanced(
    service,
    "west-class",
    [],
    "2026-03-01",
    new Date("2026-03-09T07:00:00Z"),
  );
  assert.equal(explicit.attendanceDate, "2026-03-01");
});
