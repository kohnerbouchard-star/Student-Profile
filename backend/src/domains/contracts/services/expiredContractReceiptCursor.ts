import type { CompletedContractProgressPosition } from "../contracts/contractRepositoryContracts.ts";
import { contractInstant } from "./playerContractAvailabilityService.ts";

const CONTEXT = "econovaria-expired-contract-receipt-cursor-v1";
const CURSOR_FORMAT = /^pcr_[A-Za-z0-9_-]{150,230}$/u;
const PROGRESS_ID_FORMAT = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u;
const IV_LENGTH = 12;
const ENCODER = new TextEncoder();
const DECODER = new TextDecoder("utf-8", { fatal: true });

export interface ContractReceiptCursor {
  readonly asOf: string;
  readonly after: CompletedContractProgressPosition;
}

export interface ContractReceiptCursorScope {
  readonly gameSessionId: string;
  readonly playerId: string;
  readonly sessionId: string;
}

export function isContractReceiptCursor(value: string): boolean {
  return CURSOR_FORMAT.test(value);
}

export function completedContractPosition(value: {
  readonly completedAt: string | null;
  readonly id: string;
}): CompletedContractProgressPosition | null {
  const completedAt = contractInstant(value.completedAt);
  return completedAt && PROGRESS_ID_FORMAT.test(value.id) ? { completedAt, progressId: value.id } : null;
}

export async function sealContractReceiptCursor(
  cursor: ContractReceiptCursor,
  scope: ContractReceiptCursorScope,
  serverSecret: string,
): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(IV_LENGTH));
  const content = ENCODER.encode(JSON.stringify([cursor.asOf, cursor.after.completedAt, cursor.after.progressId]));
  const key = await deriveCursorKey(serverSecret);
  const sealed = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: binding(scope) }, key, content);
  return `pcr_${encodeCursorBytes(new Uint8Array([...iv, ...new Uint8Array(sealed)]))}`;
}

export async function openContractReceiptCursor(
  value: string,
  scope: ContractReceiptCursorScope,
  serverSecret: string,
): Promise<ContractReceiptCursor | null> {
  if (!isContractReceiptCursor(value)) return null;
  try {
    const encoded = value.slice(4).replace(/-/g, "+").replace(/_/g, "/");
    const bytes = Uint8Array.from(atob(encoded.padEnd(Math.ceil(encoded.length / 4) * 4, "=")), (char) => char.charCodeAt(0));
    if (`pcr_${encodeCursorBytes(bytes)}` !== value) return null;
    const key = await deriveCursorKey(serverSecret);
    const opened = await crypto.subtle.decrypt({
      name: "AES-GCM", iv: bytes.slice(0, IV_LENGTH), additionalData: binding(scope),
    }, key, bytes.slice(IV_LENGTH));
    const parts = JSON.parse(DECODER.decode(opened));
    if (!Array.isArray(parts) || parts.length !== 3 || parts.some((part) => typeof part !== "string")) return null;
    const [asOf, completedAt, progressId] = parts;
    const after = completedContractPosition({ completedAt, id: progressId });
    return asOf === contractInstant(asOf) && after && after.completedAt === completedAt && completedAt <= asOf
      ? { asOf, after }
      : null;
  } catch {
    return null;
  }
}

function binding(scope: ContractReceiptCursorScope) {
  return ENCODER.encode(JSON.stringify([CONTEXT, scope.gameSessionId, scope.playerId, scope.sessionId]));
}

async function deriveCursorKey(serverSecret: string) {
  if (!serverSecret) throw new Error("Contract receipt cursor signing material is missing");
  const material = ENCODER.encode(JSON.stringify([CONTEXT, serverSecret]));
  return await crypto.subtle.importKey("raw", await crypto.subtle.digest("SHA-256", material), "AES-GCM", false, ["encrypt", "decrypt"]);
}

function encodeCursorBytes(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes)).replace(/=+$/u, "").replace(/\+/g, "-").replace(/\//g, "_");
}
