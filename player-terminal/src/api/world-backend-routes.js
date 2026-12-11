import { ApiRequestError } from "./errors.js";

export function resolveTravelReceipt({ params = {} }) {
  const { quoteId } = params;
  if (typeof quoteId !== "string" || !/^trq_[0-9a-f]{32}$/u.test(quoteId)) {
    throw new ApiRequestError("A valid travel quote is required.", {
      body: { code: "travel_quote_id_invalid", endpointKey: "travelReceipt" },
    });
  }
  return { method: "GET", path: `/players/me/travel/receipts/${quoteId}` };
}
