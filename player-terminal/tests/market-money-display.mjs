import assert from "node:assert/strict";
import test from "node:test";
import { formatBankingCurrency, formatMoneyToTwoDecimals } from "../src/features/banking/fx-decimal-display.js";

test("ordinary Market money displays two decimals without altering exact values", () => {
  for (const [value, expected] of [
    [0, "ECO 0.00"], ["12", "ECO 12.00"], ["12.3456", "ECO 12.35"],
    ["-12.3456", "ECO -12.35"], ["0.0049", "ECO 0.00"],
    ["999.995", "ECO 1,000.00"], ["123456789012345678.129", "ECO 123,456,789,012,345,678.13"],
  ]) assert.equal(formatMoneyToTwoDecimals(value, "ECO"), expected);
  assert.equal(formatMoneyToTwoDecimals(null, "ECO"), "Unavailable");
  assert.equal(formatMoneyToTwoDecimals("1", "bad"), "Unavailable");
  assert.equal(formatBankingCurrency("12.3456", "ECO"), "ECO 12.3456");
});
