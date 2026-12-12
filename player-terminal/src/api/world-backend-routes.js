import { ApiRequestError } from "./errors.js";

function quoteReference(params, endpointKey) {
  const { quoteId } = params;
  if (typeof quoteId === "string" && /^trq_[0-9a-f]{32}$/u.test(quoteId)) return quoteId;
  throw new ApiRequestError("A valid travel quote is required.", {
    body: { code: "travel_quote_id_invalid", endpointKey },
  });
}

export const WORLD_TRAVEL_ROUTE_BUILDERS = Object.freeze({
  travelReceipt: ({ params = {} }) => ({
    method: "GET", path: `/players/me/travel/receipts/${quoteReference(params, "travelReceipt")}`,
  }),
  travelQuoteClose: ({ params = {} }) => ({
    method: "POST", path: `/players/me/travel/quotes/${quoteReference(params, "travelQuoteClose")}/close-expired`,
  }),
});
