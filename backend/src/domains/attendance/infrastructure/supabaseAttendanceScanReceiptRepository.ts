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

function receiptUnavailable(): AdminMutationError {
  return new AdminMutationError(
    "attendance_scan_receipt_unavailable",
    "The original scan receipt could not be checked. Try again.",
    503,
    true,
  );
}

/** The already-admitted Staff and game come from the Admin request context. */
export async function readAttendanceScanReceiptForAuthorizedStaff(
  client: AdminMutationRpcClient,
  input: { gameSessionId: string; staffUserId: string; scanReceiptRef: string },
) {
  let response;
  try {
    response = await client.rpc<unknown>(
      "admin_read_attendance_scan_receipt_v1",
      {
        p_game_session_id: input.gameSessionId,
        p_staff_user_id: input.staffUserId,
        p_scan_receipt_ref: input.scanReceiptRef,
      },
    );
  } catch {
    throw receiptUnavailable();
  }
  if (response.error) throw receiptUnavailable();
  if (response.data === null) {
    throw new AdminMutationError(
      "attendance_scan_receipt_unconfirmed",
      "There is no confirmed receipt for this scan yet.",
      409,
    );
  }

  const receipt = readReceipt(response.data);
  if (!receipt) throw receiptUnavailable();
  return receipt;
}
