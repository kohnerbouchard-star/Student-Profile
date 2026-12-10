const RECEIPT_METHODS = Object.freeze({
  storePurchase: "POST",
  storeOfferPurchase: "POST",
  storeOfferReceipt: "GET",
});

export function storeReceiptAccept(endpointKey, method) {
  return RECEIPT_METHODS[endpointKey] === method
    ? "application/vnd.econovaria.store-receipt-exact-time+json, application/json"
    : null;
}
