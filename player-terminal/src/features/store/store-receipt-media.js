const BUSINESS_AMOUNT_METHODS = Object.freeze({
  storeOfferQuote: "POST",
  storeOfferPurchase: "POST",
  storeOfferReceipt: "GET",
});

export function storeReceiptAccept(endpointKey, method) {
  if (BUSINESS_AMOUNT_METHODS[endpointKey] === method) {
    return "application/vnd.econovaria.store-business-exact-amounts+json, application/json";
  }
  if (endpointKey === "storePurchase" && method === "POST") {
    return "application/vnd.econovaria.store-receipt-exact-time+json, application/json";
  }
  return null;
}
