import { previewData } from "../../src/data/preview-data.js";
import { normalizeBankingFxOrder, normalizeBankingFxQuote } from "../../src/features/banking/banking-fx-read-model.js";

export function precisionData(overrides = {}) {
  const data = structuredClone(previewData);
  data.capabilities = { routes: { banking: true }, actions: { bankingFxInstant: true } };
  data.resourceStatus = { bankingFx: { state: "ready" } };
  data.bankingFx.currentQuote = normalizeBankingFxQuote({
    quoteKey: "fxq_33333333333333333333333333333333",
    product: "instant",
    sourceAccountKey: "bac_11111111111111111111111111111111",
    targetAccountKey: "bac_22222222222222222222222222222222",
    sourceCurrencyCode: "ECO", targetCurrencyCode: "ELD",
    sourceMinorUnit: 2, targetMinorUnit: 8, sourceAmountMode: "source_debit",
    sourceAmount: "999999999999999.99", feeAmount: "0", targetAmount: "0.00000001",
    referenceRate: "1.000000000000000001", customerRate: "1.000000000000000000",
    spreadRate: "0.000000000000000001",
    fixingKey: "fxf_11111111111111111111111111111111", policyVersion: "fx-policy-v1",
    expiresAt: "2026-08-26T08:02:00.000Z", settlesAt: "2026-08-26T08:01:01.000Z",
    requiresFx: true, roundingDisclosure: "Expected credit is rounded once by the server.",
    ...overrides,
  });
  const order = {
    orderKey: "fxo_44444444444444444444444444444444",
    quoteKey: data.bankingFx.currentQuote.quoteKey,
    product: "standard", status: "pending",
    sourceCurrencyCode: "ECO", targetCurrencyCode: "ELD",
    sourceAmount: "999999999999999.99", feeAmount: "0", targetAmount: "0.00000001",
    submittedAt: "2026-08-26T08:00:00.000Z", settlesAt: "2026-08-27T08:00:00.000Z",
  };
  data.bankingFx.pendingOrders = [
    normalizeBankingFxOrder(order),
    normalizeBankingFxOrder({ ...order, orderKey: "fxo_55555555555555555555555555555555", feeAmount: null }),
  ];
  return data;
}
