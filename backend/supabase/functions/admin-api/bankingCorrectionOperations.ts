import { sha256Hex } from "../../../src/platform/supabase/edgeCrypto.ts";

export const STAFF_BANKING_ADJUSTMENT_ROUTE = "admin.banking.ledger_adjustment";
export const STAFF_BANKING_ADJUSTMENT_ORIGIN = "staff_player_balance_adjustment";

const CANCELLABLE_KEY = /^bcr2_[0-9a-f]{32}$/u;
const BANKING_CORRECTION_KEY = /^bcr2?_[0-9a-f]{32}$/u;
const BANKING_PLAYER_ID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/iu;
const CANCELLATION_RESULT = "banking_correction_cancelled_v1";
const unconfirmed = { status: "unconfirmed" as const };

export function text(value: unknown): string {
  return String(value ?? "").trim();
}

export function exactBankingDecimal(value: unknown): string | null {
  return typeof value === "string" && /^-?\d{1,20}(?:\.\d{1,18})?$/u.test(value)
    ? value
    : null;
}

export function currencyCode(value: unknown): string {
  const normalized = text(value).toUpperCase();
  return /^[A-Z0-9]{3,16}$/u.test(normalized) ? normalized : "";
}

export function canonicalAccountType(value: unknown): "checking" | "savings" | "" {
  const normalized = text(value).toLowerCase();
  return normalized === "checking" || normalized === "savings"
    ? normalized
    : "";
}

export async function bankingLedgerCorrectionKey(key: string, staffUserId: string) {
  // Keep older external keys valid and reserve the new private namespace for
  // references derived from the authenticated Staff identity.
  if (key.startsWith("bci_")) return "";
  if (!CANCELLABLE_KEY.test(key)) return key;
  return `bci_${await sha256Hex(JSON.stringify([STAFF_BANKING_ADJUSTMENT_ROUTE, staffUserId, key]))}`;
}

function correctionAccount(body: Record<string, unknown> | null) {
  const accountType = body?.accountType;
  const currencyCode = body?.currencyCode;
  if ((accountType !== "checking" && accountType !== "savings") ||
      typeof currencyCode !== "string" || !/^[A-Z0-9]{3,16}$/u.test(currencyCode)) return null;
  return { accountType, currencyCode };
}

async function loadBankingCorrectionReceipt(
  service: any,
  input: {
    readonly gameId: string;
    readonly playerId: string;
    readonly staffUserId: string;
    readonly key: string;
    readonly cancellable: boolean;
  },
) {
  const mutation = await service.from("mutation_idempotency_keys")
    .select("result_id,status,result_type,response_body")
    .eq("game_session_id", input.gameId)
    .eq("player_id", input.playerId)
    .eq("route_key", STAFF_BANKING_ADJUSTMENT_ROUTE)
    .eq("idempotency_key", input.key)
    .maybeSingle();
  if (mutation.error) throw mutation.error;
  const row = mutation.data;
  if (input.cancellable && row?.status === "FAILED" && row.result_type === CANCELLATION_RESULT) {
    const response = row.response_body;
    const account = correctionAccount(response);
    if (!account || response.staffUserId !== input.staffUserId) return unconfirmed;
    return { status: "cancelled" as const, ...account };
  }
  if (row?.status !== "COMPLETED" || row.result_type !== "ledger_entry" ||
      !BANKING_PLAYER_ID.test(text(row.result_id))) return unconfirmed;

  // The mutation record lacks a Staff identifier. The exact posted line owns
  // the producer identity and confirms the prior adjustment without replaying it.
  const ledger = await service.from("ledger_entries")
    .select("account_type,currency_code,amount_decimal:amount::text,created_at")
    .eq("id", row.result_id)
    .eq("game_session_id", input.gameId)
    .eq("player_id", input.playerId)
    .eq("created_by_type", "staff_user")
    .eq("created_by_id", input.staffUserId)
    .eq("source_domain", "banking")
    .eq("source_action", STAFF_BANKING_ADJUSTMENT_ORIGIN)
    .maybeSingle();
  if (ledger.error) throw ledger.error;

  const accountType = canonicalAccountType(ledger.data?.account_type);
  const code = currencyCode(ledger.data?.currency_code);
  const amountDecimal = exactBankingDecimal(ledger.data?.amount_decimal);
  const postedAt = text(ledger.data?.created_at);
  if (!accountType || !code || !amountDecimal ||
      /^-?0+(?:\.0+)?$/u.test(amountDecimal) ||
      !Number.isFinite(Date.parse(postedAt))) return unconfirmed;

  return { status: "confirmed" as const, accountType, currencyCode: code, amountDecimal, postedAt };
}

export async function handleBankingCorrectionOperation(
  service: any,
  input: {
    readonly gameId: string;
    readonly staffUserId: string;
    readonly request: Request;
    readonly suffix: string;
  },
) {
  const match = input.suffix.match(
    /^\/banking\/players\/([^/]+)\/ledger-adjustments\/([^/]+)(\/cancel)?$/u,
  );
  if (!match) return null;
  const [, playerId, publicKey, cancelSegment] = match;
  const cancel = Boolean(cancelSegment);
  if (input.request.method !== (cancel ? "POST" : "GET")) return null;

  const cancellable = CANCELLABLE_KEY.test(publicKey);
  if (!BANKING_PLAYER_ID.test(playerId) || !BANKING_CORRECTION_KEY.test(publicKey) ||
      (cancel && (!cancellable || input.request.headers.get("idempotency-key") !== publicKey))) {
    return { handled: true, status: 400, body: {
      code: "banking_correction_reference_invalid",
      message: "The Banking correction reference is invalid.",
    } };
  }

  const key = await bankingLedgerCorrectionKey(publicKey, input.staffUserId);
  const scope = { gameId: input.gameId, staffUserId: input.staffUserId, playerId, key, cancellable };
  if (!cancel) {
    const data = await loadBankingCorrectionReceipt(service, scope);
    return { handled: true, status: 200, body: { data } };
  }

  const account = correctionAccount(await input.request.json().catch(() => null));
  if (!account) {
    return { handled: true, status: 400, body: {
      code: "banking_correction_account_invalid",
      message: "Choose the account and currency of the original correction.",
    } };
  }

  const result = await service.rpc("cancel_staff_banking_correction_v1", {
    p_game_session_id: scope.gameId,
    p_player_id: scope.playerId,
    p_staff_user_id: scope.staffUserId,
    p_idempotency_key: scope.key,
    p_account_type: account.accountType,
    p_currency_code: account.currencyCode,
  });
  if (result.error) throw result.error;

  const receipt = await loadBankingCorrectionReceipt(service, scope);
  const data = receipt.status !== "unconfirmed" &&
      receipt.accountType === account.accountType && receipt.currencyCode === account.currencyCode
    ? receipt
    : unconfirmed;
  return { handled: true, status: 200, body: { data } };
}
