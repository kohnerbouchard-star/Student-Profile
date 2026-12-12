import { EdgeActivationError } from "../../../platform/supabase/edgeResponse.ts";
import {
  isRecord,
  normalizeCurrencyCode,
  parseOptionalText,
  parseRequiredText,
} from "../../../platform/supabase/edgeParsing.ts";
import {
  readLocalDateForTimeZone,
  readOptionalNonNegativeAmount,
  readOptionalTimeMinutes,
  readValidTimeZone,
} from "../../../platform/supabase/edgeTime.ts";

export interface PlayerAttendanceClockInRpcRow {
  readonly attendance_id: string;
  readonly attendance_status: string;
  readonly attendance_date: string;
  readonly clocked_in_at: string;
  readonly was_created: boolean;
  readonly ledger_entry_id: string | null;
  readonly reward_amount: number | string;
  readonly currency_code: string;
}

export function readPlayerAttendanceClockInRpcRow(
  value: unknown,
): PlayerAttendanceClockInRpcRow | null {
  if (!Array.isArray(value)) {
    return null;
  }

  const row = value[0];

  if (!isRecord(row)) {
    return null;
  }

  if (
    typeof row.attendance_id !== "string" ||
    typeof row.attendance_status !== "string" ||
    typeof row.attendance_date !== "string" ||
    typeof row.clocked_in_at !== "string" ||
    typeof row.was_created !== "boolean" ||
    typeof row.currency_code !== "string"
  ) {
    return null;
  }

  const ledgerEntryId = row.ledger_entry_id;
  if (ledgerEntryId !== null && typeof ledgerEntryId !== "string") {
    return null;
  }

  if (
    typeof row.reward_amount !== "number" &&
    typeof row.reward_amount !== "string"
  ) {
    return null;
  }

  return {
    attendance_id: row.attendance_id,
    attendance_status: row.attendance_status,
    attendance_date: row.attendance_date,
    clocked_in_at: row.clocked_in_at,
    was_created: row.was_created,
    ledger_entry_id: ledgerEntryId as string | null,
    reward_amount: row.reward_amount,
    currency_code: row.currency_code,
  };
}

export function mapAttendanceClockInRpcError(message: string): {
  readonly code: string;
  readonly message: string;
  readonly status: number;
  readonly retryable: boolean;
} {
  switch (message.trim().toUpperCase()) {
    case "GAME_SESSION_REQUIRED":
    case "PLAYER_REQUIRED":
    case "ATTENDANCE_DATE_REQUIRED":
    case "INVALID_ATTENDANCE_STATUS":
    case "INVALID_REWARD_AMOUNT":
    case "INVALID_CURRENCY_CODE":
      return {
        code: "invalid_attendance_clock_in",
        message: "Attendance clock-in request is invalid.",
        status: 400,
        retryable: false,
      };

    case "PLAYER_NOT_FOUND":
      return {
        code: "player_not_found",
        message: "Player was not found for this game session.",
        status: 404,
        retryable: false,
      };

    default:
      return {
        code: "attendance_clock_in_failed",
        message: "Attendance clock-in failed.",
        status: 500,
        retryable: false,
      };
  }
}

export function readAttendanceDateQuery(
  value: string | null,
  timeZone: string,
): string {
  const rawDate = value?.trim();

  if (!rawDate) {
    return readLocalDateForTimeZone(timeZone);
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(rawDate)) {
    throw new EdgeActivationError(
      "invalid_attendance_date",
      "date must use YYYY-MM-DD format.",
      400,
    );
  }

  const parsedDate = new Date(`${rawDate}T00:00:00.000Z`);

  if (
    Number.isNaN(parsedDate.getTime()) ||
    parsedDate.toISOString().slice(0, 10) !== rawDate
  ) {
    throw new EdgeActivationError(
      "invalid_attendance_date",
      "date must be a real calendar date.",
      400,
    );
  }

  return rawDate;
}

