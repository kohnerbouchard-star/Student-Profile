import { createElement } from "../../components/dom.js";
import { displayPriceUnits, marketPriceUnits } from "./MarketDecimalValues.js";
import { formatUtc, recordedInstant } from "./MarketObservationTime.js";
import { marketObservations } from "./MarketObservations.js";

const periodDay = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" });

function timeValue(value) {
  const instant = recordedInstant(value);
  return createElement("time", { attrs: { datetime: instant.utc }, text: formatUtc(instant) });
}

function fact(label, value) {
  return createElement("div", {
    children: [
      createElement("dt", { text: label }),
      createElement("dd", typeof value === "string" ? { text: value } : { children: value }),
    ],
  });
}

function closeDifference(history, period, closingPrice) {
  const latest = marketObservations(history).at(-1);
  if (!latest?.instant || latest.archive ||
      latest.instant.milliseconds <= Date.parse(period.closesAt)) return null;
  const latestPrice = marketPriceUnits(latest.close);
  if (latestPrice === null) return null;
  const change = latestPrice - closingPrice;
  return fact(
    "Latest recorded price vs. close",
    `${change > 0n ? "+" : ""}${displayPriceUnits(change)} ${period.listingCurrencyCode}`,
  );
}

function periodContent(period, history, currency) {
  if (period?.status === "no_receipt") return createElement("p", { text: "No previous session close has been recorded." });
  if (period?.status === "empty") return createElement("p", { text: "No prices were recorded during this session." });
  if (period?.status === "incomplete") return createElement("p", { text: "Closing price unavailable because the session record is incomplete." });
  const price = marketPriceUnits(period?.priceDecimal);
  if (period?.status !== "verified_close" || currency !== period.listingCurrencyCode || price === null) {
    return createElement("p", { text: "Previous session close is unavailable for this listing." });
  }

  return createElement("dl", {
    className: "admin-market-observation__facts",
    children: [
      fact("Closing price", `${displayPriceUnits(price)} ${currency}`),
      fact("Session ended", timeValue(period.closesAt)),
      fact("Price recorded", timeValue(period.observedAt)),
      closeDifference(history, period, price),
    ],
  });
}

export function MarketPreviousListingPeriod({ period, history, currency }) {
  return createElement("section", {
    className: "admin-market-chart__comparison admin-market-chart__listing-period",
    attrs: { "aria-label": "Previous trading session", "data-market-listing-period": "" },
    children: [
      createElement("h4", { text: "Previous trading session" }),
      period?.tradingDay ? createElement("p", {
        text: `${periodDay.format(new Date(period.tradingDay))} · ${period.timezone}`,
      }) : null,
      periodContent(period, history, currency),
    ],
  });
}
