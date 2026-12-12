interface StockMarketPreviousListingPeriodBounds {
  readonly tradingDay: string;
  readonly timezone: string;
  readonly opensAt: string;
  readonly closesAt: string;
  readonly finalizedAt: string;
}

export type StockMarketPreviousListingPeriod =
  | (StockMarketPreviousListingPeriodBounds & {
    readonly status: "verified_close";
    readonly observedAt: string;
    readonly priceDecimal: string;
    readonly listingCurrencyCode: string;
  })
  | (StockMarketPreviousListingPeriodBounds & {
    readonly status: "empty" | "incomplete";
  })
  | { readonly status: "no_receipt" | "unavailable" };
