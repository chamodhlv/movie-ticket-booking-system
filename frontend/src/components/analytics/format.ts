import { CURRENCY } from "../../lib/config";

// "1.2K" / "3.4M": short numbers for chart AXES, where "LKR 1,234,567.00" would never fit.
// (Tooltips and cards use formatMoney for the exact amount.)
const compact = new Intl.NumberFormat("en-US", {
  notation: "compact",
  maximumFractionDigits: 1,
});
export const compactMoney = (minorUnits: number) =>
  compact.format(minorUnits / 100);
export const currencyLabel = CURRENCY;

export const percentLabel = (n: number) => `${n.toFixed(1)}%`;