export interface StaffAttendanceScanRequestBody {
  readonly playerId: string;
  readonly deviceTimezone: string | null;
  readonly expectedAttendanceDate?: string;
  readonly recoverOnly?: boolean;
}

export type AttendanceRewardCurrencyMode = "player_country" | "fixed";

export interface PlayerAttendanceWindowConfig {
  readonly timezone: string;
  readonly lateCutoffMinutes: number | null;
  readonly presentRewardAmount: number;
  readonly lateRewardAmount: number;
  readonly currencyCode: string;
  readonly currencyMode: AttendanceRewardCurrencyMode;
  readonly applyDifficultyIncomeModifier: boolean;
}

const DEFAULT_PRESENT_REWARD_AMOUNT = 1;
const DEFAULT_LATE_REWARD_AMOUNT = 0;

export function readPlayerAttendanceWindowConfig(
  value: unknown,
): PlayerAttendanceWindowConfig {
  const attendanceWindow = isRecord(value) ? value : {};
  const timezone = readValidTimeZone(attendanceWindow.timezone, "Asia/Seoul");
  const lateCutoffMinutes = readOptionalTimeMinutes(
    attendanceWindow.lateCutoff,
  );
  const presentRewardAmount = readOptionalNonNegativeAmount(
    attendanceWindow.presentRewardAmount ?? DEFAULT_PRESENT_REWARD_AMOUNT,
  );
  const lateRewardAmount = readOptionalNonNegativeAmount(
    attendanceWindow.lateRewardAmount ?? DEFAULT_LATE_REWARD_AMOUNT,
  );
  const currencyCode = normalizeCurrencyCode(
    parseOptionalText(attendanceWindow.currencyCode) ?? "ECO",
  );
  const currencyMode = readAttendanceRewardCurrencyMode(
    attendanceWindow.currencyMode,
  );
  const applyDifficultyIncomeModifier = readOptionalBoolean(
    attendanceWindow.applyDifficultyIncomeModifier,
    false,
  );

  return {
    timezone,
    lateCutoffMinutes,
    presentRewardAmount,
    lateRewardAmount,
    currencyCode,
    currencyMode,
    applyDifficultyIncomeModifier,
  };
}

function readAttendanceRewardCurrencyMode(
  value: unknown,
): AttendanceRewardCurrencyMode {
  return parseOptionalText(value)?.trim().toLowerCase() === "player_country"
    ? "player_country"
    : "fixed";
}

function readOptionalBoolean(value: unknown, fallback: boolean): boolean {
  if (typeof value === "boolean") return value;
  const normalized = typeof value === "string"
    ? value.trim().toLowerCase()
    : "";
  if (["true", "1", "yes", "on"].includes(normalized)) return true;
  if (["false", "0", "no", "off"].includes(normalized)) return false;
  return fallback;
}

function firstDefined(
  record: Record<string, unknown>,
  keys: readonly string[],
): unknown {
  for (const key of keys) {
    const value = record[key];
    if (value !== undefined && value !== null) return value;
  }
  return undefined;
}

const SCAN_PAYLOAD_ENVELOPES = ["scan", "player", "data", "payload"] as const;

const SCAN_RECOVERY_FIELDS = ["scanReceiptRef", "abandonScanReceiptRef"] as const;

function hasStaffAttendanceScanReceiptReference(body: Record<string, unknown>): boolean {
  return SCAN_RECOVERY_FIELDS.some((field) => Object.hasOwn(body, field) ||
    SCAN_PAYLOAD_ENVELOPES.some((key) => {
      const nested = body[key];
      return isRecord(nested) && Object.hasOwn(nested, field);
    }));
}

