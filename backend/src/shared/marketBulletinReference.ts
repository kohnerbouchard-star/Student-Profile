import { sha256Hex } from "../platform/supabase/edgeCrypto.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;
export const MARKET_BULLETIN_REFERENCE = /^mnb_[0-9a-f]{64}$/u;

export function isMarketBulletinReference(value: unknown): value is string {
  return typeof value === "string" && MARKET_BULLETIN_REFERENCE.test(value);
}

export async function marketBulletinReference(gameId: string, eventRowId: string): Promise<string> {
  if (!UUID.test(gameId) || !UUID.test(eventRowId)) throw new Error("Invalid market bulletin identity.");
  const identity = `econovaria:market-bulletin:v1:${gameId.toLowerCase()}:${eventRowId.toLowerCase()}`;
  return `mnb_${await sha256Hex(identity)}`;
}
