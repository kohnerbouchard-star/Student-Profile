import type { EdgeSupabaseClient } from "../../../platform/supabase/edgeStaffSession.ts";
import { readLocalDateForTimeZone } from "../../../platform/supabase/edgeTime.ts";
import { readPlayerAttendanceWindowConfig } from "../api/attendanceHttpHelpers.ts";
import { SupabaseStaffAttendanceDailyReadRepository } from "./supabaseStaffAttendanceDailyReadRepository.ts";

type AttendanceMark = "present" | "late" | "excused" | "absent";
type PlayerAttendanceScope = {
  gameSessionId: string;
  playerId: string;
  now: Date;
};
type RecordedCheckIn = {
  readonly attendanceDate: string;
  readonly clockedInAt: string;
};

export type PlayerAttendanceToday =
  | { readonly state: "unavailable" }
  | {
    readonly state: "not_recorded";
    readonly attendanceDate: string;
    readonly timezone: string;
    readonly recentCheckIn?: RecordedCheckIn;
  }
  | {
    readonly state: "recorded";
    readonly attendanceDate: string;
    readonly timezone: string;
    readonly status: AttendanceMark;
    readonly clockedInAt: string | null;
  };

function readAttendanceMark(value: unknown): AttendanceMark | null {
  switch (value) {
    case "present":
    case "late":
    case "excused":
    case "absent":
      return value;
    default:
      return null;
  }
}

function readAttendanceInstant(value: unknown): string | null {
  return typeof value === "string" &&
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/i
        .test(value) &&
      Number.isFinite(Date.parse(value))
    ? value
    : null;
}

async function readRecentCheckIn(
  serviceClient: EdgeSupabaseClient,
  scope: PlayerAttendanceScope,
  attendanceDate: string,
  timezone: string,
): Promise<RecordedCheckIn | null> {
  try {
    const { data, error } = await serviceClient.from(
      "player_attendance_records",
    )
      .select("attendance_date,clocked_in_at")
      .eq("game_session_id", scope.gameSessionId)
      .eq("player_id", scope.playerId)
      .in("status", ["present", "late"])
      .lte("clocked_in_at", scope.now.toISOString())
      .order("clocked_in_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    const storedDate = data?.attendance_date;
    const clockedInAt = readAttendanceInstant(data?.clocked_in_at);
    if (error || !storedDate || storedDate === attendanceDate || !clockedInAt) {
      return null;
    }
    const instant = new Date(clockedInAt);
    if (
      instant > scope.now ||
      readLocalDateForTimeZone(timezone, instant) !== attendanceDate
    ) {
      return null;
    }
    return { attendanceDate: storedDate, clockedInAt };
  } catch {
    return null;
  }
}

/** Reads one class day after the caller has verified the Player session and its class. */
export async function readPlayerAttendanceToday(
  serviceClient: EdgeSupabaseClient,
  scope: PlayerAttendanceScope,
): Promise<PlayerAttendanceToday> {
  try {
    const { gameSessionId, playerId, now } = scope;
    const settings = await new SupabaseStaffAttendanceDailyReadRepository(
      serviceClient,
    ).readWindow(gameSessionId);
    if (settings.error) return { state: "unavailable" };
    const { timezone } = readPlayerAttendanceWindowConfig(
      settings.data?.attendance_window,
    );
    const attendanceDate = readLocalDateForTimeZone(timezone, now);
    const { data, error } = await serviceClient.from(
      "player_attendance_records",
    )
      .select("status,clocked_in_at")
      .eq("game_session_id", gameSessionId)
      .eq("player_id", playerId)
      .eq("attendance_date", attendanceDate)
      .maybeSingle();
    if (error) return { state: "unavailable" };
    if (data === null) {
      const recentCheckIn = await readRecentCheckIn(
        serviceClient,
        scope,
        attendanceDate,
        timezone,
      );
      return {
        state: "not_recorded",
        attendanceDate,
        timezone,
        ...(recentCheckIn ? { recentCheckIn } : {}),
      };
    }

    const status = readAttendanceMark(data?.status);
    if (!status) return { state: "unavailable" };
    const clockedInAt = readAttendanceInstant(data.clocked_in_at);
    return { state: "recorded", attendanceDate, timezone, status, clockedInAt };
  } catch {
    return { state: "unavailable" };
  }
}
