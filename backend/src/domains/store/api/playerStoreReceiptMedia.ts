import type { PlayerStorePublicRoute } from "./playerStorePublicRoutePaths.ts";

const EXACT_RECEIPT_MEDIA_TYPE = "application/vnd.econovaria.store-receipt-exact-time+json";
const EXACT_BUSINESS_AMOUNTS_MEDIA_TYPE = "application/vnd.econovaria.store-business-exact-amounts+json";
export const EXACT_BUSINESS_AMOUNTS_ACCEPT = `${EXACT_BUSINESS_AMOUNTS_MEDIA_TYPE}, application/json`;
export const EXACT_STORE_RECEIPT_ACCEPT = `${EXACT_RECEIPT_MEDIA_TYPE}, application/json`;

export function isStoreReceiptResponse(
  route: PlayerStorePublicRoute | null,
  method: string,
): boolean {
  return (method === "POST" && (route?.kind === "purchases" || route?.kind === "offerPurchases")) ||
    (method === "GET" && route?.kind === "offerReceipt");
}

export function acceptsExactStoreReceipt(request: Request): boolean {
  const accept = request.headers.get("accept")?.trim().toLowerCase();
  return accept === EXACT_RECEIPT_MEDIA_TYPE || accept === EXACT_STORE_RECEIPT_ACCEPT;
}

export function isStoreBusinessAmountResponse(
  route: PlayerStorePublicRoute | null,
  method: string,
): boolean {
  return (method === "POST" && (route?.kind === "offerQuotes" || route?.kind === "offerPurchases")) ||
    (method === "GET" && route?.kind === "offerReceipt");
}

export function acceptsExactBusinessStoreAmounts(request: Request): boolean {
  const accept = request.headers.get("accept")?.trim().toLowerCase();
  return accept === EXACT_BUSINESS_AMOUNTS_MEDIA_TYPE || accept === EXACT_BUSINESS_AMOUNTS_ACCEPT;
}