export function readStaffAttendanceScanRecovery(
  request: Request,
  body: Record<string, unknown>,
  suffix: string,
): { action: "check" | "abandon"; scanReceiptRef: string } | null {
  if (!hasStaffAttendanceScanReceiptReference(body)) return null;

  const abandon = Object.hasOwn(body, "abandonScanReceiptRef");
  const reference = abandon ? body.abandonScanReceiptRef : body.scanReceiptRef;
  if (suffix !== "/attendance/scan" ||
    Object.keys(body).length !== 1 ||
    request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json" ||
    typeof reference !== "string" || !/^asr_[0-9a-f]{32}$/u.test(reference) ||
    request.headers.get("idempotency-key") !== reference) {
    throw new EdgeActivationError(
      "invalid_attendance_scan_receipt_ref",
      "Use only the original receipt reference and its matching Idempotency-Key.",
      400,
    );
  }
  return { action: abandon ? "abandon" : "check", scanReceiptRef: reference };
}

function normalizedPayload(
  value: Record<string, unknown>,
): Record<string, unknown> {
  for (const key of SCAN_PAYLOAD_ENVELOPES) {
    const nested = value[key];
    if (isRecord(nested)) return { ...value, ...nested };
  }
  return value;
}

export async function readStaffAttendanceScanRequestBody(
  request: Request,
): Promise<StaffAttendanceScanRequestBody> {
  let value: unknown;

  try {
    value = await request.json();
  } catch {
    throw new EdgeActivationError(
      "invalid_request_body",
      "Request body must be a JSON object.",
      400,
    );
  }

  return parseStaffAttendanceScanRequestBody(value);
}

const STAFF_SCAN_CREDENTIAL_FIELDS = [
  "playerId",
  "studentCode",
  "accessCode",
  "playerCode",
  "scannedCode",
  "scanValue",
  "qrCode",
  "code",
  "value",
  "scan",
] as const;

export function parseStaffAttendanceScanRequestBody(
  value: unknown,
): StaffAttendanceScanRequestBody {
  if (!isRecord(value)) {
    throw new EdgeActivationError(
      "invalid_request_body",
      "Request body must be a JSON object.",
      400,
    );
  }

  if (hasStaffAttendanceScanReceiptReference(value)) {
    throw new EdgeActivationError(
      "invalid_attendance_scan_receipt_ref",
      "A receipt reference cannot be used as a scan credential.",
      400,
    );
  }

  const payload = normalizedPayload(value);
  const expectedDay = payload.expectedAttendanceDate;
  const recoverOnly = payload.recoverOnly;
  if (recoverOnly !== undefined && typeof recoverOnly !== "boolean") {
    throw new EdgeActivationError(
      "invalid_scan_recovery_mode",
      "The scan recovery mode must be a Boolean value.",
      400,
    );
  }
  const hasOriginal = Object.hasOwn(payload, "originalPlayerId");
  const hasScanCredential = STAFF_SCAN_CREDENTIAL_FIELDS.some((field) => Object.hasOwn(payload, field));
  if ((recoverOnly === true && hasScanCredential) || (recoverOnly !== true && hasOriginal)) {
    throw new EdgeActivationError(
      "invalid_scan_recovery_mode",
      "Choose either a new scan credential or the original credential for recovery.",
      400,
    );
  }
  if (expectedDay !== undefined &&
    (typeof expectedDay !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(expectedDay))) {
    throw new EdgeActivationError(
      "invalid_attendance_date",
      "The expected attendance date must use YYYY-MM-DD format.",
      400,
    );
  }

  return {
    ...(typeof expectedDay === "string"
      ? { expectedAttendanceDate: readAttendanceDateQuery(expectedDay, "UTC") }
      : {}),
    ...(recoverOnly === true ? { recoverOnly } : {}),
    playerId: recoverOnly === true
      ? parseRequiredText(payload.originalPlayerId, "originalPlayerId", "The original Player ID is required.")
      : parseRequiredText(firstDefined(payload, STAFF_SCAN_CREDENTIAL_FIELDS), "playerId", "Player ID is required."),
    deviceTimezone: parseOptionalText(
      firstDefined(payload, ["deviceTimezone", "timezone", "timeZone"]),
    ),
  };
}
