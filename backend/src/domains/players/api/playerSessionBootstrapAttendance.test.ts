import type { EdgeSupabaseClient } from "../../../platform/supabase/edgeStaffSession.ts";
import { handlePlayerSessionBootstrapRequest } from "./playerSessionBootstrapHttpHandler.ts";

const GAME = "00000000-0000-4000-8000-000000000001";
const SESSION = "00000000-0000-4000-8000-000000000011";
const PLAYER = "00000000-0000-4000-8000-000000000021";
const CREDENTIAL = "00000000-0000-4000-8000-000000000031";
const EXPIRES_AT = "2026-07-18T21:00:00.000Z";

const ATTENDANCE_DATE = "2026-07-19";
const ATTENDANCE_INSTANT = "2026-07-18T16:03:04.123456+00:00";
const ATTENDANCE_READ_TIME = "2026-07-18T16:30:00.000Z";

function attendanceBootstrapFixture(
  sessionOverrides: Record<string, unknown> = {},
) {
  return {
    player_sessions: [row({
      id: SESSION,
      game_session_id: GAME,
      player_id: PLAYER,
      status: "active",
      expires_at: EXPIRES_AT,
      revoked_at: null,
      ...sessionOverrides,
    })],
    game_sessions: [row({ id: GAME, name: "Period 2", status: "active" })],
    players: [
      row({ id: PLAYER, player_identifier: "CARD-200", status: "active" }),
    ],
    account_balances: [
      row([{ account_type: "checking", balance: 5, currency_code: "ECO" }]),
    ],
    game_settings: [row({ attendance_window: { timezone: "Asia/Seoul" } })],
  };
}

function attendanceBootstrapRequest(client: EdgeSupabaseClient) {
  return handlePlayerSessionBootstrapRequest(
    new Request(
      "https://example.test/players/me?gameId=other-class&playerId=other-player&date=2026-07-18",
      {
        headers: { "x-player-session-token": "ps_authenticated" },
      },
    ),
    {
      ...bootstrapDependencies(client),
      now: () => Date.parse(ATTENDANCE_READ_TIME),
    },
  );
}

for (
  const [title, stored, expected] of [
    [
      "exact stored instant",
      row({
        status: "late",
        clocked_in_at: ATTENDANCE_INSTANT,
        id: CREDENTIAL,
        note: "PRIVATE",
      }),
      { state: "recorded", status: "late", clockedInAt: ATTENDANCE_INSTANT },
    ],
    ["excused without scan", row({ status: "excused", clocked_in_at: null }), {
      state: "recorded",
      status: "excused",
      clockedInAt: null,
    }],
    ["no row for the class day", row(null), { state: "not_recorded" }],
    ["storage failure", { data: null, error: { message: "PRIVATE" } }, {
      state: "unavailable",
    }],
  ] as const
) {
  Deno.test(`player bootstrap scopes attendance to the authenticated class day: ${title}`, async () => {
    const fake = fakeClient({
      ...attendanceBootstrapFixture(),
      player_attendance_records: [stored, row(null)],
    });
    const response = await attendanceBootstrapRequest(fake.client);
    assertEquals(response.status, 200);
    const body = await response.json();
    const { state, ...attendance } = expected;
    assertEquals(body.attendance, {
      status: "not_configured",
      today: state === "unavailable" ? { state } : {
        state,
        attendanceDate: ATTENDANCE_DATE,
        timezone: "Asia/Seoul",
        ...attendance,
      },
    });
    assertEquals(
      fake.filters.map((filter) => JSON.parse(filter)).filter(([table]) =>
        table === "player_attendance_records"
      ),
      [
        ["player_attendance_records", "game_session_id", GAME],
        ["player_attendance_records", "player_id", PLAYER],
        ["player_attendance_records", "attendance_date", ATTENDANCE_DATE],
        ...(state === "not_recorded" ? recentCheckInFilters() : []),
      ],
    );
    const serialized = JSON.stringify(body);
    assertEquals(
      [GAME, PLAYER, CREDENTIAL].some((id) => serialized.includes(id)),
      false,
    );
    assertEquals(serialized.includes("PRIVATE"), false);
  });
}

Deno.test("Player bootstrap binds travel recovery to the authenticated session scope", async () => {
  async function read(overrides: Record<string, unknown> = {}) {
    const fake = fakeClient({
      ...attendanceBootstrapFixture(overrides),
      player_attendance_records: [row(null), row(null)],
    });
    const response = await attendanceBootstrapRequest(fake.client);
    assertEquals(response.status, 200);
    const body = await response.json();
    assertEquals(/^trs_[0-9a-f]{32}$/u.test(body.session.travelRecoveryScopeRef), true);
    assertEquals([GAME, PLAYER, SESSION].some((id) => JSON.stringify(body).includes(id)), false);
    return body.session.travelRecoveryScopeRef;
  }

  const initial = await read();
  assertEquals(await read(), initial);
  for (const key of ["id", "game_session_id", "player_id"]) {
    const changed = await read({ [key]: "00000000-0000-4000-8000-000000000071" });
    assertEquals(changed === initial, false);
  }
});

