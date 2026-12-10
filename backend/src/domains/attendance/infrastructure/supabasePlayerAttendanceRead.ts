import type { EdgeSupabaseClient } from "../../../platform/supabase/edgeStaffSession.ts";
import { readLocalDateForTimeZone } from "../../../platform/supabase/edgeTime.ts";
import { readPlayerAttendanceWindowConfig } from "../api/attendanceHttpHelpers.ts";
import { SupabaseStaffAttendanceDailyReadRepository } from "./supabaseStaffAttendanceDailyReadRepository.ts";

type AttendanceMark = "present" | "late" | "excused" | "absent";

export type PlayerAttendanceToday =
  | { readonly state: "unavailable" }
  | {
    readonly state: "not_recorded";
    readonly attendanceDate: string;
    readonly timezone: string;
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

/** Reads one class day after the caller has verified the Player session and its class. */
export async function readPlayerAttendanceToday(
  serviceClient: EdgeSupabaseClient,
  scope: { gameSessionId: string; playerId: string; now: Date },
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
      return { state: "not_recorded", attendanceDate, timezone };
    }

    const status = readAttendanceMark(data?.status);
    if (!status) return { state: "unavailable" };
    const value = data.clocked_in_at;
    const clockedInAt = typeof value === "string" &&
        /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/i
          .test(value) &&
        Number.isFinite(Date.parse(value))
      ? value
      : null;
    return { state: "recorded", attendanceDate, timezone, status, clockedInAt };
  } catch {
    return { state: "unavailable" };
  }
}
