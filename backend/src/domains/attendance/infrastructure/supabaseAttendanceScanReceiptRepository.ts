import {
  AdminMutationError,
  type AdminMutationRpcClient,
} from "../../../platform/supabase/adminMutation.ts";
import { isRecord } from "../../../platform/supabase/edgeParsing.ts";
import { readValidTimeZone } from "../../../platform/supabase/edgeTime.ts";

const ATTENDANCE_STATUSES = new Set(["present", "late", "absent", "excused"]);
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/u;
const INSTANT_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/u;

function isCanonicalDate(value: string): boolean {
  if (!DATE_PATTERN.test(value)) return false;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) &&
    date.toISOString().startsWith(value);
}

function isCanonicalInstant(value: string): boolean {
  if (!INSTANT_PATTERN.test(value)) return false;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) &&
    date.toISOString().slice(0, 23) === value.slice(0, 23);
}

function readReceipt(value: unknown) {
  if (
    !isRecord(value) || !isRecord(value.player) ||
    !isRecord(value.attendance) || !isRecord(value.reward)
  ) return null;

  const { displayName } = value.player;
  const { status, attendanceDate, timezone, clockedInAt, wasCreated } =
    value.attendance;
  const { amount, currencyCode } = value.reward;
  if (
    typeof displayName !== "string" || !displayName.trim() ||
    Array.from(displayName).length > 240 ||
    /[\u0000-\u001f\u007f]/u.test(displayName) ||
    typeof status !== "string" || !ATTENDANCE_STATUSES.has(status) ||
    typeof attendanceDate !== "string" || !isCanonicalDate(attendanceDate) ||
    typeof timezone !== "string" || timezone.length > 128 ||
    !readValidTimeZone(timezone, "") ||
    typeof wasCreated !== "boolean" ||
    (clockedInAt !== null &&
      (typeof clockedInAt !== "string" || !isCanonicalInstant(clockedInAt))) ||
    (wasCreated &&
      (clockedInAt === null || (status !== "present" && status !== "late"))) ||
    typeof amount !== "number" || !Number.isFinite(amount) || amount < 0 ||
    (!wasCreated && amount !== 0) ||
    typeof currencyCode !== "string" || !/^[A-Z0-9]{3,16}$/u.test(currencyCode)
  ) {
    return null;
  }

  return {
    player: { displayName },
    attendance: { status, attendanceDate, timezone, clockedInAt, wasCreated },
    reward: { amount, currencyCode },
  };
}

function recoveryUnavailable(abandon: boolean): AdminMutationError {
  return new AdminMutationError(
    abandon
      ? "attendance_scan_abandon_unavailable"
      : "attendance_scan_receipt_unavailable",
    abandon
      ? "The original scan could not be abandoned. Try again."
      : "The original scan receipt could not be checked. Try again.",
    503,
    true,
  );
}

/** The already-admitted Staff and game come from the Admin request context. */
export async function resolveAttendanceScanForAuthorizedStaff(
  client: AdminMutationRpcClient,
  input: {
    gameSessionId: string;
    staffUserId: string;
    scanReceiptRef: string;
    action: "check" | "abandon";
  },
) {
  const abandon = input.action === "abandon";
  let response;
  try {
    response = await client.rpc<unknown>(
      abandon
        ? "admin_abandon_attendance_scan_v1"
        : "admin_read_attendance_scan_receipt_v1",
      {
        p_game_session_id: input.gameSessionId,
        p_staff_user_id: input.staffUserId,
        p_scan_receipt_ref: input.scanReceiptRef,
      },
    );
  } catch {
    throw recoveryUnavailable(abandon);
  }
  if (response.error) throw recoveryUnavailable(abandon);
  if (response.data === null) {
    throw new AdminMutationError(
      abandon
        ? "attendance_scan_abandon_unconfirmed"
        : "attendance_scan_receipt_unconfirmed",
      abandon
        ? "The original scan could not be resolved yet."
        : "There is no confirmed receipt for this scan yet.",
      409,
    );
  }

  if (isRecord(response.data) && response.data.abandoned === true) {
    if (Object.keys(response.data).length !== 1) {
      throw recoveryUnavailable(abandon);
    }
    return { abandoned: true as const };
  }
  const receipt = readReceipt(response.data);
  if (!receipt) throw recoveryUnavailable(abandon);
  return { receipt };
}