const recentCheckIn = {
  attendance_date: "2026-07-18",
  clocked_in_at: ATTENDANCE_INSTANT,
  id: CREDENTIAL,
  note: "PRIVATE",
};

for (
  const [title, supplemental, expected] of [
    ["an instant within the current class day", row(recentCheckIn), {
      recentCheckIn: {
        attendanceDate: "2026-07-18",
        clockedInAt: ATTENDANCE_INSTANT,
      },
    }],
    ["older class-day instant", row({
      ...recentCheckIn,
      clocked_in_at: "2026-07-18T14:59:59.999999+00:00",
    }), {}],
    ["future instant", row({
      ...recentCheckIn,
      clocked_in_at: "2026-07-18T16:30:00.001001+00:00",
    }), {}],
    ["missing instant", row({ ...recentCheckIn, clocked_in_at: null }), {}],
    ["offsetless instant", row({
      ...recentCheckIn,
      clocked_in_at: "2026-07-18T16:03:04.123456",
    }), {}],
    ["new row for the requested class day", row({
      ...recentCheckIn,
      attendance_date: ATTENDANCE_DATE,
    }), {}],
    ["supplemental read failure", { data: null, error: { message: "PRIVATE" } }, {}],
  ] as const
) {
  Deno.test(`player bootstrap keeps the class-day status while checking ${title}`, async () => {
    const fake = fakeClient({
      ...attendanceBootstrapFixture(),
      player_attendance_records: [row(null), supplemental],
    });
    const response = await attendanceBootstrapRequest(fake.client);
    assertEquals(response.status, 200);
    const body = await response.json();
    assertEquals(body.attendance.today, {
      state: "not_recorded",
      attendanceDate: ATTENDANCE_DATE,
      timezone: "Asia/Seoul",
      ...expected,
    });
    assertEquals(
      fake.filters.map((filter) => JSON.parse(filter)).slice(-5),
      recentCheckInFilters(),
    );
    assertEquals(JSON.stringify(body).includes("PRIVATE"), false);
    assertEquals(JSON.stringify(body).includes(CREDENTIAL), false);
  });
}

function recentCheckInFilters() {
  return [
    ["player_attendance_records", "game_session_id", GAME],
    ["player_attendance_records", "player_id", PLAYER],
    ["player_attendance_records", "lte", "clocked_in_at", ATTENDANCE_READ_TIME],
    ["player_attendance_records", "order", "clocked_in_at", false],
    ["player_attendance_records", "limit", 1],
  ];
}

for (
  const [title, fields, unavailable] of [
    ["expired session", { expires_at: "2026-07-18T16:00:00Z" }, null],
    ["invalid session expiry", { expires_at: "invalid" }, null],
    ["revoked session", { revoked_at: "2026-07-18T15:00:00Z" }, null],
    ["wrong class", {}, "game_sessions"],
    ["wrong player", {}, "players"],
  ] as const
) {
  Deno.test(`player bootstrap never reads attendance for ${title}`, async () => {
    const tables = attendanceBootstrapFixture(fields);
    if (unavailable) tables[unavailable] = [row(null)];
    const fake = fakeClient(tables);
    assertEquals((await attendanceBootstrapRequest(fake.client)).status, 401);
    assertEquals(tables.game_settings.length, 1);
    assertEquals(
      fake.filters.some((filter) =>
        filter.includes("player_attendance_records")
      ),
      false,
    );
  });
}

function bootstrapDependencies(client: EdgeSupabaseClient) {
  return {
    createServiceClient: () => client,
    readEnvironment: () => ({
      ok: true as const,
      value: {
        supabaseUrl: "http://localhost:54321",
        supabaseAnonKey: "anon",
        supabaseServiceRoleKey: "service",
      },
    }),
    hashSessionToken: (value: string) => Promise.resolve(`hash:${value}`),
  };
}

type FixtureRead = { data: unknown; error: { message: string } | null };

function row(data: unknown): FixtureRead {
  return { data, error: null };
}

function fakeClient(responses: Record<string, FixtureRead[]>) {
  const filters: string[] = [];
  const client = {
    from(table: string) {
      const response = responses[table]?.shift();
      if (!response) throw new Error(`Unexpected query for ${table}`);
      const query = {
        select() {
          return query;
        },
        eq(column: string, value: unknown) {
          filters.push(JSON.stringify([table, column, value]));
          return query;
        },
        lte(column: string, value: string) {
          filters.push(JSON.stringify([table, "lte", column, value]));
          return query;
        },
        limit(value: number) {
          filters.push(JSON.stringify([table, "limit", value]));
          return query;
        },
        maybeSingle() {
          return Promise.resolve(response);
        },
        order(column: string, options: { ascending: boolean }) {
          filters.push(JSON.stringify([table, "order", column, options.ascending]));
          return query;
        },
        then(resolve: (result: FixtureRead) => void) {
          return Promise.resolve(response).then(resolve);
        },
      };
      return query;
    },
  } as unknown as EdgeSupabaseClient;
  return { client, filters };
}

function assertEquals(actual: unknown, expected: unknown) {
  const serialized = JSON.stringify(actual);
  if (serialized !== JSON.stringify(expected)) {
    throw new Error(
      `Expected ${JSON.stringify(expected)}, received ${serialized}`,
    );
  }
}
