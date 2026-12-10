import { bankingBalanceDecimal } from "./banking-balance-values.js";
import { portfolioListingCurrency, reportedPortfolioDecimals } from "../features/market/portfolio-values.js";

function finiteNumber(value, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function boundedText(value) {
  return typeof value === "string" ? value.trim() : "";
}

function reportedAmount(value, nonnegative = false) {
  if (typeof value === "number") {
    return Number.isFinite(value) && (!nonnegative || value >= 0) ? value : null;
  }
  const decimal = bankingBalanceDecimal(value);
  if (decimal === null || (nonnegative && decimal.startsWith("-"))) return null;
  return decimal;
}

export function normalizePortfolioHoldings(response) {
  const holdings = Array.isArray(response?.holdings) ? response.holdings : [];
  return holdings
    .map((holding) => ({
      stockAssetId: boundedText(holding?.stockAssetId),
      ticker: boundedText(holding?.ticker).toUpperCase(),
      companyName: boundedText(holding?.companyName),
      currencyCode: portfolioListingCurrency(holding?.currencyCode),
      countryCode: boundedText(holding?.countryCode),
      sector: boundedText(holding?.sector),
      ...(Object.hasOwn(holding ?? {}, "costBasis") ? { costBasis: reportedAmount(holding.costBasis, true) } : {}),
      quantity: reportedAmount(holding?.quantity, true),
      averageCost: reportedAmount(holding?.averageCost, true),
      currentPrice: reportedAmount(holding?.currentPrice, true),
      marketValue: reportedAmount(holding?.marketValue, true),
      unrealizedPnl: reportedAmount(holding?.unrealizedPnl),
      realizedPnl: reportedAmount(holding?.realizedPnl),
      ...reportedPortfolioDecimals(holding),
    }))
    .filter((holding) => holding.stockAssetId || holding.ticker);
}

export function attachPortfolioHoldings(portfolio, response) {
  return {
    ...(portfolio && typeof portfolio === "object" ? portfolio : {}),
    ...(Array.isArray(response?.holdings) ? { holdings: normalizePortfolioHoldings(response) } : {}),
  };
}

export function marketPositionForAsset(portfolio, asset) {
  const authoritative = Array.isArray(portfolio?.holdings) ? portfolio.holdings : null;
  if (!authoritative) {
    return {
      owned: Math.max(0, finiteNumber(asset?.owned)),
      averageCost: Math.max(0, finiteNumber(asset?.averageCost)),
    };
  }

  const assetId = boundedText(asset?.id);
  const ticker = boundedText(asset?.symbol).toUpperCase();
  const holding = authoritative.find((candidate) =>
    (assetId && boundedText(candidate?.stockAssetId) === assetId) ||
    (ticker && boundedText(candidate?.ticker).toUpperCase() === ticker)
  );

  return {
    owned: Math.max(0, finiteNumber(holding?.quantity)),
    averageCost: Math.max(0, finiteNumber(holding?.averageCost)),
  };
}
